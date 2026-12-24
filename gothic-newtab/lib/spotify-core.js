// Spotify 連携のうち、画面にも通信にも依らない部分（テストしやすいように分けてある）。
(function (root) {
  'use strict';

  // 使う権限はこの4つだけ：再生状態の読み取り、再生の操作、お気に入りの読み取り・書き込み。
  const SCOPES = ['user-read-playback-state', 'user-modify-playback-state', 'user-library-read', 'user-library-modify'];
  const AUTH = 'https://accounts.spotify.com/authorize';
  const TOKEN = 'https://accounts.spotify.com/api/token';
  const API = 'https://api.spotify.com/v1';

  // 流れる速さ（1秒に進むピクセル数）
  const SPEEDS = { slow: 30, normal: 45, fast: 70 };

  const isClientId = (s) => /^[0-9a-zA-Z]{32}$/.test(String(s || ''));

  /** Authorization Code with PKCE の認可URL。Client Secret は使わない。 */
  function authUrl({ clientId, redirectUri, challenge, state }) {
    const q = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
      code_challenge_method: 'S256', code_challenge: challenge, state, scope: SCOPES.join(' '),
    });
    return AUTH + '?' + q.toString();
  }

  /** ログイン画面から戻ってきたURLから code を取り出す。 */
  function readRedirect(redirectUrl, expectedState) {
    let q;
    try { q = new URL(redirectUrl).searchParams; } catch (_) { throw new Error('denied'); }
    if (q.get('state') !== expectedState) throw new Error('state');
    const code = q.get('code');
    if (!code) throw new Error('denied');
    return code;
  }

  /** 小さすぎない（表示の2倍の解像度に足りる）中で一番小さいジャケット。 */
  function pickArt(images, min = 56) {
    const usable = (images || []).filter((i) => i && /^https:\/\//.test(i.url || ''));
    if (!usable.length) return '';
    const big = usable.filter((i) => (i.width || 0) >= min).sort((a, b) => a.width - b.width);
    return (big[0] || usable.slice().sort((a, b) => (b.width || 0) - (a.width || 0))[0]).url;
  }

  /** 再生状態（GET /me/player の応答）から、帯に出す内容を作る。出すものがなければ null。 */
  function viewOf(player) {
    const item = player && player.item;
    if (!item || !player.device) return null;
    if (!/^spotify:(track|episode):[A-Za-z0-9]+$/.test(item.uri || '')) return null;
    const episode = item.type === 'episode';
    const by = episode ? (item.show && item.show.name) || '' : (item.artists || []).map((a) => a && a.name).filter(Boolean).join(', ');
    const images = episode ? item.images || (item.show && item.show.images) : item.album && item.album.images;
    const playing = player.is_playing === true;
    const no = (player.actions && player.actions.disallows) || {};
    return {
      uri: item.uri, title: String(item.name || ''), by, art: pickArt(images), playing,
      can: { toggle: !(playing ? no.pausing : no.resuming), next: !no.skipping_next, prev: !no.skipping_prev },
      liked: null, // お気に入りに入っているか。分かるまでは null
    };
  }

  const tickerText = (view) => (view.by ? `${view.title} ― ${view.by}` : view.title);

  /** 429 のとき、次に問い合わせてよくなるまでの時間（ミリ秒）。 */
  function retryAfterMs(header, quota) {
    const seconds = header === null || header === undefined || header === '' ? NaN : Number(header);
    if (Number.isFinite(seconds) && seconds >= 0) return Math.max(seconds * 1000, 1000); // 「0秒」でも続けざまには問い合わせない
    return quota ? 60000 : 1000;
  }

  /** 幅 width(px) ぶん流れるのにかける時間（ミリ秒）。 */
  const loopMs = (width, speed) => Math.round((width / (SPEEDS[speed] || SPEEDS.normal)) * 1000);

  // 送ってよい操作はこの4つだけ。
  const COMMANDS = new Map([
    ['pause', { method: 'PUT', path: '/me/player/pause' }],
    ['play', { method: 'PUT', path: '/me/player/play' }],
    ['next', { method: 'POST', path: '/me/player/next' }],
    ['prev', { method: 'POST', path: '/me/player/previous' }],
  ]);
  const commandRequest = (action) => (COMMANDS.has(action) ? { ...COMMANDS.get(action) } : null);

  // お気に入り（いいね）：追加・解除・確認。2026年2月に廃止された /me/tracks ではなく /me/library を使う。
  const ITEM_URI = /^spotify:(track|episode):[A-Za-z0-9]+$/;
  function libraryRequest(kind, uri) {
    if (!ITEM_URI.test(uri || '')) return null;
    const q = '?uris=' + encodeURIComponent(uri);
    if (kind === 'add') return { method: 'PUT', path: '/me/library' + q };
    if (kind === 'remove') return { method: 'DELETE', path: '/me/library' + q };
    if (kind === 'check') return { method: 'GET', path: '/me/library/contains' + q };
    return null;
  }
  // 押したときに出す知らせ（Spotify の決まり：追加・解除をことばでも伝える）
  function likedMessage(uri, liked) {
    const shelf = String(uri).startsWith('spotify:episode:') ? 'マイエピソード' : 'お気に入りの曲';
    return liked ? `${shelf}に追加しました` : `${shelf}から削除しました`;
  }

  const api = { libraryRequest, likedMessage, commandRequest, SCOPES, AUTH, TOKEN, API, SPEEDS, isClientId, authUrl, readRedirect, pickArt, viewOf, tickerText, retryAfterMs, loopMs };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RGSpotifyCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
