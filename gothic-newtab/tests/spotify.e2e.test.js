// Spotify の帯の結合テスト。Spotify との通信は作り物の応答に差し替える（本物には接続しない）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { launch, until } = require('./helpers.js');

let ext;
test.before(async () => {
  ext = await launch();
  // ジャケット画像（1×1 の PNG）
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await ext.context.route('https://i.scdn.co/**', (route) => route.fulfill({ contentType: 'image/png', body: png }));
});
test.after(async () => { await ext.close(); });

const R = '#rg-root ';
const CLIENT_ID = '0123456789abcdef0123456789abcdef';
const EXT_ID = 'akaeodbpoangjgibelckifddpggikbhh';

const track = (over = {}, item = {}) => ({
  is_playing: true, device: { name: 'Mac', is_active: true }, actions: { disallows: {} },
  item: {
    type: 'track', uri: 'spotify:track:AAA111', name: '夜に駆ける', artists: [{ name: 'YOASOBI' }],
    album: { images: [{ url: 'https://i.scdn.co/image/big', width: 640, height: 640 }, { url: 'https://i.scdn.co/image/small', width: 64, height: 64 }] },
    ...item,
  },
  ...over,
});

// 裏側の通信を作り物に差し替える。player：再生状態（null なら「再生していない」＝204）。
async function stubSpotify(player, poll = 250) {
  await ext.evalSW(([p, ms]) => {
    Object.assign(self.RGSpotify.tuning, { playing: ms, paused: ms, idle: ms });
    self.__sp = { player: p, calls: [], tokenCalls: [], status: 200, retryAfter: null, tokenError: null, tokens: 0, commandStatus: 0, frozen: false, liked: [], containsStatus: 0 };
    self.fetch = async (url, init = {}) => {
      const s = self.__sp;
      url = String(url);
      if (url === 'https://accounts.spotify.com/api/token') {
        s.tokenCalls.push(Object.fromEntries(new URLSearchParams(init.body)));
        if (s.tokenError) return new Response(JSON.stringify({ error: s.tokenError }), { status: 400 });
        s.tokens += 1;
        return new Response(JSON.stringify({ access_token: 'ACCESS-' + s.tokens, token_type: 'Bearer', expires_in: 3600, refresh_token: 'REFRESH-' + s.tokens }));
      }
      if (url.startsWith('https://api.spotify.com/v1/')) {
        const auth = init.headers && init.headers.Authorization;
        s.calls.push({ method: init.method || 'GET', path: url.slice('https://api.spotify.com/v1'.length), auth, status: s.status });
        if (s.status === 429) return new Response(JSON.stringify({ error: { status: 429 } }), { status: 429, headers: { 'Retry-After': String(s.retryAfter) } });
        if (s.status === 401 || s.expired === auth) return new Response('{}', { status: 401 });
        if (s.status !== 200) return new Response('{}', { status: s.status });
        if (url.includes('/me/player?')) return s.player ? new Response(JSON.stringify(s.player)) : new Response(null, { status: 204 });
        // お気に入り：入っているかの確認、追加、解除
        const uris = (new URL(url).searchParams.get('uris') || '').split(',');
        if (url.includes('/me/library/contains?')) {
          return s.containsStatus ? new Response('{}', { status: s.containsStatus }) : new Response(JSON.stringify(uris.map((u) => s.liked.includes(u))));
        }
        if (url.includes('/me/library?') && !s.commandStatus) {
          if (init.method === 'PUT') s.liked.push(...uris);
          if (init.method === 'DELETE') s.liked = s.liked.filter((u) => !uris.includes(u));
          return new Response(null, { status: 200 });
        }
        // 操作：本物と同じように再生状態を変える（frozen のときは、Spotify 側の反映が遅れている状況をまねて変えない）
        if (s.commandStatus) return new Response(JSON.stringify({ error: { status: s.commandStatus } }), { status: s.commandStatus });
        if (!s.frozen && s.player) {
          if (url.endsWith('/me/player/pause')) s.player.is_playing = false;
          if (url.endsWith('/me/player/play')) s.player.is_playing = true;
          if (url.endsWith('/me/player/next')) Object.assign(s.player.item, { name: '次の曲', uri: 'spotify:track:NEXT1' });
          if (url.endsWith('/me/player/previous')) Object.assign(s.player.item, { name: '前の曲', uri: 'spotify:track:PREV1' });
        }
        return new Response(null, { status: 200 });
      }
      throw new Error('unexpected request');
    };
  }, [player, poll]);
}
const sp = (fn, arg) => ext.evalSW(fn, arg);
const setPlayer = (player) => sp((p) => { self.__sp.player = p; }, player);
const playerCalls = () => sp(() => self.__sp.calls.filter((c) => c.path.startsWith('/me/player?')).length);

// オプション画面から接続する（Spotify のログイン画面は、すぐ「許可」で戻ってくる作り物にする）。
async function connect({ answer = 'allow' } = {}) {
  const page = await ext.context.newPage();
  await page.goto(`chrome-extension://${ext.extId}/options.html`);
  await page.fill('#spotifyClientId', CLIENT_ID);
  await until(async () => (await ext.get()).spotifyClientId === CLIENT_ID);
  await page.evaluate((how) => {
    chrome.identity.launchWebAuthFlow = async ({ url }) => {
      window.__authUrl = url;
      const q = new URL(url).searchParams;
      if (how === 'deny') return `${q.get('redirect_uri')}?error=access_denied&state=${q.get('state')}`;
      if (how === 'close') throw new Error('The user did not approve access.');
      if (how === 'slow') await new Promise((r) => setTimeout(r, 400));
      return `${q.get('redirect_uri')}?code=CODE1&state=${q.get('state')}`;
    };
  }, answer);
  await page.click('#spotifyConnect');
  return page;
}
async function connected() {
  const page = await connect();
  await until(async () => ((await ext.get()).spotifyStatus || {}).state === 'connected');
  await page.close();
}
async function fresh(player, settings = {}) {
  await sp(() => self.RGSpotify.disconnect());
  await ext.reset({ animate: true, ...settings });
  await stubSpotify(player);
}
async function openTop() {
  const page = await ext.open();
  await page.waitForSelector(R + '.clock');
  return page;
}
const bandVisible = (page) => page.locator(R + '.band').isVisible();
const ticker = (page) => page.locator(R + '.band .run').evaluate((el) => {
  const a = el.getAnimations()[0];
  if (!a) return null;
  const frames = a.effect.getKeyframes().map((k) => k.transform);
  return { state: a.playState, duration: a.effect.getTiming().duration, iterations: a.effect.getTiming().iterations, frames, unit: el.firstElementChild.getBoundingClientRect().width };
});

test('拡張機能のIDを固定してあり、戻り先のURLがいつも同じ', async () => {
  assert.equal(ext.extId, EXT_ID);
  const page = await ext.context.newPage();
  await page.goto(`chrome-extension://${ext.extId}/options.html`);
  assert.equal(await page.textContent('#redirectUri'), `https://${EXT_ID}.chromiumapp.org/`);
  await page.close();
});

test('接続：PKCE で認可し、Client Secret は送らない。認証の情報は画面から読める場所に置かない', async () => {
  await fresh(track());
  const page = await connect();
  assert.ok(await until(async () => (await page.textContent('#spotifyState')).startsWith('接続しています')));
  const q = Object.fromEntries(new URL(await page.evaluate(() => window.__authUrl)).searchParams);
  assert.equal(q.client_id, CLIENT_ID);
  assert.equal(q.response_type, 'code');
  assert.equal(q.code_challenge_method, 'S256');
  assert.match(q.code_challenge, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(q.redirect_uri, `https://${EXT_ID}.chromiumapp.org/`);
  assert.equal(q.scope, 'user-read-playback-state user-modify-playback-state user-library-read user-library-modify');
  const [call] = await sp(() => self.__sp.tokenCalls);
  assert.deepEqual(Object.keys(call).sort(), ['client_id', 'code', 'code_verifier', 'grant_type', 'redirect_uri']);
  assert.equal(call.grant_type, 'authorization_code');
  assert.equal(call.code, 'CODE1');
  assert.match(call.code_verifier, /^[A-Za-z0-9_-]{43,128}$/);
  const stored = JSON.stringify(await ext.get());
  assert.equal(/ACCESS-|REFRESH-|CODE1/.test(stored) || stored.includes(call.code_verifier), false, 'storage.local に認証の情報を置かない');
  assert.equal(await page.isVisible('#spotifyDisconnect'), true);

  await page.click('#spotifyDisconnect');
  assert.ok(await until(async () => (await page.textContent('#spotifyState')) === '未接続'));
  assert.equal(await page.isVisible('#spotifyDisconnect'), false);
  await page.close();
});

test('接続を断った・ログイン画面を閉じたときは、未接続のまま短く知らせる', async () => {
  await fresh(track());
  for (const answer of ['deny', 'close']) {
    const page = await connect({ answer });
    assert.ok(await until(() => page.isVisible('#spotifyError')), answer);
    assert.equal(await page.textContent('#spotifyError'), '接続を取りやめました。');
    assert.equal(await page.textContent('#spotifyState'), '未接続');
    await page.close();
  }
  assert.equal((await sp(() => self.__sp.tokenCalls)).length, 0);
});

test('Client ID の形が違えば保存せず、注意を出す', async () => {
  await fresh(track());
  const page = await ext.context.newPage();
  await page.goto(`chrome-extension://${ext.extId}/options.html`);
  await page.fill('#spotifyClientId', 'みじかい');
  assert.equal(await page.isVisible('#clientIdHint'), true);
  assert.equal((await ext.get()).spotifyClientId, undefined);
  await page.click('#spotifyConnect');
  assert.ok(await until(() => page.isVisible('#spotifyError')));
  await page.close();
});

test('再生中：画面の一番下に帯を固定し、ジャケット・Spotifyのアイコン・流れる曲名を出す', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  const band = await page.locator(R + '.band').boundingBox();
  assert.deepEqual([band.x, band.width, band.height, band.y + band.height], [0, 1280, 44, 800], '横幅いっぱい・高さ44px・下端に固定');
  assert.equal(await page.locator(R + '.band').evaluate((el) => getComputedStyle(el).position), 'fixed');
  assert.equal(await page.locator(R + '.band .unit .t').first().textContent(), '夜に駆ける ― YOASOBI');
  assert.ok((await page.locator(R + '.band .unit').count()) >= 3, '途切れないよう繰り返す');
  assert.ok((await page.locator(R + '.band .unit .sep').count()) >= 3, '間に小さな薔薇');

  // ジャケット：色を変えない、切り抜かない、角は4px。左端に固定。
  const art = page.locator(R + '.band .art img');
  assert.equal(await art.getAttribute('src'), 'https://i.scdn.co/image/small');
  const style = await art.evaluate((el) => { const s = getComputedStyle(el); return [s.filter, s.opacity, s.objectFit, s.borderRadius, s.width, s.height]; });
  assert.deepEqual(style, ['none', '1', 'contain', '4px', '28px', '28px']);
  const artBox = await art.boundingBox();
  const iconBox = await page.locator(R + '.band .brand svg').boundingBox();
  const trackBox = await page.locator(R + '.band .track').boundingBox();
  assert.ok(artBox.x < iconBox.x && iconBox.x < trackBox.x, 'ジャケット → Spotify → 曲名 の順');
  // Spotify のアイコン：白、21px 以上、周りに半分の高さ以上の余白
  assert.ok(iconBox.width * (218.6 / 236.05) >= 21, 'アイコンは21px以上');
  assert.ok(iconBox.x - (artBox.x + artBox.width) >= 11 && trackBox.x - (iconBox.x + iconBox.width) >= 11, '左右の余白');
  assert.ok(iconBox.y - band.y >= 10 && band.y + band.height - (iconBox.y + iconBox.height) >= 10, '上下の余白');
  assert.equal(await page.locator(R + '.band .brand path').getAttribute('fill'), '#fff');
  // 押すと Spotify でその曲を開く
  for (const sel of ['.art', '.brand', '.track']) assert.equal(await page.locator(R + '.band ' + sel).getAttribute('href'), 'spotify:track:AAA111');
  assert.equal(await page.locator(R + '.band .track').getAttribute('title'), '夜に駆ける ― YOASOBI', '曲名の全体を確かめられる');
  // 流れている
  const t = await until(() => ticker(page));
  assert.equal(t.iterations, Infinity, '開いたときは、最初から帯が埋まった状態で流れ続ける');
  assert.equal(t.state, 'running');
  const firstText = await page.locator(R + '.band .run .t').first().boundingBox();
  assert.ok(firstText.x < trackBox.x + 60, '左側が空いたままにならない');
  await page.close();
});

test('時計・カウントダウン・薔薇の位置は、帯があっても変わらない', async () => {
  await fresh(null);
  const before = await openTop();
  const spots = async (page) => [await page.locator(R + '.clock').boundingBox(), await page.locator(R + 'svg.deco .rose').last().boundingBox(), await page.locator(R + '.countdown').boundingBox()];
  await before.waitForTimeout(500);
  const a = await spots(before);
  await before.close();
  await setPlayer(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  assert.deepEqual(await spots(page), a);
  await page.close();
});

test('流れる速さは曲名の長さに関係なく同じ。速さは設定で変えられる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  const speedOf = async () => { const t = await until(() => ticker(page)); const px = t.frames[0].includes('translateX(0') ? t.unit : parseFloat(t.frames[0].match(/translateX\(([\d.]+)px/)[1]); return px / (t.duration / 1000); };
  const short = await speedOf();
  assert.ok(Math.abs(short - 45) < 1, `ふつう＝毎秒45px（実際 ${short}）`);
  await setPlayer(track({}, { name: 'とてもとてもとてもとてもとてもとても長い曲名のうた（Remastered 2026 Version）', uri: 'spotify:track:BBB222' }));
  await page.waitForFunction(() => document.querySelector('#rg-root').shadowRoot.querySelector('.band .run .t').textContent.startsWith('とても'));
  assert.ok(Math.abs((await speedOf()) - 45) < 1, '長い曲名でも同じ速さ');
  await ext.set({ tickerSpeed: 'fast' });
  assert.ok(await until(async () => Math.abs((await speedOf()) - 70) < 1), 'はやい＝毎秒70px');
  await page.close();
});

test('曲が変わったら、新しい曲名が右端から流れてくる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await setPlayer(track({}, { name: '群青', uri: 'spotify:track:CCC333' }));
  await page.waitForFunction(() => document.querySelector('#rg-root').shadowRoot.querySelector('.band .run .t').textContent === '群青 ― YOASOBI');
  const t = await ticker(page);
  const width = await page.locator(R + '.band .track').evaluate((el) => el.clientWidth);
  assert.equal(t.frames[0], `translateX(${width}px)`, '帯の右端の外から始まる');
  // 前の曲名は、消えずに左へ流れ去る（帯が空にならない）
  const ghost = await page.locator(R + '.band .ghost').evaluate((el) => {
    const a = el.getAnimations()[0];
    return { text: el.querySelector('.t').textContent, to: a.effect.getKeyframes()[1].transform, duration: a.effect.getTiming().duration, width: el.getBoundingClientRect().width };
  });
  assert.equal(ghost.text, '夜に駆ける ― YOASOBI');
  assert.equal(ghost.to, `translateX(${-width}px)`);
  assert.equal(ghost.duration, t.duration, '前の曲も新しい曲も同じ速さ');
  // もう一度変わっても、流れ去る途中のものは1つだけ
  await setPlayer(track({}, { name: '怪物', uri: 'spotify:track:DDD444' }));
  await page.waitForFunction(() => document.querySelector('#rg-root').shadowRoot.querySelector('.band .run .t').textContent === '怪物 ― YOASOBI');
  assert.equal(await page.locator(R + '.band .ghost').count(), 1);
  assert.equal(await page.locator(R + '.band .track').getAttribute('href'), 'spotify:track:DDD444');
  await page.close();
});

test('一時停止中は、流れを止めて文字を少し暗くする（ジャケットは暗くしない）', async () => {
  await fresh(track({ is_playing: false }));
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  assert.equal((await ticker(page)).state, 'paused');
  assert.equal(await page.locator(R + '.band .run').evaluate((el) => getComputedStyle(el).opacity), '0.55');
  assert.equal(await page.locator(R + '.band .art img').evaluate((el) => getComputedStyle(el).opacity), '1');
  const first = await page.locator(R + '.band .run .t').first().boundingBox();
  const trackBox = await page.locator(R + '.band .track').boundingBox();
  assert.ok(first.x < trackBox.x + 5, '止まっていても、曲名は見える位置にある');
  await setPlayer(track());
  assert.ok(await until(async () => (await ticker(page)).state === 'running'), '再生に戻ったら流れる');
  assert.equal(await page.locator(R + '.band .run').evaluate((el) => getComputedStyle(el).opacity), '1');
  await page.close();
});

test('マウスを乗せると流れが止まり、離すとまた流れる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await page.mouse.move(640, 780);
  assert.ok(await until(async () => (await ticker(page)).state === 'paused'));
  await page.mouse.move(640, 300);
  assert.ok(await until(async () => (await ticker(page)).state === 'running'));
  await page.close();
});

test('未接続・再生する曲がない・取得できないときは、帯ごと出さない', async () => {
  await fresh(track());
  const page = await openTop();
  await page.waitForTimeout(700);
  assert.equal(await bandVisible(page), false, '未接続');
  assert.equal(await playerCalls(), 0, '未接続なら問い合わせもしない');
  await connected();
  assert.ok(await until(() => bandVisible(page)), '接続したら、開いているタブにも出る');
  await setPlayer(null);
  assert.ok(await until(async () => !(await bandVisible(page))), '再生していない（204）');
  await setPlayer(track({ item: null }));
  await page.waitForTimeout(600);
  assert.equal(await bandVisible(page), false, '曲の情報がない');
  await setPlayer(track());
  assert.ok(await until(() => bandVisible(page)));
  await sp(() => self.RGSpotify.disconnect());
  assert.ok(await until(async () => !(await bandVisible(page))), '接続を解除したら消える');
  await page.close();
});

test('一時的に取得できなくても前の表示を残し、続いたら帯を消す', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await sp(() => { self.__sp.status = 500; self.RGSpotify.tuning.stale = 1500; });
  await page.waitForTimeout(700);
  assert.equal(await bandVisible(page), true, '1〜2回の失敗では消さない');
  assert.ok(await until(async () => !(await bandVisible(page)), 5000), '取得できない状態が続いたら消す');
  await sp(() => { self.__sp.status = 200; self.RGSpotify.tuning.stale = 30000; });
  assert.ok(await until(() => bandVisible(page)), '取得できるようになったら戻る');
  await page.close();
});

test('新しいタブを何枚開いても問い合わせは1か所。タブを閉じたら止まる', async () => {
  await fresh(track());
  await connected();
  const pages = [await openTop(), await openTop(), await openTop()];
  for (const page of pages) await page.waitForSelector(R + '.band', { state: 'visible' });
  const start = await playerCalls();
  await pages[0].waitForTimeout(2000);
  const made = (await playerCalls()) - start;
  assert.ok(made >= 5 && made <= 10, `2秒・250ms間隔なら8回前後（3枚ぶんの24回にはならない）。実際 ${made} 回`);
  for (const page of pages) await page.close();
  await new Promise((r) => setTimeout(r, 400));
  const after = await playerCalls();
  await new Promise((r) => setTimeout(r, 1000));
  assert.equal(await playerCalls(), after, '見ているタブがなければ問い合わせない');
});

test('回数制限（429）が返ったら、指示された時間だけ待つ', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await sp(() => { self.__sp.status = 429; self.__sp.retryAfter = 2; });
  assert.ok(await until(() => sp(() => self.__sp.calls.some((c) => c.status === 429))), '429 が返る');
  const mark = await sp(() => { self.__sp.status = 200; return self.__sp.calls.length; });
  await page.waitForTimeout(1500);
  assert.equal(await sp(() => self.__sp.calls.length), mark, '待つように言われた2秒の間は問い合わせない');
  assert.equal(await bandVisible(page), true, '短い待ち時間なら帯は残す');
  assert.ok(await until(() => sp((m) => self.__sp.calls.length > m, mark), 3000), '待ち時間が過ぎたら再開する');
  await page.close();
});

test('アクセス用の鍵が切れたら更新して続ける。接続そのものが切れていたら、帯を消して「接続が切れました」にする', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await sp(() => { self.__sp.expired = 'Bearer ACCESS-1'; });
  assert.ok(await until(() => sp(() => self.__sp.calls.some((c) => c.auth === 'Bearer ACCESS-2'))), '新しい鍵で問い合わせ直す');
  const refresh = (await sp(() => self.__sp.tokenCalls))[1];
  assert.deepEqual(refresh, { grant_type: 'refresh_token', refresh_token: 'REFRESH-1', client_id: CLIENT_ID }, 'Client Secret なしで更新');
  assert.equal(await bandVisible(page), true);

  await sp(() => { self.__sp.expired = 'Bearer ACCESS-2'; self.__sp.tokenError = 'invalid_grant'; });
  assert.ok(await until(async () => !(await bandVisible(page))));
  assert.equal((await ext.get()).spotifyStatus.state, 'expired');
  const calls = await playerCalls();
  await page.waitForTimeout(700);
  assert.equal(await playerCalls(), calls, '切れたあとは問い合わせない');
  await page.close();
});

test('画面が低くて検索窓やボタンと重なるときは、帯を隠す', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await page.setViewportSize({ width: 1280, height: 400 });
  assert.ok(await until(async () => !(await bandVisible(page))));
  await page.setViewportSize({ width: 1280, height: 800 });
  assert.ok(await until(() => bandVisible(page)));
  await page.close();
});

test('「止めたまま表示」や「開いたときの動き」オフでは、流さずに曲名を出す', async () => {
  for (const settings of [{ tickerScroll: false }, { animate: false }]) {
    await fresh(track(), settings);
    await connected();
    const page = await openTop();
    await page.waitForSelector(R + '.band .run .t');
    await page.waitForTimeout(300);
    assert.equal(await ticker(page), null, JSON.stringify(settings));
    assert.equal(await page.locator(R + '.band .run .t').count(), 1);
    assert.equal(await page.locator(R + '.band .run .t').textContent(), '夜に駆ける ― YOASOBI');
    await page.close();
  }
  // 設定を「流す」に戻すと、開いているタブでも流れ始める
  await fresh(track(), { tickerScroll: false });
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .run .t');
  await ext.set({ tickerScroll: true });
  assert.ok(await until(() => ticker(page)));
  await page.close();
});

test('OSの「視差効果を減らす」がオンなら、流さずに曲名を出す', async () => {
  const calm = await launch({ reducedMotion: 'reduce' });
  try {
    const keep = ext;
    ext = calm;
    await fresh(track());
    await connected();
    const page = await openTop();
    await page.waitForSelector(R + '.band .run .t');
    assert.equal(await ticker(page), null);
    await page.close();
    ext = keep;
  } finally {
    await calm.close();
  }
});

test('Googleの画面の左に縦長の列があるときは、帯をその右から始める', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await page.evaluate(() => {
    const side = document.createElement('div');
    side.style.cssText = 'position:fixed;left:0;top:0;bottom:0;width:250px;background:#222';
    side.innerHTML = '<a href="/preferences" style="position:absolute;left:12px;bottom:14px;color:#fff">設定</a>';
    document.body.append(side);
  });
  assert.ok(await until(async () => (await page.locator(R + '.band').boundingBox()).x === 250));
  await page.close();
});

// ---- 裏側が休んでも困らないための決まり ----
const stats = () => sp(() => self.RGSpotify.stats());

test('見えている新しいタブは、裏側が休まないよう定期的に合図を送る', async () => {
  await fresh(track());
  await sp(() => { self.RGSpotify.tuning.ping = 150; });
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  const before = (await stats()).pings;
  await page.waitForTimeout(1000);
  const sentPings = (await stats()).pings - before;
  assert.ok(sentPings >= 3, `1秒・150ms間隔なら数回届く（実際 ${sentPings} 回）`);
  await page.close();
  await sp(() => { self.RGSpotify.tuning.ping = 20000; });
});

test('未接続のときは、裏側とのつながりを閉じておく（むだに起こさない）。接続したらつなぎ直す', async () => {
  await fresh(track());
  const page = await openTop();
  assert.ok(await until(async () => (await stats()).ports === 0), '未接続ならつながない');
  await page.waitForTimeout(500);
  assert.equal((await stats()).ports, 0);
  await connected();
  assert.ok(await until(async () => (await stats()).ports === 1), '接続したらつなぐ');
  assert.ok(await until(() => bandVisible(page)));
  await page.close();
});

test('回数制限の待ち時間は、裏側が休んでも忘れないように控えておく。「0秒待て」でも続けざまには問い合わせない', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await sp(() => { self.__sp.status = 429; self.__sp.retryAfter = 0; });
  await until(() => sp(() => self.__sp.calls.some((c) => c.status === 429)));
  const mark = await sp(() => self.__sp.calls.length);
  await page.waitForTimeout(1500);
  const made = (await sp(() => self.__sp.calls.length)) - mark;
  assert.ok(made <= 2, `1.5秒で多くても2回（実際 ${made} 回）`);
  await sp(() => { self.__sp.retryAfter = 60; });
  assert.ok(await until(() => sp(async () => ((await chrome.storage.session.get('spotifyBlockedUntil')).spotifyBlockedUntil || 0) > Date.now() + 50000), 4000));
  await page.close();
});

test('Spotify 側のアプリが消されたなどで更新を断られたら、「接続が切れました」にして問い合わせをやめる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band', { state: 'visible' });
  await sp(() => { self.__sp.expired = 'Bearer ACCESS-1'; self.__sp.tokenError = 'invalid_client'; });
  assert.ok(await until(async () => ((await ext.get()).spotifyStatus || {}).state === 'expired'));
  assert.ok(await until(async () => !(await bandVisible(page))));
  await page.close();
});

test('「接続する」を続けて押しても、接続は1回だけ行う', async () => {
  await fresh(track());
  const page = await connect({ answer: 'slow' });
  await page.click('#spotifyConnect', { force: true }).catch(() => {});
  assert.ok(await until(async () => (await page.textContent('#spotifyState')).startsWith('接続しています')));
  assert.equal(await page.isVisible('#spotifyError'), false);
  assert.equal((await sp(() => self.__sp.tokenCalls)).length, 1);
  assert.equal(await page.isEnabled('#spotifyConnect'), true, '終わったらまた押せる');
  await page.close();
});

test('ページ側のスクリプトが作った偽のクリックでは、操作しない', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await until(async () => !(await page.locator(R + '.band .controls button.like').evaluate((el) => el.hidden)));
  await page.evaluate(() => { for (const b of document.querySelector('#rg-root').shadowRoot.querySelectorAll('.band .controls button')) b.click(); });
  await page.waitForTimeout(500);
  assert.deepEqual(await commands(), []);
  await page.close();
});

// ---- 操作ボタン ----
const commands = () => sp(() => self.__sp.calls.filter((c) => c.method !== 'GET').map((c) => c.method + ' ' + c.path));
const control = (page, name) => page.locator(`${R}.band .controls button[data-action="${name}"]`);
const controlsShown = (page) => page.locator(R + '.band .controls').evaluate((el) => getComputedStyle(el).opacity === '1' && getComputedStyle(el).pointerEvents !== 'none');
const title = (page) => page.locator(R + '.band .run .t').first().textContent();
async function hoverBand(page) {
  await page.mouse.move(400, 780);
  assert.ok(await until(() => controlsShown(page)));
}

test('マウスを乗せると、帯の右側に ⏮ ⏯ ⏭ が細い線のアイコンで出る。離すと消える', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  assert.equal(await controlsShown(page), false, '乗せるまでは出さない');
  await hoverBand(page);
  const labels = await page.locator(R + '.band .controls button').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  assert.deepEqual(labels.slice(0, 3), ['前の曲', '一時停止', '次の曲']);
  const band = await page.locator(R + '.band').boundingBox();
  const next = await control(page, 'next').boundingBox();
  assert.ok(next.x > band.width * 0.7, '帯の右側');
  const paint = await page.locator(R + '.band .controls button:not(.like) svg path').evaluateAll((els) => els.map((e) => [getComputedStyle(e).fill, getComputedStyle(e).stroke, parseFloat(getComputedStyle(e).strokeWidth)]));
  for (const [fill, stroke, width] of paint) { assert.equal(fill, 'none'); assert.equal(stroke, 'rgb(242, 242, 242)'); assert.ok(width <= 1.5); }
  // ジャケットの上には何も重ねない
  const art = await page.locator(R + '.band .art img').boundingBox();
  const controls = await page.locator(R + '.band .controls').boundingBox();
  assert.ok(controls.x > art.x + art.width);
  await page.mouse.move(400, 300);
  assert.ok(await until(async () => !(await controlsShown(page))));
  await page.close();
});

test('⏯：押したらすぐ表示を変え、Spotify に一時停止・再生を伝える。Spotify 側の反映が遅れても表示は戻さない', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await sp(() => { self.__sp.frozen = true; });
  await control(page, 'toggle').click();
  assert.ok(await until(async () => (await control(page, 'toggle').getAttribute('aria-label')) === '再生', 400), 'すぐ変わる');
  assert.equal(await page.locator(R + '.band').evaluate((el) => el.classList.contains('paused')), true);
  assert.ok(await until(async () => (await commands()).length === 1));
  assert.deepEqual(await commands(), ['PUT /me/player/pause']);
  await page.waitForTimeout(1200); // この間の問い合わせは、まだ「再生中」と返ってくる
  assert.equal(await control(page, 'toggle').getAttribute('aria-label'), '再生', '古い状態で上書きしない');
  await sp(() => { self.__sp.frozen = false; self.__sp.player.is_playing = false; });
  await control(page, 'toggle').click();
  assert.ok(await until(async () => (await control(page, 'toggle').getAttribute('aria-label')) === '一時停止', 400));
  assert.ok(await until(async () => (await commands()).length === 2));
  assert.equal((await commands())[1], 'PUT /me/player/play');
  await page.close();
});

test('⏭ ⏮：次の曲・前の曲へ移り、新しい曲名がすぐ出る（次の定期確認を待たない）', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await sp(() => { Object.assign(self.RGSpotify.tuning, { playing: 8000, paused: 8000, idle: 8000 }); });
  await page.waitForTimeout(400);
  await hoverBand(page);
  await control(page, 'next').click();
  assert.ok(await until(async () => (await title(page)) === '次の曲 ― YOASOBI', 3000));
  await control(page, 'prev').click();
  assert.ok(await until(async () => (await title(page)) === '前の曲 ― YOASOBI', 3000));
  assert.deepEqual(await commands(), ['POST /me/player/next', 'POST /me/player/previous']);
  await page.close();
});

test('操作に失敗したら、表示を元に戻して短く知らせる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await sp(() => { self.__sp.commandStatus = 403; });
  await control(page, 'toggle').click();
  const note = page.locator(R + '.band .note');
  assert.ok(await until(() => note.isVisible()));
  assert.equal(await note.textContent(), '操作できませんでした');
  assert.equal(await control(page, 'toggle').getAttribute('aria-label'), '一時停止', '元に戻す');
  assert.equal(await page.locator(R + '.band').evaluate((el) => el.classList.contains('paused')), false);
  assert.ok(await until(async () => !(await note.isVisible()), 6000), '知らせは数秒で消える');
  await page.close();
});

test('Spotify 側でできない操作のボタンは、押せない状態にする', async () => {
  await fresh(track({ actions: { disallows: { skipping_next: true } } }));
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  assert.equal(await control(page, 'next').isDisabled(), true);
  assert.equal(await control(page, 'prev').isDisabled(), false);
  await control(page, 'next').click({ force: true });
  await page.waitForTimeout(400);
  assert.deepEqual(await commands(), []);
  await page.close();
});

test('操作の結果は、開いているほかの新しいタブにもすぐ反映する', async () => {
  await fresh(track());
  await connected();
  const other = await openTop();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await other.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await control(page, 'toggle').click();
  assert.ok(await until(() => other.locator(R + '.band').evaluate((el) => el.classList.contains('paused')), 1500));
  await other.close();
  await page.close();
});

// ---- いいね（お気に入り） ----
const like = (page) => page.locator(R + '.band .controls button.like');
const likeState = (page) => like(page).evaluate((el) => ({
  hidden: el.hidden, label: el.getAttribute('aria-label'), pressed: el.getAttribute('aria-pressed'), icon: el.dataset.state,
  fill: [...el.querySelectorAll('path')].map((p) => getComputedStyle(p).fill),
}));
const containsCalls = () => sp(() => self.__sp.calls.filter((c) => c.path.startsWith('/me/library/contains')).map((c) => c.path));
const AAA = 'spotify%3Atrack%3AAAA111';

test('いいね：まだの曲は「＋」、押すとすぐ「済み」に変わり、Spotify のお気に入りに追加する。もう一度押すと解除する', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  assert.ok(await until(async () => !(await likeState(page)).hidden), 'お気に入りかどうかが分かったら出す');
  assert.deepEqual(await likeState(page), { hidden: false, label: 'お気に入りに追加', pressed: 'false', icon: 'like', fill: ['rgb(255, 255, 255)', 'rgb(255, 255, 255)'] });
  assert.deepEqual(await containsCalls(), ['/me/library/contains?uris=' + AAA], '確認は /me/library/contains で');

  await sp(() => { self.__sp.frozen = true; });
  await like(page).click();
  assert.ok(await until(async () => (await likeState(page)).pressed === 'true', 400), 'すぐ変わる');
  assert.deepEqual(await likeState(page), { hidden: false, label: 'お気に入りから削除', pressed: 'true', icon: 'liked', fill: ['rgb(255, 255, 255)'] });
  assert.equal(await page.locator(R + '.band .note').textContent(), 'お気に入りの曲に追加しました');
  assert.ok(await until(async () => (await commands()).length === 1));
  assert.deepEqual(await commands(), ['PUT /me/library?uris=' + AAA]);
  assert.deepEqual(await sp(() => self.__sp.liked), ['spotify:track:AAA111']);

  await like(page).click();
  assert.ok(await until(async () => (await likeState(page)).pressed === 'false', 400));
  assert.equal(await page.locator(R + '.band .note').textContent(), 'お気に入りの曲から削除しました');
  assert.ok(await until(async () => (await commands()).length === 2));
  assert.equal((await commands())[1], 'DELETE /me/library?uris=' + AAA);
  assert.deepEqual(await sp(() => self.__sp.liked), []);
  assert.equal(await sp(() => self.__sp.calls.some((c) => c.path.startsWith('/me/tracks'))), false, '廃止された /me/tracks は使わない');
  await page.close();
});

test('いいね：もうお気に入りに入っている曲は、最初から「済み」で出す。曲が変わったら確かめ直す', async () => {
  await fresh(track());
  await sp(() => { self.__sp.liked = ['spotify:track:AAA111']; });
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  assert.ok(await until(async () => (await likeState(page)).pressed === 'true'));
  await page.waitForTimeout(1200);
  assert.equal((await containsCalls()).length, 1, '同じ曲の間は、確認を毎回はしない');
  await setPlayer(track({}, { name: '群青', uri: 'spotify:track:CCC333' }));
  assert.ok(await until(async () => (await likeState(page)).pressed === 'false'));
  assert.deepEqual(await containsCalls(), ['/me/library/contains?uris=' + AAA, '/me/library/contains?uris=spotify%3Atrack%3ACCC333']);
  await page.close();
});

test('いいね：失敗したら元に戻して短く知らせる', async () => {
  await fresh(track());
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await until(async () => !(await likeState(page)).hidden);
  await sp(() => { self.__sp.commandStatus = 403; });
  await like(page).click();
  assert.ok(await until(async () => (await page.locator(R + '.band .note').textContent()) === '変更できませんでした'));
  assert.equal((await likeState(page)).pressed, 'false', '元に戻す');
  await page.close();
});

test('いいね：お気に入りかどうかを確かめられないときは、ボタンを出さない（ほかの操作は使える）', async () => {
  await fresh(track());
  await sp(() => { self.__sp.containsStatus = 500; });
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await page.waitForTimeout(600);
  assert.equal((await likeState(page)).hidden, true);
  assert.equal(await control(page, 'toggle').isVisible(), true);
  await page.close();
});

test('いいね：ポッドキャストは「マイエピソード」への追加として知らせる', async () => {
  await fresh(track({}, { type: 'episode', uri: 'spotify:episode:EEE1', name: '第1回', artists: undefined, album: undefined, images: [{ url: 'https://i.scdn.co/image/small', width: 64 }], show: { name: '番組' } }));
  await connected();
  const page = await openTop();
  await page.waitForSelector(R + '.band .unit');
  await hoverBand(page);
  await until(async () => !(await likeState(page)).hidden);
  await like(page).click();
  assert.ok(await until(async () => (await page.locator(R + '.band .note').textContent()) === 'マイエピソードに追加しました'));
  assert.deepEqual(await commands(), ['PUT /me/library?uris=spotify%3Aepisode%3AEEE1']);
  await page.close();
});

test('google.com のページ側のスクリプトは、認証の情報を扱わない', () => {
  for (const file of ['content.js', 'early.js', 'deco.js', 'lib/spotify-core.js']) {
    const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    assert.equal(/access_token|refresh_token|code_verifier|Bearer|indexedDB|spotifyClientId/.test(src), false, file);
  }
});
