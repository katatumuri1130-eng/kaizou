// オプション画面。変更したらその場で chrome.storage.local に保存する。
(async () => {
  const core = MiniCalCore;
  const $ = (id) => document.getElementById(id);
  const stored = await chrome.storage.local.get({
    calendarId: core.DEFAULTS.calendarId,
    enabled: core.DEFAULTS.enabled,
    opacity: core.DEFAULTS.opacity,
  });

  const showOpacity = () => { $('opacityValue').textContent = $('opacity').value + '%'; };
  $('calendarId').value = stored.calendarId;
  $('enabled').checked = stored.enabled !== false;
  $('opacity').value = Math.round(core.clampOpacity(stored.opacity) * 100);
  showOpacity();

  let timer;
  async function save(values) {
    await chrome.storage.local.set(values);
    $('status').textContent = '保存しました';
    clearTimeout(timer);
    timer = setTimeout(() => { $('status').textContent = ''; }, 1500);
  }

  $('calendarId').addEventListener('input', (e) => save({ calendarId: e.target.value.trim() }));
  $('enabled').addEventListener('change', (e) => save({ enabled: e.target.checked }));
  $('opacity').addEventListener('input', (e) => {
    showOpacity();
    save({ opacity: core.clampOpacity(Number(e.target.value) / 100) });
  });
})();
