// 小窓・中継ページ・テストで共用する計算だけの部品。
(function (root) {
  'use strict';

  const DEFAULTS = Object.freeze({
    pos: Object.freeze({ right: 24, bottom: 24 }),
    collapsed: false,
    calendarId: '',
    enabled: true,
    opacity: 0.9,
  });

  const SIZE = Object.freeze({ width: 320, height: 400, icon: 48 });

  function buildEmbedUrl(calendarId) {
    const id = String(calendarId == null ? '' : calendarId).trim();
    if (!id) return '';
    const params = new URLSearchParams({
      src: id,
      mode: 'AGENDA',
      ctz: 'Asia/Tokyo',
      showTitle: '0',
      showPrint: '0',
      showTabs: '0',
      showCalendars: '0',
      showTz: '0',
    });
    // 末尾の #minical は、見た目を整える対象（小窓の中）であることの目印。
    return 'https://calendar.google.com/calendar/embed?' + params.toString() + '#minical';
  }

  function clampPos(pos, size, viewport) {
    const ok = pos && Number.isFinite(pos.right) && Number.isFinite(pos.bottom);
    const p = ok ? pos : DEFAULTS.pos;
    const fit = (value, max) => Math.min(Math.max(value, 0), Math.max(max, 0));
    return {
      right: fit(p.right, viewport.width - size.width),
      bottom: fit(p.bottom, viewport.height - size.height),
    };
  }

  function isTargetPage(loc) {
    return loc.hostname === 'www.google.com' && (loc.pathname === '/' || loc.pathname === '/webhp');
  }

  function clampOpacity(value) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULTS.opacity;
    return Math.min(Math.max(value, 0.3), 1);
  }

  const api = { DEFAULTS, SIZE, buildEmbedUrl, clampPos, isTargetPage, clampOpacity };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MiniCalCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
