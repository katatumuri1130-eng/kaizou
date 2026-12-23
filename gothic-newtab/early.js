// ページの描画が始まる前に、Google の部品を消す・変える CSS を差し込む（ちらつき防止）。
(() => {
  'use strict';
  const core = globalThis.RGCore;
  const S = globalThis.RG_SELECTORS;
  if (window.top !== window || !core.isTargetPage(location)) return;

  const on = (selectors, body) =>
    [].concat(selectors).join(',').split(',').map((s) => 'html.rg-on ' + s.trim()).join(',\n') + ' {' + body + '}\n';
  const corner = (deg, at) =>
    `linear-gradient(${deg}deg, transparent calc(50% - 1px), #878787 calc(50% - 1px), #878787 calc(50% + 1px), transparent calc(50% + 1px)) ${at} / 12px 12px no-repeat border-box`;
  const boxRule = (body) =>
    `html.rg-on:not(.rg-boxed) ${S.searchBox},\nhtml.rg-on [data-rg-box] {${body}}\n`;
  const octagon = 'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, 100% calc(100% - 12px), calc(100% - 12px) 100%, 12px 100%, 0 calc(100% - 12px), 0 12px)';

  const css =
    on(S.hide, 'display: none !important;') +
    on(S.blank, 'visibility: hidden !important;') +
    on(S.dim, 'filter: grayscale(1) !important; opacity: .7 !important;') +
    // 検索窓：四隅を切り落とした八角形。枠はグレー、背景は白6%
    // 画面側（content.js）が本物の検索窓に印 data-rg-box を付けたあとは、その1つだけに効かせる
    // （同じ名前の部品が内側にもあるため）。
    boxRule(
      `background: ${corner(135, 'left top')}, ${corner(45, 'right top')}, ${corner(45, 'left bottom')}, ${corner(135, 'right bottom')}, rgba(255, 255, 255, .06) !important;` +
      'background-color: rgba(255, 255, 255, .06) !important; border: 1px solid #878787 !important; border-radius: 0 !important;' +
      `box-shadow: none !important; clip-path: ${octagon} !important; z-index: 1 !important;`) +
    on(S.searchInput, 'color: #F2F2F2 !important; caret-color: #F2F2F2 !important; background: transparent !important;') +
    on(S.searchInput.split(',').map((s) => s.trim() + '::placeholder'), 'color: #B3B3B3 !important; opacity: 1 !important;') +
    on(S.searchIcons, 'filter: grayscale(1) brightness(1.8) !important;') +
    // Google の検索候補：白とグレーに合わせる
    on(S.suggestionPanel,
      'background: rgba(20, 20, 20, .9) !important; border: 1px solid #878787 !important; border-radius: 0 !important;' +
      'box-shadow: none !important; margin-top: 6px !important; filter: grayscale(1) !important;' +
      '-webkit-backdrop-filter: blur(8px); backdrop-filter: blur(8px);') +
    on([S.suggestionPanel, S.suggestionPanel + ' *'], 'color: #F2F2F2 !important;') +
    on(S.suggestionPanel + ' ' + S.suggestionActive, 'background: rgba(255, 255, 255, .12) !important;') +
    // 検索窓の中の部品が、窓の背景（四隅の斜め線と白6%）を引き継いで、線が写り込んだり色が二重に重なったりするのを止める（content.js が印を付ける）
    'html.rg-on [data-rg-nobg] { background: transparent !important; }\n' +
    // 時計・予定・ボタンと重なる Google の部品（挨拶文など。content.js が見つけて印を付ける）
    'html.rg-on [data-rg-hide], html.rg-on [data-rg-hide] * { visibility: hidden !important; pointer-events: none !important; }\n' +
    // コマンド入力中は Google の検索候補を隠す
    'html.rg-on.rg-cmd ' + S.suggestions + ' { display: none !important; }\n';

  const style = document.createElement('style');
  style.id = 'rg-page-style';
  style.textContent = css;
  document.documentElement.classList.add('rg-on');
  document.documentElement.append(style);
})();
