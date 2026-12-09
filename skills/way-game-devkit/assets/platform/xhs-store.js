// 小红书小工具的本地存储，出自碎石拉力（GT 赛车等项目原样在用）。接进新项目时改 PREFIX。
// 规则：容器 Storage 读不到不等于没有存档；读失败的这一场只放内存，不写回，也不退回浏览器存储。
// Everything the game keeps on the device, read into memory before boot and written behind;
// reads stay synchronous.
//
// In the mini-tool only the platform's Storage (client 9.46+) keeps it. When that can't be used
// (client version unknown, a method missing, the read failed or timed out) the session runs on
// memory alone and says 未保存 when something should have been kept: a save that failed to read
// is not an empty save, and nothing is written over it. Browser storage only outside the
// mini-tool (a desktop browser, no window.xhs) or on a client known to be older than 9.46.
//
// Saves from the days the game also used localStorage move across once: copied over (the
// platform's own newer values win), read back, and only then marked done, in the platform's
// Storage. The old copies stay where they are.
const PREFIX = 'game.'; // 必须改成本项目存档键的前缀（如存档键 csd.save 就写 'csd.'）：只读回这个前缀的键，对不上就每次开机都是空档
const MIGRATED_KEY = PREFIX + 'migrated';
const MIN_CLIENT = 9460;
const READ_LIMIT_MS = 5000;
const MAX_VALUE = 1000000; // characters; the platform takes up to 1 MB a key
const NOTICE_GAP_MS = 30000;

const memory = new Map();
const dirty = new Map();
let mode = 'memory'; // 'platform' | 'browser' | 'memory'
let platform = null;
let writing = null;

// ---- the client's version: null when it can't be told ----
function readBuildVersion(l) {
  const v = l && l.miniToolEnv && l.miniToolEnv.buildVersion;
  if (typeof v !== 'number' && typeof v !== 'string') return null;
  if (!/^[1-9]\d{6,}$/.test(String(v))) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) ? n : null;
}

let versionP = null;
// The client version as 9462 for 9.46.2, or null when unknown (never taken for an old client).
export function clientVersion() {
  if (versionP) return versionP;
  const xhs = window.xhs;
  const now = readBuildVersion(xhs && xhs.launchOptions);
  const mt = xhs && xhs.miniTool;
  if (now !== null) versionP = Promise.resolve(now);
  else if (!mt || typeof mt.getLaunchOptions !== 'function') versionP = Promise.resolve(null);
  else versionP = Promise.resolve().then(() => mt.getLaunchOptions()).then(readBuildVersion, () => null);
  versionP = versionP.then((b) => (b === null ? null : Math.floor(b / 1000)));
  return versionP;
}

export const atLeast = (v, min) => typeof v === 'number' && v >= min;

// ---- telling the player ----
let notice = null;
let noticeAt = -Infinity;
let owed = false;
function unsaved() {
  owed = true;
  const now = performance.now();
  if (!notice || now - noticeAt < NOTICE_GAP_MS) return;
  noticeAt = now;
  owed = false;
  notice();
}
// cb() shows a light 未保存 (at most every 30 s).
export function onUnsaved(cb) {
  notice = cb;
  if (owed) unsaved();
}

// ---- browser storage (outside the mini-tool, or a client older than 9.46) ----
function localGet(key) {
  try { return localStorage.getItem(key); } catch (e) { return null; }
}

function localKeys() {
  const keys = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.indexOf(PREFIX) === 0) keys.push(k);
    }
  } catch (e) { /* storage unavailable */ }
  return keys;
}

// ---- the platform's Storage ----
const written = (r) => !r || typeof r.errMsg !== 'string' || /:ok$/.test(r.errMsg);

// All of the platform's keys into memory. It either all arrives or none of it counts.
async function readPlatform(mt) {
  const info = await mt.getStorageInfo();
  if (!info || !Array.isArray(info.keys)) throw new Error('no key list');
  const keys = info.keys.filter((k) => typeof k === 'string' && k.indexOf(PREFIX) === 0);
  const read = new Map();
  await Promise.all(keys.map(async (key) => {
    const r = await mt.getStorage({ key });
    if (!r || typeof r.data !== 'string') throw new Error('unreadable ' + key);
    read.set(key, r.data);
  }));
  return read;
}

function withLimit(promise) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('storage read timed out')), READ_LIMIT_MS);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

async function readBack(key) {
  try {
    const r = await platform.getStorage({ key });
    return !!r && r.data === memory.get(key);
  } catch (e) {
    return false;
  }
}

// In the background, once the game is up: the game's own writes share the queue, so an old
// value never lands over a newer one.
async function migrate() {
  if (memory.get(MIGRATED_KEY) === '1') return;
  const moved = [];
  for (const k of localKeys()) {
    if (k === MIGRATED_KEY || memory.has(k)) continue;
    const v = localGet(k);
    if (typeof v !== 'string' || v.length > MAX_VALUE) continue;
    memory.set(k, v);
    dirty.set(k, v);
    moved.push(k);
  }
  await drain();
  for (const k of moved) if (!(await readBack(k))) return; // tried again next opening
  memory.set(MIGRATED_KEY, '1');
  dirty.set(MIGRATED_KEY, '1');
  await drain();
  if (!(await readBack(MIGRATED_KEY))) memory.delete(MIGRATED_KEY);
}

export async function initStore() {
  const xhs = window.xhs;
  if (!xhs) { // not the mini-tool: a desktop browser
    mode = 'browser';
    for (const k of localKeys()) memory.set(k, localGet(k));
    return;
  }
  const v = await clientVersion();
  if (v !== null && v < MIN_CLIENT) {
    mode = 'browser';
    for (const k of localKeys()) memory.set(k, localGet(k));
    return;
  }
  const mt = xhs.miniTool;
  const usable = v !== null && !!mt && ['setStorage', 'getStorage', 'getStorageInfo'].every((m) => typeof mt[m] === 'function');
  if (!usable) return; // memory only
  try {
    const read = await withLimit(readPlatform(mt));
    read.forEach((val, k) => memory.set(k, val));
  } catch (e) {
    return; // memory only: the platform's copy is left as it is
  }
  mode = 'platform';
  platform = mt;
  migrate().catch(() => {});
}

export function getItem(key) {
  return memory.has(key) ? memory.get(key) : null;
}

// One write at a time, and only the newest value of each key. A write that failed waits for
// the next one to try again.
// 队列空时不能进 async 函数：函数体会同步跑完、先把 writing 清成 null，外面再把已完成的 Promise 赋回去，
// writing 从此一直非空，之后的写入全被挡掉（2026-12-07 城市赛道正式版查出，开机迁移那次空写就会卡住）。
function drain() {
  if (writing) return writing;
  if (!dirty.size) return Promise.resolve();
  writing = (async () => {
    await null;
    const failed = new Map();
    while (dirty.size) {
      const [key, data] = dirty.entries().next().value;
      dirty.delete(key);
      let ok = false;
      if (data.length <= MAX_VALUE) {
        try { ok = written(await platform.setStorage({ key, data })); } catch (e) { ok = false; }
      }
      if (!ok) failed.set(key, data);
    }
    failed.forEach((data, key) => { if (!dirty.has(key)) dirty.set(key, data); });
    writing = null;
    if (failed.size) unsaved();
  })();
  return writing;
}

export function setItem(key, value) {
  const data = String(value);
  memory.set(key, data);
  if (mode === 'platform') {
    dirty.set(key, data);
    drain();
  } else if (mode === 'browser') {
    try { localStorage.setItem(key, data); } catch (e) { unsaved(); }
  } else unsaved();
}

// Resolves once everything set so far has been tried, for leaving the tool.
export function flushStore() {
  return mode === 'platform' && (writing || dirty.size) ? drain() : Promise.resolve();
}

// 'platform' 容器存储 | 'browser' 浏览器存储 | 'memory' 只在内存（读失败或版本未知）
export const storeMode = () => mode;
