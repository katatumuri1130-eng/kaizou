// google.com トップページに、時計・カウントダウン・薔薇と茨の装飾・ボタン・コマンド候補を重ねる。
// Google 本来の部品の消し込みと検索窓の見た目は early.js（＋selectors.js）が受け持つ。
(async () => {
  'use strict';
  const core = globalThis.RGCore;
  const S = globalThis.RG_SELECTORS;
  const deco = globalThis.RGDeco;
  if (window.top !== window || !core.isTargetPage(location)) return;

  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .stage { --white: #F2F2F2; --gray: #B3B3B3; --line: #878787;
      --mincho: "RG Mincho", "Shippori Mincho", "Hiragino Mincho ProN", "Yu Mincho", serif;
      --cinzel: "RG Cinzel", "Cinzel", "Times New Roman", serif;
      --cut: 7px; font-family: var(--mincho); color: var(--white); }
    .stage > * { position: absolute; }
    [hidden] { display: none !important; }

    /* 時計・日付・カウントダウン（検索窓の上） */
    .top { transform: translateY(-100%); display: flex; flex-direction: column; align-items: center; text-align: center; }
    .clock { font: 400 72px/1 var(--cinzel); letter-spacing: .06em; color: var(--white); white-space: nowrap; }
    .date { margin-top: 12px; font: 400 18px/1.3 var(--mincho); letter-spacing: .12em; color: var(--gray); }
    .countdown { margin-top: 18px; min-height: 40px; padding: 4px 10px 0; max-width: 100%; font: 400 16px/1.5 var(--mincho);
      letter-spacing: .06em; display: flex; flex-direction: column; align-items: center; pointer-events: auto; cursor: default; }
    .countdown .text { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .countdown .lead { color: var(--gray); }
    .countdown .lead:not(:empty) + .main:not(:empty) { margin-left: .6em; }
    .countdown .main { color: var(--white); }
    .countdown.clickable { cursor: pointer; }
    .countdown.setup .lead { font-size: 13px; }
    .countdown .thorn-line { display: none; margin-top: 2px; }
    .countdown.urgent .main { color: #FFFFFF; }
    .countdown.urgent .thorn-line { display: block; }
    .countdown.urgent { animation: pulse 2s ease-in-out infinite; }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: .5; } }

    /* 装飾 */
    svg.deco { overflow: visible; pointer-events: none; }
    svg.deco.animate .vine { stroke-dasharray: 1; stroke-dashoffset: 1; animation: draw 1s ease-out forwards; }
    svg.deco.animate .sprout { opacity: 0; animation: appear .3s ease-out forwards; animation-delay: calc(var(--d) * 1s); }
    svg.deco.animate .bloom { transform-box: fill-box; transform-origin: center; transform: scale(0);
      animation: bloom .4s cubic-bezier(.2, .8, .3, 1.25) 1s forwards; }
    @keyframes draw { to { stroke-dashoffset: 0; } }
    @keyframes appear { to { opacity: 1; } }
    @keyframes bloom { to { transform: scale(1); } }

    /* ボタン（検索窓の下） */
    .buttons { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; pointer-events: auto; }
    .buttons > * { height: 40px; min-width: 40px; display: grid; place-items: center; margin: 0; padding: 0; color: var(--white);
      font: 400 14px/1 var(--mincho); letter-spacing: .1em; text-decoration: none; cursor: pointer;
      border: 1px solid var(--line);
      clip-path: polygon(var(--cut) 0, calc(100% - var(--cut)) 0, 100% var(--cut), 100% calc(100% - var(--cut)), calc(100% - var(--cut)) 100%, var(--cut) 100%, 0 calc(100% - var(--cut)), 0 var(--cut));
      background:
        linear-gradient(135deg, transparent calc(50% - 1px), var(--line) calc(50% - 1px), var(--line) calc(50% + 1px), transparent calc(50% + 1px)) left top / var(--cut) var(--cut) no-repeat border-box,
        linear-gradient(45deg, transparent calc(50% - 1px), var(--line) calc(50% - 1px), var(--line) calc(50% + 1px), transparent calc(50% + 1px)) right top / var(--cut) var(--cut) no-repeat border-box,
        linear-gradient(45deg, transparent calc(50% - 1px), var(--line) calc(50% - 1px), var(--line) calc(50% + 1px), transparent calc(50% + 1px)) left bottom / var(--cut) var(--cut) no-repeat border-box,
        linear-gradient(135deg, transparent calc(50% - 1px), var(--line) calc(50% - 1px), var(--line) calc(50% + 1px), transparent calc(50% + 1px)) right bottom / var(--cut) var(--cut) no-repeat border-box,
        rgba(255, 255, 255, .06); }
    .buttons > *:hover, .buttons > *:focus-visible { background-color: rgba(255, 255, 255, .16); outline: none; }
    .buttons .site { width: 40px; }
    .buttons .site img { width: 20px; height: 20px; filter: grayscale(1); }
    .buttons .group { padding: 0 16px; }

    /* コマンドの候補とお知らせ */
    .palette, .toast { pointer-events: auto; background: rgba(20, 20, 20, .9); border: 1px solid var(--line);
      -webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px); font: 400 15px/1.4 var(--mincho); letter-spacing: .06em; }
    .palette .hint { padding: 8px 16px 6px; font-size: 12px; color: var(--gray); border-bottom: 1px solid rgba(135, 135, 135, .4); }
    .palette .item, .palette .none { padding: 9px 16px; }
    .palette .item { color: var(--white); cursor: pointer; }
    .palette .item[aria-selected="true"] { background: rgba(255, 255, 255, .14); }
    .palette .none { color: var(--gray); }
    .toast { padding: 9px 16px; color: var(--white); text-align: center; }

    .still, .still * { animation: none !important; }
  `;

  const el = (tag, props = {}, children = []) => {
    const node = document.createElement(tag);
    Object.assign(node, props);
    node.append(...children);
    return node;
  };

  // 拡張機能を更新した直後の古いタブでは chrome.* が例外を投げる。画面は動かし続ける。
  const safely = async (fn, fallback) => {
    try { return await fn(); } catch (_) { return fallback; }
  };
  const send = (message) => safely(() => chrome.runtime.sendMessage(message));

  // ---- 設定とキャッシュ ----
  // iCal の URL は読まない（「設定済みかどうか」の印 icalSet だけを見る）。
  const KEYS = ['folderName', 'animate', 'calendar', 'icalSet'];
  const stored = await safely(() => chrome.storage.local.get(KEYS), {});
  const state = {
    settings: { folderName: stored.folderName || core.DEFAULT_SETTINGS.folderName, animate: stored.animate !== false },
    configured: stored.icalSet === true,
    calendar: stored.calendar || null,
    bookmarks: { found: false, sites: [], groups: [] },
  };
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const motionOn = () => state.settings.animate !== false && !reduceMotion.matches;

  // ---- 同梱フォント（必要な文字のファイルだけ読み込まれる） ----
  safely(() => {
    const fonts = globalThis.RG_FONTS;
    const url = (file) => `url("${chrome.runtime.getURL('fonts/' + file)}") format("woff2")`;
    document.fonts.add(new FontFace('RG Cinzel', url(fonts.cinzel), { display: 'swap' }));
    for (const face of fonts.mincho) {
      document.fonts.add(new FontFace('RG Mincho', url(face.file), { unicodeRange: face.range, display: 'swap' }));
    }
  });

  // ---- 部品を組み立てる ----
  const host = el('div', { id: 'rg-root' });
  for (const [k, v] of Object.entries({ all: 'initial', position: 'absolute', left: '0', top: '0', width: '0', height: '0', 'z-index': '2', 'pointer-events': 'none' })) {
    host.style.setProperty(k, v, 'important');
  }
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];

  const clock = el('div', { className: 'clock' });
  const date = el('div', { className: 'date' });
  const lead = el('span', { className: 'lead' });
  const main = el('span', { className: 'main' });
  const countdown = el('div', { className: 'countdown' }, [el('div', { className: 'text' }, [lead, main]), deco.thornLine()]);
  const top = el('div', { className: 'top' }, [clock, date, countdown]);
  const buttons = el('div', { className: 'buttons', hidden: true });
  const palette = el('div', { className: 'palette', hidden: true });
  palette.setAttribute('role', 'listbox');
  const toast = el('div', { className: 'toast', hidden: true });
  toast.setAttribute('role', 'status');
  const stage = el('div', { className: 'stage' }, [top, buttons, palette, toast]);
  root.append(stage);
  let decoSvg = null;
  let decoSize = '';
  let firstDeco = true;

  // ---- 時計とカウントダウン ----
  let currentPick = { kind: 'none' };
  function renderTime() {
    const now = new Date();
    clock.textContent = core.formatTime(now);
    date.textContent = core.formatDate(now);
    renderCountdown(now.getTime());
  }

  function renderCountdown(nowMs = Date.now()) {
    const configured = state.configured;
    const hasCache = Boolean(state.calendar && core.cacheCoversToday(state.calendar.fetchedAt, nowMs));
    let text = { lead: '', main: '' };
    currentPick = { kind: 'none' };
    if (!configured) {
      currentPick = { kind: 'setup' };
      text = { lead: '設定から予定を読み込めます', main: '' };
    } else if (hasCache) {
      currentPick = core.pickCountdown(state.calendar.events, nowMs);
      text = core.countdownText(currentPick);
    }
    lead.textContent = text.lead;
    main.textContent = text.main;
    countdown.title = currentPick.meet ? 'Google Meet を開く' : '';
    countdown.classList.toggle('setup', currentPick.kind === 'setup');
    countdown.classList.toggle('urgent', currentPick.kind === 'next' && currentPick.urgent === true);
    const clickable = currentPick.kind === 'setup' || Boolean(currentPick.meet);
    countdown.classList.toggle('clickable', clickable);
    if (clickable) { countdown.setAttribute('role', 'button'); countdown.tabIndex = 0; }
    else { countdown.removeAttribute('role'); countdown.removeAttribute('tabindex'); }
  }

  function pressCountdown() {
    if (currentPick.kind === 'setup') send({ type: 'open-options' });
    else if (currentPick.meet) window.open(currentPick.meet, '_blank', 'noopener');
  }
  countdown.addEventListener('click', pressCountdown);
  countdown.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    pressCountdown();
  });

  let timer = 0;
  function tick() {
    renderTime();
    timer = setTimeout(tick, core.msToNextMinute(Date.now()) + 20);
  }

  // ---- ボタン ----
  function renderButtons() {
    const { sites, groups } = state.bookmarks;
    const order = state.bookmarks.order || [];
    buttons.replaceChildren(...order.map((entry) => {
      if (entry.url) {
        const img = el('img', { alt: '', width: 20, height: 20 });
        safely(() => { img.src = chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(entry.url) + '&size=32'; });
        return el('a', { className: 'site', href: entry.url, title: entry.title, ariaLabel: entry.title }, [img]);
      }
      const button = el('button', { className: 'group', type: 'button', textContent: entry.title });
      button.addEventListener('click', () => openGroup(entry.title));
      return button;
    }));
    buttons.hidden = sites.length + groups.length === 0;
  }

  async function loadBookmarks() {
    const tree = await send({ type: 'bookmarks', folderName: state.settings.folderName });
    state.bookmarks = tree && tree.found ? tree : { found: false, sites: [], groups: [], order: [] };
    renderButtons();
    refreshPalette();
  }

  // ---- タブグループ ----
  let toastTimer = 0;
  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
  }

  async function openGroup(title) {
    const result = await send({ type: 'open-group', title, folderName: state.settings.folderName });
    if (!result || !result.ok) showToast((result && result.message) || `「${title}」を開けませんでした`);
  }

  async function closeGroup(id, title) {
    const result = await send({ type: 'close-group', id });
    if (!result || !result.ok) showToast(`「${title}」を閉じられませんでした`);
  }

  // ---- 検索窓のコマンド（g：グループを開く／x：グループを閉じる） ----
  const HINTS = { g: 'g：タブグループを開く', x: 'x：タブグループを閉じる' };
  const command = { active: null, items: [], index: 0, openGroups: [] };
  let listSeq = 0;
  const searchInput = () => document.querySelector(S.searchInput);

  function candidates(parsed) {
    const source = parsed.cmd === 'g'
      ? state.bookmarks.groups.map((g) => ({ title: g.title }))
      : command.openGroups.map((g) => ({ title: g.title || '（名前なし）', id: g.id }));
    return core.filterCandidates(source, parsed.query);
  }

  // 当てはまる候補があるときだけコマンドとして扱う。無ければ普通の Google 検索に任せる。
  const commandLive = () => Boolean(command.active) && command.items.length > 0;

  function renderPalette() {
    if (!commandLive()) {
      palette.hidden = true;
      document.documentElement.classList.remove('rg-cmd');
      return;
    }
    document.documentElement.classList.add('rg-cmd');
    command.index = Math.min(command.index, Math.max(command.items.length - 1, 0));
    const rows = command.items.map((item, i) => {
      const row = el('div', { className: 'item', textContent: item.title });
      row.setAttribute('role', 'option');
      row.setAttribute('aria-selected', String(i === command.index));
      row.addEventListener('mousedown', (e) => {
        e.preventDefault(); // 検索窓からフォーカスを外さない
        if (e.button !== 0) return;
        command.index = i;
        runCommand();
      });
      return row;
    });
    palette.replaceChildren(el('div', { className: 'hint', textContent: HINTS[command.active.cmd] }), ...rows);
    palette.hidden = false;
  }

  function refreshPalette() {
    command.items = command.active ? candidates(command.active) : [];
    renderPalette();
  }

  function closePalette() {
    command.active = null;
    refreshPalette();
  }

  async function onInput(input) {
    const parsed = core.parseCommand(input.value);
    const wasCmd = command.active && command.active.cmd;
    command.active = parsed;
    if (!parsed) return refreshPalette();
    if (parsed.cmd !== wasCmd) command.index = 0;
    refreshPalette();
    if (parsed.cmd === 'x') {
      // 開いているグループは変わりうるので、打つたびに確かめ直す。
      const seq = ++listSeq;
      const list = (await send({ type: 'list-groups' })) || [];
      if (seq !== listSeq) return;
      command.openGroups = list;
      refreshPalette();
    }
  }

  function clearInput() {
    const input = searchInput();
    closePalette();
    if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function runCommand() {
    const item = command.items[command.index];
    const cmd = command.active && command.active.cmd;
    if (!item) return;
    clearInput();
    if (cmd === 'g') openGroup(item.title);
    else closeGroup(item.id, item.title);
  }

  const isSearchInput = (target) => target instanceof Element && target.matches(S.searchInput);

  window.addEventListener('input', (e) => { if (isSearchInput(e.target)) onInput(e.target); }, true);
  window.addEventListener('focusin', (e) => { if (isSearchInput(e.target)) onInput(e.target); }, true);
  window.addEventListener('focusout', (e) => { if (isSearchInput(e.target)) closePalette(); }, true);
  // コマンド入力中は、Google 側より先にキーを受け取り、Google には渡さない。
  window.addEventListener('keydown', (e) => {
    if (!commandLive() || !isSearchInput(e.target) || e.isComposing || e.keyCode === 229) return;
    const count = command.items.length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (count) command.index = (command.index + (e.key === 'ArrowDown' ? 1 : count - 1)) % count;
      renderPalette();
    } else if (e.key === 'Enter') {
      runCommand();
    } else if (e.key === 'Escape') {
      closePalette();
    } else {
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
  window.addEventListener('submit', (e) => {
    if (commandLive()) { e.preventDefault(); e.stopImmediatePropagation(); }
  }, true);

  // ---- 配置：検索窓の位置と大きさに合わせる ----
  const PLACEHOLDER = 'Googleで検索';

  // ---- 重なる部品を隠す ----
  // Google の画面は人や時期で作りが違う（ログイン中は挨拶文や提案ボタンが出る）。名前に頼らず、
  // 時計〜ボタンの範囲に重なって見えている Google の部品を探して隠す。右上の部品と検索候補は残す。
  const KEEP = [].concat(S.dim, S.suggestions, '#gb', 'header', '[role="listbox"]', '[role="dialog"]', '#rg-root').join(',');
  function hideOverlaps() {
    const box = document.querySelector(S.searchBox);
    if (!box || !host.isConnected || !document.body) return;
    const b = box.getBoundingClientRect();
    const t = top.getBoundingClientRect();
    if (!b.width || !t.height) return;
    const band = { left: b.left - 60, right: b.right + 60, top: t.top, bottom: b.bottom + 44 * (scale || 1) + 100 };
    const visit = (node) => {
      if (node === box || node.matches(KEEP) || /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(node.tagName)) return;
      if (node.contains(box) || node.querySelector(KEEP)) { for (const child of node.children) visit(child); return; }
      if (node.hasAttribute('data-rg-hide')) return;
      const r = node.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (r.right <= band.left || r.left >= band.right || r.bottom <= band.top || r.top >= band.bottom) return;
      const style = getComputedStyle(node);
      if (style.position === 'fixed' || style.visibility === 'hidden') return;
      node.setAttribute('data-rg-hide', '');
    };
    visit(document.body);
  }
  let sweeps = [];

  // 花や文字の大きさは、最初に見た検索窓の高さで決めて固定する（入力が複数行になって窓が伸びても変えない）。
  let scale = 0;
  let observedBox = null;
  function layout() {
    const box = document.querySelector(S.searchBox);
    if (!box || !host.isConnected) return;
    if (box !== observedBox && observer) {
      if (observedBox) observer.unobserve(observedBox);
      observer.observe(box);
      observedBox = box;
    }
    if (!box.hasAttribute('data-rg-box')) {
      for (const old of document.querySelectorAll('[data-rg-box]')) old.removeAttribute('data-rg-box');
      box.setAttribute('data-rg-box', '');
      document.documentElement.classList.add('rg-boxed');
    }
    const input = searchInput();
    if (input && input.getAttribute('placeholder') !== PLACEHOLDER) input.setAttribute('placeholder', PLACEHOLDER);
    // Google 側の部品には「親の背景をそのまま使う」指定のものがあり、四隅の斜め線が写り込む。見つけて止める。
    for (const part of box.querySelectorAll('*:not([data-rg-nobg])')) {
      const image = getComputedStyle(part).backgroundImage;
      if (image.includes('linear-gradient') && image.includes('rgb(135, 135, 135)')) part.setAttribute('data-rg-nobg', '');
    }
    const r = box.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const left = r.left + window.scrollX;
    const topY = r.top + window.scrollY;
    if (!scale) scale = Math.min(1.4, Math.max(0.9, r.height / 44));
    const s = scale;
    const set = (node, x, y, w) => { node.style.left = x + 'px'; node.style.top = y + 'px'; node.style.width = w + 'px'; };

    set(top, left - 60, topY - 50 * s, r.width + 120);
    set(buttons, left, topY + r.height + 44 * s, r.width);
    set(palette, left, topY + r.height + 6, r.width);
    set(toast, left, topY + r.height + 6, r.width);

    const size = Math.round(r.width) + 'x' + Math.round(r.height);
    if (size !== decoSize) {
      decoSize = size;
      const next = deco.build(r.width, r.height, s);
      if (firstDeco && motionOn()) {
        next.classList.add('animate');
        setTimeout(() => next.classList.remove('animate'), 1800);
      }
      firstDeco = false;
      if (decoSvg) decoSvg.replaceWith(next); else stage.prepend(next);
      decoSvg = next;
    }
    decoSvg.style.left = left + 'px';
    decoSvg.style.top = topY + 'px';
  }

  function applyMotion() {
    stage.classList.toggle('still', !motionOn());
  }

  // ---- 表示する／外す ----
  let observer = null;
  let watcher = 0;
  function mount() {
    if (host.isConnected) return;
    // 検索窓が見つからない（Google の作りが変わった）ときは、何も変えない。
    if (!document.querySelector(S.searchBox)) return;
    document.documentElement.classList.add('rg-on');
    const input = searchInput();
    if (input) input.setAttribute('placeholder', PLACEHOLDER);
    applyMotion();
    document.documentElement.append(host);
    tick();
    observer = new ResizeObserver(layout);
    observedBox = null;
    if (document.body) observer.observe(document.body);
    layout();
    // 大きさが変わらず位置だけ動いた場合（上に帯が出たなど）にも合わせ直す。
    watcher = setInterval(() => { if (document.visibilityState === 'visible') layout(); }, 500);
    // 挨拶文などは少し遅れて出てくるので、開いてしばらくの間だけ探す（あとから開く Google の窓は隠さない）。
    sweeps = [0, 300, 1000, 2500, 5000].map((ms) => setTimeout(hideOverlaps, ms));
    loadBookmarks();
    send({ type: 'ensure-fresh' });
  }

  function unmount() {
    clearTimeout(timer);
    clearInterval(watcher);
    sweeps.forEach(clearTimeout);
    if (observer) observer.disconnect();
    command.active = null;
    command.items = [];
    document.documentElement.classList.remove('rg-on', 'rg-cmd', 'rg-boxed');
    host.remove();
  }

  // 再読み込みなしでページが切り替わっても、トップページだけに出す。
  const sync = () => (core.isTargetPage(location) ? mount() : unmount());
  window.addEventListener('popstate', sync);
  window.addEventListener('pageshow', (e) => {
    sync();
    // 「戻る」で前の画面がそのまま復元されたときは、時計・予定・ボタンを新しくする。
    if (e.persisted && host.isConnected) {
      clearTimeout(timer);
      tick();
      loadBookmarks();
      send({ type: 'ensure-fresh' });
    }
  });
  if (window.navigation) window.navigation.addEventListener('navigatesuccess', sync);
  window.addEventListener('resize', layout);
  reduceMotion.addEventListener('change', applyMotion);
  // 別のタブから戻ってきたとき、時計と残り時間をすぐ合わせ直す。
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && host.isConnected) { clearTimeout(timer); tick(); }
  });

  safely(() => chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.folderName) state.settings.folderName = changes.folderName.newValue || core.DEFAULT_SETTINGS.folderName;
    if (changes.animate) state.settings.animate = changes.animate.newValue !== false;
    if (changes.icalSet) state.configured = changes.icalSet.newValue === true;
    if (changes.calendar) state.calendar = changes.calendar.newValue || null;
    if (changes.calendar || changes.icalSet) renderCountdown();
    if (changes.animate) applyMotion();
    if (changes.folderName || changes.bookmarksRev) loadBookmarks();
  }));

  // 検索窓がまだ無ければ、出てくるまで少し待つ。
  if (document.querySelector(S.searchBox)) {
    mount();
  } else {
    const wait = new MutationObserver(() => {
      if (!document.querySelector(S.searchBox)) return;
      wait.disconnect();
      mount();
    });
    wait.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => {
      wait.disconnect();
      mount();
      if (!host.isConnected) document.documentElement.classList.remove('rg-on'); // 見つからなければ元のページのまま
    }, 3000);
  }
})();
