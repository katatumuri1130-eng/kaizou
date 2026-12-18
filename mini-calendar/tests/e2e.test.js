const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, hostInfo, waitHost, until, calFrame, spots } = require('./helpers.js');

const ID = 'a@example.com';
const EMBED = 'https://calendar.google.com/calendar/embed?src=a%40example.com&mode=AGENDA&ctz=Asia%2FTokyo&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0';

let ext;
test.before(async () => { ext = await launch(); });
test.after(async () => { await ext.close(); });

test('右下に 320×400 の小窓が出て、予定リストの埋め込みを読み込む', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  const h = await waitHost(page);
  assert.equal(h.width, 320);
  assert.equal(h.height, 400);
  assert.equal(h.right, 1000 - 24);
  assert.equal(h.bottom, 800 - 24);
  assert.equal(h.state, 'open');
  assert.equal(h.opacity, '0.9');
  const frame = await until(() => calFrame(page));
  assert.equal(frame.url(), EMBED);
  await page.close();
});

test('ページの配置を変えず、検索窓に入力できる', async () => {
  const measure = (page) => page.evaluate(() => {
    const r = document.querySelector('input[name=q]').getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, sh: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth };
  });
  await ext.setStorage({ calendarId: ID, enabled: false });
  const off = await ext.open();
  const before = await measure(off);
  await off.close();

  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  await until(() => calFrame(page));
  assert.deepEqual(await measure(page), before);
  await page.click('input[name=q]');
  await page.keyboard.type('hello');
  assert.equal(await page.inputValue('input[name=q]'), 'hello');
  await page.close();
});

test('つまみをドラッグすると動き、次に開いたときも同じ位置', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  const h = await waitHost(page);
  const [x, y] = spots.handle(h);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 200, y - 100, { steps: 5 });
  await page.mouse.up();
  const moved = await hostInfo(page);
  assert.equal(moved.left, h.left - 200);
  assert.equal(moved.top, h.top - 100);
  await page.close();

  const next = await ext.open();
  const again = await waitHost(next);
  assert.equal(again.left, h.left - 200);
  assert.equal(again.top, h.top - 100);
  await next.close();
});

test('たたむと丸アイコンになり、次回もたたんだまま。押すと広がって読み込む', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  const h = await waitHost(page);
  await page.mouse.click(...spots.collapse(h));
  const c = await hostInfo(page);
  assert.equal(c.state, 'collapsed');
  assert.equal(c.width, 48);
  assert.equal(c.height, 48);
  assert.equal(c.right, h.right);
  assert.equal(c.bottom, h.bottom);
  await page.close();

  const next = await ext.open();
  const n = await waitHost(next);
  assert.equal(n.state, 'collapsed');
  await next.waitForTimeout(300);
  assert.equal(calFrame(next), undefined, 'たたんだ状態では読み込まない');
  await next.mouse.click(...spots.center(n));
  const o = await hostInfo(next);
  assert.equal(o.state, 'open');
  assert.equal(o.width, 320);
  assert.ok(await until(() => calFrame(next)));
  assert.equal((await ext.getStorage()).collapsed, false);
  await next.close();
});

test('アイコンを少し（4px未満）動かしただけならクリックとして広がる', async () => {
  await ext.setStorage({ calendarId: ID, collapsed: true });
  const page = await ext.open();
  const h = await waitHost(page);
  const [x, y] = spots.center(h);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 2, y + 1);
  await page.mouse.up();
  assert.equal((await hostInfo(page)).state, 'open');
  await page.close();
});

test('アイコンをドラッグしたときは動くだけで広がらない', async () => {
  await ext.setStorage({ calendarId: ID, collapsed: true });
  const page = await ext.open();
  const h = await waitHost(page);
  const [x, y] = spots.center(h);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 300, y - 300, { steps: 5 });
  await page.mouse.up();
  const m = await hostInfo(page);
  assert.equal(m.state, 'collapsed');
  assert.equal(m.left, h.left - 300);
  assert.equal(m.top, h.top - 300);
  await page.close();
});

test('閉じるとそのタブだけ消え、次のタブではまた出る', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  const h = await waitHost(page);
  await page.mouse.click(...spots.close(h));
  assert.equal(await hostInfo(page), null);
  const stored = await ext.getStorage();
  assert.deepEqual(Object.keys(stored).sort(), ['calendarId']);
  await page.close();

  const next = await ext.open();
  assert.equal((await waitHost(next)).state, 'open');
  await next.close();
});

test('保存位置が画面の外でも、小窓全体が画面内に収まる', async () => {
  await ext.setStorage({ calendarId: ID, pos: { right: 5000, bottom: 5000 } });
  const page = await ext.open();
  const h = await waitHost(page);
  assert.equal(h.left, 0);
  assert.equal(h.top, 0);
  await page.setViewportSize({ width: 600, height: 500 });
  const r = await until(async () => { const i = await hostInfo(page); return i.right <= 600 && i.bottom <= 500 ? i : null; });
  assert.ok(r, '画面を小さくしても収まる');
  await page.close();
});

test('カレンダー未設定なら読み込まない', async () => {
  await ext.setStorage({});
  const page = await ext.open();
  assert.equal((await waitHost(page)).state, 'open');
  await page.waitForTimeout(300);
  assert.equal(calFrame(page), undefined);
  await page.close();
});

test('検索結果ページには出さない', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open('https://www.google.com/search?q=a');
  await page.waitForTimeout(300);
  assert.equal(await hostInfo(page), null);
  await page.close();
});

test('表示オフなら出さない', async () => {
  await ext.setStorage({ calendarId: ID, enabled: false });
  const page = await ext.open();
  await page.waitForTimeout(300);
  assert.equal(await hostInfo(page), null);
  await page.close();
});
