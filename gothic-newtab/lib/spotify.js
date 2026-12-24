// Spotify との接続と問い合わせ（拡張機能の裏側だけで動く）。
// ・認証の情報は、この拡張機能専用の保管場所（IndexedDB）に置く。google.com のページ側からは読めない。
// ・新しいタブが何枚あっても、Spotify への問い合わせはここ1か所にまとめる。
// ・聴いた曲は保存しない。今の1曲をメモリに持つだけ。
import './spotify-core.js';

const core = globalThis.RGSpotifyCore;

// 問い合わせの間隔（ミリ秒）。stale：これだけ取得できない状態が続いたら帯を消す。
// fast：操作した直後は、結果を早く映すためにこの間隔で確かめる。hold：操作の結果を、Spotify 側の反映待ちの間たもつ時間。
// likedEvery：同じ曲の間、お気に入りかどうかを確かめ直す間隔（Spotify アプリ側で変えた場合に追いつくため）。
const tuning = { playing: 5000, paused: 10000, idle: 10000, stale: 30000, fast: 700, fastFor: 3000, hold: 4000, likedEvery: 60000, likedRetry: 10000,
  // ping：見えている新しいタブが、裏側を休ませないために合図を送る間隔（Chrome は30秒何も届かないと裏側を休ませる）。
  ping: 20000, refreshRetry: 30000 };

// ---- 認証情報の保管（IndexedDB） ----
function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rg-private', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function kv(mode, run) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('kv', mode);
      const request = run(tx.objectStore('kv'));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

let tokens; // undefined：まだ読んでいない／null：未接続／{ access, expiresAt, refresh }
async function loadTokens() {
  if (tokens === undefined) tokens = (await kv('readonly', (s) => s.get('spotify'))) || null;
  return tokens;
}
async function saveTokens(next) {
  tokens = next;
  if (next) await kv('readwrite', (s) => s.put(next, 'spotify'));
  else await kv('readwrite', (s) => s.delete('spotify'));
}

// 画面に見せてよいのは「接続しているかどうか」だけ。
const setStatus = (state, extra = {}) => chrome.storage.local.set({ spotifyStatus: { state, at: Date.now(), ...extra } });
const fail = (code) => Object.assign(new Error(code), { code });

// ---- 接続（Authorization Code with PKCE） ----
const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = (n) => b64url(crypto.getRandomValues(new Uint8Array(n)));

/** 接続の1歩目：ログイン画面のURLを作る。 */
async function begin() {
  const redirectUri = chrome.identity.getRedirectURL();
  const { spotifyClientId = '' } = await chrome.storage.local.get('spotifyClientId');
  if (!core.isClientId(spotifyClientId)) throw fail('client-id');
  const verifier = randomText(48);
  const state = randomText(16);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  await chrome.storage.session.set({ spotifyPending: { verifier, state, redirectUri, clientId: spotifyClientId } });
  return { url: core.authUrl({ clientId: spotifyClientId, redirectUri, challenge: b64url(new Uint8Array(digest)), state }) };
}

async function tokenRequest(params) {
  let response;
  try {
    response = await fetch(core.TOKEN, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(), cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
  } catch (_) {
    throw fail('network');
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.access_token) throw fail(body.error === 'invalid_grant' ? 'invalid-grant' : body.error === 'invalid_client' ? 'client-id' : 'token');
  return body;
}

/** 接続の2歩目：ログイン画面から戻ってきたURLを受け取り、接続を完了する。 */
async function finish(redirectUrl) {
  const { spotifyPending: pending } = await chrome.storage.session.get('spotifyPending');
  await chrome.storage.session.remove('spotifyPending');
  if (!pending) throw fail('state');
  let code;
  try { code = core.readRedirect(redirectUrl, pending.state); } catch (error) { throw fail(error.message); }
  const body = await tokenRequest({
    grant_type: 'authorization_code', code, redirect_uri: pending.redirectUri, client_id: pending.clientId, code_verifier: pending.verifier,
  });
  if (!body.refresh_token) throw fail('token');
  await saveTokens({ access: body.access_token, expiresAt: Date.now() + (body.expires_in || 3600) * 1000, refresh: body.refresh_token, clientId: pending.clientId });
  await setStatus('connected', { since: Date.now() });
  forget();
  kick();
  return { ok: true };
}

async function disconnect() {
  await saveTokens(null);
  await setStatus('none');
  forget();
  setView(null);
}

// つなぎ直し・解除のときは、前の接続で覚えたことを捨てる（別のアカウントかもしれない）。
let epoch = 0; // つなぎ直し・解除のたびに進める。途中だった古い仕事の結果を捨てるための目印
function forget() {
  epoch += 1;
  blockedUntil = 0;
  refreshBlockedUntil = 0;
  chrome.storage.session.remove('spotifyBlockedUntil').catch(() => {});
  hold = null;
  liked = { uri: '', value: null, checkAt: 0, seq: liked.seq + 1 };
}

let refreshing = null;
function refresh() {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}
let refreshBlockedUntil = 0; // 更新に失敗したら、少しの間はやり直さない
async function doRefresh() {
  const current = await loadTokens();
  if (!current) throw fail('auth');
  if (Date.now() < refreshBlockedUntil) throw fail('network');
  const started = epoch;
  let body;
  try {
    body = await tokenRequest({ grant_type: 'refresh_token', refresh_token: current.refresh, client_id: current.clientId });
  } catch (error) {
    if (started !== epoch) throw fail('auth');
    if (error.code === 'invalid-grant' || error.code === 'client-id') {
      // 接続の期限切れ（認可から半年）や取り消し、Spotify 側のアプリの削除。もう一度「接続する」が必要。
      await saveTokens(null);
      await setStatus('expired');
      setView(null);
      throw fail('auth');
    }
    refreshBlockedUntil = Date.now() + tuning.refreshRetry;
    throw error;
  }
  if (started !== epoch) throw fail('auth'); // 待っている間に、解除かつなぎ直しがあった。古い結果は保存しない
  // 新しい更新用の鍵が返ってきたら入れ替える（古いものは使えなくなる）。
  await saveTokens({ ...current, access: body.access_token, expiresAt: Date.now() + (body.expires_in || 3600) * 1000, refresh: body.refresh_token || current.refresh });
}

async function accessToken() {
  const current = await loadTokens();
  if (!current) return null;
  if (current.expiresAt - 60000 < Date.now()) await refresh();
  return tokens ? tokens.access : null;
}

// ---- Web API の呼び出し ----
let blockedUntil = 0; // 回数制限（429）で、この時刻までは問い合わせない
// 裏側は Chrome の都合で休むことがある。休んでも待ち時間を忘れないよう、時刻だけを控えておく（ブラウザを閉じると消える場所）。
const blockedReady = chrome.storage.session.get('spotifyBlockedUntil')
  .then((v) => { blockedUntil = Math.max(blockedUntil, Number(v.spotifyBlockedUntil) || 0); })
  .catch(() => {});
async function call(method, path, retried = false) {
  await blockedReady;
  if (Date.now() < blockedUntil) throw fail('limited');
  const token = await accessToken();
  if (!token) throw fail('auth');
  let response;
  try {
    response = await fetch(core.API + path, { method, headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', signal: AbortSignal.timeout(10000) });
  } catch (_) {
    throw fail('network');
  }
  if (response.status === 401 && !retried) {
    await refresh();
    return call(method, path, true);
  }
  if (response.status === 429) {
    const body = await response.json().catch(() => ({}));
    const quota = Boolean(body.error && body.error.reason === 'QUOTA_EXCEEDED');
    blockedUntil = Date.now() + core.retryAfterMs(response.headers.get('Retry-After'), quota);
    chrome.storage.session.set({ spotifyBlockedUntil: blockedUntil }).catch(() => {});
    throw fail('limited');
  }
  return response;
}

// ---- 今の曲を確かめる（見えている新しいタブがある間だけ） ----
const ports = new Set();
let view = null;
let sent; // 最後に知らせた内容。裏側が起きてから一度も確かめていない間は undefined（まだ何も知らせない）
let lastOkAt = 0;
let timer = null;
let ticking = false;
let pings = 0;

function setView(next) {
  view = next;
  const text = JSON.stringify(view);
  if (text === sent) return;
  sent = text;
  for (const port of ports) post(port);
}
function post(port, message = { view }) {
  try { port.postMessage(message); } catch (_) { ports.delete(port); }
}

async function pollOnce() {
  await blockedReady;
  const started = epoch;
  const now = Date.now();
  if (now < blockedUntil) {
    if (now - lastOkAt > tuning.stale) setView(null);
    return blockedUntil - now + 20;
  }
  if (!(await loadTokens())) { // 未接続なら確かめない。つないできたタブには、閉じてよいと伝える
    setView(null);
    for (const port of ports) post(port, { off: true });
    return 0;
  }
  let next = view;
  let wait = 0;
  try {
    const response = await call('GET', '/me/player?additional_types=episode');
    if (response.status === 200) { next = core.viewOf(await response.json().catch(() => null)); lastOkAt = Date.now(); }
    else if (response.status === 204 || response.status === 202) { next = null; lastOkAt = Date.now(); }
  } catch (error) {
    if (started !== epoch) return 300; // 途中で解除・つなぎ直しがあった。古い結果は使わず、すぐやり直す
    if (error.code === 'auth') { setView(null); return 0; }
    if (error.code === 'limited') wait = Math.max(blockedUntil - Date.now(), 0) + 20;
  }
  if (started !== epoch) return 300;
  // 一時的な失敗では前の表示を残す。取得できない状態が続いたら消す。
  if (Date.now() - lastOkAt > tuning.stale) next = null;
  // 押した直後は、Spotify 側がまだ前の状態を返すことがある。その間は、押した結果のほうを出しておく。
  if (hold && (Date.now() > hold.until || !next || next.playing === hold.playing)) hold = null;
  if (hold) next = { ...next, playing: hold.playing };
  if (next) {
    if (liked.uri !== next.uri) liked = { uri: next.uri, value: null, checkAt: 0, seq: liked.seq + 1 };
    next = { ...next, liked: liked.value };
  }
  setView(next);
  if (wait) return wait;
  // お気に入りかどうかは、曲が変わったときと、その後ときどきだけ確かめる（毎回は確かめない）。
  if (next && Date.now() >= liked.checkAt) {
    await checkLiked(next.uri);
    if (view && view.uri === liked.uri) setView({ ...view, liked: liked.value });
  }
  const delay = next ? (next.playing ? tuning.playing : tuning.paused) : tuning.idle;
  return Date.now() < fastUntil ? Math.min(delay, tuning.fast) : delay;
}

// ---- お気に入り（いいね） ----
// 今の1曲について「入っているか」を覚えるだけ。曲の一覧や履歴は持たない。
let liked = { uri: '', value: null, checkAt: 0, seq: 0 };
async function checkLiked(uri) {
  const seq = liked.seq;
  let value = null;
  try {
    const request = core.libraryRequest('check', uri);
    const response = await call(request.method, request.path);
    const list = response.ok ? await response.json().catch(() => null) : null;
    if (Array.isArray(list) && typeof list[0] === 'boolean') value = list[0];
  } catch (_) { /* 分からないままにして、少しあとで確かめ直す */ }
  if (liked.seq !== seq || liked.uri !== uri) return; // 確かめている間に、曲が変わったかボタンが押された
  liked = value === null
    ? { ...liked, checkAt: Date.now() + tuning.likedRetry }
    : { ...liked, value, checkAt: Date.now() + tuning.likedEvery };
}

/** いいねのボタンから呼ばれる。表示を先に変え、失敗したら元に戻す。 */
async function like() {
  await ensureView();
  const before = view;
  if (!before || typeof before.liked !== 'boolean') return { ok: false, error: 'unknown' };
  const want = !before.liked;
  const uri = before.uri;
  const request = core.libraryRequest(want ? 'add' : 'remove', uri);
  if (!request) return { ok: false, error: 'unknown' };
  const remember = (value) => {
    liked = { uri, value, checkAt: Date.now() + tuning.likedEvery, seq: liked.seq + 1 };
    if (view && view.uri === uri) setView({ ...view, liked: value });
  };
  remember(want);
  try {
    const response = await call(request.method, request.path);
    if (!response.ok) throw fail('failed');
  } catch (error) {
    if (liked.uri === uri) remember(!want);
    return { ok: false, error: error.code === 'limited' ? 'limited' : 'failed' };
  }
  return { ok: true, liked: want };
}

// ---- 操作（再生・一時停止・次へ・前へ） ----
let hold = null; // { playing, until }
let fastUntil = 0;
function soon() {
  fastUntil = Date.now() + tuning.fastFor;
  if (ticking || !ports.size) return;
  clearTimeout(timer);
  timer = setTimeout(tick, Math.min(tuning.fast, 400));
}

/** 画面のボタンから呼ばれる。表示を先に変え、失敗したら元に戻す。 */
async function command(action) {
  await ensureView();
  const before = view;
  if (!before) return { ok: false, error: 'none' };
  const name = action === 'toggle' ? (before.playing ? 'pause' : 'play') : action;
  const request = core.commandRequest(name);
  if (!request || (action === 'toggle' ? !before.can.toggle : !before.can[action])) return { ok: false, error: 'unknown' };
  const flips = name === 'pause' || name === 'play';
  if (flips) {
    hold = { playing: name === 'play', until: Date.now() + tuning.hold };
    setView({ ...before, playing: hold.playing });
  }
  try {
    const response = await call(request.method, request.path);
    if (!response.ok) throw fail('failed');
  } catch (error) {
    if (flips) {
      hold = null;
      if (view) setView({ ...view, playing: before.playing });
    }
    return { ok: false, error: error.code === 'limited' ? 'limited' : 'failed' };
  }
  soon();
  return { ok: true };
}

// 確かめるのは同時に1つだけ。
let polling = null;
function poll() {
  if (!polling) polling = pollOnce().catch(() => tuning.idle).finally(() => { polling = null; });
  return polling;
}
// 裏側が休んで起き直した直後は、今の曲をまだ知らない。ボタンが押されたら、先に一度確かめる。
async function ensureView() {
  if (!view) await poll();
}

async function tick() {
  clearTimeout(timer);
  timer = null;
  if (!ports.size || ticking) return;
  ticking = true;
  const delay = await poll();
  ticking = false;
  if (ports.size && delay > 0) { clearTimeout(timer); timer = setTimeout(tick, delay); }
}
function kick() {
  if (!timer && !ticking && ports.size) tick();
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'spotify' || !port.sender || port.sender.id !== chrome.runtime.id) return;
  ports.add(port);
  post(port, { ping: tuning.ping });
  if (sent !== undefined) post(port); // 起き直した直後は、確かめ終わるまで知らせない（帯を一瞬消さないため）
  port.onMessage.addListener(() => { pings += 1; }); // 合図を受け取ること自体が、裏側を休ませない働きをする
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size) { clearTimeout(timer); timer = null; }
  });
  kick();
});

const stats = () => ({ ports: ports.size, pings });
export const spotify = { begin, finish, disconnect, command, like, tuning, stats };
globalThis.RGSpotify = spotify;
