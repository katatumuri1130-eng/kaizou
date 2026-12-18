const test = require('node:test');
const assert = require('node:assert/strict');
const { DEFAULTS, SIZE, buildEmbedUrl, clampPos, isTargetPage, clampOpacity } = require('../core.js');

test('DEFAULTS と SIZE は仕様どおり', () => {
  assert.deepEqual(DEFAULTS, { pos: { right: 24, bottom: 24 }, collapsed: false, calendarId: '', enabled: true, opacity: 0.9 });
  assert.deepEqual(SIZE, { width: 320, height: 400, icon: 48 });
});

test('buildEmbedUrl: 空なら空文字', () => {
  assert.equal(buildEmbedUrl('  '), '');
  assert.equal(buildEmbedUrl(undefined), '');
});

test('buildEmbedUrl: 予定リスト形式・日本時間・余計な部品なし', () => {
  assert.equal(buildEmbedUrl(' a@example.com '),
    'https://calendar.google.com/calendar/embed?src=a%40example.com&mode=AGENDA&ctz=Asia%2FTokyo&showTitle=0&showPrint=0&showTabs=0&showCalendars=0&showTz=0#minical');
});

test('buildEmbedUrl: # や @ を含むIDをエンコードする', () => {
  assert.ok(buildEmbedUrl('ja.japanese#holiday@group.v.calendar.google.com').includes('src=ja.japanese%23holiday%40group'));
});

test('clampPos: 画面内ならそのまま', () => {
  assert.deepEqual(clampPos({ right: 24, bottom: 24 }, { width: 320, height: 400 }, { width: 1000, height: 800 }), { right: 24, bottom: 24 });
});

test('clampPos: 画面外なら収める', () => {
  assert.deepEqual(clampPos({ right: 900, bottom: -50 }, { width: 320, height: 400 }, { width: 1000, height: 800 }), { right: 680, bottom: 0 });
});

test('clampPos: 画面が小窓より小さいときは 0', () => {
  assert.deepEqual(clampPos({ right: 10, bottom: 10 }, { width: 320, height: 400 }, { width: 200, height: 200 }), { right: 0, bottom: 0 });
});

test('clampPos: 壊れた値は既定位置', () => {
  assert.deepEqual(clampPos(null, { width: 320, height: 400 }, { width: 1000, height: 800 }), { right: 24, bottom: 24 });
  assert.deepEqual(clampPos({ right: 'x' }, { width: 320, height: 400 }, { width: 1000, height: 800 }), { right: 24, bottom: 24 });
});

test('isTargetPage: トップページだけ', () => {
  assert.equal(isTargetPage({ hostname: 'www.google.com', pathname: '/' }), true);
  assert.equal(isTargetPage({ hostname: 'www.google.com', pathname: '/webhp' }), true);
  assert.equal(isTargetPage({ hostname: 'www.google.com', pathname: '/search' }), false);
  assert.equal(isTargetPage({ hostname: 'mail.google.com', pathname: '/' }), false);
});

test('clampOpacity: 0.3〜1、数値でなければ 0.9', () => {
  assert.equal(clampOpacity('x'), 0.9);
  assert.equal(clampOpacity(undefined), 0.9);
  assert.equal(clampOpacity(0.1), 0.3);
  assert.equal(clampOpacity(2), 1);
  assert.equal(clampOpacity(0.5), 0.5);
});
