// google.com トップページに、時計・カウントダウン・薔薇と茨の装飾・ボタン・コマンド候補を重ねる。
// Google 本来の部品の消し込みと検索窓の見た目は early.js（＋selectors.js）が受け持つ。
(async () => {
  'use strict';
  const core = globalThis.RGCore;
  const S = globalThis.RG_SELECTORS;
  const deco = globalThis.RGDeco;
  const sp = globalThis.RGSpotifyCore;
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

    /* Spotify の曲名が流れる帯（画面の一番下に固定） */
    .stage > .band { position: fixed; left: 0; right: 0; bottom: 0; height: 44px; display: flex; align-items: center; padding: 0 16px 0 12px;
      background: rgba(20, 20, 20, .5); pointer-events: auto; color: var(--white); font: 400 15px/1 var(--mincho); letter-spacing: .08em; }
    /* 上のふちの細い茨の線 */
    .band .edge { position: absolute; left: 0; right: 0; top: -9px; height: 10px; pointer-events: none;
      background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='168' height='10' viewBox='0 0 168 10'%3E%3Cpath d='M0 9.5H168' stroke='%23878787'/%3E%3Cpath d='M22 9L26 1L27.5 9Z M84 9L81.5 4L79.5 9Z M133 9L137 2.5L138 9Z' fill='%23B3B3B3'/%3E%3C/svg%3E") repeat-x left bottom; }
    .band a { color: inherit; text-decoration: none; display: flex; align-items: center; outline: none; }
    .band a:focus-visible { outline: 1px solid var(--white); outline-offset: 2px; }
    /* ジャケットは Spotify の決まりどおり：色を変えない、切り抜かない、上に何も重ねない、角は4px */
    .band .art { flex: none; }
    .band .art img { display: block; width: 28px; height: 28px; object-fit: contain; border-radius: 4px; }
    .band .brand { flex: none; margin: 0 12px; }
    .band .brand svg { display: block; width: 24px; height: auto; }
    .band .track { position: relative; flex: 1; min-width: 0; height: 100%; overflow: hidden; white-space: nowrap; }
    .band .ghost { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: hidden; display: flex; align-items: center; }
    .band .ghost > span { display: inline-flex; align-items: center; flex: none; }
    .band .run { display: inline-flex; align-items: center; will-change: transform; }
    .band .unit { display: inline-flex; align-items: center; flex: none; }
    .band .sep { flex: none; margin: 0 28px; }
    .band.paused .run, .band.paused .ghost { opacity: .55; }
    /* 操作ボタン：マウスを乗せたときだけ、帯の右側に出す（ジャケットには重ねない） */
    .band .controls { position: absolute; right: 0; top: 0; height: 100%; display: flex; align-items: center; gap: 4px; padding: 0 14px 0 56px;
      background: linear-gradient(to right, transparent, rgba(20, 20, 20, .97) 44px); opacity: 0; pointer-events: none; transition: opacity .15s; }
    .band.hover .controls, .band:has(.controls :focus-visible) .controls { opacity: 1; pointer-events: auto; }
    .band .controls button { width: 34px; height: 34px; display: grid; place-items: center; margin: 0; padding: 0; border: 0; background: none; color: var(--white); cursor: pointer; }
    .band .controls button:hover:not(:disabled), .band .controls button:focus-visible { background: rgba(255, 255, 255, .14); outline: none; }
    .band .controls button:disabled { opacity: .35; cursor: default; }
    .band .controls svg { display: block; width: 20px; height: 20px; }
    .band .controls path { fill: none; stroke: var(--white); stroke-width: 1.3; stroke-linejoin: round; stroke-linecap: round; }
    /* いいね：Spotify が配っているアイコンの形のまま、色は白 */
    .band .controls .like svg { width: 22px; height: 22px; }
    .band .controls .like path { fill: #FFFFFF; stroke: none; }
    .band .note { margin-right: 10px; font: 400 13px/1 var(--mincho); letter-spacing: .06em; color: var(--white); white-space: nowrap; }
    .band.still .run { display: block; overflow: hidden; text-overflow: ellipsis; }

    .still, .still * { animation: none !important; }
  `;

  // Spotify 公式の白いアイコン（配布されている形のまま）
  const SPOTIFY_ICON = 'm122.37,3.31C61.99.91,11.1,47.91,8.71,108.29c-2.4,60.38,44.61,111.26,104.98,113.66,60.38,2.4,111.26-44.6,113.66-104.98C229.74,56.59,182.74,5.7,122.37,3.31Zm46.18,160.28c-1.36,2.4-4.01,3.6-6.59,3.24-.79-.11-1.58-.37-2.32-.79-14.46-8.23-30.22-13.59-46.84-15.93-16.62-2.34-33.25-1.53-49.42,2.4-3.51.85-7.04-1.3-7.89-4.81-.85-3.51,1.3-7.04,4.81-7.89,17.78-4.32,36.06-5.21,54.32-2.64,18.26,2.57,35.58,8.46,51.49,17.51,3.13,1.79,4.23,5.77,2.45,8.91Zm14.38-28.72c-2.23,4.12-7.39,5.66-11.51,3.43-16.92-9.15-35.24-15.16-54.45-17.86-19.21-2.7-38.47-1.97-57.26,2.16-1.02.22-2.03.26-3.01.12-3.41-.48-6.33-3.02-7.11-6.59-1.01-4.58,1.89-9.11,6.47-10.12,20.77-4.57,42.06-5.38,63.28-2.4,21.21,2.98,41.46,9.62,60.16,19.74,4.13,2.23,5.66,7.38,3.43,11.51Zm15.94-32.38c-2.1,4.04-6.47,6.13-10.73,5.53-1.15-.16-2.28-.52-3.37-1.08-19.7-10.25-40.92-17.02-63.07-20.13-22.15-3.11-44.42-2.45-66.18,1.97-5.66,1.15-11.17-2.51-12.32-8.16-1.15-5.66,2.51-11.17,8.16-12.32,24.1-4.89,48.74-5.62,73.25-2.18,24.51,3.44,47.99,10.94,69.81,22.29,5.12,2.66,7.11,8.97,4.45,14.09Z';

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
  const KEYS = ['folderName', 'animate', 'calendar', 'icalSet', 'tickerSpeed', 'tickerScroll', 'spotifyStatus'];
  const stored = await safely(() => chrome.storage.local.get(KEYS), {});
  const state = {
    settings: { folderName: stored.folderName || core.DEFAULT_SETTINGS.folderName, animate: stored.animate !== false,
      tickerSpeed: stored.tickerSpeed || 'normal', tickerScroll: stored.tickerScroll !== false },
    configured: stored.icalSet === true,
    spotifyOn: Boolean(stored.spotifyStatus && stored.spotifyStatus.state === 'connected'),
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
  // Spotify の帯：ジャケット、Spotify のアイコン（表示が決まり）、流れる曲名。押すと Spotify でその曲を開く。
  const artImg = el('img', { alt: '', referrerPolicy: 'no-referrer', draggable: false });
  const artLink = el('a', { className: 'art', title: 'OPEN SPOTIFY' }, [artImg]);
  const brand = el('a', { className: 'brand', title: 'OPEN SPOTIFY', ariaLabel: 'OPEN SPOTIFY' });
  {
    const NS = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(NS, 'svg');
    icon.setAttribute('viewBox', '0 0 236.05 225.25');
    icon.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(NS, 'path');
    shape.setAttribute('fill', '#fff');
    shape.setAttribute('d', SPOTIFY_ICON);
    icon.append(shape);
    brand.append(icon);
  }
  const run = el('span', { className: 'run' });
  const trackLink = el('a', { className: 'track' }, [run]);
  // 操作ボタン（細い線のアイコン）
  const ICONS = {
    prev: 'M6 5v10M15 5l-7 5 7 5z',
    next: 'M14 5v10M5 5l7 5-7 5z',
    play: 'M7 4.5l9 5.5-9 5.5z',
    pause: 'M7.5 5v10M12.5 5v10',
  };
  const lineIcon = (name) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 20');
    svg.setAttribute('aria-hidden', 'true');
    const shape = document.createElementNS(NS, 'path');
    shape.setAttribute('d', ICONS[name]);
    svg.append(shape);
    return svg;
  };
  const controlButton = (action, label, icon) => {
    const button = el('button', { type: 'button', ariaLabel: label, title: label }, [lineIcon(icon)]);
    button.dataset.action = action;
    button.addEventListener('click', (event) => { if (event.isTrusted) pressControl(action); }); // ページ側のスクリプトが作ったクリックは受けない
    return button;
  };
  const prevButton = controlButton('prev', '前の曲', 'prev');
  const toggleButton = controlButton('toggle', '一時停止', 'pause');
  const nextButton = controlButton('next', '次の曲', 'next');
  // いいねのアイコン（Spotify 配布の形。まだ＝丸に＋、済み＝丸にチェック）
  const LIKE_ICONS = { like: ["M67.4941 16.875C60.846 16.875 54.2629 18.1845 48.1208 20.7286C41.9787 23.2727 36.3978 27.0018 31.6969 31.7027C26.9959 36.4037 23.2669 41.9845 20.7227 48.1267C18.1786 54.2688 16.8691 60.8518 16.8691 67.5C16.8691 74.1482 18.1786 80.7312 20.7227 86.8734C23.2669 93.0155 26.9959 98.5963 31.6969 103.297C36.3978 107.998 41.9787 111.727 48.1208 114.271C54.2629 116.816 60.846 118.125 67.4941 118.125C80.9207 118.125 93.7974 112.791 103.291 103.297C112.785 93.8032 118.119 80.9266 118.119 67.5C118.119 54.0734 112.785 41.1967 103.291 31.7027C93.7974 22.2087 80.9207 16.875 67.4941 16.875ZM5.61914 67.5C5.61914 33.3281 33.3223 5.625 67.4941 5.625C101.666 5.625 129.369 33.3281 129.369 67.5C129.369 101.672 101.666 129.375 67.4941 129.375C33.3223 129.375 5.61914 101.672 5.61914 67.5Z", "M101.244 67.5C101.244 68.9918 100.651 70.4226 99.5966 71.4775C98.5417 72.5324 97.111 73.125 95.6191 73.125H73.1191V95.625C73.1191 97.1168 72.5265 98.5476 71.4716 99.6025C70.4167 100.657 68.986 101.25 67.4941 101.25C66.0023 101.25 64.5715 100.657 63.5167 99.6025C62.4618 98.5476 61.8691 97.1168 61.8691 95.625V73.125H39.3691C37.8773 73.125 36.4466 72.5324 35.3917 71.4775C34.3368 70.4226 33.7441 68.9918 33.7441 67.5C33.7441 66.0082 34.3368 64.5774 35.3917 63.5225C36.4466 62.4676 37.8773 61.875 39.3691 61.875H61.8691V39.375C61.8691 37.8832 62.4618 36.4524 63.5167 35.3975C64.5715 34.3426 66.0023 33.75 67.4941 33.75C68.986 33.75 70.4167 34.3426 71.4716 35.3975C72.5265 36.4524 73.1191 37.8832 73.1191 39.375V61.875H95.6191C97.111 61.875 98.5417 62.4676 99.5966 63.5225C100.651 64.5774 101.244 66.0082 101.244 67.5Z"], liked: ["M5.625 67.5C5.625 33.3281 33.3281 5.625 67.5 5.625C101.672 5.625 129.375 33.3281 129.375 67.5C129.375 101.672 101.672 129.375 67.5 129.375C33.3281 129.375 5.625 101.672 5.625 67.5ZM97.8638 54.1125C98.8631 53.0468 99.4086 51.6342 99.3848 50.1735C99.3611 48.7128 98.77 47.3186 97.7367 46.2859C96.7033 45.2533 95.3087 44.6632 93.8479 44.6405C92.3872 44.6178 90.975 45.1643 89.91 46.1644L56.0981 79.9706L45.4444 69.3225C44.3835 68.2979 42.9626 67.7309 41.4877 67.7437C40.0129 67.7565 38.6021 68.3481 37.5591 69.391C36.5162 70.4339 35.9247 71.8448 35.9118 73.3196C35.899 74.7945 36.466 76.2154 37.4906 77.2763L56.0981 95.8838L97.8638 54.1181V54.1125Z"] };
  const likeIcon = (name) => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 135 135');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of LIKE_ICONS[name]) {
      const shape = document.createElementNS(NS, 'path');
      shape.setAttribute('d', d);
      svg.append(shape);
    }
    return svg;
  };
  const likeButton = el('button', { type: 'button', className: 'like', hidden: true });
  likeButton.addEventListener('click', (event) => { if (event.isTrusted) pressLike(); });
  const note = el('span', { className: 'note', hidden: true });
  note.setAttribute('role', 'status');
  const controls = el('div', { className: 'controls' }, [note, prevButton, toggleButton, nextButton, likeButton]);
  const band = el('div', { className: 'band', hidden: true }, [el('div', { className: 'edge' }), artLink, brand, trackLink, controls]);
  const stage = el('div', { className: 'stage' }, [top, buttons, palette, toast, band]);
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

  // ---- Spotify の帯 ----
  // 今の曲は拡張機能の裏側から届く（ここからは Spotify に問い合わせない。認証の情報も持たない）。
  const BAND_HEIGHT = 44;
  let bandView = null;
  let bandFits = true;
  let tickerKey = '';
  let ticker = null; // 流れる動き
  let ghost = null; // 曲が変わったとき、左へ流れ去っていく前の曲名
  let ghostMove = null;
  let tickerSize = '';
  let hovering = false;
  const scrollOn = () => motionOn() && state.settings.tickerScroll !== false;
  const bandPlaying = () => Boolean(bandView && bandView.playing);

  function applyPause() {
    const stop = hovering || !bandPlaying();
    for (const move of [ticker, ghostMove]) {
      if (move && move.playState !== 'finished') { if (stop) move.pause(); else move.play(); }
    }
  }
  function dropGhost() {
    if (ghostMove) ghostMove.cancel();
    if (ghost) ghost.remove();
    ghost = ghostMove = null;
  }

  // 曲名と飾りの組を、帯の幅が埋まるだけ並べて、1組ぶん左へ流すのを繰り返す（途切れない）。
  // 1組の幅に比例した時間をかけるので、曲名の長さが違っても速さは同じ。
  function startTicker(fromRight) {
    // 曲が変わったときは、いま流れている曲名をその位置のまま切り離し、左へ流し出す。
    const flowing = fromRight && ticker && !band.hidden && scrollOn() && bandPlaying() && !hovering;
    const offset = flowing ? new DOMMatrixReadOnly(getComputedStyle(run).transform).m41 : 0;
    dropGhost();
    if (flowing) {
      const old = el('span', {}, [...run.children]);
      old.style.transform = `translateX(${offset}px)`;
      ghost = el('span', { className: 'ghost' }, [old]);
    }
    if (ticker) { ticker.cancel(); ticker = null; }
    const still = !scrollOn();
    band.classList.toggle('still', still);
    if (band.hidden || !bandView) return;
    const text = sp.tickerText(bandView);
    if (still) { run.replaceChildren(el('span', { className: 't', textContent: text })); return; }
    const unit = () => el('span', { className: 'unit' }, [el('span', { className: 't', textContent: text }), deco.mark(14)]);
    const first = unit();
    run.replaceChildren(first);
    const unitWidth = first.getBoundingClientRect().width;
    const width = trackLink.clientWidth;
    tickerSize = Math.round(unitWidth) + 'x' + width;
    if (!unitWidth || !width) { dropGhost(); return; }
    for (let i = Math.ceil(width / unitWidth) + 1; i > 0; i--) run.append(unit());
    const speed = state.settings.tickerSpeed;
    const loop = () => {
      ticker = run.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-unitWidth}px)` }], { duration: sp.loopMs(unitWidth, speed), iterations: Infinity });
      applyPause();
    };
    // 曲が変わったら、新しい曲名が右端から流れてくる。前の曲名は同じ速さで左へ流れ去る（帯が空にならない）。
    if (ghost) {
      const duration = sp.loopMs(width, speed);
      trackLink.append(ghost);
      ghostMove = ghost.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-width}px)` }], { duration });
      ghostMove.onfinish = dropGhost;
      ticker = run.animate([{ transform: `translateX(${width}px)` }, { transform: 'translateX(0)' }], { duration });
      ticker.onfinish = loop;
    } else {
      loop();
    }
  }

  function updateBand() {
    const show = Boolean(bandView) && bandFits;
    if (band.hidden !== show) return;
    band.hidden = !show;
    if (show) startTicker(false);
    else { dropGhost(); if (ticker) { ticker.cancel(); ticker = null; } }
  }

  // ボタンを押したら、まずここで表示を変える。裏側が Spotify に伝え、失敗したら元に戻して短く知らせる。
  let serverView = null; // 裏側から届いた最後の内容
  let noteTimer = 0;
  function showNote(message) {
    note.textContent = message;
    note.hidden = false;
    clearTimeout(noteTimer);
    noteTimer = setTimeout(() => { note.hidden = true; }, 3500);
  }
  async function pressControl(action) {
    if (!bandView) return;
    if (action === 'toggle') drawBand({ ...bandView, playing: !bandView.playing });
    const result = await send({ type: 'spotify-command', action });
    if (result && result.ok) return;
    drawBand(serverView);
    showNote(result && result.error === 'limited' ? '少し待ってからお試しください' : '操作できませんでした');
  }

  async function pressLike() {
    if (!bandView || typeof bandView.liked !== 'boolean') return;
    const want = !bandView.liked;
    drawBand({ ...bandView, liked: want });
    showNote(sp.likedMessage(bandView.uri, want));
    const result = await send({ type: 'spotify-like' });
    if (result && result.ok) return;
    drawBand(serverView);
    showNote(result && result.error === 'limited' ? '少し待ってからお試しください' : '変更できませんでした');
  }

  function renderBand(view) {
    serverView = view;
    drawBand(view);
  }

  function drawBand(view) {
    bandView = view && /^spotify:(track|episode):[A-Za-z0-9]+$/.test(view.uri || '') ? view : null;
    if (!bandView) { tickerKey = ''; updateBand(); return; }
    for (const link of [artLink, brand, trackLink]) link.href = bandView.uri;
    const art = /^https:\/\//.test(bandView.art || '') ? bandView.art : '';
    artLink.hidden = !art;
    if (art && artImg.getAttribute('src') !== art) artImg.src = art;
    const text = sp.tickerText(bandView);
    trackLink.title = text;
    band.classList.toggle('paused', !bandView.playing);
    const toggleLabel = bandView.playing ? '一時停止' : '再生';
    if (toggleButton.getAttribute('aria-label') !== toggleLabel) {
      toggleButton.ariaLabel = toggleButton.title = toggleLabel;
      toggleButton.replaceChildren(lineIcon(bandView.playing ? 'pause' : 'play'));
    }
    const can = bandView.can || {};
    prevButton.disabled = can.prev === false;
    toggleButton.disabled = can.toggle === false;
    nextButton.disabled = can.next === false;
    // いいね：お気に入りかどうかが分かっているときだけ出す
    const known = typeof bandView.liked === 'boolean';
    likeButton.hidden = !known;
    const likeName = bandView.liked ? 'liked' : 'like';
    if (known && likeButton.dataset.state !== likeName) {
      likeButton.dataset.state = likeName;
      likeButton.ariaLabel = likeButton.title = bandView.liked ? 'お気に入りから削除' : 'お気に入りに追加';
      likeButton.setAttribute('aria-pressed', String(bandView.liked));
      likeButton.replaceChildren(likeIcon(likeName));
    }
    const changed = text !== tickerKey;
    tickerKey = text;
    const wasHidden = band.hidden;
    updateBand();
    if (changed && !wasHidden && !band.hidden) startTicker(true);
    else applyPause();
  }

  band.addEventListener('mouseenter', () => { hovering = true; band.classList.add('hover'); applyPause(); });
  band.addEventListener('mouseleave', () => { hovering = false; band.classList.remove('hover'); applyPause(); });

  // Google の画面の左に縦長の列（サイドバー）があれば、その右端。帯がその中身を隠さないようにする。
  function sidebarRight() {
    let right = 0;
    for (let n = document.elementFromPoint(6, window.innerHeight / 2); n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
      const q = n.getBoundingClientRect();
      if (q.left <= 1 && q.width >= 48 && q.width <= window.innerWidth * 0.4 && q.height >= window.innerHeight * 0.6) right = Math.max(right, q.right);
    }
    return right;
  }

  function layoutBand(lowest) {
    bandFits = lowest + 8 <= window.innerHeight - BAND_HEIGHT;
    band.style.left = Math.round(sidebarRight()) + 'px';
    updateBand();
    // 文字の幅（フォントの読み込み後など）や帯の幅が変わったら、流れを作り直す。
    if (ticker && !band.hidden && run.firstElementChild) {
      const size = Math.round(run.firstElementChild.getBoundingClientRect().width) + 'x' + trackLink.clientWidth;
      if (size !== tickerSize) startTicker(false);
    }
  }

  // 見えている間だけ、裏側とつなぐ（つながっている新しいタブがある間だけ、裏側が Spotify に確かめる）。
  // Spotify に未接続のときは、つながない（裏側をむだに起こさない）。
  let port = null;
  let pingTimer = 0;
  let reopenTimer = 0;
  function openPort() {
    clearTimeout(reopenTimer);
    if (port || !state.spotifyOn || !host.isConnected || document.visibilityState !== 'visible') return;
    let opened;
    try { opened = chrome.runtime.connect({ name: 'spotify' }); } catch (_) { renderBand(null); return; } // 拡張機能が更新・停止された
    port = opened;
    opened.onMessage.addListener((message) => {
      if (port !== opened || !message) return;
      if (message.off) { closePort(); renderBand(null); return; }
      if (message.ping) {
        // Chrome は、30秒何も届かないと拡張機能の裏側を休ませる。見えている間は合図を送って、起こしたままにする。
        clearInterval(pingTimer);
        pingTimer = setInterval(() => { try { opened.postMessage({ ping: 1 }); } catch (_) { /* 切れた。下の onDisconnect がつなぎ直す */ } }, Math.max(50, Number(message.ping) || 20000));
        return;
      }
      renderBand(message.view);
    });
    opened.onDisconnect.addListener(() => {
      if (port !== opened) return; // 古いつながりの知らせ
      clearInterval(pingTimer);
      port = null;
      clearTimeout(reopenTimer);
      reopenTimer = setTimeout(openPort, 3000);
    });
  }
  function closePort() {
    clearTimeout(reopenTimer);
    clearInterval(pingTimer);
    if (!port) return;
    const closing = port;
    port = null;
    try { closing.disconnect(); } catch (_) { /* もう切れている */ }
  }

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

    // 帯は、検索窓の飾りやボタンと重なるほど画面が低いときは出さない。
    layoutBand(buttons.hidden ? r.bottom + 34 * s : buttons.getBoundingClientRect().bottom);
  }

  function applyMotion() {
    stage.classList.toggle('still', !motionOn());
    startTicker(false);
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
    openPort();
  }

  function unmount() {
    clearTimeout(timer);
    clearInterval(watcher);
    sweeps.forEach(clearTimeout);
    closePort();
    renderBand(null);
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
    if (document.visibilityState === 'visible' && host.isConnected) { clearTimeout(timer); tick(); openPort(); }
    else closePort();
  });

  safely(() => chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.folderName) state.settings.folderName = changes.folderName.newValue || core.DEFAULT_SETTINGS.folderName;
    if (changes.animate) state.settings.animate = changes.animate.newValue !== false;
    if (changes.icalSet) state.configured = changes.icalSet.newValue === true;
    if (changes.calendar) state.calendar = changes.calendar.newValue || null;
    if (changes.calendar || changes.icalSet) renderCountdown();
    if (changes.spotifyStatus) {
      state.spotifyOn = Boolean(changes.spotifyStatus.newValue && changes.spotifyStatus.newValue.state === 'connected');
      if (state.spotifyOn) openPort();
      else { closePort(); renderBand(null); }
    }
    if (changes.tickerSpeed) state.settings.tickerSpeed = changes.tickerSpeed.newValue || 'normal';
    if (changes.tickerScroll) state.settings.tickerScroll = changes.tickerScroll.newValue !== false;
    if (changes.animate) applyMotion();
    else if (changes.tickerSpeed || changes.tickerScroll) startTicker(false);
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
