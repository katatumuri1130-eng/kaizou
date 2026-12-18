// 画面・バックグラウンド・テストで共用する、計算だけの部品。
(function (root) {
  'use strict';

  const MIN = 60000;
  const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];
  const REFRESH_AFTER_MS = 5 * MIN; // 新しいタブを開いたとき、これ以上たっていれば取り直す
  const URGENT_MS = 10 * MIN;       // 残りがこれを切ったら強調する

  const DEFAULT_SETTINGS = Object.freeze({
    icalUrl: '',
    email: '',
    folderName: '新しいタブ',
    animate: true,
  });

  function isTargetPage(loc) {
    return loc.hostname === 'www.google.com' && (loc.pathname === '/' || loc.pathname === '/webhp');
  }

  const pad2 = (n) => String(n).padStart(2, '0');

  function formatTime(date) {
    return pad2(date.getHours()) + ' : ' + pad2(date.getMinutes());
  }

  function formatDate(date) {
    return `${date.getMonth() + 1}月${date.getDate()}日 ${WEEKDAYS[date.getDay()]}曜日`;
  }

  function msToNextMinute(nowMs) {
    return MIN - (nowMs % MIN);
  }

  // 残り時間の表記。端数は切り上げ（残り26分1秒は「27分」）。
  function remainingLabel(ms) {
    if (ms < MIN) return 'まもなく';
    const total = Math.ceil(ms / MIN);
    if (total < 60) return total + '分';
    const hours = Math.floor(total / 60);
    const minutes = total % 60;
    return hours + '時間' + (minutes ? minutes + '分' : '');
  }

  function dayRange(nowMs) {
    const start = new Date(nowMs);
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return { start: start.getTime(), end: end.getTime() };
  }

  // 今日の予定から、いま出すべき1件を選ぶ。
  // 開始中があればそれ（複数なら開始が遅いほう）。なければ次に始まる予定。どちらもなければ「おわり」。
  function pickCountdown(events, nowMs) {
    const day = dayRange(nowMs);
    const today = (Array.isArray(events) ? events : []).filter((e) => e.end > day.start && e.start < day.end);

    const ongoing = today.filter((e) => e.start <= nowMs && nowMs < e.end).sort((a, b) => b.start - a.start)[0];
    if (ongoing) return { kind: 'now', title: ongoing.title, meet: ongoing.meet || '' };

    const next = today.filter((e) => e.start > nowMs).sort((a, b) => a.start - b.start)[0];
    if (!next) return { kind: 'done' };
    const remaining = next.start - nowMs;
    return {
      kind: 'next',
      title: next.title,
      label: remainingLabel(remaining),
      urgent: remaining < URGENT_MS,
      meet: next.meet || '',
    };
  }

  // lead はグレー、main は白で出す。
  function countdownText(pick) {
    if (pick.kind === 'next') return { lead: '次の予定まで', main: pick.label + '　' + pick.title };
    if (pick.kind === 'now') return { lead: '', main: '開始中：' + pick.title };
    return { lead: '今日の予定はおわり', main: '' };
  }

  // 「g 」「x 」（半角の英小文字と半角空白）で始まる入力だけをコマンドとして扱う。
  function parseCommand(text) {
    const m = /^([gx]) (.*)$/s.exec(String(text == null ? '' : text));
    return m ? { cmd: m[1], query: m[2].trim() } : null;
  }

  function filterCandidates(items, query) {
    const q = String(query || '').trim().toLowerCase();
    return q ? items.filter((item) => String(item.title).toLowerCase().includes(q)) : items.slice();
  }

  function isIcalUrl(url) {
    return /^https:\/\/calendar\.google\.com\/calendar\/ical\/.+\.ics$/.test(String(url || '').trim());
  }

  function needsRefresh(fetchedAt, nowMs) {
    return !fetchedAt || nowMs - fetchedAt >= REFRESH_AFTER_MS;
  }

  /** 取得した予定は「取得した日の0時から2日ぶん」。その範囲に今が入っているか。 */
  function cacheCoversToday(fetchedAt, nowMs) {
    if (!fetchedAt) return false;
    const limit = new Date(fetchedAt);
    limit.setHours(0, 0, 0, 0);
    limit.setDate(limit.getDate() + 2);
    return nowMs < limit.getTime();
  }

  const api = {
    DEFAULT_SETTINGS, isTargetPage, formatTime, formatDate, msToNextMinute, remainingLabel,
    pickCountdown, countdownText, parseCommand, filterCandidates, isIcalUrl, needsRefresh, cacheCoversToday,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RGCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
