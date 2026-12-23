// 画面の結合テスト。実行: TZ=Asia/Tokyo node --test "gothic-newtab/tests/*.test.*"
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../lib/core.js');
const { launch, until, eventIn, calendarWith, ICAL_URL, MIN } = require('./helpers.js');

let ext;
test.before(async () => { ext = await launch(); });
test.after(async () => { await ext.close(); });

const R = '#rg-root '; // 拡張機能が足す部品（Shadow DOM の中）
const text = (page, sel) => page.locator(sel).first().textContent();
const box = async (page, sel) => page.locator(sel).first().boundingBox();
const visible = (page, sel) => page.locator(sel).first().isVisible();
const cssOf = (page, sel, prop) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el)[p], prop);

async function openTop(values = {}) {
  await ext.reset({ animate: false, ...values });
  const page = await ext.open();
  await page.waitForSelector(R + '.clock');
  return page;
}

// ---- 【4】既存部品 ----

test('Googleの不要な部品を消し、アプリとアカウントは白黒で少し透かして残す', async () => {
  const page = await openTop();
  for (const sel of ['#topleft a', '#gb a[aria-label^="Gmail"]', '#gb a[aria-label^="画像"]', '.FPdoLc', '#SIvCob', '[role=contentinfo]', 'svg[aria-label="Google"]']) {
    assert.equal(await visible(page, sel), false, sel + ' は消す');
  }
  for (const sel of ['#gb a[aria-label="Google アプリ"]', '#gb a[aria-label^="Google アカウント"]']) {
    assert.equal(await visible(page, sel), true, sel + ' は残す');
    assert.equal(await cssOf(page, sel, 'filter'), 'grayscale(1)');
    assert.equal(await cssOf(page, sel, 'opacity'), '0.7');
  }
  await page.close();
});

test('検索結果ページには何もしない', async () => {
  await ext.reset({});
  const page = await ext.open('https://www.google.com/search?q=a');
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#rg-root').count(), 0);
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('rg-on')), false);
  await page.close();
});

// ---- 【5】時計と日付 ----

test('時計は24時間表記、日付は「M月D日 ○曜日」。フォントは同梱のものを使う', async () => {
  const page = await openTop();
  const before = new Date();
  const shown = await text(page, R + '.clock');
  const ok = [before, new Date()].map((d) => core.formatTime(d));
  assert.ok(ok.includes(shown), `${shown} は ${ok.join(' か ')} のはず`);
  assert.equal(await text(page, R + '.date'), core.formatDate(new Date()));
  assert.match(await cssOf(page, R + '.clock', 'fontFamily'), /RG Cinzel/);
  assert.match(await cssOf(page, R + '.date', 'fontFamily'), /RG Mincho/);
  assert.equal(await cssOf(page, R + '.clock', 'color'), 'rgb(242, 242, 242)');
  assert.equal(await cssOf(page, R + '.date', 'color'), 'rgb(179, 179, 179)');
  assert.ok(await until(() => page.evaluate(() => document.fonts.check('40px "RG Cinzel"') && document.fonts.check('16px "RG Mincho"', '月曜日'))), '同梱フォントが読み込まれる');
  await page.close();
});

test('上から 時計・日付・カウントダウン・検索窓・ボタン の順に、中央ぞろえで並ぶ', async () => {
  await ext.evalSW(async () => {
    const [bar] = (await chrome.bookmarks.getTree())[0].children;
    const folder = await chrome.bookmarks.create({ parentId: bar.id, title: '新しいタブ' });
    await chrome.bookmarks.create({ parentId: folder.id, title: 'Example', url: 'https://example.com/a' });
  });
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 26.5)) });
  await page.waitForSelector(R + '.buttons a');
  const [clock, date, cd, search, buttons] = await Promise.all(['.clock', '.date', '.countdown'].map((s) => box(page, R + s)).concat([box(page, '.RNNXgb'), box(page, R + '.buttons')]));
  assert.ok(clock.y + clock.height <= date.y + 1, '時計の下に日付');
  assert.ok(date.y + date.height <= cd.y + 1, '日付の下にカウントダウン');
  assert.ok(cd.y + cd.height < search.y, 'カウントダウンの下に検索窓');
  assert.ok(search.y + search.height < buttons.y, '検索窓の下にボタン');
  const mid = (b) => b.x + b.width / 2;
  for (const b of [clock, date, cd, buttons]) assert.ok(Math.abs(mid(b) - mid(search)) < 2, '中央ぞろえ');
  await ext.evalSW(async () => { for (const n of await chrome.bookmarks.search({ title: '新しいタブ' })) await chrome.bookmarks.removeTree(n.id); });
  await page.close();
});

// ---- 【6】カウントダウン ----

test('次の予定までの残り時間と予定名を出す（「次の予定まで」はグレー、残りは白）', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 26.5), eventIn('あとの予定', 120)) });
  assert.equal(await text(page, R + '.countdown .lead'), '次の予定まで');
  assert.equal(await text(page, R + '.countdown .main'), '27分　週次定例');
  assert.equal(await cssOf(page, R + '.countdown .lead', 'color'), 'rgb(179, 179, 179)');
  assert.equal(await cssOf(page, R + '.countdown .main', 'color'), 'rgb(242, 242, 242)');
  assert.equal(await page.locator(R + '.countdown.urgent').count(), 0);
  await page.close();
});

test('残り10分を切ったら、真っ白の文字と茨の線で目立たせる', async () => {
  const page = await openTop({ animate: true, icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('面談', 4.5)) });
  await page.waitForSelector(R + '.countdown.urgent');
  assert.equal(await text(page, R + '.countdown .main'), '5分　面談');
  assert.equal(await cssOf(page, R + '.countdown .main', 'color'), 'rgb(255, 255, 255)');
  assert.equal(await visible(page, R + '.countdown .thorn-line'), true);
  assert.equal(await cssOf(page, R + '.countdown', 'animationDuration'), '2s');
  await page.close();
});

test('開始中の予定は「開始中：」で出す', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', -5), eventIn('あとの予定', 20)) });
  assert.equal(await text(page, R + '.countdown .main'), '開始中：週次定例');
  await page.close();
});

test('今日の残りの予定がなければ「今日の予定はおわり」', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith() });
  assert.equal((await text(page, R + '.countdown')).trim(), '今日の予定はおわり');
  await page.close();
});

test('分が変わると表示が更新され、開始時刻になったら「開始中」に切り替わる', { timeout: 90000 }, async () => {
  const nextMinute = Math.ceil((Date.now() + 5000) / MIN) * MIN;
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith({ title: '切替テスト', start: nextMinute, end: nextMinute + 30 * MIN, meet: '' }) });
  assert.match(await text(page, R + '.countdown .main'), /^(まもなく|1分|2分)　切替テスト$/);
  assert.ok(await until(async () => (await text(page, R + '.countdown .main')) === '開始中：切替テスト', 70000), '開始時刻で切り替わる');
  assert.equal(await text(page, R + '.clock'), core.formatTime(new Date()));
  await page.close();
});

test('Meetのリンクがある予定は、クリックでMeetを新しいタブで開く', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 20, { meet: 'https://meet.google.com/abc-defg-hij' })) });
  const opened = ext.context.waitForEvent('page', { timeout: 5000 });
  await page.click(R + '.countdown');
  const meet = await opened;
  await meet.waitForURL('https://meet.google.com/abc-defg-hij');
  assert.equal(page.url(), 'https://www.google.com/', '新しいタブ自体はそのまま');
  await meet.close();
  await page.close();
});

test('Meetのリンクがない予定は、クリックしても何もしない', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 20)) });
  const pages = ext.context.pages().length;
  await page.click(R + '.countdown');
  await page.waitForTimeout(400);
  assert.equal(ext.context.pages().length, pages);
  assert.equal(page.url(), 'https://www.google.com/');
  await page.close();
});

test('iCal URLが未設定なら案内を出し、クリックでオプション画面を開く', async () => {
  const page = await openTop({});
  assert.equal((await text(page, R + '.countdown')).trim(), '設定から予定を読み込めます');
  const opened = ext.context.waitForEvent('page', { timeout: 5000 });
  await page.click(R + '.countdown');
  const options = await opened;
  await options.waitForURL(`chrome-extension://${ext.extId}/options.html`);
  await options.close();
  await page.close();
});

test('取得に失敗していてキャッシュもないときは、カウントダウンに何も出さない', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: { events: [], fetchedAt: 0, checkedAt: Date.now(), error: 'network' } });
  assert.equal((await text(page, R + '.countdown')).trim(), '');
  await page.close();
});

test('取得に失敗していても、キャッシュがあればそれで表示を続ける', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: { ...calendarWith(eventIn('週次定例', 26.5)), error: 'network' } });
  assert.equal(await text(page, R + '.countdown .main'), '27分　週次定例');
  await page.close();
});

// ---- 【6-1】取得 ----

const ICS = (startUtc, endUtc) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:取得した予定',
  `DTSTART:${startUtc}`, `DTEND:${endUtc}`, 'X-GOOGLE-CONFERENCE:https://meet.google.com/abc-defg-hij', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
const utcStamp = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
// 拡張機能の中では eval が使えないので、返す内容はデータで渡す。
const stubFetch = (body, status = 200) => ext.evalSW(([b, st]) => { self.__calls = []; self.fetch = async (url) => { self.__calls.push(String(url)); return new Response(b, { status: st }); }; }, [body, status]);

test('新しいタブを開いたとき、前回取得から5分以上たっていれば取り直して画面に反映する', async () => {
  const now = Date.now();
  await stubFetch(ICS(utcStamp(now + 20 * MIN), utcStamp(now + 50 * MIN)));
  await ext.reset({ animate: false, icalUrl: ICAL_URL, icalSet: true, calendar: { ...calendarWith(eventIn('古い予定', 60)), checkedAt: now - 6 * MIN, fetchedAt: now - 6 * MIN } });
  const page = await ext.open();
  await page.waitForSelector(R + '.clock');
  assert.ok(await until(async () => /取得した予定$/.test(await text(page, R + '.countdown .main'))), '取り直した予定に切り替わる');
  const { calendar } = await ext.get();
  assert.equal(calendar.error, '');
  assert.ok(calendar.fetchedAt >= now);
  assert.equal(calendar.events[0].meet, 'https://meet.google.com/abc-defg-hij');
  assert.deepEqual(await ext.evalSW(() => self.__calls), [ICAL_URL]);
  await page.close();
});

test('前回取得から5分たっていなければ取り直さない', async () => {
  await stubFetch('', 500);
  await ext.reset({ animate: false, icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 26.5)) });
  const page = await ext.open();
  await page.waitForSelector(R + '.countdown .main');
  await page.waitForTimeout(500);
  assert.deepEqual(await ext.evalSW(() => self.__calls), []);
  await page.close();
});

test('取得に失敗したらエラーを記録し、前の予定は残す。記録にURLは含めない', async () => {
  const now = Date.now();
  await stubFetch('forbidden', 403);
  await ext.reset({ animate: false, icalUrl: ICAL_URL, icalSet: true, calendar: { ...calendarWith(eventIn('前の予定', 26.5)), checkedAt: now - 6 * MIN, fetchedAt: now - 6 * MIN } });
  const page = await ext.open();
  const calendar = await until(async () => { const c = (await ext.get()).calendar; return c.error ? c : null; });
  assert.equal(calendar.error, 'http');
  assert.equal(calendar.events[0].title, '前の予定');
  assert.equal(calendar.fetchedAt, now - 6 * MIN, '最終取得時刻は成功したときのまま');
  assert.equal(JSON.stringify(calendar).includes('private-'), false);
  assert.equal(await text(page, R + '.countdown .main'), '27分　前の予定');
  await page.close();
});

test('iCal として読めない応答はエラーにする', async () => {
  await stubFetch('<html>login</html>');
  await ext.reset({ animate: false, icalUrl: ICAL_URL, icalSet: true });
  const page = await ext.open();
  const calendar = await until(async () => (await ext.get()).calendar);
  assert.equal(calendar.error, 'parse');
  assert.equal(calendar.fetchedAt, 0);
  await page.close();
});

// ---- 【7】検索窓と装飾 ----

test('検索窓は八角形・半透明・白い文字になり、普通の検索とGoogleの候補はそのまま使える', async () => {
  const page = await openTop();
  assert.equal(await cssOf(page, '.RNNXgb', 'borderTopLeftRadius'), '0px');
  assert.match(await cssOf(page, '.RNNXgb', 'clipPath'), /^polygon/);
  assert.equal(await cssOf(page, '.RNNXgb', 'backgroundColor'), 'rgba(255, 255, 255, 0.06)');
  assert.equal(await cssOf(page, '.RNNXgb', 'boxShadow'), 'none');
  assert.equal(await cssOf(page, 'textarea[name=q]', 'color'), 'rgb(242, 242, 242)');
  assert.equal(await page.getAttribute('textarea[name=q]', 'placeholder'), 'Googleで検索');
  assert.equal(await cssOf(page, '.dRYYxd', 'filter'), 'grayscale(1) brightness(1.8)');
  await page.click('textarea[name=q]');
  await page.keyboard.type('rose');
  assert.equal(await visible(page, '.UUbT9'), true, 'Googleの検索候補が出る');
  assert.equal(await page.locator(R + '.palette').isVisible(), false);
  // 候補は装飾より手前
  const center = await page.locator('.UUbT9 li').first().boundingBox();
  const top = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('.UUbT9') !== null, [center.x + 20, center.y + 5]);
  assert.equal(top, true);
  await page.keyboard.press('Enter');
  await page.waitForURL('https://www.google.com/search?q=rose');
  await page.close();
});

test('薔薇と茨の装飾が検索窓を囲み、操作を邪魔しない。幅が変わると一緒に伸び縮みする', async () => {
  const page = await openTop();
  const count = (sel) => page.locator(R + 'svg.deco ' + sel).count();
  assert.equal(await count('.rose'), 7, '左右に大1・中2ずつ、上の中央に小1');
  assert.equal(await count('.bud'), 5, '左右に2つずつ、上の中央に1つ');
  assert.equal(await count('.thorn'), 16 + 4, '上下の枝に8本ずつ、左右の房に2本ずつ');
  assert.equal(await count('.vine.main'), 2);
  assert.equal(await cssOf(page, R + 'svg.deco', 'pointerEvents'), 'none');
  const search = await box(page, '.RNNXgb');
  const deco = await page.locator(R + 'svg.deco .vine.main').first().boundingBox();
  assert.ok(deco.x < search.x && deco.x + deco.width > search.x + search.width, '枝は検索窓の左右にはみ出す');
  await page.click('textarea[name=q]');
  assert.equal(await page.evaluate(() => document.activeElement?.name), 'q', '装飾ごしに検索窓を押せる');

  await page.setViewportSize({ width: 640, height: 700 });
  await page.addStyleTag({ content: '.A8SBwf { width: 420px !important; }' });
  assert.ok(await until(async () => {
    const s = await box(page, '.RNNXgb'); const d = await page.locator(R + 'svg.deco .vine.main').first().boundingBox();
    return Boolean(d) && Math.abs(s.width - 420) < 3 && d.x < s.x && d.x + d.width > s.x + s.width && d.width < s.width + 80;
  }, 10000), '検索窓の幅に合わせて作り直す');
  await page.close();
});

test('開いたとき、枝が伸びてから薔薇が開く。オフにすると最初から完成形', async () => {
  await ext.reset({ animate: true });
  const page = await ext.open();
  await page.waitForSelector(R + 'svg.deco.animate');
  assert.equal(await cssOf(page, R + 'svg.deco .vine.main', 'animationDuration'), '1s');
  assert.equal(await cssOf(page, R + 'svg.deco .rose', 'animationDuration'), '0.4s');
  assert.equal(await cssOf(page, R + 'svg.deco .rose', 'animationDelay'), '1s');
  await page.close();

  const still = await openTop({ animate: false });
  await still.waitForSelector(R + 'svg.deco');
  assert.equal(await still.locator(R + 'svg.deco.animate').count(), 0);
  assert.equal(await cssOf(still, R + 'svg.deco .rose', 'animationName'), 'none');
  await still.close();
});

test('OSの「視差効果を減らす」がオンなら動きなし', async () => {
  const calm = await launch({ reducedMotion: 'reduce' });
  try {
    await calm.reset({ animate: true, icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('面談', 4.5)) });
    const page = await calm.open();
    await page.waitForSelector(R + 'svg.deco');
    await page.waitForSelector(R + '.countdown.urgent');
    assert.equal(await page.locator(R + 'svg.deco.animate').count(), 0);
    assert.equal(await cssOf(page, R + '.countdown', 'animationName'), 'none');
  } finally {
    await calm.close();
  }
});

// ---- 【8】ボタン 【9】コマンド ----

async function seedBookmarks() {
  await ext.evalSW(async () => {
    for (const n of await chrome.bookmarks.search({ title: '新しいタブ' })) await chrome.bookmarks.removeTree(n.id);
    for (const n of await chrome.bookmarks.search({ title: '別フォルダ' })) await chrome.bookmarks.removeTree(n.id);
    const [bar] = (await chrome.bookmarks.getTree())[0].children;
    const folder = await chrome.bookmarks.create({ parentId: bar.id, title: '新しいタブ' });
    await chrome.bookmarks.create({ parentId: folder.id, title: 'サイトA', url: 'https://example.com/a' });
    const recruit = await chrome.bookmarks.create({ parentId: folder.id, title: '採用' });
    await chrome.bookmarks.create({ parentId: recruit.id, title: '求人1', url: 'https://example.com/r1' });
    await chrome.bookmarks.create({ parentId: recruit.id, title: '求人2', url: 'https://example.com/r2' });
    const deep = await chrome.bookmarks.create({ parentId: recruit.id, title: 'さらに下' });
    await chrome.bookmarks.create({ parentId: deep.id, title: '無視される', url: 'https://example.com/deep' });
    await chrome.bookmarks.create({ parentId: folder.id, title: 'サイトB', url: 'https://example.com/b' });
    const sales = await chrome.bookmarks.create({ parentId: folder.id, title: '営業' });
    await chrome.bookmarks.create({ parentId: sales.id, title: '顧客', url: 'https://example.com/s1' });
  });
}
const groups = () => ext.evalSW(async () => {
  const out = [];
  for (const g of await chrome.tabGroups.query({})) {
    const tabs = await chrome.tabs.query({ groupId: g.id });
    out.push({ id: g.id, title: g.title, color: g.color, collapsed: g.collapsed, count: tabs.length, active: tabs.findIndex((t) => t.active) });
  }
  return out;
});
const closeGroups = () => ext.evalSW(async () => { for (const g of await chrome.tabGroups.query({})) await chrome.tabs.remove((await chrome.tabs.query({ groupId: g.id })).map((t) => t.id)); });
const items = (page) => page.locator(R + '.palette .item').allTextContents();

test('ブックマークの「新しいタブ」フォルダから、サイトとグループのボタンを並び順どおりに出す', async () => {
  await seedBookmarks();
  const page = await openTop();
  await page.waitForSelector(R + '.buttons .site');
  const list = await page.locator(R + '.buttons > *').evaluateAll((els) => els.map((el) => [el.className.split(' ')[0], el.getAttribute('href') || el.textContent.trim(), el.getAttribute('title') || '']));
  assert.deepEqual(list, [
    ['site', 'https://example.com/a', 'サイトA'], ['group', '採用', ''], ['site', 'https://example.com/b', 'サイトB'], ['group', '営業', ''],
  ]);
  const icon = page.locator(R + '.buttons .site img').first();
  assert.match(await icon.getAttribute('src'), new RegExp(`^chrome-extension://${ext.extId}/_favicon/\\?pageUrl=https%3A%2F%2Fexample.com%2Fa&size=32$`));
  assert.equal(await icon.evaluate((el) => getComputedStyle(el).filter), 'grayscale(1)');
  assert.match(await cssOf(page, R + '.buttons .group', 'fontFamily'), /RG Mincho/);
  await page.close();
});

test('サイトのボタンは同じタブで開く', async () => {
  await seedBookmarks();
  const page = await openTop();
  await page.click(R + '.buttons .site');
  await page.waitForURL('https://example.com/a');
  await page.close();
});

test('ブックマークを編集すると、開いているタブのボタンにも反映する', async () => {
  await seedBookmarks();
  const page = await openTop();
  await page.waitForSelector(R + '.buttons .site');
  await ext.evalSW(async () => {
    const [folder] = await chrome.bookmarks.search({ title: '新しいタブ' });
    await chrome.bookmarks.create({ parentId: folder.id, title: '追加', url: 'https://example.com/new' });
  });
  assert.ok(await until(() => page.locator(R + '.buttons .site[href="https://example.com/new"]').count()));
  await page.close();
});

test('フォルダ名はオプションで変えられる。フォルダが見つからなければボタンの列を出さない', async () => {
  await seedBookmarks();
  await ext.evalSW(async () => {
    const [bar] = (await chrome.bookmarks.getTree())[0].children;
    const folder = await chrome.bookmarks.create({ parentId: bar.id, title: '別フォルダ' });
    await chrome.bookmarks.create({ parentId: folder.id, title: '別', url: 'https://example.com/other' });
  });
  const page = await openTop({ folderName: '別フォルダ' });
  await page.waitForSelector(R + '.buttons .site[href="https://example.com/other"]');
  assert.equal(await page.locator(R + '.buttons > *').count(), 1);
  await ext.set({ folderName: 'どこにもない' });
  assert.ok(await until(async () => !(await visible(page, R + '.buttons'))));
  await page.close();
});

test('g：候補を絞り込み、Enterでタブグループを作って先頭のタブへ移る。新しいタブは残る', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click('textarea[name=q]');
  await page.keyboard.type('g ');
  await page.waitForSelector(R + '.palette .item');
  assert.deepEqual(await items(page), ['採用', '営業']);
  assert.equal(await visible(page, '.UUbT9'), false, 'Googleの候補は隠す');
  await page.keyboard.type('採');
  assert.ok(await until(async () => (await items(page)).join() === '採用'));
  await page.keyboard.press('Enter');
  const made = await until(async () => { const g = await groups(); return g.length && g[0].title && g[0].count === 2 && g[0].active === 0 ? g : null; });
  assert.deepEqual(made.map(({ title, color, count, active }) => ({ title, color, count, active })), [{ title: '採用', color: 'grey', count: 2, active: 0 }]);
  assert.equal(page.url(), 'https://www.google.com/', '検索はしない');
  assert.equal(page.isClosed(), false);
  assert.equal(await page.inputValue('textarea[name=q]'), '', '入力は消す');
  assert.equal(await page.locator(R + '.palette').isVisible(), false);
  // 裏で開くタブは、テストの通信差し替えが間に合わずエラーページになることがあるので、先頭のタブと枚数で確かめる。
  assert.ok(await until(() => ext.context.pages().some((p) => p.url() === 'https://example.com/r1')), '先頭のブックマークが開く');
  for (const p of ext.context.pages()) assert.notEqual(p.url(), 'https://example.com/deep');
  await page.close();
});

test('g：同じ名前のグループがもう開いていれば、新しく作らずに展開して先頭のタブへ移る', async () => {
  await seedBookmarks();
  const before = await groups();
  assert.equal(before.length, 1, '前のテストで作ったグループがある');
  const page = await openTop();
  await ext.evalSW((id) => chrome.tabGroups.update(id, { collapsed: true }), before[0].id);
  await page.bringToFront();
  await page.click('textarea[name=q]');
  await page.keyboard.type('g 採');
  await page.waitForSelector(R + '.palette .item');
  await page.keyboard.press('Enter');
  const after = await until(async () => { const g = await groups(); return g[0].active === 0 && !g[0].collapsed ? g : null; });
  assert.equal(after.length, 1);
  assert.equal(after[0].id, before[0].id);
  assert.equal(after[0].count, 2);
  await page.close();
});

test('グループのボタンは g コマンドと同じ動き', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click(R + '.buttons .group >> text=営業');
  const made = await until(async () => { const g = await groups(); return g.length && g[0].title ? g : null; });
  assert.deepEqual(made.map(({ title, color, count }) => ({ title, color, count })), [{ title: '営業', color: 'grey', count: 1 }]);
  await page.close();
});

test('x：開いているグループを候補に出し、選んだグループのタブを全部閉じる', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click(R + '.buttons .group >> text=採用');
  await until(async () => { const g = await groups(); return g.length === 1 && g[0].title; });
  await page.click(R + '.buttons .group >> text=営業');
  await until(async () => { const g = await groups(); return g.length === 2 && g.every((x) => x.title); });
  await page.bringToFront();
  await page.click('textarea[name=q]');
  await page.keyboard.type('x ');
  await page.waitForSelector(R + '.palette .item');
  assert.deepEqual((await items(page)).sort(), ['営業', '採用']);
  await page.keyboard.type('営');
  assert.ok(await until(async () => (await items(page)).join() === '営業'));
  await page.keyboard.press('Enter');
  assert.ok(await until(async () => { const g = await groups(); return g.length === 1 && g[0].title === '採用'; }), '営業だけ閉じる');
  assert.equal(page.isClosed(), false);
  await closeGroups();
  await page.close();
});

test('コマンドの候補は↑↓で選び、Escで閉じる', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click('textarea[name=q]');
  await page.keyboard.type('g ');
  await page.waitForSelector(R + '.palette .item');
  const selected = () => page.locator(R + '.palette .item[aria-selected="true"]').textContent();
  assert.equal(await selected(), '採用');
  await page.keyboard.press('ArrowDown');
  assert.equal(await selected(), '営業');
  await page.keyboard.press('ArrowDown');
  assert.equal(await selected(), '採用', '端まで行ったら先頭へ');
  await page.keyboard.press('ArrowUp');
  assert.equal(await selected(), '営業');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator(R + '.palette').isVisible(), false);

  await page.fill('textarea[name=q]', '');
  await page.keyboard.type('google maps');
  assert.equal(await page.locator(R + '.palette').isVisible(), false, '「g」の後が空白でなければ普通の検索');
  await page.close();
});

// ---- 【10】オプション画面 ----

test('オプション画面：各項目を保存・復元し、最終取得時刻とエラーを出す', async () => {
  const fetchedAt = new Date(2026, 11, 18, 9, 5).getTime();
  await ext.reset({ calendar: { events: [], fetchedAt, checkedAt: fetchedAt, error: 'http' } });
  await stubFetch('x', 500);
  const page = await ext.open(`chrome-extension://${ext.extId}/options.html`);
  assert.equal(await page.inputValue('#folderName'), '新しいタブ');
  assert.equal(await page.isChecked('#animate'), true);
  assert.equal(await page.getAttribute('#icalUrl', 'type'), 'password', 'URLは伏せ字');
  assert.match(await text(page, '#fetchedAt'), /2026年12月18日 9:05/);
  assert.match(await text(page, '#fetchError'), /取得に失敗/);
  await page.fill('#icalUrl', ICAL_URL);
  await page.fill('#email', 'Me@Example.com ');
  await page.fill('#folderName', 'スタート');
  await page.uncheck('#animate');
  const saved = await until(async () => { const s = await ext.get(); return s.animate === false && s.folderName === 'スタート' && s.email === 'me@example.com' && s.icalUrl === ICAL_URL && s.icalSet === true ? s : null; });
  assert.ok(saved, '保存される');
  await page.click('#showUrl');
  assert.equal(await page.getAttribute('#icalUrl', 'type'), 'text');
  await page.reload();
  assert.equal(await page.inputValue('#icalUrl'), ICAL_URL);
  assert.equal(await page.inputValue('#email'), 'me@example.com');
  assert.equal(await page.inputValue('#folderName'), 'スタート');
  assert.equal(await page.isChecked('#animate'), false);
  assert.equal(await page.getAttribute('#icalUrl', 'type'), 'password');
  await page.close();
});

test('オプション画面：Googleカレンダーの非公開URLでなければ注意を出す', async () => {
  await ext.reset({});
  const page = await ext.open(`chrome-extension://${ext.extId}/options.html`);
  await page.fill('#icalUrl', 'https://example.com/x.ics');
  assert.ok(await until(() => page.locator('#urlHint').isVisible()));
  assert.equal((await ext.get()).icalUrl || '', '', '正しくないURLは保存しない');
  await page.close();
});

// ---- レビューで見つかった点 ----

test('「g 」「x 」で始まっても、当てはまる候補がなければ普通のGoogle検索になる', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click('textarea[name=q]');
  await page.keyboard.type('g suite pricing');
  await page.waitForTimeout(300);
  assert.equal(await page.locator(R + '.palette').isVisible(), false);
  assert.equal(await visible(page, '.UUbT9'), true, 'Googleの候補を出す');
  await page.keyboard.press('Enter');
  await page.waitForURL('https://www.google.com/search?q=g+suite+pricing');
  assert.equal((await groups()).length, 0);
  await page.close();
});

test('検索窓から離れたらコマンドの候補を閉じる。候補は左クリックだけで実行する', async () => {
  await seedBookmarks(); await closeGroups();
  const page = await openTop();
  await page.click('textarea[name=q]');
  await page.keyboard.type('g ');
  await page.waitForSelector(R + '.palette .item');
  await page.locator(R + '.palette .item').first().click({ button: 'right' });
  await page.waitForTimeout(300);
  assert.equal((await groups()).length, 0, '右クリックでは実行しない');
  assert.equal(await page.locator(R + '.palette').isVisible(), true, '候補は出たまま');
  await page.mouse.click(30, 700);
  assert.ok(await until(async () => !(await page.locator(R + '.palette').isVisible())));
  assert.equal(await page.evaluate(() => document.documentElement.classList.contains('rg-cmd')), false);
  await page.close();
});

test('http(s) 以外のブックマーク（javascript: など）はボタンにしない', async () => {
  await seedBookmarks();
  await ext.evalSW(async () => {
    const [folder] = await chrome.bookmarks.search({ title: '新しいタブ' });
    await chrome.bookmarks.create({ parentId: folder.id, title: 'ブックマークレット', url: 'javascript:alert(1)' });
    await chrome.bookmarks.create({ parentId: folder.id, title: '最後', url: 'https://example.com/last' });
  });
  const page = await openTop();
  await page.waitForSelector(R + '.buttons .site[href="https://example.com/last"]');
  const hrefs = await page.locator(R + '.buttons .site').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  assert.deepEqual(hrefs, ['https://example.com/a', 'https://example.com/b', 'https://example.com/last']);
  await page.close();
});

test('検索窓が見つからない（Googleの作りが変わった）ときは、何も変えずに元のページのままにする', async () => {
  await ext.reset({ animate: false });
  const page = await ext.open('https://www.google.com/?nobox=1');
  assert.ok(await until(() => page.evaluate(() => !document.documentElement.classList.contains('rg-on')), 8000), '見た目の変更を外す');
  assert.equal(await page.locator('#rg-root').count(), 0);
  assert.equal(await visible(page, 'svg[aria-label="Google"]'), true, 'Googleロゴは見えたまま');
  assert.equal(await visible(page, '.FPdoLc'), true);
  await page.close();
});

test('検索窓の位置だけが動いたときも、時計や装飾がついていく', async () => {
  const page = await openTop();
  const before = await box(page, R + '.clock');
  await page.evaluate(() => { const bar = document.createElement('div'); bar.style.height = '60px'; document.body.prepend(bar); document.querySelector('[role=contentinfo]').remove(); });
  const search = await box(page, '.RNNXgb');
  assert.ok(await until(async () => {
    const clock = await box(page, R + '.clock'); const vine = await page.locator(R + 'svg.deco .vine.main').first().boundingBox();
    return Boolean(vine) && Math.abs(clock.y - before.y - 60) < 2 && vine.y < search.y && vine.y > search.y - 40;
  }), '60px 下がった検索窓に合わせ直す');
  await page.close();
});

test('検索窓が縦に伸びても、装飾の大きさや時計の位置は変わらない', async () => {
  const page = await openTop();
  const rose = () => page.locator(R + 'svg.deco .rose').last().boundingBox();
  const [r0, c0, s0] = [await rose(), await box(page, R + '.clock'), await box(page, '.RNNXgb')];
  await page.addStyleTag({ content: '.RNNXgb { height: 100px !important; }' });
  await until(async () => (await box(page, R + '.buttons')) || true, 100);
  const moved = await until(async () => { const v = await page.locator(R + 'svg.deco .vine.main').nth(1).boundingBox(); return v && v.y + v.height > s0.y + 100 ? v : null; });
  assert.ok(moved, '下の枝は伸びた窓の下のふちへ移る');
  const [r1, c1] = [await rose(), await box(page, R + '.clock')];
  assert.ok(Math.abs(r1.width - r0.width) < 1, '薔薇の大きさは同じ');
  assert.ok(Math.abs(c1.y - c0.y) < 1, '時計は動かない');
  await page.close();
});

test('設定を変えている最中の取得結果は捨てて、新しい設定で取り直す', async () => {
  const now = Date.now();
  const URL_B = ICAL_URL.replace('0123456789abcdef', 'bbbbbbbbbbbbbbbb');
  await ext.reset({ animate: false, icalUrl: ICAL_URL, icalSet: true });
  await ext.evalSW(([a, b, start, end]) => {
    const ics = (title) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:1', 'SUMMARY:' + title, 'DTSTART:' + start, 'DTEND:' + end, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    self.__calls = [];
    self.fetch = async (url) => {
      self.__calls.push(String(url) === a ? 'A' : 'B');
      if (String(url) === a) { await chrome.storage.local.set({ icalUrl: b }); return new Response(ics('古いURLの予定')); }
      return new Response(ics('新しいURLの予定'));
    };
  }, [ICAL_URL, URL_B, utcStamp(now + 20 * MIN), utcStamp(now + 50 * MIN)]);
  const page = await ext.open();
  const calendar = await until(async () => { const c = (await ext.get()).calendar; return c && c.fetchedAt ? c : null; });
  assert.deepEqual(await ext.evalSW(() => self.__calls), ['A', 'B']);
  assert.equal(calendar.events[0].title, '新しいURLの予定');
  await page.close();
});

test('iCal のURLは、google.com のページ側（コンテンツスクリプト）には渡さない', async () => {
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: calendarWith(eventIn('週次定例', 26.5)) });
  assert.equal(await text(page, R + '.countdown .main'), '27分　週次定例');
  const src = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'content.js'), 'utf8');
  assert.equal(/icalUrl/.test(src), false, 'content.js は icalUrl を読まない');
  assert.equal(/storage\.local\.get\(null\)/.test(src), false, 'すべての保存値をまとめて読まない');
  await page.close();
});

test('2日以上取得できていないときは、古い予定で「おわり」と出さず、何も出さない', async () => {
  const old = Date.now() - 3 * 24 * 60 * MIN;
  const page = await openTop({ icalUrl: ICAL_URL, icalSet: true, calendar: { events: [], fetchedAt: old, checkedAt: Date.now(), error: 'network' } });
  assert.equal((await text(page, R + '.countdown')).trim(), '');
  await page.close();
});

test('カウントダウンはキーボードでも押せる', async () => {
  const page = await openTop({});
  assert.equal(await page.getAttribute(R + '.countdown', 'role'), 'button');
  assert.equal(await page.getAttribute(R + '.countdown', 'tabindex'), '0');
  const opened = ext.context.waitForEvent('page', { timeout: 5000 });
  await page.focus(R + '.countdown');
  await page.keyboard.press('Enter');
  const options = await opened;
  await options.waitForURL(`chrome-extension://${ext.extId}/options.html`);
  await options.close();
  await page.close();
});

test('ログイン中の新しい画面：挨拶文と提案ボタンを消し、時計や予定と重ならない。内側の部品に八角形の枠を付けない', async () => {
  await seedBookmarks();
  await ext.reset({ animate: false, icalSet: true, icalUrl: ICAL_URL, calendar: calendarWith(eventIn('週次定例', 26.5)) });
  const page = await ext.open('https://www.google.com/?newui=1');
  await page.waitForSelector(R + '.clock');
  await page.waitForSelector('.zzGreet', { state: 'attached' });
  assert.ok(await until(async () => !(await visible(page, '.zzGreet'))), '後から出てくる挨拶文も消す');
  assert.equal(await visible(page, '.zzChips'), false, '提案ボタンを消す');
  assert.equal(await visible(page, R + '.countdown .main'), true);
  assert.equal(await visible(page, R + '.buttons'), true);
  assert.equal(await visible(page, '#gbwa a'), true, '右上のアプリは残す');
  assert.equal(await visible(page, '.zzAi'), true, 'AIモードは残す');
  assert.equal(await cssOf(page, '.zzAi', 'clipPath'), 'none', '内側の部品は八角形にしない');
  assert.ok(await until(async () => (await cssOf(page, '.zzAi', 'backgroundImage')) === 'none'), '検索窓の四隅の斜め線が、内側の部品に写り込まない');
  assert.equal(await cssOf(page, '.zzAi', 'backgroundColor'), 'rgba(0, 0, 0, 0)', '内側の部品に白っぽい色を重ねない');
  assert.equal(await cssOf(page, '.dRYYxd', 'backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.match(await cssOf(page, '.RNNXgb', 'backgroundImage'), /linear-gradient/, '検索窓そのものの四隅は残る');
  assert.notEqual(await cssOf(page, '.zzAi', 'borderTopColor'), 'rgb(135, 135, 135)', 'グレーの枠も付けない（Google本来の見た目のまま）');
  assert.equal(await cssOf(page, '.RNNXgb', 'borderTopColor'), 'rgb(135, 135, 135)', '外側の検索窓には付く');
  assert.ok(await until(() => page.evaluate(() => document.querySelector('textarea[name=q]').placeholder === 'Googleで検索')), 'Googleが書き換えても「Googleで検索」に戻す');
  await page.click('textarea[name=q]');
  await page.keyboard.type('abc');
  assert.equal(await visible(page, '.UUbT9'), true, '検索候補は消さない');
  await page.close();
});
