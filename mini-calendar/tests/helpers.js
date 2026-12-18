// Chromium に拡張機能を読み込み、google.com と calendar.google.com を模擬する。
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EXT = path.resolve(__dirname, '..');
const TOP = 'https://www.google.com/';
const GOOGLE_HTML = `<!doctype html><html><head><title>Google</title></head>
<body style="margin:0"><div style="height:300px"></div>
<form><input name="q" style="width:400px"></form></body></html>`;

// 実際の埋め込み表示（予定リスト）の骨組みをまねた模擬ページ。
const CAL_HTML = `<!doctype html><html><body><header><button aria-label="Google にフィードバックを送信">!</button></header>
<main><div role="grid"><div role="rowgroup" data-datekey="1"><div role="row">
<div role="gridcell"><h2><div aria-label="2027年 1月 1日 (金曜日)">1</div><div><div>1月, 金</div></div></h2></div>
<div role="presentation" data-eventchip="" data-eventid="x">
<div role="gridcell"><span>終日</span><span aria-hidden="true"></span></div>
<div role="gridcell"><div role="button" tabindex="0" data-eventid="x">元日</div></div>
<div role="gridcell"><div><div style="border-color: rgb(121, 134, 203);"></div></div></div>
</div></div></div></div></main><footer>Google カレンダー</footer></body></html>`;

async function launch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'minical-'));
  const context = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    viewport: { width: 1000, height: 800 },
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  // ?csp=1 を付けると、iframe を自サイトだけに制限するページ（CSP あり）を返す。
  await context.route('https://www.google.com/**', (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: route.request().url().includes('csp=1') ? { 'Content-Security-Policy': "frame-src 'self'" } : {},
      body: GOOGLE_HTML,
    }));
  await context.route('https://calendar.google.com/**', (route) =>
    route.fulfill({ contentType: 'text/html; charset=utf-8', body: CAL_HTML }));
  const sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  return {
    context,
    extId,
    async setStorage(values) {
      await sw.evaluate(async (v) => { await chrome.storage.local.clear(); await chrome.storage.local.set(v); }, values);
    },
    patchStorage: (values) => sw.evaluate((v) => chrome.storage.local.set(v), values),
    getStorage: () => sw.evaluate(() => chrome.storage.local.get(null)),
    async open(url = TOP) {
      const page = await context.newPage();
      await page.goto(url);
      return page;
    },
    async close() {
      await context.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}

// 小窓のホスト要素の位置と状態。無ければ null。
function hostInfo(page) {
  return page.evaluate(() => {
    const el = document.getElementById('mini-calendar-host');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height,
      state: el.dataset.state, opacity: getComputedStyle(el).opacity,
    };
  });
}

async function waitHost(page) {
  await page.waitForFunction(() => document.getElementById('mini-calendar-host'));
  return hostInfo(page);
}

async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const frameWith = (page, prefix) => page.frames().find((f) => f.url().startsWith(prefix));
const calFrame = (page) => frameWith(page, 'https://calendar.google.com/');

// closed Shadow DOM の中は直接つかめないので、小窓の枠からの位置で押す。
const spots = {
  handle: (h) => [h.left + 100, h.top + 18],
  collapse: (h) => [h.right - 52, h.top + 18],
  close: (h) => [h.right - 20, h.top + 18],
  center: (h) => [h.left + h.width / 2, h.top + h.height / 2],
};

module.exports = { launch, hostInfo, waitHost, until, frameWith, calFrame, spots, TOP, EXT };
