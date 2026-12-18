// iCal（.ics）の文字列から、今日と明日の予定を取り出す。
// 繰り返し（RRULE）、除外日（EXDATE）、個別に変更された回（RECURRENCE-ID）、タイムゾーンを展開する。
import ICAL from '../vendor/ical.min.js';

const MEET_URL = /https:\/\/meet\.google\.com\/[a-z0-9-]+/i;
const MAX_STEPS = 100000; // 壊れた繰り返しで止まらなくなるのを防ぐ

function isDeclined(component, email) {
  if (!email) return false;
  return component.getAllProperties('attendee').some((p) => {
    const address = String(p.getFirstValue() || '').replace(/^mailto:/i, '').toLowerCase();
    return address === email && String(p.getParameter('partstat') || '').toUpperCase() === 'DECLINED';
  });
}

function meetLink(component) {
  const text = (name) => String(component.getFirstPropertyValue(name) || '');
  const conference = MEET_URL.exec(text('x-google-conference'));
  if (conference && text('x-google-conference').startsWith(conference[0])) return conference[0];
  const found = MEET_URL.exec(text('description')) || MEET_URL.exec(text('location'));
  return found ? found[0] : '';
}

/**
 * @param {string} icsText
 * @param {{now: Date, email?: string}} options
 * @returns {{title: string, start: number, end: number, meet: string}[]} 今日0時から2日ぶん、開始時刻の順
 */
export function readEvents(icsText, { now, email = '' }) {
  const calendar = new ICAL.Component(ICAL.parse(icsText));
  if (calendar.name !== 'vcalendar') throw new Error('not-ical');
  for (const tz of calendar.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(tz);

  const me = String(email || '').trim().toLowerCase();
  const windowStart = new Date(now);
  windowStart.setHours(0, 0, 0, 0);
  const windowEnd = new Date(windowStart);
  windowEnd.setDate(windowEnd.getDate() + 2);
  const from = windowStart.getTime();
  const to = windowEnd.getTime();

  const out = [];
  // 1回ぶんの予定を、条件に合えば結果に加える。
  const add = (component, startTime, endTime) => {
    if (!startTime || startTime.isDate) return; // 終日は除く
    if (String(component.getFirstPropertyValue('status') || '').toUpperCase() === 'CANCELLED') return;
    if (isDeclined(component, me)) return;
    const start = startTime.toJSDate().getTime();
    const end = endTime ? endTime.toJSDate().getTime() : start;
    if (!(end > from && start < to) && !(start === end && start >= from && start < to)) return;
    out.push({
      title: String(component.getFirstPropertyValue('summary') || '').trim() || '（タイトルなし）',
      start,
      end,
      meet: meetLink(component),
    });
  };

  const masters = [];
  const exceptions = new Map(); // UID → 個別に変更された回
  for (const vevent of calendar.getAllSubcomponents('vevent')) {
    if (vevent.hasProperty('recurrence-id')) {
      const uid = String(vevent.getFirstPropertyValue('uid'));
      if (!exceptions.has(uid)) exceptions.set(uid, []);
      exceptions.get(uid).push(vevent);
    } else {
      masters.push(vevent);
    }
  }

  // 個別に変更された回は、変更後の日時でそのまま判定する（別の日から今日へ移動された回も拾える）。
  for (const list of exceptions.values()) {
    for (const vevent of list) {
      const event = new ICAL.Event(vevent);
      add(vevent, event.startDate, event.endDate);
    }
  }

  for (const vevent of masters) {
    const uid = String(vevent.getFirstPropertyValue('uid'));
    const event = new ICAL.Event(vevent, { exceptions: exceptions.get(uid) || [] });
    if (!event.startDate || event.startDate.isDate) continue; // 終日の予定は展開する前に飛ばす
    if (!event.isRecurring()) {
      add(vevent, event.startDate, event.endDate);
      continue;
    }
    const iterator = event.iterator();
    for (let step = 0; step < MAX_STEPS; step++) {
      const next = iterator.next();
      if (!next || next.toJSDate().getTime() >= to) break;
      const occurrence = event.getOccurrenceDetails(next);
      if (occurrence.item !== event) continue; // 変更された回は上で処理済み
      add(vevent, occurrence.startDate, occurrence.endDate);
    }
  }

  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title, 'ja'));
}
