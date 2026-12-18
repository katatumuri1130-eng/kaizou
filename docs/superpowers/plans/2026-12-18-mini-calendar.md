# 新しいタブ ミニカレンダー Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** google.com トップページの右下に、Googleカレンダーの予定リストを小窓で浮かせて表示する Chrome 拡張機能を作る。

**Architecture:** 独立した Manifest V3 拡張機能。コンテンツスクリプトが closed Shadow DOM 内に固定配置の小窓を作り、表示後にカレンダーの埋め込み iframe を読み込む。純粋な計算（URL 組み立て・位置の補正・対象ページ判定）は `core.js` に分け、Node で単体テストする。

**Tech Stack:** 素の JavaScript / HTML / CSS（ビルドなし）、`node:test`、Playwright（Chromium に拡張機能を読み込み、google.com を route で模擬）

**Spec:** `docs/superpowers/specs/2026-12-18-mini-calendar-design.md`

## Global Constraints

- Manifest V3。`permissions` は `["storage"]` のみ。コンテンツスクリプトの対象は `https://www.google.com/*` のみ
- 表示するのはトップフレームかつパスが `/` または `/webhp` のときだけ
- 小窓は closed Shadow DOM 内。ホスト要素は `position: fixed`、`z-index: 2147483647`。ページの既存要素のスタイル・配置には触れない
- 初期位置は右下（右 24px・下 24px）、初期サイズは幅 320px × 高さ 400px、たたんだアイコンは直径 48px
- 埋め込み URL：`https://calendar.google.com/calendar/embed?src=<ID>&mode=AGENDA&ctz=Asia/Tokyo&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0`（`src` は URL エンコード）
- 保存先は `chrome.storage.local`。キー：`pos`（`{right:number, bottom:number}`）、`collapsed`（boolean）、`calendarId`（string、既定 `""`）、`enabled`（boolean、既定 `true`）、`opacity`（0.3〜1、既定 `0.9`）
- 「閉じる」は保存しない（そのタブだけ）
- iframe の `src` は小窓を DOM に追加した後に設定する。たたんだ状態では広げるまで設定しない
- 画面に出る文言は日本語

## Review Focus

- 保存された位置が現在の画面より外（画面を小さくした後など）→ 小窓全体が画面内に収まるよう補正される
- カレンダーID 未設定 → iframe は読み込まず、案内と「設定を開く」ボタンを表示
- カレンダーID に `#` や `@` を含む（例 `ja.japanese#holiday@group.v.calendar.google.com`）→ 正しくエンコードされる
- たたんだアイコンを少しだけ動かしてしまうクリック（4px 未満）→ ドラッグではなくクリックとして広がる
- 検索結果ページ（`/search`）→ 小窓を出さない

---

## File Structure

```
mini-calendar/
  manifest.json      拡張機能の定義
  core.js            純粋関数（content / frame / テストで共用）
  content.js         小窓の生成・操作・保存
  frame.html/.js     CSP で直接埋め込めないときの中継ページ
  background.js      「設定を開く」要求でオプション画面を開く
  options.html/.js   オプション画面
  README.md          入れ方・使い方（日本語）
  tests/core.test.js 単体テスト
  tests/e2e.test.js  Playwright での結合テスト
```

### Task 1: core.js（純粋関数）

**Files:** Create `mini-calendar/core.js`, `mini-calendar/tests/core.test.js`

**Interfaces — Produces**（ブラウザでは `globalThis.MiniCalCore`、Node では `module.exports`）:
- `DEFAULTS = { pos: {right:24, bottom:24}, collapsed:false, calendarId:"", enabled:true, opacity:0.9 }`
- `SIZE = { width:320, height:400, icon:48 }`
- `buildEmbedUrl(calendarId: string): string` — 前後の空白を除き、空なら `""`
- `clampPos(pos:{right,bottom}, size:{width,height}, viewport:{width,height}): {right,bottom}` — 小窓全体が画面内に入るよう各値を `0`〜`viewport - size` に収める（画面が小窓より小さいときは `0`）
- `isTargetPage(loc:{hostname,pathname}): boolean`
- `clampOpacity(v: any): number` — 数値でなければ `0.9`、範囲は 0.3〜1

- [ ] **Step 1: 失敗するテストを書く**

```js
test('buildEmbedUrl', () => {
  assert.equal(buildEmbedUrl('  '), '');
  assert.equal(buildEmbedUrl('a@example.com'),
    'https://calendar.google.com/calendar/embed?src=a%40example.com&mode=AGENDA&ctz=Asia%2FTokyo&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0');
  assert.ok(buildEmbedUrl('ja.japanese#holiday@group.v.calendar.google.com').includes('src=ja.japanese%23holiday%40group'));
});
test('clampPos', () => {
  const s = {width:320,height:400}, v = {width:1000,height:800};
  assert.deepEqual(clampPos({right:24,bottom:24}, s, v), {right:24,bottom:24});
  assert.deepEqual(clampPos({right:900,bottom:-50}, s, v), {right:680,bottom:0});
  assert.deepEqual(clampPos({right:10,bottom:10}, s, {width:200,height:200}), {right:0,bottom:0});
});
test('isTargetPage', () => {
  assert.equal(isTargetPage({hostname:'www.google.com',pathname:'/'}), true);
  assert.equal(isTargetPage({hostname:'www.google.com',pathname:'/webhp'}), true);
  assert.equal(isTargetPage({hostname:'www.google.com',pathname:'/search'}), false);
});
test('clampOpacity', () => {
  assert.equal(clampOpacity('x'), 0.9); assert.equal(clampOpacity(0.1), 0.3); assert.equal(clampOpacity(2), 1);
});
```

- [ ] **Step 2:** `node --test mini-calendar/tests/core.test.js` → FAIL（モジュールなし）
- [ ] **Step 3:** `core.js` を実装（`ctz` も `URLSearchParams` でエンコードされる形に統一）
- [ ] **Step 4:** 同コマンド → PASS
- [ ] **Step 5:** Commit

### Task 2: 小窓（manifest.json / content.js）

**Files:** Create `mini-calendar/manifest.json`, `mini-calendar/content.js`, `mini-calendar/tests/e2e.test.js`

**Interfaces:**
- Consumes: `MiniCalCore`（Task 1）
- Produces: ホスト要素 `<div id="mini-calendar-host">`。テスト用に `mode:'closed'` の shadowRoot を取得できないため、ホストに `data-state="open|collapsed"` を反映する。Shadow 内の要素：`.handle`（つまみ）、`button.collapse`、`button.close`、`button.icon`（たたんだ丸アイコン）、`iframe.cal`、`.empty`（未設定の案内）と `button.open-options`
- `chrome.runtime.sendMessage({type:'open-options'})`（Task 3 の background が受ける）
- CSP フォールバック：`securitypolicyviolation`（`blockedURI` が calendar.google.com で始まる）を受けたら iframe の `src` を `chrome.runtime.getURL('frame.html') + '?id=' + encodeURIComponent(calendarId)` に替える

テストの共通準備：`chromium.launchPersistentContext(tmp, { channel:'chromium', args:['--disable-extensions-except=…','--load-extension=…'] })`、`context.route('https://www.google.com/**')` で検索窓 `<input name="q">` 入りの模擬ページを返し、`https://calendar.google.com/**` は `<body>CAL</body>` を返す。Shadow 内の確認は、ホストの `getBoundingClientRect()` と座標クリック、`page.frames()` の URL、service worker 経由の `chrome.storage.local` で行う。

- [ ] **Step 1: 失敗するテストを書く**（各 1 テスト）
  - 表示：`calendarId` 設定済みでトップを開く → ホストの矩形が幅 320・高さ 400、右端・下端から 24px。calendar の frame URL が Global Constraints の URL と一致
  - レイアウト不干渉：拡張機能あり／なしで `input[name=q]` の矩形と `document.documentElement.scrollHeight` が同じ。検索窓に入力できる
  - 移動と保存：つまみを (−200, −100) ドラッグ → 矩形が同じだけ動く。新しいページを開くと同じ位置
  - たたむと保存：`collapse` クリック → `data-state="collapsed"`、矩形 48×48。新しいページでも collapsed で、calendar の frame が存在しない。アイコンをクリック → open になり frame が現れる
  - 閉じる：`close` クリック → ホストが消える。`storage` に閉じた状態が保存されず、新しいページでは再表示
  - 画面外の補正：`pos:{right:5000,bottom:5000}` を保存して開く → 矩形全体がビューポート内
  - 未設定：`calendarId:""` → calendar の frame なし（案内表示）
  - 対象外ページ：`https://www.google.com/search?q=a` → ホストなし
  - 表示オフ：`enabled:false` → ホストなし
- [ ] **Step 2:** `node --test mini-calendar/tests/e2e.test.js` → FAIL
- [ ] **Step 3:** `manifest.json`（`content_scripts`: `core.js`,`content.js`、`run_at: document_idle`、`all_frames: false`）と `content.js` を実装。ドラッグは Pointer Events＋`setPointerCapture`、移動量 4px 未満はクリック扱い。`resize` で `clampPos` し直す。見た目の値（角丸 12px、影、色、ボタン 28px 丸）は `:host` の CSS 変数にまとめる。全体に `opacity` を適用。`storage.onChanged` で `opacity` / `enabled` / `calendarId` を即時反映
- [ ] **Step 4:** 同コマンド → PASS
- [ ] **Step 5:** Commit

### Task 3: オプション画面・中継ページ・README

**Files:** Create `mini-calendar/options.html`, `options.js`, `background.js`, `frame.html`, `frame.js`, `README.md`; Modify `manifest.json`（`options_ui`、`background.service_worker`、`web_accessible_resources`: `frame.html` を `https://www.google.com/*` に公開）、`tests/e2e.test.js`

**Interfaces:**
- Consumes: `MiniCalCore`、ストレージのキー（Global Constraints）、`{type:'open-options'}` メッセージ
- オプション画面の要素：`#calendarId`（text）、`#enabled`（checkbox）、`#opacity`（range、30〜100、step 5）、`#opacityValue`。変更したらその場で保存（保存ボタンなし）、`#status` に「保存しました」

- [ ] **Step 1: 失敗するテストを書く**
  - オプション保存：`chrome-extension://<id>/options.html` で 3 項目を変更 → `storage.local` に `calendarId` / `enabled` / `opacity`（0.3〜1 の小数）が入る。再読み込みで値が復元
  - 即時反映：開いている google.com ページで、`opacity` を 0.5 に変えるとホストの `opacity` が 0.5 になる
  - 中継ページ：`frame.html?id=a%40example.com` を開く → 中の iframe の `src` が `buildEmbedUrl('a@example.com')`
  - 設定を開く：未設定の小窓で `open-options` ボタンを押す → オプション画面のページが開く
- [ ] **Step 2:** テスト実行 → FAIL
- [ ] **Step 3:** 実装。`README.md` に入れ方（chrome://extensions →「パッケージ化されていない拡張機能を読み込む」→ `mini-calendar` フォルダ）、最初にメールアドレスを設定すること、予定が出ないときの確認点（ログイン状態・共有設定）、見た目を直す場所（CSS 変数）を書く
- [ ] **Step 4:** `node --test mini-calendar/tests/` → 全 PASS
- [ ] **Step 5:** Commit、ブランチを push
