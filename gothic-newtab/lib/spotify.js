// Spotify との接続と問い合わせ（拡張機能の裏側だけで動く）。
// ・認証の情報は、この拡張機能専用の保管場所（IndexedDB）に置く。google.com のページ側からは読めない。
// ・新しいタブが何枚あっても、Spotify への問い合わせはここ1か所にまとめる。
// ・聴いた曲は保存しない。今の1曲をメモリに持つだけ。
import './spotify-core.js';

const core = globalThis.RGSpotifyCore;

// 問い合わせの間隔（ミリ秒）。stale：これだけ取得できない状態が続いたら帯を消す。
// fast：操作した直後は、結果を早く映すためにこの間隔で確かめる。hold：操作の結果を、Spotify 側の反映待ちの間たもつ時間。
const tuning = { playing: 5000, paused: 10000, idle: 10000, stale: 30000, fast: 700, fastFor: 3000, hold: 4000 };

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
  blockedUntil = 0;
  kick();
  return { ok: true };
}

async function disconnect() {
  await saveTokens(null);
  await setStatus('none');
  setView(null);
}

let refreshing = null;
function refresh() {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}
async function doRefresh() {
  const current = await loadTokens();
  if (!current) throw fail('auth');
  let body;
  try {
    body = await tokenRequest({ grant_type: 'refresh_token', refresh_token: current.refresh, client_id: current.clientId });
  } catch (error) {
    if (error.code === 'invalid-grant') {
      // 接続の期限切れ（認可から半年）や取り消し。もう一度「接続する」が必要。
      await saveTokens(null);
      await setStatus('expired');
      setView(null);
      throw fail('auth');
    }
    throw error;
  }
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
async function call(method, path, retried = false) {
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
    throw fail('limited');
  }
  return response;
}

// ---- 今の曲を確かめる（見えている新しいタブがある間だけ） ----
const ports = new Set();
let view = null;
let sent = 'null';
let lastOkAt = 0;
let timer = null;
let running = false;

function setView(next) {
  view = next;
  const text = JSON.stringify(view);
  if (text === sent) return;
  sent = text;
  for (const port of ports) post(port);
}
function post(port) {
  try { port.postMessage({ view }); } catch (_) { ports.delete(port); }
}

async function pollOnce() {
  const now = Date.now();
  if (now < blockedUntil) {
    if (now - lastOkAt > tuning.stale) setView(null);
    return blockedUntil - now + 20;
  }
  if (!(await loadTokens())) { setView(null); return 0; } // 未接続なら確かめない
  let next = view;
  try {
    const response = await call('GET', '/me/player?additional_types=episode');
    if (response.status === 200) { next = core.viewOf(await response.json().catch(() => null)); lastOkAt = Date.now(); }
    else if (response.status === 204 || response.status === 202) { next = null; lastOkAt = Date.now(); }
  } catch (error) {
    if (error.code === 'auth') { setView(null); return 0; }
    if (error.code === 'limited') return pollOnce();
  }
  // 一時的な失敗では前の表示を残す。取得できない状態が続いたら消す。
  if (Date.now() - lastOkAt > tuning.stale) next = null;
  // 押した直後は、Spotify 側がまだ前の状態を返すことがある。その間は、押した結果のほうを出しておく。
  if (hold && (Date.now() > hold.until || !next || next.playing === hold.playing)) hold = null;
  if (hold) next = { ...next, playing: hold.playing };
  setView(next);
  const delay = next ? (next.playing ? tuning.playing : tuning.paused) : tuning.idle;
  return Date.now() < fastUntil ? Math.min(delay, tuning.fast) : delay;
}

// ---- 操作（再生・一時停止・次へ・前へ） ----
let hold = null; // { playing, until }
let fastUntil = 0;
function soon() {
  fastUntil = Date.now() + tuning.fastFor;
  if (running || !ports.size) return;
  clearTimeout(timer);
  timer = setTimeout(tick, Math.min(tuning.fast, 400));
}

/** 画面のボタンから呼ばれる。表示を先に変え、失敗したら元に戻す。 */
async function command(action) {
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

async function tick() {
  timer = null;
  if (!ports.size || running) return;
  running = true;
  let delay = tuning.idle;
  try { delay = await pollOnce(); } catch (_) { /* 次の回でやり直す */ }
  running = false;
  if (ports.size && delay > 0) timer = setTimeout(tick, delay);
}
function kick() {
  if (!timer && !running && ports.size) tick();
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'spotify' || !port.sender || port.sender.id !== chrome.runtime.id) return;
  ports.add(port);
  post(port);
  port.onDisconnect.addListener(() => {
    ports.delete(port);
    if (!ports.size) { clearTimeout(timer); timer = null; }
  });
  kick();
});

export const spotify = { begin, finish, disconnect, command, tuning };
globalThis.RGSpotify = spotify;
