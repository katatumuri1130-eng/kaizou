const test = require('node:test');
const assert = require('node:assert/strict');
const { launch, hostInfo, waitHost, until, calFrame, frameWith, spots } = require('./helpers.js');

const ID = 'a@example.com';
const EMBED = 'https://calendar.google.com/calendar/embed?src=a%40example.com&mode=AGENDA&ctz=Asia%2FTokyo&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0#minical';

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

test('オプション画面: 変更はその場で保存され、開き直すと復元される', async () => {
  await ext.setStorage({});
  const page = await ext.open(`chrome-extension://${ext.extId}/options.html`);
  assert.equal(await page.inputValue('#calendarId'), '');
  assert.equal(await page.isChecked('#enabled'), true);
  assert.equal(await page.inputValue('#opacity'), '90');
  await page.fill('#calendarId', ' b@example.com ');
  await page.uncheck('#enabled');
  await page.fill('#opacity', '50');
  assert.deepEqual(await until(async () => {
    const s = await ext.getStorage();
    return s.opacity === 0.5 && s.calendarId === 'b@example.com' && s.enabled === false ? s : null;
  }), { calendarId: 'b@example.com', enabled: false, opacity: 0.5 });
  await page.reload();
  assert.equal(await page.inputValue('#calendarId'), 'b@example.com');
  assert.equal(await page.isChecked('#enabled'), false);
  assert.equal(await page.inputValue('#opacity'), '50');
  assert.equal(await page.textContent('#opacityValue'), '50%');
  await page.close();
});

test('設定の変更は開いているタブにすぐ反映される', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  await until(() => calFrame(page));
  await ext.patchStorage({ opacity: 0.5 });
  assert.ok(await until(async () => (await hostInfo(page)).opacity === '0.5'));
  await ext.patchStorage({ calendarId: 'c@example.com' });
  assert.ok(await until(() => calFrame(page)?.url().includes('src=c%40example.com')));
  await ext.patchStorage({ enabled: false });
  assert.ok(await until(async () => (await hostInfo(page)) === null));
  await ext.patchStorage({ enabled: true });
  assert.ok(await until(() => hostInfo(page)));
  await page.close();
});

test('中継ページは渡されたIDの予定リストを埋め込む', async () => {
  const page = await ext.open(`chrome-extension://${ext.extId}/frame.html?id=a%40example.com`);
  const frame = await until(() => calFrame(page));
  assert.equal(frame?.url(), EMBED);
  await page.close();
});

// 注: 現在の Chrome では、拡張機能が差し込んだ iframe にページ側の制限（CSP）は掛からない。
// そのため「小窓の iframe が拒否された」状況は、拒否イベントを小窓に直接送って再現する。
test('小窓の iframe が拒否されたら、中継ページ経由に切り替わる', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  await until(() => calFrame(page));
  await page.evaluate(() => {
    document.getElementById('mini-calendar-host').dispatchEvent(new SecurityPolicyViolationEvent(
      'securitypolicyviolation', { blockedURI: 'https://calendar.google.com', bubbles: true, composed: true }));
  });
  const relay = await until(() => frameWith(page, `chrome-extension://${ext.extId}/frame.html`));
  assert.equal(relay?.url(), `chrome-extension://${ext.extId}/frame.html?id=a%40example.com`);
  const inner = await until(() => calFrame(page));
  assert.equal(inner?.url(), EMBED);
  assert.equal(inner.parentFrame(), relay);
  await page.close();
});

test('制限のあるページでも直接埋め込め、ページ自身の拒否では切り替わらない', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open('https://www.google.com/?csp=1');
  await waitHost(page);
  await until(() => calFrame(page));
  const blocked = page.evaluate(() => new Promise((resolve) => {
    document.addEventListener('securitypolicyviolation', () => resolve(true), { once: true });
    const f = document.createElement('iframe');
    f.src = 'https://calendar.google.com/page-own';
    document.body.append(f);
  }));
  assert.equal(await blocked, true, 'ページ自身の iframe は拒否される');
  await page.waitForTimeout(300);
  assert.equal(frameWith(page, 'chrome-extension://'), undefined);
  assert.equal(calFrame(page)?.url(), EMBED);
  await page.close();
});

test('未設定の小窓の「設定を開く」でオプション画面が開く', async () => {
  await ext.setStorage({});
  const page = await ext.open();
  const h = await waitHost(page);
  const opened = ext.context.waitForEvent('page', { timeout: 5000 });
  // 案内文を押してから Tab で「設定を開く」ボタンに移り、Enter で押す。
  await page.mouse.click(h.left + h.width / 2, h.top + 60);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const options = await opened;
  await options.waitForURL(`chrome-extension://${ext.extId}/options.html`);
  await options.close();
  await page.close();
});

test('画面が小窓より小さくても、つまみとボタンが画面内に残る', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  await page.setViewportSize({ width: 300, height: 250 });
  const h = await until(async () => { const i = await hostInfo(page); return i.width <= 300 ? i : null; });
  assert.ok(h, '幅が画面に収まる');
  assert.ok(h.left >= 0 && h.top >= 0 && h.right <= 300 && h.bottom <= 250, JSON.stringify(h));
  await page.mouse.click(...spots.collapse(h));
  assert.equal((await hostInfo(page)).state, 'collapsed');
  await page.close();
});

test('再読み込みなしで検索結果に移ったら消え、トップに戻ると出る', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  await page.evaluate(() => history.pushState({}, '', '/search?q=a'));
  assert.ok(await until(async () => (await hostInfo(page)) === null), '検索結果では消える');
  await page.evaluate(() => history.back());
  assert.ok(await until(() => hostInfo(page)), 'トップに戻ると出る');
  await page.close();
});

test('拡張機能を更新した後も、開いていたタブの小窓は操作できる', async () => {
  const other = await launch();
  try {
    await other.setStorage({ calendarId: ID });
    const page = await other.open();
    const h = await waitHost(page);
    const sw = other.context.serviceWorkers()[0];
    await sw.evaluate(() => chrome.runtime.reload()).catch(() => {});
    await page.waitForTimeout(1000);
    await page.mouse.click(...spots.collapse(h));
    assert.equal((await hostInfo(page)).state, 'collapsed');
    await page.mouse.click(...spots.center(await hostInfo(page)));
    assert.equal((await hostInfo(page)).state, 'open');
  } finally {
    await other.close();
  }
});

test('小窓の中の予定リストは、カード風に整えて表示する', async () => {
  await ext.setStorage({ calendarId: ID });
  const page = await ext.open();
  await waitHost(page);
  const frame = await until(() => calFrame(page));
  await frame.waitForSelector('[data-eventchip]');
  const look = await until(() => frame.evaluate(() => {
    const chip = getComputedStyle(document.querySelector('[data-eventchip]'));
    return document.documentElement.classList.contains('minical') && chip.borderTopLeftRadius === '10px'
      ? { footer: getComputedStyle(document.querySelector('footer')).display } : null;
  }));
  assert.deepEqual(look, { footer: 'none' });
  await page.close();
});

test('小窓以外で開いた埋め込みカレンダーの見た目は変えない', async () => {
  const page = await ext.open(EMBED.replace('#minical', ''));
  await page.waitForSelector('[data-eventchip]');
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('minical')), false);
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-eventchip]')).borderTopLeftRadius), '0px');
  await page.close();
});
