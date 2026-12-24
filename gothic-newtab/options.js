// オプション画面。変更はその場で chrome.storage.local に保存する（sync は使わない）。
(async () => {
  const core = globalThis.RGCore;
  const $ = (id) => document.getElementById(id);
  const ERRORS = {
    'bad-url': 'URLの形が正しくありません',
    network: 'カレンダーに接続できませんでした',
    http: 'カレンダーから拒否されました（URLが無効になっていないか確認してください）',
    parse: '予定として読み取れませんでした',
    unknown: '原因不明のエラー',
  };

  const stored = await chrome.storage.local.get(null);
  const settings = { ...core.DEFAULT_SETTINGS, ...stored };
  $('icalUrl').value = settings.icalUrl;
  // 画面（google.com 側）には URL そのものを渡さず、「設定済みかどうか」だけを伝える。
  if (Boolean(settings.icalUrl) !== (stored.icalSet === true)) chrome.storage.local.set({ icalSet: Boolean(settings.icalUrl) });
  $('email').value = settings.email;
  $('folderName').value = settings.folderName;
  $('animate').checked = settings.animate !== false;

  function showStatus(calendar) {
    const c = calendar || {};
    if (c.fetchedAt) {
      const d = new Date(c.fetchedAt);
      $('fetchedAt').textContent = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    } else {
      $('fetchedAt').textContent = 'まだ取得していません';
    }
    $('fetchError').textContent = c.error ? '取得に失敗しています：' + (ERRORS[c.error] || ERRORS.unknown) : 'なし';
  }
  showStatus(stored.calendar);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.calendar) showStatus(changes.calendar.newValue);
  });

  let savedTimer;
  async function save(values) {
    await chrome.storage.local.set(values);
    $('saved').textContent = '保存しました';
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => { $('saved').textContent = ''; }, 1500);
  }
  const refresh = () => chrome.runtime.sendMessage({ type: 'refresh-now' }).catch(() => {});
  let refreshTimer;
  const refreshSoon = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 600); };

  $('icalUrl').addEventListener('input', async (e) => {
    const url = e.target.value.trim();
    const ok = url === '' || core.isIcalUrl(url);
    $('urlHint').hidden = ok;
    if (!ok) return;
    await save(url ? { icalUrl: url, icalSet: true } : { icalUrl: '', icalSet: false, calendar: null });
    if (url) refreshSoon();
  });
  $('email').addEventListener('input', async (e) => {
    await save({ email: e.target.value.trim().toLowerCase() });
    refreshSoon();
  });
  $('folderName').addEventListener('input', (e) => save({ folderName: e.target.value.trim() || core.DEFAULT_SETTINGS.folderName }));
  $('animate').addEventListener('change', (e) => save({ animate: e.target.checked }));
  $('refresh').addEventListener('click', refresh);

  // ---- Spotify ----
  const spotifyCore = globalThis.RGSpotifyCore;
  const SPOTIFY_ERRORS = {
    'client-id': 'Client ID が正しくないようです。Spotify の開発者ページの値を確かめてください。',
    denied: '接続を取りやめました。',
    state: '接続の途中でやり直しが必要になりました。もう一度「接続する」を押してください。',
    network: 'Spotify に接続できませんでした。',
    token: 'Spotify から接続を断られました。戻り先のURLの登録を確かめてください。',
    unknown: '接続できませんでした。',
  };
  const day = (ms) => { const d = new Date(ms); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
  function showSpotify(status) {
    const s = status || { state: 'none' };
    const connected = s.state === 'connected';
    $('spotifyState').textContent = connected
      ? `接続しています（${day(s.since || s.at)} に接続。${day((s.since || s.at) + 180 * 86400000)} ごろに接続し直しが必要）`
      : s.state === 'expired' ? '接続が切れました。もう一度「接続する」を押してください' : '未接続';
    $('spotifyDisconnect').hidden = !connected;
  }
  const showSpotifyError = (code) => {
    $('spotifyError').hidden = !code;
    $('spotifyError').textContent = code ? SPOTIFY_ERRORS[code] || SPOTIFY_ERRORS.unknown : '';
  };
  $('spotifyClientId').value = stored.spotifyClientId || '';
  $('redirectUri').textContent = chrome.identity.getRedirectURL();
  $('tickerSpeed').value = spotifyCore.SPEEDS[stored.tickerSpeed] ? stored.tickerSpeed : 'normal';
  $('tickerScroll').checked = stored.tickerScroll !== false;
  showSpotify(stored.spotifyStatus);
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.spotifyStatus) showSpotify(changes.spotifyStatus.newValue);
  });

  $('spotifyClientId').addEventListener('input', async (e) => {
    const id = e.target.value.trim();
    const ok = id === '' || spotifyCore.isClientId(id);
    $('clientIdHint').hidden = ok;
    if (ok) await save({ spotifyClientId: id });
  });
  $('tickerSpeed').addEventListener('change', (e) => save({ tickerSpeed: e.target.value }));
  $('tickerScroll').addEventListener('change', (e) => save({ tickerScroll: e.target.checked }));

  // ログイン画面はこのページから開き、戻ってきたURLはそのまま裏側へ渡す（ここでは中身を扱わない）。
  let connecting = false; // 続けて押されても、接続は1回だけ行う
  $('spotifyConnect').addEventListener('click', async () => {
    if (connecting) return;
    connecting = true;
    $('spotifyConnect').disabled = true;
    try {
      showSpotifyError('');
      const started = await chrome.runtime.sendMessage({ type: 'spotify-begin' }).catch(() => null);
      if (!started || !started.ok) return showSpotifyError((started && started.error) || 'unknown');
      let redirect = '';
      try { redirect = await chrome.identity.launchWebAuthFlow({ url: started.url, interactive: true }); } catch (_) { /* 閉じた・拒否した */ }
      const result = await chrome.runtime.sendMessage({ type: 'spotify-finish', redirect }).catch(() => null);
      if (!result || !result.ok) showSpotifyError((result && result.error) || 'unknown');
    } finally {
      connecting = false;
      $('spotifyConnect').disabled = false;
    }
  });
  $('spotifyDisconnect').addEventListener('click', async () => {
    showSpotifyError('');
    await chrome.runtime.sendMessage({ type: 'spotify-disconnect' }).catch(() => null);
  });
  $('showUrl').addEventListener('click', () => {
    const hidden = $('icalUrl').type === 'password';
    $('icalUrl').type = hidden ? 'text' : 'password';
    $('showUrl').textContent = hidden ? '隠す' : '表示';
  });
})();
