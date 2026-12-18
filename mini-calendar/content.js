// google.com トップページに、Googleカレンダーの小窓を重ねて表示する。
(async () => {
  'use strict';
  const core = globalThis.MiniCalCore;
  if (window.top !== window || !core.isTargetPage(location)) return;

  // 見た目はここの変数で調整できる（YouTubeミニプレイヤーに合わせるときはここを直す）。
  const CSS = `
    :host {
      --mc-radius: 12px;
      --mc-shadow: 0 8px 28px rgba(0, 0, 0, .35), 0 1px 3px rgba(0, 0, 0, .25);
      --mc-bar-bg: rgba(32, 33, 36, .78);
      --mc-bar-fg: #fff;
      --mc-body-bg: rgba(255, 255, 255, .86);
      --mc-btn-size: 28px;
      --mc-btn-hover: rgba(255, 255, 255, .18);
      --mc-blur: blur(10px);
      font: 13px/1.5 system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Yu Gothic UI", sans-serif;
    }
    * { box-sizing: border-box; }
    .panel, .icon { position: absolute; inset: 0; box-shadow: var(--mc-shadow); overflow: hidden; }
    .panel { display: flex; flex-direction: column; border-radius: var(--mc-radius); background: var(--mc-body-bg);
      -webkit-backdrop-filter: var(--mc-blur); backdrop-filter: var(--mc-blur); }
    .handle { flex: none; height: 36px; display: flex; align-items: center; gap: 4px; padding: 0 6px 0 12px;
      background: var(--mc-bar-bg); color: var(--mc-bar-fg); cursor: grab; user-select: none; touch-action: none; }
    .handle.dragging, .icon.dragging { cursor: grabbing; }
    .title { flex: 1; font-size: 12px; letter-spacing: .04em; opacity: .9; }
    button { font: inherit; color: inherit; border: 0; margin: 0; padding: 0; cursor: pointer; background: transparent; }
    .handle button { flex: none; width: var(--mc-btn-size); height: var(--mc-btn-size); border-radius: 50%;
      display: grid; place-items: center; }
    .handle button:hover { background: var(--mc-btn-hover); }
    button:focus-visible { outline: 2px solid #8ab4f8; outline-offset: -2px; }
    svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .body { flex: 1; min-height: 0; position: relative; }
    iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: transparent; }
    .empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 12px; padding: 20px; text-align: center; color: #202124; }
    .open-options { padding: 6px 16px; border-radius: 999px; background: var(--mc-bar-bg); color: var(--mc-bar-fg); }
    .icon { width: 100%; height: 100%; border-radius: 50%; display: grid; place-items: center; background: var(--mc-bar-bg);
      color: var(--mc-bar-fg); -webkit-backdrop-filter: var(--mc-blur); backdrop-filter: var(--mc-blur); cursor: pointer; touch-action: none; }
    .icon svg { width: 22px; height: 22px; }
    [hidden] { display: none !important; }
  `;

  const DRAG_THRESHOLD = 4; // これ未満の動きはクリック扱い
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const ICONS = {
    collapse: ['M5 12h14'],
    close: ['M6 6l12 12', 'M18 6L6 18'],
    calendar: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v4', 'M16 3v4'],
  };

  const stored = await chrome.storage.local.get(core.DEFAULTS);
  const state = {
    pos: stored.pos,
    collapsed: stored.collapsed === true,
    calendarId: String(stored.calendarId || '').trim(),
    enabled: stored.enabled !== false,
    opacity: core.clampOpacity(stored.opacity),
  };
  let closed = false;      // 「閉じる」はこのタブだけ。保存しない
  let viaExtension = false; // ページの制限で直接埋め込めなかったら true
  let ui = null;

  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of ICONS[name]) {
      const path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', d);
      svg.append(path);
    }
    return svg;
  }

  function button(className, label, iconName) {
    return el('button', { className, type: 'button', title: label, ariaLabel: label }, [icon(iconName)]);
  }

  // 拡張機能を更新・再読み込みした後の古いタブでは chrome.* が例外を投げる。
  // そのときも小窓の操作は続けられるよう、失敗は握りつぶす。
  function safely(fn) {
    try {
      const result = fn();
      if (result && typeof result.catch === 'function') result.catch(() => {});
    } catch (_) { /* 拡張機能が無効になった */ }
  }
  const save = (values) => safely(() => chrome.storage.local.set(values));

  const viewport = () => ({
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  });

  // 画面が小窓より小さいときは、つまみとボタンが隠れないよう画面に合わせて縮める。
  function currentSize() {
    if (state.collapsed) return { width: core.SIZE.icon, height: core.SIZE.icon };
    const view = viewport();
    return { width: Math.min(core.SIZE.width, view.width), height: Math.min(core.SIZE.height, view.height) };
  }

  function shownPos() {
    return core.clampPos(state.pos, currentSize(), viewport());
  }

  function setStyle(name, value) {
    ui.host.style.setProperty(name, value, 'important');
  }

  function place(pos = shownPos()) {
    const size = currentSize();
    setStyle('width', size.width + 'px');
    setStyle('height', size.height + 'px');
    setStyle('right', pos.right + 'px');
    setStyle('bottom', pos.bottom + 'px');
  }

  function loadCalendar() {
    if (!ui || state.collapsed) return;
    const hasId = state.calendarId !== '';
    ui.empty.hidden = hasId;
    ui.frame.hidden = !hasId;
    if (!hasId) {
      ui.frame.removeAttribute('src');
      return;
    }
    let url = core.buildEmbedUrl(state.calendarId);
    if (viaExtension) {
      safely(() => { url = chrome.runtime.getURL('frame.html') + '?id=' + encodeURIComponent(state.calendarId); });
    }
    if (ui.frame.getAttribute('src') !== url) ui.frame.src = url;
  }

  function render() {
    ui.host.dataset.state = state.collapsed ? 'collapsed' : 'open';
    ui.panel.hidden = state.collapsed;
    ui.icon.hidden = !state.collapsed;
    setStyle('opacity', String(state.opacity));
    place();
    loadCalendar();
  }

  function setCollapsed(value) {
    state.collapsed = value;
    render();
    save({ collapsed: value });
  }

  // つまみ（とアイコン）をドラッグして移動する。小さな動きは onClick に回す。
  function makeDraggable(target, onClick) {
    let drag = null;
    target.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (target === ui.handle && e.target.closest('button'))) return;
      drag = { x: e.clientX, y: e.clientY, start: shownPos(), moved: false };
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      drag.moved = true;
      target.classList.add('dragging');
      state.pos = { right: drag.start.right - dx, bottom: drag.start.bottom - dy };
      place();
    });
    const finish = (e) => {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      target.classList.remove('dragging');
      if (moved) {
        state.pos = shownPos();
        save({ pos: state.pos });
      } else if (e.type === 'pointerup' && onClick) {
        onClick();
      }
    };
    target.addEventListener('pointerup', finish);
    target.addEventListener('pointercancel', finish);
  }

  function mount() {
    if (ui || closed || !state.enabled || !core.isTargetPage(location)) return;
    const host = el('div', { id: 'mini-calendar-host' });
    const fixed = {
      all: 'initial', position: 'fixed', 'z-index': '2147483647', display: 'block',
      margin: '0', padding: '0', border: '0', 'pointer-events': 'auto',
    };
    for (const [name, value] of Object.entries(fixed)) host.style.setProperty(name, value, 'important');

    const root = host.attachShadow({ mode: 'closed' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];

    const collapseBtn = button('collapse', 'たたむ', 'collapse');
    const closeBtn = button('close', '閉じる', 'close');
    const handle = el('div', { className: 'handle', title: 'ドラッグで移動' }, [
      el('span', { className: 'title', textContent: 'カレンダー' }), collapseBtn, closeBtn,
    ]);
    const frame = el('iframe', { className: 'cal', title: 'Googleカレンダー', hidden: true });
    const optionsBtn = el('button', { className: 'open-options', type: 'button', textContent: '設定を開く' });
    const empty = el('div', { className: 'empty', hidden: true }, [
      el('div', { textContent: '表示するカレンダーがまだ設定されていません。' }), optionsBtn,
    ]);
    const panel = el('div', { className: 'panel' }, [handle, el('div', { className: 'body' }, [frame, empty])]);
    const iconBtn = button('icon', 'カレンダーを開く', 'calendar');
    root.append(panel, iconBtn);

    ui = { host, panel, handle, frame, empty, icon: iconBtn };
    collapseBtn.addEventListener('click', () => setCollapsed(true));
    closeBtn.addEventListener('click', () => { closed = true; unmount(); });
    optionsBtn.addEventListener('click', () => safely(() => chrome.runtime.sendMessage({ type: 'open-options' })));
    // 小窓の iframe がページ側の制限（CSP）で拒否されたら、拡張機能内のページ経由に切り替える。
    // host で受けるのは小窓の中で起きた拒否だけ（ページ自身の iframe の拒否は届かない）。
    host.addEventListener('securitypolicyviolation', (e) => {
      if (viaExtension || !String(e.blockedURI).startsWith('https://calendar.google.com')) return;
      viaExtension = true;
      loadCalendar();
    });
    makeDraggable(handle);
    makeDraggable(iconBtn, () => setCollapsed(false));
    iconBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setCollapsed(false); }
    });

    // 先に枠だけ出し、カレンダーは描画のあとで読み込む（新しいタブの表示を遅らせない）。
    state.collapsed ? (ui.panel.hidden = true) : (ui.icon.hidden = true);
    host.dataset.state = state.collapsed ? 'collapsed' : 'open';
    setStyle('opacity', String(state.opacity));
    place();
    document.documentElement.append(host);
    requestAnimationFrame(() => setTimeout(loadCalendar, 0));
  }

  function unmount() {
    if (!ui) return;
    ui.host.remove();
    ui = null;
  }

  window.addEventListener('resize', () => { if (ui) place(); });

  // 再読み込みなしでページが切り替わったとき（トップ⇔検索結果）も、トップページだけに出す。
  const syncToPage = () => (core.isTargetPage(location) ? mount() : unmount());
  window.addEventListener('popstate', syncToPage);
  window.addEventListener('pageshow', syncToPage);
  if (window.navigation) window.navigation.addEventListener('navigatesuccess', syncToPage);

  // オプション画面での変更を、開いているタブにもすぐ反映する。
  safely(() => chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.opacity) state.opacity = core.clampOpacity(changes.opacity.newValue);
    if (changes.calendarId) state.calendarId = String(changes.calendarId.newValue || '').trim();
    if (changes.enabled) {
      state.enabled = changes.enabled.newValue !== false;
      state.enabled ? mount() : unmount();
    }
    if (ui && (changes.opacity || changes.calendarId)) render();
  }));

  mount();
})();
