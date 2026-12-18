// 予定の取得（iCal）、ブックマークの読み出し、タブグループの操作を受け持つ。
// 画面（content.js）とオプション画面からはメッセージで呼ばれる。
import './lib/core.js';
import { readEvents } from './lib/events.js';

const core = globalThis.RGCore;
const ALARM = 'refresh-calendar';
const EMPTY_CALENDAR = { events: [], fetchedAt: 0, checkedAt: 0, error: '' };

// ---- 予定の取得 ----
// 失敗の理由は短い記号だけを残す（URL は記録にもログにも出さない）。
let refreshing = null;
function refreshCalendar() {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}

async function doRefresh() {
  const { icalUrl = '', email = '', calendar } = await chrome.storage.local.get(['icalUrl', 'email', 'calendar']);
  const previous = { ...EMPTY_CALENDAR, ...(calendar || {}) };
  const now = Date.now();
  if (!icalUrl) return previous;

  let next;
  try {
    if (!core.isIcalUrl(icalUrl)) throw new Error('bad-url');
    let response;
    try {
      response = await fetch(icalUrl, { cache: 'no-store', credentials: 'omit' });
    } catch (_) {
      throw new Error('network');
    }
    if (!response.ok) throw new Error('http');
    const text = await response.text();
    let events;
    try {
      events = readEvents(text, { now: new Date(now), email });
    } catch (_) {
      throw new Error('parse');
    }
    next = { events, fetchedAt: now, checkedAt: now, error: '' };
  } catch (error) {
    const code = ['bad-url', 'network', 'http', 'parse'].includes(error.message) ? error.message : 'unknown';
    next = { ...previous, checkedAt: now, error: code };
  }
  await chrome.storage.local.set({ calendar: next });
  return next;
}

async function ensureFresh() {
  const { icalUrl = '', calendar } = await chrome.storage.local.get(['icalUrl', 'calendar']);
  if (icalUrl && core.needsRefresh(calendar && calendar.checkedAt, Date.now())) await refreshCalendar();
}

async function ensureAlarm() {
  if (!(await chrome.alarms.get(ALARM))) chrome.alarms.create(ALARM, { periodInMinutes: 15 });
}
chrome.runtime.onInstalled.addListener(ensureAlarm);
chrome.runtime.onStartup.addListener(ensureAlarm);
chrome.alarms.onAlarm.addListener((alarm) => { if (alarm.name === ALARM) refreshCalendar(); });
ensureAlarm();

// ---- ブックマーク ----
// フォルダ直下のブックマーク → サイトのボタン。直下のサブフォルダ → グループ（その直下のブックマークだけ）。
async function readBookmarks(folderName) {
  const name = String(folderName || core.DEFAULT_SETTINGS.folderName);
  const folder = (await chrome.bookmarks.search({ title: name })).find((n) => !n.url && n.title === name);
  if (!folder) return { found: false, sites: [], groups: [], order: [] };
  const sites = [];
  const groups = [];
  const order = [];
  for (const child of await chrome.bookmarks.getChildren(folder.id)) {
    if (child.url) {
      const site = { title: child.title || child.url, url: child.url };
      sites.push(site);
      order.push(site);
    } else {
      const urls = (await chrome.bookmarks.getChildren(child.id)).filter((n) => n.url).map((n) => n.url);
      const group = { title: child.title, urls };
      groups.push(group);
      order.push({ title: child.title });
    }
  }
  return { found: true, sites, groups, order };
}

// ブックマークが変わったら、開いている画面に知らせる（画面は storage の変化を見て読み直す）。
const bumpBookmarks = () => chrome.storage.local.set({ bookmarksRev: Date.now() });
for (const event of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  chrome.bookmarks[event].addListener(bumpBookmarks);
}

// ---- タブグループ ----
async function focusGroup(group) {
  await chrome.tabGroups.update(group.id, { collapsed: false });
  const tabs = (await chrome.tabs.query({ groupId: group.id })).sort((a, b) => a.index - b.index);
  if (tabs[0]) await chrome.tabs.update(tabs[0].id, { active: true });
}

async function openGroup(title, folderName, windowId) {
  try {
    const [existing] = await chrome.tabGroups.query({ windowId, title });
    if (existing) {
      await focusGroup(existing);
      return { ok: true, created: false };
    }
    const tree = await readBookmarks(folderName);
    const source = tree.groups.find((g) => g.title === title);
    const urls = source ? source.urls.filter((u) => /^https?:/i.test(u)) : [];
    if (!urls.length) return { ok: false, message: `「${title}」に開けるブックマークがありません` };
    const tabIds = [];
    for (const url of urls) tabIds.push((await chrome.tabs.create({ url, windowId, active: false })).id);
    const groupId = await chrome.tabs.group({ tabIds, createProperties: { windowId } });
    await chrome.tabGroups.update(groupId, { title, color: 'grey' });
    await chrome.tabs.update(tabIds[0], { active: true });
    return { ok: true, created: true };
  } catch (_) {
    // 保存済みのグループなど、拡張機能から操作できない場合がある。
    return { ok: false, message: `タブグループ「${title}」を開けませんでした` };
  }
}

async function listGroups(windowId) {
  return (await chrome.tabGroups.query({ windowId })).map((g) => ({ id: g.id, title: g.title || '' }));
}

async function closeGroup(id) {
  try {
    const tabs = await chrome.tabs.query({ groupId: id });
    await chrome.tabs.remove(tabs.map((t) => t.id));
    return { ok: true };
  } catch (_) {
    return { ok: false };
  }
}

// ---- メッセージの受け口 ----
const handlers = {
  'ensure-fresh': () => ensureFresh(),
  'refresh-now': () => refreshCalendar(),
  'bookmarks': (m) => readBookmarks(m.folderName),
  'open-group': (m, sender) => openGroup(String(m.title), m.folderName, sender.tab ? sender.tab.windowId : chrome.windows.WINDOW_ID_CURRENT),
  'list-groups': (m, sender) => listGroups(sender.tab ? sender.tab.windowId : chrome.windows.WINDOW_ID_CURRENT),
  'close-group': (m) => closeGroup(Number(m.id)),
  'open-options': () => chrome.runtime.openOptionsPage(),
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // この拡張機能自身の画面からの要求だけ受ける。
  if (sender.id !== chrome.runtime.id) return false;
  const handler = message && handlers[message.type];
  if (!handler) return false;
  Promise.resolve().then(() => handler(message, sender)).then((result) => sendResponse(result === undefined ? null : result), () => sendResponse(null));
  return true;
});
