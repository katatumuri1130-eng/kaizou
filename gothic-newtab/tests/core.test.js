// 実行: TZ=Asia/Tokyo node --test gothic-newtab/tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../lib/core.js');

const at = (s) => new Date(s).getTime(); // 例: '2026-12-18T17:41:00+09:00'
const ev = (title, start, end, meet = '') => ({ title, start: at(start), end: at(end), meet });

test('isTargetPage: トップページだけ', () => {
  assert.equal(core.isTargetPage({ hostname: 'www.google.com', pathname: '/' }), true);
  assert.equal(core.isTargetPage({ hostname: 'www.google.com', pathname: '/webhp' }), true);
  assert.equal(core.isTargetPage({ hostname: 'www.google.com', pathname: '/search' }), false);
  assert.equal(core.isTargetPage({ hostname: 'calendar.google.com', pathname: '/' }), false);
});

test('formatTime: 24時間表記「17 : 41」', () => {
  assert.equal(core.formatTime(new Date('2026-12-18T17:41:30+09:00')), '17 : 41');
  assert.equal(core.formatTime(new Date('2026-12-18T05:03:00+09:00')), '05 : 03');
  assert.equal(core.formatTime(new Date('2026-12-18T00:00:00+09:00')), '00 : 00');
});

test('formatDate: 「12月18日 金曜日」', () => {
  assert.equal(core.formatDate(new Date('2026-12-18T17:41:00+09:00')), '12月18日 金曜日');
  assert.equal(core.formatDate(new Date('2027-01-03T09:00:00+09:00')), '1月3日 日曜日');
});

test('msToNextMinute: 次に分が変わるまで', () => {
  assert.equal(core.msToNextMinute(at('2026-12-18T17:41:30+09:00')), 30000);
  assert.equal(core.msToNextMinute(at('2026-12-18T17:41:00+09:00')), 60000);
});

test('remainingLabel: 60分以上／60分未満／1分未満', () => {
  const min = 60000;
  assert.equal(core.remainingLabel(135 * min), '2時間15分');
  assert.equal(core.remainingLabel(120 * min), '2時間');
  assert.equal(core.remainingLabel(60 * min), '1時間');
  assert.equal(core.remainingLabel(27 * min), '27分');
  assert.equal(core.remainingLabel(26 * min + 1000), '27分', '端数は切り上げ');
  assert.equal(core.remainingLabel(59 * min + 1000), '1時間');
  assert.equal(core.remainingLabel(1 * min), '1分');
  assert.equal(core.remainingLabel(59000), 'まもなく');
});

test('pickCountdown: 次の予定までの残り時間と予定名', () => {
  const now = at('2026-12-18T17:33:00+09:00');
  const r = core.pickCountdown([ev('週次定例', '2026-12-18T18:00:00+09:00', '2026-12-18T19:00:00+09:00', 'https://meet.google.com/abc-defg-hij')], now);
  assert.deepEqual(r, { kind: 'next', title: '週次定例', label: '27分', urgent: false, meet: 'https://meet.google.com/abc-defg-hij' });
});

test('pickCountdown: 残り10分を切ったら強調', () => {
  const e = [ev('面談', '2026-12-18T18:00:00+09:00', '2026-12-18T18:30:00+09:00')];
  assert.equal(core.pickCountdown(e, at('2026-12-18T17:50:00+09:00')).urgent, false, 'ちょうど10分は強調しない');
  assert.equal(core.pickCountdown(e, at('2026-12-18T17:50:01+09:00')).urgent, true);
  assert.equal(core.pickCountdown(e, at('2026-12-18T17:59:30+09:00')).label, 'まもなく');
});

test('pickCountdown: 開始時刻になったら「開始中」、終了したら次へ', () => {
  const e = [
    ev('朝会', '2026-12-18T09:30:00+09:00', '2026-12-18T10:00:00+09:00'),
    ev('面談', '2026-12-18T14:00:00+09:00', '2026-12-18T15:00:00+09:00'),
  ];
  assert.deepEqual(core.pickCountdown(e, at('2026-12-18T09:30:00+09:00')), { kind: 'now', title: '朝会', meet: '' });
  const after = core.pickCountdown(e, at('2026-12-18T10:00:00+09:00'));
  assert.equal(after.kind, 'next');
  assert.equal(after.title, '面談');
  assert.equal(after.label, '4時間');
});

test('pickCountdown: 開始中とこれからが重なるときは開始中。開始中が複数なら開始が遅いほう', () => {
  const e = [
    ev('長い会議', '2026-12-18T13:00:00+09:00', '2026-12-18T16:00:00+09:00'),
    ev('途中の打合せ', '2026-12-18T14:00:00+09:00', '2026-12-18T15:00:00+09:00'),
    ev('このあと', '2026-12-18T14:45:00+09:00', '2026-12-18T15:30:00+09:00'),
  ];
  assert.equal(core.pickCountdown(e, at('2026-12-18T14:30:00+09:00')).title, '途中の打合せ');
  assert.equal(core.pickCountdown(e, at('2026-12-18T13:30:00+09:00')).title, '長い会議');
});

test('pickCountdown: 今日の残りがなければ「おわり」。明日の予定は数えない', () => {
  const e = [
    ev('朝会', '2026-12-18T09:30:00+09:00', '2026-12-18T10:00:00+09:00'),
    ev('明日の予定', '2026-12-19T09:00:00+09:00', '2026-12-19T10:00:00+09:00'),
  ];
  assert.deepEqual(core.pickCountdown(e, at('2026-12-18T20:00:00+09:00')), { kind: 'done' });
  assert.deepEqual(core.pickCountdown([], at('2026-12-18T20:00:00+09:00')), { kind: 'done' });
  assert.deepEqual(core.pickCountdown(undefined, at('2026-12-18T20:00:00+09:00')), { kind: 'done' });
});

test('countdownText: 表示用の文言', () => {
  assert.deepEqual(core.countdownText({ kind: 'next', title: '週次定例', label: '27分' }), { lead: '次の予定まで', main: '27分　週次定例' });
  assert.deepEqual(core.countdownText({ kind: 'now', title: '週次定例' }), { lead: '', main: '開始中：週次定例' });
  assert.deepEqual(core.countdownText({ kind: 'done' }), { lead: '今日の予定はおわり', main: '' });
});

test('parseCommand: 「g 」「x 」で始まるときだけコマンド', () => {
  assert.deepEqual(core.parseCommand('g 採'), { cmd: 'g', query: '採' });
  assert.deepEqual(core.parseCommand('x '), { cmd: 'x', query: '' });
  assert.deepEqual(core.parseCommand('g  採用 '), { cmd: 'g', query: '採用' });
  assert.equal(core.parseCommand('g'), null);
  assert.equal(core.parseCommand('google maps'), null);
  assert.equal(core.parseCommand('G 採'), null, '大文字は普通の検索');
  assert.equal(core.parseCommand('ｇ 採'), null, '全角は普通の検索');
  assert.equal(core.parseCommand(' g 採'), null);
});

test('filterCandidates: 名前の一部で絞り込む（大文字小文字は区別しない）', () => {
  const items = [{ title: '採用' }, { title: '営業' }, { title: 'Dev Tools' }];
  assert.deepEqual(core.filterCandidates(items, '採').map((i) => i.title), ['採用']);
  assert.deepEqual(core.filterCandidates(items, 'tool').map((i) => i.title), ['Dev Tools']);
  assert.deepEqual(core.filterCandidates(items, '').map((i) => i.title), ['採用', '営業', 'Dev Tools']);
  assert.deepEqual(core.filterCandidates(items, 'zzz'), []);
});

test('isIcalUrl: Googleカレンダーの非公開URLだけ受け付ける', () => {
  assert.equal(core.isIcalUrl('https://calendar.google.com/calendar/ical/a%40example.com/private-0123abcd/basic.ics'), true);
  assert.equal(core.isIcalUrl('http://calendar.google.com/calendar/ical/a/private-1/basic.ics'), false);
  assert.equal(core.isIcalUrl('https://evil.example.com/calendar/ical/x/basic.ics'), false);
  assert.equal(core.isIcalUrl(''), false);
  assert.equal(core.isIcalUrl(undefined), false);
});

test('needsRefresh: 前回取得から5分以上たっていれば取り直す', () => {
  const now = at('2026-12-18T12:00:00+09:00');
  assert.equal(core.needsRefresh(0, now), true);
  assert.equal(core.needsRefresh(now - 5 * 60000, now), true);
  assert.equal(core.needsRefresh(now - 4 * 60000, now), false);
});

test('cacheCoversToday: キャッシュは取得した日とその翌日ぶんだけ有効', () => {
  const fetched = at('2026-12-18T23:50:00+09:00');
  assert.equal(core.cacheCoversToday(fetched, at('2026-12-18T23:55:00+09:00')), true);
  assert.equal(core.cacheCoversToday(fetched, at('2026-12-19T23:59:00+09:00')), true);
  assert.equal(core.cacheCoversToday(fetched, at('2026-12-20T00:00:00+09:00')), false, '2日後は「おわり」と出さず何も出さない');
  assert.equal(core.cacheCoversToday(0, at('2026-12-18T12:00:00+09:00')), false);
});

test('装飾の座標変換: 検索窓が縦に伸びても、花や枝の大きさは変えずに上下のふちへ寄せる', () => {
  const { mapper } = require('../deco.js');
  const one = mapper(360, 44, 1);
  assert.deepEqual([one.x(140), one.x(500), one.x(320), one.y(92), one.y(136), one.y(72)], [0, 360, 180, 0, 44, -20]);
  const wide = mapper(584, 52, 52 / 44);
  assert.equal(wide.x(500), 584);
  assert.equal(Math.round(wide.x(118)), -26, '窓の外側は幅ではなく大きさに比例');
  const tall = mapper(584, 104, 52 / 44);
  assert.equal(tall.y(92), 0);
  assert.equal(tall.y(136), 104);
  assert.equal(Math.round(tall.y(72)), Math.round(-20 * 52 / 44), '上の枝は上のふちから同じ距離');
  assert.equal(Math.round(tall.y(156) - 104), Math.round(20 * 52 / 44), '下の枝は下のふちから同じ距離');
});
