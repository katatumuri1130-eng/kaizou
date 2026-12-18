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
  $('showUrl').addEventListener('click', () => {
    const hidden = $('icalUrl').type === 'password';
    $('icalUrl').type = hidden ? 'text' : 'password';
    $('showUrl').textContent = hidden ? '隠す' : '表示';
  });
})();
