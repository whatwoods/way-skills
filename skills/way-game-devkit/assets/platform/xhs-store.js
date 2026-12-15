// 小红书小工具的本地存储，出自碎石拉力（GT 赛车等项目原样在用）。接进新项目时改 PREFIX。
// 规则：容器 Storage 读不到不等于没有存档，也不退回浏览器存储。
// - 某个键读不出：只有它受影响，这一场写进它的临时键，原档不动；下次读得出时由 ahead 挑一份，落选的 lostItem() 能取回。
// - 键名列表都读不出、版本未知、缺方法：这一场只放内存。
// - 写入没回执按失败算，之后自动补写；超时的旧写入迟到落盘会被新值再写一遍。
// 改动后跑 <devkit>/scripts/store-check.mjs（可传项目里的副本路径）。
// Everything the game keeps on the device, read into memory before boot and written behind;
// reads stay synchronous.
//
// In the mini-tool only the platform's Storage (client 9.46+) keeps it. When that can't be used
// (client version unknown, a method missing, the key list unreadable) the session runs on
// memory alone and says 未保存 when something should have been kept. Browser storage only outside the
// mini-tool (a desktop browser, no window.xhs) or on a client known to be older than 9.46.
//
// Saves from the days the game also used localStorage move across once: copied over (the
// platform's own newer values win), read back, and only then marked done, in the platform's
// Storage. The old copies stay where they are.
const PREFIX = 'game.'; // 必须改成本项目存档键的前缀（如存档键 csd.save 就写 'csd.'）：只读回这个前缀的键，对不上就每次开机都是空档
const MIGRATED_KEY = PREFIX + 'migrated';
const MIN_CLIENT = 9460;
const TEMP = PREFIX + '~temp.'; // + 原键：原档读不出的那几场的进度
const LOST = PREFIX + '~lost.'; // + 原键：挑选时落选的那份，只留最近一份
const READ_LIMIT_MS = 5000; // 单次读取
const BOOT_LIMIT_MS = 8000; // 开机读档总共最多等这么久（含重试）
const READ_TRIES = 3;
const WRITE_LIMIT_MS = 5000;
const RETRY_MS = 4000; // 写失败后补写的间隔，逐次翻倍到 RETRY_MAX_MS
const RETRY_MAX_MS = 60000;
const MAX_VALUE = 1000000; // characters; the platform takes up to 1 MB a key
const NOTICE_GAP_MS = 30000;

const memory = new Map();
const dirty = new Map();
const latest = new Map(); // 每个键最近一次要写的内容
const unread = new Map(); // 这一场读不出的键 → 改写到哪个键，null 是哪也不能写
const lost = new Map();
let mode = 'memory'; // 'platform' | 'browser' | 'memory'
let platform = null;
let writing = null;
let retryTimer = 0;
let retryGap = RETRY_MS;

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

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// 到点后再让一拍：主线程卡过（编译着色器）时，排在后面的回执先进来。
function within(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => setTimeout(() => reject(new Error('timed out')), 50), ms);
    promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
  });
}

async function tryRead(read, until) {
  for (let i = 1; ; i++) {
    const left = until - performance.now();
    try {
      return await within(Promise.resolve().then(read), Math.max(0, Math.min(READ_LIMIT_MS, left)));
    } catch (e) {
      if (i >= READ_TRIES || until - performance.now() < 200) throw e;
      await sleep(200);
    }
  }
}

// 本项目的所有键。有值是字符串，没有记录是 null（读到 "" 也算没有记录），读不出是 undefined。
async function readPlatform(mt) {
  const until = performance.now() + BOOT_LIMIT_MS;
  const info = await tryRead(async () => {
    const r = await mt.getStorageInfo();
    if (!r || !Array.isArray(r.keys)) throw new Error('no key list');
    return r;
  }, until);
  const read = new Map();
  await Promise.all(info.keys.filter((k) => typeof k === 'string' && k.indexOf(PREFIX) === 0).map(async (key) => {
    let value;
    try {
      value = await tryRead(async () => {
        const r = await mt.getStorage({ key });
        if (!r || (r.data !== null && typeof r.data !== 'string')) throw new Error('unreadable ' + key);
        return r.data || null;
      }, until);
    } catch (e) { /* undefined */ }
    read.set(key, value);
  }));
  return read;
}

// 把读到的键放进内存，决定读不出的键写去哪。返回要在后台收尾的临时键：[原键, 落选的内容]。
function adopt(read, ahead) {
  const settle = [];
  const own = (k) => k.indexOf(TEMP) !== 0 && k.indexOf(LOST) !== 0;
  read.forEach((value, key) => {
    if (key.indexOf(LOST) === 0) {
      if (typeof value === 'string') lost.set(key.slice(LOST.length), value);
    } else if (own(key)) {
      if (typeof value === 'string') memory.set(key, value);
      else if (value === undefined) {
        const temp = TEMP + key;
        const kept = read.has(temp) ? read.get(temp) : null;
        unread.set(key, kept === undefined ? null : temp);
        if (typeof kept === 'string') memory.set(key, kept);
      }
    }
  });
  read.forEach((temp, tempKey) => {
    if (tempKey.indexOf(TEMP) !== 0 || typeof temp !== 'string') return;
    const key = tempKey.slice(TEMP.length);
    if (unread.has(key)) return;
    const main = memory.has(key) ? memory.get(key) : null;
    let win = main === null;
    if (!win && ahead) try { win = ahead(key, temp, main) === true; } catch (e) { /* 原档优先 */ }
    if (win) memory.set(key, temp);
    settle.push([key, win ? main : temp, win]);
  });
  return settle;
}

// 落选的先另存，选中的写回原键，都读回核对了才清临时键；哪步没成就留着，下次开机再来。
async function settleTemp(list) {
  for (const [key, loser, win] of list) {
    if (loser !== null) {
      lost.set(key, loser);
      queue(LOST + key, loser);
    }
    if (win) queue(key, memory.get(key));
    await drain();
    if (loser !== null && !(await readBack(LOST + key))) continue;
    if (win && !(await readBack(key))) continue;
    queue(TEMP + key, ''); // 空串就是没有记录
    await drain();
  }
}

async function readBack(key) {
  try {
    const r = await within(platform.getStorage({ key }), READ_LIMIT_MS);
    return !!r && r.data === latest.get(key);
  } catch (e) {
    return false;
  }
}

// In the background, once the game is up: the game's own writes share the queue, so an old
// value never lands over a newer one.
async function migrate() {
  if (memory.get(MIGRATED_KEY) === '1' || unread.has(MIGRATED_KEY)) return;
  const moved = [];
  for (const k of localKeys()) {
    if (k === MIGRATED_KEY || memory.has(k) || unread.has(k)) continue;
    const v = localGet(k);
    if (typeof v !== 'string' || v.length > MAX_VALUE) continue;
    memory.set(k, v);
    queue(k, v);
    moved.push(k);
  }
  await drain();
  for (const k of moved) if (!(await readBack(k))) return; // tried again next opening
  memory.set(MIGRATED_KEY, '1');
  queue(MIGRATED_KEY, '1');
  await drain();
  if (!(await readBack(MIGRATED_KEY))) memory.delete(MIGRATED_KEY);
}

// ahead(key, temp, main)：临时进度比原档靠前才返回 true，用只增不减的进度比（累计、等级、解锁），
// 不比金币和时间。不传就总是原档优先。
export async function initStore({ ahead } = {}) {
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
  let settle;
  try {
    settle = adopt(await readPlatform(mt), ahead);
  } catch (e) {
    return; // memory only: the platform's copy is left as it is
  }
  mode = 'platform';
  platform = mt;
  settleTemp(settle).then(migrate).catch(() => {});
}

export function getItem(key) {
  return memory.has(key) ? memory.get(key) : null;
}

// 一次写一个键、只写最新的值。没回执的按失败算，真写成了再核对：盖住了新值就补写。
async function write(key, data) {
  if (data.length > MAX_VALUE) return false;
  const reply = Promise.resolve().then(() => platform.setStorage({ key, data })).then(written, () => false);
  try {
    return await within(reply, WRITE_LIMIT_MS);
  } catch (e) {
    reply.then((ok) => {
      if (!ok || latest.get(key) === data) return;
      dirty.set(key, latest.get(key));
      drain();
    });
    return false;
  }
}

function queue(key, data) {
  latest.set(key, data);
  dirty.set(key, data);
}

function retryLater() {
  if (retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = 0;
    drain();
  }, retryGap);
  retryGap = Math.min(retryGap * 2, RETRY_MAX_MS);
}

// 队列空时不能进 async 函数：函数体会同步跑完、先把 writing 清成 null，外面再把已完成的 Promise 赋回去，
// writing 从此一直非空，之后的写入全被挡掉（2026-12-07 城市赛道正式版查出，开机迁移那次空写就会卡住）。
function drain() {
  if (writing) return writing;
  if (!dirty.size) return Promise.resolve();
  writing = (async () => {
    await null;
    const failed = new Set();
    while (dirty.size) {
      const [key, data] = dirty.entries().next().value;
      dirty.delete(key);
      if (await write(key, data)) failed.delete(key); // 旧值没写成、新值写成了，就别再把旧值排回去
      else failed.add(key);
    }
    failed.forEach((key) => dirty.set(key, latest.get(key)));
    writing = null;
    if (failed.size) {
      unsaved();
      retryLater();
    } else retryGap = RETRY_MS;
  })();
  return writing;
}

export function setItem(key, value) {
  const data = String(value);
  memory.set(key, data);
  if (mode === 'platform') {
    const to = unread.has(key) ? unread.get(key) : key;
    if (to === null) unsaved();
    else {
      queue(to, data);
      drain();
    }
  } else if (mode === 'browser') {
    try { localStorage.setItem(key, data); } catch (e) { unsaved(); }
  } else unsaved();
}

// Resolves once everything set so far has been tried, for leaving the tool.
export function flushStore() {
  return mode === 'platform' && (writing || dirty.size) ? drain() : Promise.resolve();
}

// 这一场读不出的键。包含主存档时界面要说一句：存档暂时没读出来，原来的进度还在，重进再试。
export const unreadKeys = () => Array.from(unread.keys());

// 挑选时落选的那份存档，给「找回」用；没有是 null。
export const lostItem = (key) => (lost.has(key) ? lost.get(key) : null);

// 'platform' 容器存储 | 'browser' 浏览器存储 | 'memory' 只在内存（键名列表读不出或版本未知）
export const storeMode = () => mode;
