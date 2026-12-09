// B站 Toy 的实现。接口与限制见 references/bili-toy.md。
// 页面跑在 bilibili.com/toy/<slug>/ 下的跨域 iframe 里，B站 App 和网页端都能打开；
// window.toy 由 bili 构建注入 <head> 的 toy-sdk.js 提供，不在时整份退回网页实现。
import type { Mutable, Platform, Rank } from './types';
import { createWeb } from './web';

// 只在 bili 构建里用 define 注入：榜名 → 榜位（1–5），周期默认总榜。见 build.mjs 的 biliEnv()。
declare const __BILI__: { boards?: Record<string, number>; period?: 'all' | 'month' | 'week' | 'day' };

type Err = { type?: string; code?: number };
interface ContainerState { safeArea: { top: number; bottom: number }; viewport: { width: number; height: number } }
interface Toy {
  isSupport(a: string): Promise<boolean>;
  getCloudStorage(keys?: string[]): Promise<Record<string, string>>;
  setCloudStorage(items: Record<string, string>): Promise<void>;
  removeCloudStorage(keys: string[]): Promise<void>;
  submitScore(o: { board?: number; score: number }): Promise<{ score: number }>;
  getRankList(o?: { board?: number; period?: string; limit?: number }): Promise<{ rank: number; score: number; nickname: string; avatar: string }[]>;
  getMyRank(o?: { board?: number; period?: string }): Promise<{ ranked: boolean; rank: number; score: number }>;
  getContainerState(): Promise<ContainerState>;
  onContainerChange(cb: (s: ContainerState) => void): () => void;
  onPageClose(cb: () => void): () => void;
  saveImageToAlbum(o: { base64Data?: string; url?: string }): Promise<unknown>;
  share(o: { path: string }): Promise<void>;
  sharePicture(o: { base64Data?: string; url?: string }): Promise<void>;
}

// 云存储：单 Toy 最多 128 个 key，key 只能 [A-Za-z0-9_-]，value ≤ 1024 字节。
// 一个存档切成多块：<k>-0、<k>-1…，再加 <k>-m = "块数:时间戳"。所以云端合计约 100 KB，超了只存本地。
const CHUNK = 1000;
const MAX_KEYS = 120;
const LOCAL = 'bili:';
/** 存档名映射成合法 key：非法字符换成 _，再挂一段短哈希免得撞名 */
function safeKey(k: string) {
  let h = 0;
  for (let i = 0; i < k.length; i++) h = (h * 31 + k.charCodeAt(i)) | 0;
  return k.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 40) + '_' + (h >>> 0).toString(36);
}
/** 按 UTF-8 字节切块，不切断字符 */
function split(v: string) {
  const out: string[] = [];
  let cur = '', bytes = 0;
  for (const ch of v) {
    const c = ch.codePointAt(0)!;
    const b = c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
    if (bytes + b > CHUNK) { out.push(cur); cur = ''; bytes = 0; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out;
}

export function createBili(): Platform {
  const api = (window as unknown as { toy?: Toy }).toy;
  const p: Mutable<Platform> = createWeb();
  p.target = 'bili';
  if (!api) return p;

  // ---- 存档：本地镜像即时写，云端只在 flush / 页面隐藏 / 页面关闭时批量写（平台按 Toy 共享调用额度） ----
  type Entry = { v: string; t: number };
  const mem = new Map<string, Entry>();
  const fromCloud = new Map<string, Entry>(); // safeKey → 云端那份
  const cloudChunks = new Map<string, number>(); // 云端每个存档现有块数，用来删多出来的旧块
  const dirty = new Set<string>();
  let cloud = false; // 游客或读失败：整场只用本地，免得拿旧数据盖掉云端
  const local = {
    get(k: string): Entry | null { try { const s = localStorage.getItem(LOCAL + k); return s ? JSON.parse(s) : null; } catch { return null; } },
    set(k: string, e: Entry) { try { localStorage.setItem(LOCAL + k, JSON.stringify(e)); } catch { /* 无痕模式等 */ } },
  };
  p.load = (key) => {
    if (!mem.has(key)) {
      // 云端和本地镜像比时间戳，新的胜出；本地更新的标脏，下次 flush 上云
      const c = fromCloud.get(safeKey(key)) || null, l = local.get(key);
      const e = c && (!l || c.t >= l.t) ? c : l;
      if (e) mem.set(key, e);
      if (cloud && l && (!c || l.t > c.t)) dirty.add(key);
    }
    return mem.get(key)?.v ?? null;
  };
  p.save = (key, value) => {
    const e = { v: value, t: Date.now() };
    mem.set(key, e);
    local.set(key, e);
    dirty.add(key);
  };
  let writing: Promise<void> | null = null;
  let backoff = 0, until = 0; // 307044 限流：退避期内不写云端，下个时机再试，退避时长逐次翻倍
  p.flush = () => {
    if (!cloud || !dirty.size || Date.now() < until) return writing || Promise.resolve();
    const run = async () => {
      const keys = [...dirty];
      dirty.clear();
      const items: Record<string, string> = {};
      const stale: string[] = [];
      const next = new Map(cloudChunks);
      for (const key of keys) {
        const e = mem.get(key);
        if (!e) continue;
        const sk = safeKey(key);
        const parts = split(e.v);
        parts.forEach((s, i) => (items[`${sk}-${i}`] = s));
        items[`${sk}-m`] = `${parts.length}:${e.t}`;
        for (let i = parts.length; i < (cloudChunks.get(sk) || 0); i++) stale.push(`${sk}-${i}`);
        next.set(sk, parts.length);
      }
      let total = 0;
      next.forEach((n) => (total += n + 1));
      if (total > MAX_KEYS) { p.onUnsaved(); return; } // 云端放不下：本地已存，只提示
      try {
        await api.setCloudStorage(items);
        next.forEach((n, k) => cloudChunks.set(k, n));
        if (stale.length) await api.removeCloudStorage(stale).catch(() => undefined);
        backoff = 0;
      } catch (e) {
        keys.forEach((k) => dirty.add(k)); // 本地已存，留到下个时机再写，不立刻重试
        if ((e as Err)?.code === 307044) { backoff = Math.min((backoff || 15000) * 2, 600000); until = Date.now() + backoff; }
        p.onUnsaved();
      }
    };
    writing = (writing || Promise.resolve()).then(run).finally(() => { writing = null; });
    return writing;
  };

  p.init = async () => {
    const sup = (a: string) => api.isSupport(a).catch(() => false);
    // 云端读全部，拼回各存档；游客调用会失败，就只用本地
    try {
      const all = await api.getCloudStorage();
      for (const k in all) {
        const m = /^(.*)-m$/.exec(k);
        if (!m) continue;
        const [n, t] = all[k].split(':').map(Number);
        let v = '';
        for (let i = 0; i < n; i++) v += all[`${m[1]}-${i}`] ?? '';
        cloudChunks.set(m[1], n);
        fromCloud.set(m[1], { v, t });
      }
      cloud = true;
    } catch { cloud = false; }
    // 页面隐藏、关闭时尽力写一次；关键节点（结算、过关）由游戏自己调 flush()
    document.addEventListener('visibilitychange', () => { if (document.hidden) void p.flush(); });

    // ---- 安全区：App 内沉浸态时顶部状态栏 + 胶囊都算在 safeArea.top 里；网页端没有容器 ----
    if (await sup('getContainerState')) {
      const apply = (s: ContainerState) => { p.topInset = s.safeArea.top; };
      try { apply(await api.getContainerState()); } catch { /* 留 0 */ }
      try { api.onContainerChange(apply); } catch { /* 旧客户端 */ }
    }
    if (await sup('onPageClose')) { try { api.onPageClose(() => void p.flush()); } catch { /* 不保证送达 */ } }

    // ---- 存图、分享：只在 App 内有，网页端保留浏览器下载 ----
    if (await sup('saveImageToAlbum')) {
      p.social.canSaveImage = true;
      p.social.saveImage = (canvas) => api.saveImageToAlbum({ base64Data: canvas.toDataURL('image/png') }).then(() => true, () => false);
    }
    const [canShare, canPic] = await Promise.all([sup('share'), sup('sharePicture')]);
    p.social.canShare = canShare || canPic;
    p.social.share = ({ canvas }) => {
      // 有图优先分享图（成绩海报），否则分享本 Toy 首页链接
      const go = canvas && canPic ? api.sharePicture({ base64Data: canvas.toDataURL('image/png') }) : api.share({ path: 'index.html' });
      return go.then(() => true, (e: Err) => e?.type === 'cancel');
    };

    p.rank = createRank(api);
  };
  return p;
}

function createRank(api: Toy): Rank | null {
  const boards = __BILI__.boards || {};
  if (!Object.keys(boards).length) return null;
  const period = __BILI__.period || 'all';
  return {
    // 只保留历史最高；整数，±16777215。结算时提交一次，别每帧提交
    submit: (board, score) => api.submitScore({ board: boards[board], score: Math.max(-16777216, Math.min(16777215, Math.round(score))) }).then(() => true, () => false),
    // 平台没有榜单页，游戏自己画。拉一次后本地缓存，别轮询
    top: async (board, n) => {
      const b = boards[board];
      const [list, mine] = await Promise.all([
        api.getRankList({ board: b, period, limit: n }),
        api.getMyRank({ board: b, period }).catch(() => null),
      ]);
      return list.map((r) => ({ name: r.nickname, avatar: r.avatar, score: r.score, me: !!mine?.ranked && mine.rank === r.rank }));
    },
  };
}
