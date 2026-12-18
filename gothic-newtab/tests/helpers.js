// Chromium に拡張機能を読み込み、google.com を模擬ページに差し替える。
const { chromium } = require('playwright');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const EXT = path.resolve(__dirname, '..');
const TOP = 'https://www.google.com/';
const FIXTURE = fs.readFileSync(path.join(__dirname, 'google-fixture.html'), 'utf8');

async function launch({ reducedMotion = 'no-preference' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rg-newtab-'));
  const context = await chromium.launchPersistentContext(dir, {
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    locale: 'ja-JP',
    timezoneId: 'Asia/Tokyo',
    reducedMotion,
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
  });
  await context.route('https://www.google.com/**', (route) => {
    const url = new URL(route.request().url());
    // ?nobox=1 … Google が検索窓の作りを変えて、指定（セレクタ）が効かなくなった状況をまねる。
    if (url.pathname === '/' || url.pathname === '/webhp') {
      const body = url.searchParams.has('nobox') ? FIXTURE.replaceAll('RNNXgb', 'Renamed') : FIXTURE;
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
    }
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<title>results</title><body>RESULTS ${url.search}</body>` });
  });
  for (const host of ['example.com', 'meet.google.com']) {
    await context.route(`https://${host}/**`, (route) =>
      route.fulfill({ contentType: 'text/html; charset=utf-8', body: `<title>${route.request().url()}</title>` }));
  }
  let sw = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'));
  const extId = new URL(sw.url()).host;
  const worker = () => context.serviceWorkers().find((w) => w.url().includes(extId)) || sw;
  return {
    context,
    extId,
    evalSW: (fn, arg) => worker().evaluate(fn, arg),
    async reset(values = {}) {
      await worker().evaluate(async (v) => { await chrome.storage.local.clear(); await chrome.storage.local.set(v); }, values);
    },
    set: (values) => worker().evaluate((v) => chrome.storage.local.set(v), values),
    get: () => worker().evaluate(() => chrome.storage.local.get(null)),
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

async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v || Date.now() > end) return v;
    await new Promise((r) => setTimeout(r, 50));
  }
}

const MIN = 60000;
// 今から minutes 分後に始まる予定（長さ30分）。
const eventIn = (title, minutes, extra = {}) => ({ title, start: Date.now() + minutes * MIN, end: Date.now() + (minutes + 30) * MIN, meet: '', ...extra });
const calendarWith = (...events) => ({ events, fetchedAt: Date.now(), checkedAt: Date.now(), error: '' });
const ICAL_URL = 'https://calendar.google.com/calendar/ical/me%40example.com/private-0123456789abcdef/basic.ics';

module.exports = { launch, until, eventIn, calendarWith, ICAL_URL, TOP, EXT, MIN };
