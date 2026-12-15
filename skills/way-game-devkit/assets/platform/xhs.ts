// 小红书小工具的实现。每个能力都是「方法存在 + 客户端版本够」才用，版本未知按不支持。
// 接口契约以 way-minitool-zip-builder 的 js-api.md 和在线文档为准；这里只收已在多个项目里跑过的写法。
// 存图、发笔记、排行榜参数多且常变，按 js-api.md 现写，写好后把对应的 can* 打开。
import type { Mutable, Platform } from './types';
import { atLeast, clientVersion, flushStore, getItem, initStore, onUnsaved, setItem, storeMode, unreadKeys, type Ahead } from './xhs-store.js';

type MiniTool = Record<string, (o?: unknown) => Promise<any>>;
type Rect = { left: number; top: number; right: number; bottom: number; width: number; height: number };

// 比较值：9.50.0 → 9500
const MIN = { windowInfo: 9490, vibrate: 9500, follow: 9510, share: 9530, reward: 9533, keepOn: 9550 };
/** 这一版在创服平台开了赞赏才设 true；没开而入口露出来，点了会失败 */
const REWARD_ON = false;
/** 存档读不出时玩出的临时进度，比原档靠前才返回 true。按本作只增不减的进度写；不填就原档优先 */
const AHEAD: Ahead | undefined = undefined;
/** 量不到宿主按钮时顶部留的高度 */
const FALLBACK_TOP = 96;

export function createXhs(): Platform {
  let version: number | null = null;
  const mt = () => (window as unknown as { xhs?: { miniTool?: MiniTool } }).xhs?.miniTool;
  const can = (method: string, min: number) => atLeast(version, min) && typeof mt()?.[method] === 'function';
  const call = (method: string, arg?: unknown) => Promise.resolve().then(() => mt()![method](arg));
  const shown = (r?: Rect | null): r is Rect => !!r && r.width > 0 && r.height > 0;

  // 顶部让开宿主按钮：9.55+ 是一颗胶囊，之前是 返回 / 我 / 分享。矩形已在容器坐标系里，不要再加状态栏高度。
  async function measure(): Promise<void> {
    if (!can('getWindowInfo', MIN.windowInfo)) return;
    try {
      const info = await call('getWindowInfo');
      const b = info.menuButtons || {};
      const rects: Rect[] = shown(b.capsule) ? [b.capsule] : [b.back, b.me, b.share].filter(shown);
      const scale = window.innerWidth / (info.windowWidth || window.innerWidth);
      p.topInset = Math.round(rects.reduce((t, r) => Math.max(t, r.bottom), info.safeArea ? info.safeArea.top : 0) * scale);
      p.capsule = shown(b.capsule) ? b.capsule : null;
    } catch { /* 留着兜底值 */ }
  }

  const p: Mutable<Platform> = {
    target: 'xhs',
    readFailed: false,
    tempSave: false,
    topInset: FALLBACK_TOP,
    capsule: null,
    rank: null,
    ads: null, // 小工具没有广告
    async init() {
      await initStore({ ahead: AHEAD });
      p.readFailed = storeMode() === 'memory';
      p.tempSave = unreadKeys().length > 0;
      version = await clientVersion();
      onUnsaved(() => p.onUnsaved());
      p.social.canReward = REWARD_ON && can('rewardAuthor', MIN.reward);
      p.social.canFollow = can('share', MIN.share);
      await measure();
      // 启动时按钮可能还没布局完，窗口变化后再量
      window.addEventListener('resize', () => void measure());
    },
    load: (key) => getItem(key),
    save: (key, value) => setItem(key, value),
    onUnsaved() { /* main 里接上 */ },
    flush: () => flushStore(),
    vibrate(kind) {
      if (can('vibrateShort', MIN.vibrate)) call('vibrateShort', { type: kind }).catch(() => {});
    },
    keepScreenOn(on) {
      if (can('setKeepScreenOn', MIN.keepOn)) call('setKeepScreenOn', { keepScreenOn: !!on }).catch(() => {});
    },
    now: () => performance.now(),
    social: {
      canSaveImage: false, canShare: false, canReward: false,
      saveImage: () => Promise.resolve(false),
      share: () => Promise.resolve(false),
      // 老客户端会吞掉调用、promise 不落定，所以入口只在 canReward 为真时出现
      reward: () => (p.social.canReward ? call('rewardAuthor').then(() => true, () => true) : Promise.resolve(false)),
      // 关注（2026-12-10）：followAuthor 拉起来关注不了，改拉分享面板，面板里能关注。状态要退出重进才变，
      // 所以奖励只在启动时查到 1 后发；拉面板时配 follow-card 说明卡（「关注后重进游戏」），旧客户端才退回指胶囊「···」。
      canFollow: false,
      followStatus: () => (can('getFollowStatus', MIN.follow)
        ? call('getFollowStatus').then((r) => { const s = r && r.follow_status; return s === 0 || s === 1 || s === 2 ? s : -1; }, () => -1 as const)
        : Promise.resolve(-1 as const)),
      follow: () => (p.social.canFollow ? call('share', { type: 'card' }).then(() => {}, () => {}) : Promise.resolve()),
    },
  };
  return p;
}
