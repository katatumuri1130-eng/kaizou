// 手で動かす確認（ふだんのテストには含めない。約2分かかる）：
//   node gothic-newtab/tests/worker-lifetime.check.js
// Chrome は、30秒何も届かないと拡張機能の裏側（service worker）を休ませる。休むと帯が一瞬消えるので、
// 見えている新しいタブが合図を送って起こしたままにしている。ふだんのテストは検査用の接続が裏側を
// 起こし続けるため、これを確かめられない。ここでは検査用の接続なしで Chromium を動かし、
// 裏側が何回起動したかを数える。「起動 1 回」なら合格。
const { chromium } = require('playwright');
const { spawn, execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const SRC = path.join(__dirname, '..');
const seconds = Number(process.argv[2] || 100);
(async () => {
  const ext = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-life-ext-'));
  execSync(`cp -r ${SRC}/. ${ext}/ && rm -rf ${ext}/tests`);
  fs.appendFileSync(path.join(ext, 'background.js'), "\nchrome.storage.local.get('swStarts').then((v) => chrome.storage.local.set({ swStarts: [...(v.swStarts || []), Date.now()] }));\n");
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-life-prof-'));
  const args = [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`];
  const until = async (fn, ms = 8000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 100)); } };

  // A：接続だけ済ませる（作り物の応答）
  let ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', args });
  let sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const id = new URL(sw.url()).host;
  await sw.evaluate(() => { self.fetch = async () => new Response(JSON.stringify({ access_token: 'A', expires_in: 3600, refresh_token: 'R' })); });
  const o = await ctx.newPage();
  await o.goto(`chrome-extension://${id}/options.html`);
  await o.fill('#spotifyClientId', '0123456789abcdef0123456789abcdef');
  await until(() => sw.evaluate(async () => (await chrome.storage.local.get('spotifyClientId')).spotifyClientId));
  await o.evaluate(() => { chrome.identity.launchWebAuthFlow = async ({ url }) => { const q = new URL(url).searchParams; return `${q.get('redirect_uri')}?code=C&state=${q.get('state')}`; }; });
  await o.click('#spotifyConnect');
  console.log('connected:', await until(() => sw.evaluate(async () => ((await chrome.storage.local.get('spotifyStatus')).spotifyStatus || {}).state === 'connected')));
  await ctx.close();

  // B：検査用の接続なしで google.com を開いたままにする
  const t0 = Date.now();
  const chrome = spawn(chromium.executablePath(), ['--headless=new', '--no-sandbox', `--user-data-dir=${profile}`, ...args, '--window-size=1280,800', 'https://www.google.com/?hl=ja'], { stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, seconds * 1000));
  chrome.kill('SIGTERM');
  await new Promise((r) => setTimeout(r, 2500));
  const t1 = Date.now() - 2500;

  // C：記録を読む
  ctx = await chromium.launchPersistentContext(profile, { channel: 'chromium', args });
  sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'));
  const starts = (await sw.evaluate(async () => (await chrome.storage.local.get('swStarts')).swStarts)) || [];
  const during = starts.filter((t) => t >= t0 && t <= t1).map((t) => Math.round((t - t0) / 1000));
  console.log(`${seconds}秒の間に裏側が起動した時刻（秒）:`, JSON.stringify(during), `→ 起動 ${during.length} 回`);
  process.exitCode = during.length === 1 ? 0 : 1;
  await ctx.close();
  fs.rmSync(ext, { recursive: true, force: true }); fs.rmSync(profile, { recursive: true, force: true });
})();
