// TapTap H5 的实现，写法出自 pack-battle（已过审上线）。
// H5 包里 tap 是宿主注入的全局对象，不用引 SDK；存档用浏览器 localStorage。
import type { Ads, Mutable, Platform, Rank } from './types';
import { createWeb } from './web';

// 只在 tap 构建里用 define 注入，没填的能力不出现；全空也能构建，出的是无广告无榜单的包。
declare const __TAP__: { adRewarded?: string; adInterstitial?: string; shareTemplate?: string; boards?: Record<string, string> };

type Rect = { top: number; bottom: number; left: number; right: number; width: number; height: number };
interface TapAd<C> {
  onLoad(cb: () => void): void; onError(cb: (e: unknown) => void): void; onClose(cb: (res: C) => void): void;
  show(): Promise<unknown>; load?(): Promise<unknown>;
}
interface Tap {
  createRewardedVideoAd?(o: { adUnitId: string }): TapAd<{ isEnded?: boolean } | undefined>;
  createInterstitialAd?(o: { adUnitId: string }): TapAd<void>;
  getLeaderboardManager?(): {
    submitScores(o: { scores: { leaderboardId: string; score: number }[]; callback?: object }): void;
    openLeaderboard(o: { leaderboardId: string; collection: 'public' | 'friends'; callback?: object }): void;
  };
  showShareboard?(o: { templateId: string }): void;
  vibrateShort?(o: { type: 'heavy' | 'medium' | 'light' }): unknown;
  getMenuButtonBoundingClientRect?(): Rect;
}
const RELOAD_MS = 30000;
/** 接口拿不到时顶部留的高度：安卓真机实测胶囊在 CSS 31–61 px */
const FALLBACK_TOP = 68;

/** 一条广告位：出错或展示失败后 30 秒重拉；关闭后平台自己拉下一份，拉好时 onLoad 再置回 ready */
function slot<C>(ad: TapAd<C> | null | undefined) {
  let ready = false;
  let done: ((res: C) => void) | null = null;
  const reload = () => setTimeout(() => void ad?.load?.().catch(() => undefined), RELOAD_MS);
  ad?.onLoad(() => (ready = true));
  ad?.onError(() => { ready = false; reload(); });
  ad?.onClose((res) => { ready = false; done?.(res); done = null; });
  void ad?.load?.().catch(() => undefined); // 创建后主动拉一次
  return {
    ready: () => ready,
    show: (fallback: C) => new Promise<C>((resolve) => {
      if (!ad) return resolve(fallback);
      done = resolve;
      ad.show().catch(() => { ready = false; done = null; reload(); resolve(fallback); });
    }),
  };
}

function createAds(api: Tap | undefined): Ads | null {
  const cfg = __TAP__;
  if (!api || (!cfg.adRewarded && !cfg.adInterstitial)) return null;
  const rewarded = slot(cfg.adRewarded ? api.createRewardedVideoAd?.({ adUnitId: cfg.adRewarded }) : null);
  const inter = slot(cfg.adInterstitial ? api.createInterstitialAd?.({ adUnitId: cfg.adInterstitial }) : null);
  return {
    rewardedReady: rewarded.ready,
    // 只有 isEnded === true 才算看完
    showRewarded: () => rewarded.show(undefined).then((res) => !!res?.isEnded),
    interstitialReady: inter.ready,
    showInterstitial: () => inter.show(undefined),
  };
}

function createRank(api: Tap | undefined): Rank | null {
  const boards = __TAP__.boards || {};
  const m = () => api?.getLeaderboardManager?.();
  if (!m() || !Object.keys(boards).length) return null;
  return {
    // 分数只收整数；一次最多 5 条
    submit: (board, score) => new Promise((resolve) => {
      try {
        m()!.submitScores({ scores: [{ leaderboardId: boards[board], score: Math.round(score) }], callback: { onSuccess: () => resolve(true), onFailure: () => resolve(false) } });
      } catch { resolve(false); }
    }),
    open: (board) => new Promise((resolve) => {
      try { m()!.openLeaderboard({ leaderboardId: boards[board], collection: 'public' }); } catch { /* 拉不起来 */ }
      resolve();
    }),
  };
}

export function createTap(): Platform {
  // 不用 globalThis：老内核没有
  const api = (window as unknown as { tap?: Tap }).tap;
  const p: Mutable<Platform> = createWeb();
  p.target = 'tap';
  p.topInset = FALLBACK_TOP;
  p.init = async () => {
    // 右上角胶囊浮在网页上，而 env(safe-area-inset-top) 在 TapTap 里返回 0
    try {
      const r = api?.getMenuButtonBoundingClientRect?.();
      if (r && r.bottom > 0 && r.height > 0 && r.bottom < 200) { p.capsule = r; p.topInset = r.bottom + 6; }
    } catch { /* 留着兜底值 */ }
    p.ads = createAds(api);
    p.rank = createRank(api);
  };
  // iOS 没有 navigator.vibrate，走平台接口两端都有震感
  p.vibrate = (kind) => {
    try { void Promise.resolve(api?.vibrateShort?.({ type: kind })).catch(() => undefined); } catch { /* 不支持 */ }
  };
  const template = __TAP__.shareTemplate;
  p.social.canShare = !!api?.showShareboard && !!template;
  p.social.share = () => {
    try { api!.showShareboard!({ templateId: template! }); return Promise.resolve(true); } catch { return Promise.resolve(false); }
  };
  return p;
}
