// iCal の読み取り。実行: TZ=Asia/Tokyo node --test gothic-newtab/tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readEvents } from '../lib/events.js';

const NOW = new Date('2026-12-18T12:00:00+09:00'); // 金曜日
const TZ = `BEGIN:VTIMEZONE
TZID:Asia/Tokyo
BEGIN:STANDARD
TZOFFSETFROM:+0900
TZOFFSETTO:+0900
TZNAME:JST
DTSTART:19700101T000000
END:STANDARD
END:VTIMEZONE
BEGIN:VTIMEZONE
TZID:America/New_York
BEGIN:DAYLIGHT
TZOFFSETFROM:-0500
TZOFFSETTO:-0400
TZNAME:EDT
DTSTART:19700308T020000
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
BEGIN:STANDARD
TZOFFSETFROM:-0400
TZOFFSETTO:-0500
TZNAME:EST
DTSTART:19701101T020000
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
END:VTIMEZONE`;
const cal = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//test//JA', TZ, ...events, 'END:VCALENDAR'].join('\r\n');
const vevent = (lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'].join('\r\n');
const titles = (list) => list.map((e) => e.title);
const jst = (ms) => new Date(ms + 9 * 3600000).toISOString().slice(0, 16);
const read = (ics, opts = {}) => readEvents(ics, { now: NOW, email: 'me@example.com', ...opts });

test('今日の予定を、開始時刻の順に返す', () => {
  const list = read(cal(
    vevent(['UID:b', 'SUMMARY:面談', 'DTSTART;TZID=Asia/Tokyo:20261218T140000', 'DTEND;TZID=Asia/Tokyo:20261218T150000']),
    vevent(['UID:a', 'SUMMARY:朝会', 'DTSTART:20261218T003000Z', 'DTEND:20261218T010000Z']),
  ));
  assert.deepEqual(titles(list), ['朝会', '面談']);
  assert.equal(jst(list[0].start), '2026-12-18T09:30');
  assert.equal(jst(list[0].end), '2026-12-18T10:00');
  assert.equal(jst(list[1].start), '2026-12-18T14:00');
  assert.equal(list[0].meet, '');
});

test('昨日より前と、あさって以降の予定は返さない（今日と明日だけ保持）', () => {
  const list = read(cal(
    vevent(['UID:y', 'SUMMARY:昨日', 'DTSTART;TZID=Asia/Tokyo:20261217T140000', 'DTEND;TZID=Asia/Tokyo:20261217T150000']),
    vevent(['UID:t', 'SUMMARY:今日', 'DTSTART;TZID=Asia/Tokyo:20261218T140000', 'DTEND;TZID=Asia/Tokyo:20261218T150000']),
    vevent(['UID:m', 'SUMMARY:明日', 'DTSTART;TZID=Asia/Tokyo:20261219T140000', 'DTEND;TZID=Asia/Tokyo:20261219T150000']),
    vevent(['UID:z', 'SUMMARY:あさって', 'DTSTART;TZID=Asia/Tokyo:20261220T140000', 'DTEND;TZID=Asia/Tokyo:20261220T150000']),
  ));
  assert.deepEqual(titles(list), ['今日', '明日']);
});

test('終日の予定は除く', () => {
  const list = read(cal(
    vevent(['UID:d', 'SUMMARY:出張', 'DTSTART;VALUE=DATE:20261218', 'DTEND;VALUE=DATE:20261219']),
    vevent(['UID:t', 'SUMMARY:面談', 'DTSTART;TZID=Asia/Tokyo:20261218T140000', 'DTEND;TZID=Asia/Tokyo:20261218T150000']),
  ));
  assert.deepEqual(titles(list), ['面談']);
});

test('自分が辞退した予定は除く（他の人の辞退は残す）', () => {
  const list = read(cal(
    vevent(['UID:1', 'SUMMARY:辞退した会議', 'DTSTART;TZID=Asia/Tokyo:20261218T130000', 'DTEND;TZID=Asia/Tokyo:20261218T140000',
      'ATTENDEE;CN=Me;PARTSTAT=DECLINED:mailto:Me@Example.com', 'ATTENDEE;PARTSTAT=ACCEPTED:mailto:other@example.com']),
    vevent(['UID:2', 'SUMMARY:相手が辞退', 'DTSTART;TZID=Asia/Tokyo:20261218T150000', 'DTEND;TZID=Asia/Tokyo:20261218T160000',
      'ATTENDEE;PARTSTAT=ACCEPTED:mailto:me@example.com', 'ATTENDEE;PARTSTAT=DECLINED:mailto:other@example.com']),
  ));
  assert.deepEqual(titles(list), ['相手が辞退']);
});

test('メールアドレス未登録なら辞退の判定はしない', () => {
  const list = read(cal(vevent(['UID:1', 'SUMMARY:会議', 'DTSTART;TZID=Asia/Tokyo:20261218T130000', 'DTEND;TZID=Asia/Tokyo:20261218T140000',
    'ATTENDEE;PARTSTAT=DECLINED:mailto:me@example.com'])), { email: '' });
  assert.deepEqual(titles(list), ['会議']);
});

test('繰り返し予定（RRULE）を展開する', () => {
  const list = read(cal(
    vevent(['UID:w', 'SUMMARY:週次定例', 'DTSTART;TZID=Asia/Tokyo:20260102T100000', 'DTEND;TZID=Asia/Tokyo:20260102T110000', 'RRULE:FREQ=WEEKLY;BYDAY=FR']),
    vevent(['UID:tu', 'SUMMARY:火曜の会', 'DTSTART;TZID=Asia/Tokyo:20260106T100000', 'DTEND;TZID=Asia/Tokyo:20260106T110000', 'RRULE:FREQ=WEEKLY;BYDAY=TU']),
    vevent(['UID:old', 'SUMMARY:終わった繰り返し', 'DTSTART;TZID=Asia/Tokyo:20260102T160000', 'DTEND;TZID=Asia/Tokyo:20260102T170000', 'RRULE:FREQ=WEEKLY;BYDAY=FR;UNTIL=20261201T000000Z']),
    vevent(['UID:dly', 'SUMMARY:毎日の朝会', 'DTSTART;TZID=Asia/Tokyo:20240101T093000', 'DTEND;TZID=Asia/Tokyo:20240101T094500', 'RRULE:FREQ=DAILY']),
  ));
  assert.deepEqual(titles(list), ['毎日の朝会', '週次定例', '毎日の朝会']);
  assert.equal(jst(list[1].start), '2026-12-18T10:00');
  assert.equal(jst(list[2].start), '2026-12-19T09:30');
});

test('除外日（EXDATE）は出さない', () => {
  const list = read(cal(vevent(['UID:w', 'SUMMARY:週次定例', 'DTSTART;TZID=Asia/Tokyo:20260102T100000', 'DTEND;TZID=Asia/Tokyo:20260102T110000',
    'RRULE:FREQ=WEEKLY;BYDAY=FR', 'EXDATE;TZID=Asia/Tokyo:20261218T100000'])));
  assert.deepEqual(titles(list), []);
});

test('繰り返しの中で個別に変更された回（RECURRENCE-ID）は、変更後の時刻と名前で出す', () => {
  const list = read(cal(
    vevent(['UID:w', 'SUMMARY:週次定例', 'DTSTART;TZID=Asia/Tokyo:20260102T100000', 'DTEND;TZID=Asia/Tokyo:20260102T110000', 'RRULE:FREQ=WEEKLY;BYDAY=FR']),
    vevent(['UID:w', 'RECURRENCE-ID;TZID=Asia/Tokyo:20261218T100000', 'SUMMARY:週次定例（時間変更）', 'DTSTART;TZID=Asia/Tokyo:20261218T163000', 'DTEND;TZID=Asia/Tokyo:20261218T170000']),
  ));
  assert.deepEqual(titles(list), ['週次定例（時間変更）']);
  assert.equal(jst(list[0].start), '2026-12-18T16:30');
});

test('別の日から今日に移動された回も拾う。今日から別の日へ移動された回は出さない', () => {
  const list = read(cal(
    vevent(['UID:th', 'SUMMARY:木曜の会', 'DTSTART;TZID=Asia/Tokyo:20260101T100000', 'DTEND;TZID=Asia/Tokyo:20260101T110000', 'RRULE:FREQ=WEEKLY;BYDAY=TH']),
    vevent(['UID:th', 'RECURRENCE-ID;TZID=Asia/Tokyo:20261217T100000', 'SUMMARY:木曜の会（金曜に移動）', 'DTSTART;TZID=Asia/Tokyo:20261218T150000', 'DTEND;TZID=Asia/Tokyo:20261218T160000']),
    vevent(['UID:fr', 'SUMMARY:金曜の会', 'DTSTART;TZID=Asia/Tokyo:20260102T100000', 'DTEND;TZID=Asia/Tokyo:20260102T110000', 'RRULE:FREQ=WEEKLY;BYDAY=FR']),
    vevent(['UID:fr', 'RECURRENCE-ID;TZID=Asia/Tokyo:20261218T100000', 'SUMMARY:金曜の会（来週へ）', 'DTSTART;TZID=Asia/Tokyo:20261222T100000', 'DTEND;TZID=Asia/Tokyo:20261222T110000']),
  ));
  assert.deepEqual(titles(list), ['木曜の会（金曜に移動）']);
});

test('キャンセルされた予定は除く', () => {
  const list = read(cal(vevent(['UID:c', 'SUMMARY:中止', 'STATUS:CANCELLED', 'DTSTART;TZID=Asia/Tokyo:20261218T130000', 'DTEND;TZID=Asia/Tokyo:20261218T140000'])));
  assert.deepEqual(titles(list), []);
});

test('別のタイムゾーンの予定を日本時間に直す', () => {
  const list = read(cal(vevent(['UID:ny', 'SUMMARY:NYとの会議', 'DTSTART;TZID=America/New_York:20261217T200000', 'DTEND;TZID=America/New_York:20261217T210000'])));
  assert.equal(jst(list[0].start), '2026-12-18T10:00', '12月のNYは日本より14時間遅い');
});

test('Meetのリンク：X-GOOGLE-CONFERENCE、なければ説明欄と場所から探す', () => {
  const base = ['DTSTART;TZID=Asia/Tokyo:20261218T130000', 'DTEND;TZID=Asia/Tokyo:20261218T140000'];
  const list = read(cal(
    vevent(['UID:1', 'SUMMARY:a', ...base, 'X-GOOGLE-CONFERENCE:https://meet.google.com/aaa-bbbb-ccc', 'DESCRIPTION:https://meet.google.com/zzz-zzzz-zzz']),
    vevent(['UID:2', 'SUMMARY:b', ...base, 'DESCRIPTION:参加はこちら https://meet.google.com/ddd-eeee-fff です']),
    vevent(['UID:3', 'SUMMARY:c', ...base, 'LOCATION:https://meet.google.com/ggg-hhhh-iii']),
    vevent(['UID:4', 'SUMMARY:d', ...base, 'DESCRIPTION:https://zoom.us/j/123', 'X-GOOGLE-CONFERENCE:https://evil.example.com/x']),
  ));
  assert.deepEqual(list.map((e) => e.meet), [
    'https://meet.google.com/aaa-bbbb-ccc', 'https://meet.google.com/ddd-eeee-fff', 'https://meet.google.com/ggg-hhhh-iii', '',
  ]);
});

test('名前のない予定は「（タイトルなし）」', () => {
  const list = read(cal(vevent(['UID:n', 'DTSTART;TZID=Asia/Tokyo:20261218T130000', 'DTEND;TZID=Asia/Tokyo:20261218T140000'])));
  assert.deepEqual(titles(list), ['（タイトルなし）']);
});

test('iCal として読めない内容はエラーにする', () => {
  assert.throws(() => read('<html>ログインしてください</html>'));
});

test('終日の繰り返し予定は展開せずに飛ばす（古い予定が多くても遅くならない）', () => {
  const many = [];
  for (let i = 0; i < 200; i++) many.push(vevent([`UID:d${i}`, 'SUMMARY:記念日', 'DTSTART;VALUE=DATE:20100101', 'DTEND;VALUE=DATE:20100102', 'RRULE:FREQ=DAILY']));
  const started = Date.now();
  const list = read(cal(...many, vevent(['UID:t', 'SUMMARY:面談', 'DTSTART;TZID=Asia/Tokyo:20261218T140000', 'DTEND;TZID=Asia/Tokyo:20261218T150000'])));
  assert.deepEqual(titles(list), ['面談']);
  assert.ok(Date.now() - started < 2000, `${Date.now() - started}ms`);
});
