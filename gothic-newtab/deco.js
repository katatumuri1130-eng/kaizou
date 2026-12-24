// 薔薇と茨の装飾（見本 第5版 reference/rose-search-bar-mockup-v5.svg を元にしたオリジナルの SVG）。
// 見本は 360×44 の検索窓を前提に描かれているので、実際の検索窓の大きさに合わせて
// 横は窓の幅ぶん引き伸ばす。花や葉の大きさ（s）は呼び出し側が決め、窓が縦に伸びても変えない。
// 上の枝は窓の上のふち、下の枝は下のふちからの距離を保つ。
(function (root) {
  'use strict';

  // 見本の中での検索窓の位置
  const BOX = { left: 140, right: 500, top: 92, bottom: 136 };
  const BOX_W = BOX.right - BOX.left;
  const BOX_H = BOX.bottom - BOX.top;
  const BOX_CY = (BOX.top + BOX.bottom) / 2;

  const WHITE = '#F2F2F2';
  const GRAY = '#878787';
  const INK = '#141414';

  // ---- 部品（見本の <defs> と同じ形） ----
  const SHAPES = {
    rose: [
      ['path', { d: 'M-4,8 L-15,22 L-1,12Z M4,8 L17,20 L5,12Z M-14,-2 L-24,-6 L-15,-8Z', fill: GRAY }],
      ['g', { fill: WHITE, stroke: INK, 'stroke-width': 1.3, 'stroke-linejoin': 'miter' }, [
        'M-9,-6 L-6,-16 L0,-19 L7,-16 L10,-6Z', 'M6,-8 L15,-10 L18,-2 L15,7 L7,5Z', 'M6,2 L14,9 L8,16 L0,16 L-2,6Z',
        'M2,4 L-6,16 L-13,12 L-16,4 L-7,0Z', 'M-6,4 L-17,0 L-16,-9 L-10,-14 L-4,-6Z', 'M-10,-2 L-7,-11 L0,-13 L6,-10 L4,-2Z',
        'M3,-6 L11,-4 L11,5 L4,9 L0,2Z', 'M2,4 L-3,11 L-10,8 L-11,0 L-3,-1Z', 'M-5,-5 L0,-8 L5,-5 L5,1 L0,4 L-5,1Z',
      ].map((d) => ['path', { d }])],
      ['path', { d: 'M-2,-3 L2,-4 L3,0 L-1,2 L-2,-2 L1,-2 M-3,-15 L-1,-10 M13,-3 L10,-1 M7,13 L4,10 M-12,8 L-8,5 M-14,-6 L-10,-4', fill: 'none', stroke: INK, 'stroke-width': 1 }],
    ],
    bud: [
      ['path', { d: 'M-5,0 L-9,-6 L-4,-4Z M5,0 L9,-6 L4,-4Z', fill: GRAY }],
      ['path', { d: 'M0,0 L-5,-6 L0,-18 L5,-6Z', fill: WHITE, stroke: INK, 'stroke-width': 1 }],
      ['path', { d: 'M0,-2 L-2,-8 L0,-14', fill: 'none', stroke: INK, 'stroke-width': 1 }],
    ],
    leaf: [
      ['path', { d: 'M0,0 L6,-5 L9,-4 L13,-8 L16,-5 L24,0 L16,4 L13,7 L9,3 L6,5Z', fill: WHITE }],
      ['path', { d: 'M3,0 L20,0', stroke: INK, 'stroke-width': 1 }],
    ],
    leafBack: [['path', { d: 'M0,0 L6,-5 L9,-4 L13,-8 L16,-5 L24,0 L16,4 L13,7 L9,3 L6,5Z', fill: GRAY }]],
    thorn: [['path', { d: 'M-3,0 L2,-13 L3,0Z', fill: WHITE }]],
  };

  // ---- 配置（見本の座標のまま。[x, y, 回転, 拡大]） ----
  const TOP_VINE = [[118, 92], [150, 80], [190, 86], [235, 76], [280, 82], [320, 72], [360, 82], [405, 76], [450, 86], [490, 80], [522, 92]];
  const BOTTOM_VINE = [[118, 136], [150, 148], [190, 142], [235, 152], [280, 146], [320, 156], [360, 146], [405, 152], [450, 142], [490, 148], [522, 136]];
  const TENDRILS = [
    [[235, 76], [246, 62], [262, 60], [268, 68], [260, 74], [256, 68]],
    [[405, 152], [394, 166], [378, 168], [372, 160], [380, 154], [384, 160]],
  ];
  const THORNS = [
    [170, 83, -25], [212, 81, 165], [258, 79, -10], [300, 77, 195], [340, 77, -20], [382, 79, 190], [428, 81, 10], [470, 83, 200],
    [170, 145, 200], [212, 147, -15], [258, 149, 190], [300, 151, 10], [340, 151, 165], [382, 149, -10], [428, 147, 195], [470, 145, 20],
  ];
  const LEAVES = [[300, 76, -160], [340, 76, -20], [230, 152, 160], [420, 150, 20]];
  const CENTER_BUD = [320, 58, 0];
  const CENTER_ROSE = [320, 72, 0, 0.7];

  // 左右の端の房（房の中だけの座標。右は左を反転して使う）
  const CLUSTER = {
    offset: [28, 4],
    vines: [
      { width: 2.5, points: [[40, 152], [62, 118], [74, 98], [100, 72], [118, 62], [134, 62]] },
      { width: 1.5, points: [[70, 120], [54, 108], [50, 92], [58, 84], [68, 86], [66, 94]] },
    ],
    thorns: [[66, 112, -60, 0.7], [88, 84, 40, 0.7]],
    leavesBack: [[58, 128, -150], [112, 64, -70]],
    leaves: [[88, 112, 150], [110, 96, -40], [92, 140, 110], [104, 80, -120], [128, 66, -20], [76, 146, 200]],
    buds: [[144, 60, 35], [62, 164, -150]],
    roses: [[122, 72, 0, 0.85], [76, 150, 0, 0.75], [98, 112, 0, 1.35]],
  };

  // 見本の座標 → 実際の検索窓を基準にした座標（窓の左上が 0,0）
  function mapper(width, height, s = height / BOX_H) {
    return {
      s,
      x: (x) => (x < BOX.left ? (x - BOX.left) * s : x > BOX.right ? width + (x - BOX.right) * s : ((x - BOX.left) / BOX_W) * width),
      y: (y) => (y <= BOX_CY ? (y - BOX.top) * s : height + (y - BOX.bottom) * s),
    };
  }

  const NS = 'http://www.w3.org/2000/svg';
  function node(tag, attrs = {}, children = []) {
    const el = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    for (const child of children) el.append(Array.isArray(child) ? node(child[0], child[1], child[2] || []) : child);
    return el;
  }

  const round = (n) => Math.round(n * 100) / 100;
  const pathOf = (points) => 'M' + points.map(([x, y]) => round(x) + ',' + round(y)).join(' L');

  function line(points, cls, color, width) {
    return node('path', { class: 'vine ' + cls, d: pathOf(points), pathLength: 1, fill: 'none', stroke: color, 'stroke-width': round(width), 'stroke-linejoin': 'miter' });
  }

  // 部品を1つ置く。動きは外側の <g class="…"> に付け、位置は内側の <use> に持たせる。
  function place(shape, cls, x, y, rotate = 0, scale = 1, delay = 0) {
    const wrap = node('g', { class: cls });
    wrap.style.setProperty('--d', String(round(delay)));
    wrap.append(node('use', { href: '#rg-' + shape, transform: `translate(${round(x)},${round(y)}) rotate(${rotate}) scale(${round(scale)})` }));
    return wrap;
  }

  function cluster(transform) {
    const g = node('g', { transform });
    for (const v of CLUSTER.vines) g.append(line(v.points, 'thin', GRAY, v.width));
    for (const [x, y, r, k] of CLUSTER.thorns) g.append(place('thorn', 'sprout thorn', x, y, r, k, 0.6));
    for (const [x, y, r] of CLUSTER.leavesBack) g.append(place('leafBack', 'sprout leaf', x, y, r, 1, 0.5));
    for (const [x, y, r] of CLUSTER.leaves) g.append(place('leaf', 'sprout leaf', x, y, r, 1, 0.7));
    for (const [x, y, r] of CLUSTER.buds) g.append(place('bud', 'bloom bud', x, y, r));
    for (const [x, y, r, k] of CLUSTER.roses) g.append(place('rose', 'bloom rose', x, y, r, k));
    return g;
  }

  /** 検索窓の幅と高さ（px）に合わせた装飾の SVG を作る。s は花や枝の大きさ（見本に対する倍率）。 */
  function build(width, height, s) {
    const m = mapper(width, height, s);
    const at = ([x, y]) => [m.x(x), m.y(y)];
    const svg = node('svg', { class: 'deco', width: round(width), height: round(height), 'aria-hidden': 'true', focusable: 'false' });

    svg.append(node('defs', {}, Object.entries(SHAPES).map(([name, parts]) => node('g', { id: 'rg-' + name }, parts))));

    svg.append(line(TOP_VINE.map(at), 'main', WHITE, 4.5 * m.s), line(BOTTOM_VINE.map(at), 'main', WHITE, 4.5 * m.s));
    for (const points of TENDRILS) {
      const [ax, ay] = points[0];
      svg.append(line(points.map(([x, y]) => [m.x(ax) + (x - ax) * m.s, m.y(ay) + (y - ay) * m.s]), 'thin', GRAY, 1.5 * m.s));
    }
    // トゲと葉は、枝が伸びてくる順（中央から外へではなく左から右へ）に現れる
    const delay = (x) => 0.2 + 0.7 * ((x - BOX.left) / BOX_W);
    for (const [x, y, r] of THORNS) svg.append(place('thorn', 'sprout thorn', m.x(x), m.y(y), r, m.s, delay(x)));
    for (const [x, y, r] of LEAVES) svg.append(place('leaf', 'sprout leaf', m.x(x), m.y(y), r, m.s, delay(x)));
    svg.append(place('bud', 'bloom bud', m.x(CENTER_BUD[0]), m.y(CENTER_BUD[1]), CENTER_BUD[2], m.s));
    svg.append(place('rose', 'bloom rose', m.x(CENTER_ROSE[0]), m.y(CENTER_ROSE[1]), 0, CENTER_ROSE[3] * m.s));

    const [ox, oy] = CLUSTER.offset;
    const cy = round(height / 2);
    svg.append(cluster(`translate(0,${cy}) scale(${round(m.s)}) translate(${ox - BOX.left},${oy - BOX_CY})`));
    svg.append(cluster(`translate(${round(width)},${cy}) scale(${round(m.s)}) translate(${BOX.left - ox},${oy - BOX_CY}) scale(-1,1)`));
    return svg;
  }

  /** カウントダウンの下に出す、細い茨の線。 */
  function thornLine(width = 220) {
    const svg = node('svg', { class: 'thorn-line', width, height: 14, viewBox: `0 0 ${width} 14`, 'aria-hidden': 'true' });
    const points = [];
    const steps = Math.round(width / 22);
    for (let i = 0; i <= steps; i++) points.push([(width / steps) * i, i % 2 ? 5 : 9]);
    svg.append(node('path', { d: pathOf(points), fill: 'none', stroke: '#FFFFFF', 'stroke-width': 1.4, 'stroke-linejoin': 'miter' }));
    for (let i = 1; i < steps; i++) {
      const [x, y] = points[i];
      svg.append(node('path', { d: i % 2 ? `M${round(x - 2)},${y} L${round(x)},${y - 5} L${round(x + 2)},${y}Z` : `M${round(x - 2)},${y} L${round(x)},${y + 5} L${round(x + 2)},${y}Z`, fill: '#FFFFFF' }));
    }
    return svg;
  }

  /** 流れる曲名の区切りに置く、小さな薔薇。 */
  function mark(size = 14) {
    return node('svg', { class: 'sep', width: round(size * 46 / 45), height: size, viewBox: '-25 -21 46 45', 'aria-hidden': 'true' }, SHAPES.rose);
  }

  const api = { build, thornLine, mapper, mark };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.RGDeco = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
