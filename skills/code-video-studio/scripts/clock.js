// 导演时钟：在页面自己的脚本之前注入（CDP 的 Page.addScriptToEvaluateOnNewDocument）。
// __clock.take() 之后，requestAnimationFrame、performance.now、Date.now 都走虚拟时间，
// 程序只在 __clock.step(毫秒) 时前进一帧：每帧正好 1/fps，同一个镜头可以原样再拍一遍。
// release() 交还真实时钟时接着虚拟时间往下走，时间不会倒退（倒退会让程序算出负的帧间隔）。
// 加载阶段不依赖帧回调的程序，可以在注入后立刻 take()，从第一行脚本起就是虚拟时间。
(() => {
  const realNow = performance.now.bind(performance), realDate = Date.now.bind(Date);
  const realRaf = window.requestAnimationFrame.bind(window), realCancel = window.cancelAnimationFrame.bind(window);
  let manual = false, vt = 0, off = 0, queue = [], id = 1e9;   // off：虚拟时间比真实时间快了多少
  const d0 = realDate() - realNow();
  performance.now = () => (manual ? vt : realNow() + off);
  Date.now = () => d0 + performance.now();
  window.requestAnimationFrame = (fn) => {
    if (manual) { queue.push({ id: ++id, fn }); return id; }
    return realRaf((t) => { if (manual) queue.push({ id: ++id, fn }); else fn(t + off); });   // 接管前排的回调，接管后才到：转进队列
  };
  window.cancelAnimationFrame = (h) => { queue = queue.filter((c) => c.id !== h); realCancel(h); };
  window.__clock = {
    take() { if (!manual) { vt = realNow() + off; manual = true; } },
    step(ms) { vt += ms; const run = queue; queue = []; for (const c of run) c.fn(vt); return run.length; },
    release() { if (!manual) return; off = vt - realNow(); manual = false; const run = queue; queue = []; for (const c of run) realRaf((t) => c.fn(t + off)); },
  };
})();
