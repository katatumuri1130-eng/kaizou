// 小窓の「設定を開く」ボタンからの要求で、オプション画面を開く。
chrome.runtime.onMessage.addListener((message) => {
  if (message && message.type === 'open-options') chrome.runtime.openOptionsPage();
});
