// 普通网页的实现：开发、自测和独立站都用它。没有广告、排行榜、赞赏。
// 每个实现只导出一个工厂函数，文件顶层不做任何事，没被选中的实现才能被打包器整份摇掉。
import type { Platform } from './types';

const BUZZ = { light: 10, medium: 20, heavy: 35 };

export function createWeb(): Platform {
  const p: Platform = {
    target: 'web',
    init: () => Promise.resolve(),
    load(key) { try { return localStorage.getItem(key); } catch { return null; } },
    readFailed: false,
    save(key, value) { try { localStorage.setItem(key, value); } catch { p.onUnsaved(); } },
    onUnsaved() { /* main 里接上 */ },
    flush: () => Promise.resolve(),
    vibrate(kind) { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(BUZZ[kind]); } catch { /* 不支持 */ } },
    keepScreenOn() { /* 网页上不管 */ },
    topInset: 0,
    capsule: null,
    now: () => performance.now(),
    social: {
      canSaveImage: true,
      canShare: typeof navigator.share === 'function',
      canReward: false,
      saveImage(canvas, name) {
        return new Promise((done) => canvas.toBlob((b) => {
          if (!b) return done(false);
          const a = document.createElement('a');
          const url = URL.createObjectURL(b);
          a.href = url; a.download = name; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          done(true);
        }, 'image/png'));
      },
      share: ({ title, text }) => navigator.share({ title, text, url: location.href }).then(() => true, (e) => (e as Error).name === 'AbortError'),
      reward: () => Promise.resolve(false),
    },
    rank: null,
    ads: null,
  };
  return p;
}
