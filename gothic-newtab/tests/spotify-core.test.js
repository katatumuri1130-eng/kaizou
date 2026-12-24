// Spotify 連携の、画面に依らない部分のテスト。
const test = require('node:test');
const assert = require('node:assert/strict');
const sp = require('../lib/spotify-core.js');

const player = (over = {}, item = {}) => ({
  is_playing: true,
  device: { name: 'Mac', is_active: true },
  actions: { disallows: {} },
  item: {
    type: 'track', uri: 'spotify:track:AAA111', name: '夜に駆ける', artists: [{ name: 'YOASOBI' }],
    album: { images: [{ url: 'https://i.scdn.co/image/big', width: 640, height: 640 }, { url: 'https://i.scdn.co/image/mid', width: 300, height: 300 }, { url: 'https://i.scdn.co/image/small', width: 64, height: 64 }] },
    ...item,
  },
  ...over,
});

test('権限（スコープ）は、再生状態の読み取り・再生の操作・お気に入りの読み書きの4つだけ', () => {
  assert.deepEqual([...sp.SCOPES].sort(), ['user-library-modify', 'user-library-read', 'user-modify-playback-state', 'user-read-playback-state']);
});

test('認可のURL：PKCE（S256）で、Client Secret は使わない', () => {
  const url = new URL(sp.authUrl({ clientId: 'a'.repeat(32), redirectUri: 'https://xyz.chromiumapp.org/', challenge: 'CHALLENGE', state: 'STATE' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.spotify.com/authorize');
  const q = Object.fromEntries(url.searchParams);
  assert.deepEqual(q, {
    client_id: 'a'.repeat(32), response_type: 'code', redirect_uri: 'https://xyz.chromiumapp.org/',
    code_challenge_method: 'S256', code_challenge: 'CHALLENGE', state: 'STATE', scope: sp.SCOPES.join(' '),
  });
});

test('戻ってきたURLから code を取り出す。state が違う・拒否された場合は受け付けない', () => {
  assert.equal(sp.readRedirect('https://xyz.chromiumapp.org/?code=C1&state=S', 'S'), 'C1');
  assert.throws(() => sp.readRedirect('https://xyz.chromiumapp.org/?code=C1&state=X', 'S'), /state/);
  assert.throws(() => sp.readRedirect('https://xyz.chromiumapp.org/?error=access_denied&state=S', 'S'), /denied/);
  assert.throws(() => sp.readRedirect('', 'S'), /denied/);
});

test('Client ID は32桁の英数字だけ受け付ける', () => {
  assert.equal(sp.isClientId('0123456789abcdef0123456789abcdef'), true);
  assert.equal(sp.isClientId('0123'), false);
  assert.equal(sp.isClientId('0123456789abcdef0123456789abcdef&x=1'), false);
});

test('再生状態から、帯に出す内容を作る', () => {
  assert.deepEqual(sp.viewOf(player()), {
    uri: 'spotify:track:AAA111', title: '夜に駆ける', by: 'YOASOBI', art: 'https://i.scdn.co/image/small', playing: true,
    can: { toggle: true, next: true, prev: true }, liked: null,
  });
  assert.equal(sp.viewOf(player({ is_playing: false })).playing, false);
  assert.equal(sp.viewOf(player({}, { artists: [{ name: 'A' }, { name: 'B' }] })).by, 'A, B');
  assert.equal(sp.tickerText(sp.viewOf(player())), '夜に駆ける ― YOASOBI');
});

test('ポッドキャストは「エピソード名 ― 番組名」', () => {
  const v = sp.viewOf(player({}, { type: 'episode', uri: 'spotify:episode:EEE1', name: '第1回', artists: undefined, album: undefined, images: [{ url: 'https://i.scdn.co/image/ep', width: 64, height: 64 }], show: { name: '番組' } }));
  assert.equal(sp.tickerText(v), '第1回 ― 番組');
  assert.equal(v.art, 'https://i.scdn.co/image/ep');
});

test('再生する曲がない・機器がない・Spotify 以外のURI は、帯を出さない（null）', () => {
  assert.equal(sp.viewOf(null), null);
  assert.equal(sp.viewOf(player({ item: null })), null);
  assert.equal(sp.viewOf(player({ device: null })), null);
  assert.equal(sp.viewOf(player({}, { uri: 'javascript:alert(1)' })), null);
  assert.equal(sp.viewOf(player({}, { uri: 'spotify:local:a:b:c:1' })), null);
});

test('ジャケットは小さすぎない中で一番小さいものを選ぶ。https 以外は使わない', () => {
  const images = [{ url: 'https://i.scdn.co/a', width: 640 }, { url: 'https://i.scdn.co/b', width: 300 }, { url: 'https://i.scdn.co/c', width: 64 }];
  assert.equal(sp.pickArt(images), 'https://i.scdn.co/c');
  assert.equal(sp.pickArt([{ url: 'https://i.scdn.co/a', width: 640 }, { url: 'https://i.scdn.co/tiny', width: 32 }]), 'https://i.scdn.co/a');
  assert.equal(sp.pickArt([{ url: 'http://example.com/a', width: 64 }]), '');
  assert.equal(sp.pickArt([]), '');
});

test('Spotify 側で禁止されている操作は、できない印を付ける', () => {
  const v = sp.viewOf(player({ actions: { disallows: { skipping_next: true, skipping_prev: true } } }));
  assert.deepEqual(v.can, { toggle: true, next: false, prev: false });
  assert.equal(sp.viewOf(player({ actions: { disallows: { pausing: true } } })).can.toggle, false);
  assert.equal(sp.viewOf(player({ is_playing: false, actions: { disallows: { resuming: true } } })).can.toggle, false);
});

test('回数制限（429）：指示された秒数だけ待つ。指示がなければ1秒、割り当て超過で指示がなければ1分', () => {
  assert.equal(sp.retryAfterMs('7', false), 7000);
  assert.equal(sp.retryAfterMs('0', false), 1000, '「0秒」でも、続けざまには問い合わせない');
  assert.equal(sp.retryAfterMs(null, false), 1000);
  assert.equal(sp.retryAfterMs('abc', false), 1000);
  assert.equal(sp.retryAfterMs(null, true), 60000);
  assert.equal(sp.retryAfterMs('3600', true), 3600000);
});

test('流れる速さは、曲名の長さに関係なく同じ（1周の時間は幅に比例）', () => {
  assert.equal(sp.loopMs(450, 'normal'), 10000);
  assert.equal(sp.loopMs(900, 'normal'), 20000);
  assert.ok(sp.loopMs(450, 'slow') > sp.loopMs(450, 'normal'));
  assert.ok(sp.loopMs(450, 'fast') < sp.loopMs(450, 'normal'));
  assert.equal(sp.loopMs(450, 'へん'), 10000, '知らない値は「ふつう」');
});

test('操作は、決めた4つだけを Spotify の決まった宛先に送る', () => {
  assert.deepEqual(sp.commandRequest('pause'), { method: 'PUT', path: '/me/player/pause' });
  assert.deepEqual(sp.commandRequest('play'), { method: 'PUT', path: '/me/player/play' });
  assert.deepEqual(sp.commandRequest('next'), { method: 'POST', path: '/me/player/next' });
  assert.deepEqual(sp.commandRequest('prev'), { method: 'POST', path: '/me/player/previous' });
  assert.equal(sp.commandRequest('volume'), null);
  assert.equal(sp.commandRequest('constructor'), null);
});

test('お気に入り：追加・解除・確認は /me/library を使う（廃止された /me/tracks は使わない）', () => {
  const uri = 'spotify:track:AAA111';
  assert.deepEqual(sp.libraryRequest('add', uri), { method: 'PUT', path: '/me/library?uris=spotify%3Atrack%3AAAA111' });
  assert.deepEqual(sp.libraryRequest('remove', uri), { method: 'DELETE', path: '/me/library?uris=spotify%3Atrack%3AAAA111' });
  assert.deepEqual(sp.libraryRequest('check', uri), { method: 'GET', path: '/me/library/contains?uris=spotify%3Atrack%3AAAA111' });
  assert.equal(sp.libraryRequest('add', 'spotify:track:AAA111,spotify:track:B'), null, '1曲ずつ。決まった形のURIだけ');
  assert.equal(sp.libraryRequest('add', 'https://example.com/'), null);
  assert.equal(sp.libraryRequest('delete-all', uri), null);
});

test('お気に入りの知らせ：曲は「お気に入りの曲」、ポッドキャストは「マイエピソード」', () => {
  assert.equal(sp.likedMessage('spotify:track:A1', true), 'お気に入りの曲に追加しました');
  assert.equal(sp.likedMessage('spotify:track:A1', false), 'お気に入りの曲から削除しました');
  assert.equal(sp.likedMessage('spotify:episode:E1', true), 'マイエピソードに追加しました');
  assert.equal(sp.likedMessage('spotify:episode:E1', false), 'マイエピソードから削除しました');
});
