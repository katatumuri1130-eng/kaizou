// Google トップページのどの部品を消す・変えるかの指定（CSS セレクタ）。
// Google がページの作りを変えて効かなくなったら、このファイルだけ直せばよい。
// 同じ部品に新旧複数の書き方を並べてあるので、古いものは残しておいて構わない。
globalThis.RG_SELECTORS = {
  // 消す部品
  hide: [
    // 左上「Googleについて」「ストア」
    'a[href*="about.google"]',
    'a[href*="store.google.com"]',
    // 右上「Gmail」「画像」
    '#gb a[href*="mail.google.com"]',
    '#gb a[href*="/imghp"]',
    // 「Google 検索」「I\'m Feeling Lucky」ボタン
    '.FPdoLc',
    '.aajZCb .eemHY',
    '.aajZCb .lJ9FBc',
    // 言語リンク（「Google 提供: English」など）
    '#SIvCob',
    // ページ下部のリンク一式
    '[role="contentinfo"]',
    '#footer',
    '.c93Gbe',
    // 検索候補の下の「不適切な検索候補の報告」
    '.WzNHm',
    // 検索窓と検索候補の間の仕切り線
    '.aajZCb .xtSCL',
  ],
  // 見えなくするが場所は残す部品（Google ロゴ。場所を残すと検索窓の位置が動かない）
  blank: [
    'svg[aria-label="Google"]',
    'img[alt="Google"]',
    '#hplogo',
    '.lnXdpd',
    '.k1zIA',
  ],
  // 白黒にして少し透かす部品（右上の Google アプリとアカウント）
  dim: [
    '#gb a[aria-label*="Google アプリ"]',
    '#gb a[aria-label*="Google apps"]',
    '#gb a[aria-label*="Google アカウント"]',
    '#gb a[aria-label*="Google Account"]',
    '#gb a[href*="accounts.google.com/ServiceLogin"]',
  ],
  // 検索窓まわり
  searchForm: 'form[role="search"]',
  searchBox: '.RNNXgb',
  searchInput: 'textarea[name="q"], input[name="q"]',
  // 検索窓の中のアイコン（虫めがね、消去、マイク、カメラ）
  searchIcons: '.iblpc, .dRYYxd',
  // Google の検索候補（外側の入れ物と、背景のついた一覧）
  suggestions: '.UUbT9',
  suggestionPanel: '.aajZCb',
  suggestionActive: '.sbhl',
};
