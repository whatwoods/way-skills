// A virtual clock for offline frame-by-frame rendering, injected before the page's own
// scripts by tools/shoot.mjs. requestAnimationFrame, performance.now, Date, setTimeout and
// setInterval all read it, and CSS transitions and animations are driven by it too, so the
// page only moves when __vt.step(ms) is called: one captured frame, exactly 1/60 s on.
(() => {
  if (window.__vt) return;
  const RealDate = Date;
  const T0 = RealDate.now();
  let now = 0;
  let seq = 1;
  const timers = new Map();
  let rafs = [];

  performance.now = () => now;
  class VDate extends RealDate {
    constructor(...a) {
      if (a.length === 0) super(T0 + now);
      else super(...a);
    }
    static now() { return T0 + now; }
  }
  window.Date = VDate;

  window.requestAnimationFrame = (cb) => {
    const id = seq++;
    rafs.push([id, cb]);
    return id;
  };
  window.cancelAnimationFrame = (id) => { rafs = rafs.filter((r) => r[0] !== id); };
  const addTimer = (cb, ms, args, every) => {
    const id = seq++;
    const d = Math.max(0.001, Number(ms) || 0); // never due inside the step that set it
    timers.set(id, { at: now + d, cb, args, every: every ? Math.max(1, d) : 0 });
    return id;
  };
  window.setTimeout = (cb, ms, ...args) => addTimer(cb, ms, args, false);
  window.setInterval = (cb, ms, ...args) => addTimer(cb, ms, args, true);
  window.clearTimeout = (id) => { timers.delete(id); };
  window.clearInterval = (id) => { timers.delete(id); };

  const ours = new WeakSet();
  function stepAnimations(dt) {
    for (const a of document.getAnimations()) {
      if (!ours.has(a)) {
        ours.add(a);
        if (a.playState === 'running' || a.pending) a.pause();
        continue;
      }
      if (a.playState !== 'paused') continue;
      a.currentTime = (a.currentTime || 0) + dt;
      const end = a.effect && a.effect.getComputedTiming().endTime;
      if (isFinite(end) && a.currentTime >= end) a.finish();
    }
  }

  function runTimers() {
    for (let guard = 0; guard < 10000; guard++) {
      let best = null;
      let bestId = 0;
      for (const [id, t] of timers) {
        if (t.at <= now && (!best || t.at < best.at)) { best = t; bestId = id; }
      }
      if (!best) return;
      if (best.every) best.at += best.every;
      else timers.delete(bestId);
      try {
        if (typeof best.cb === 'function') best.cb(...best.args);
      } catch (e) { console.error(e); }
    }
  }

  window.__vt = {
    step(dt) {
      now += dt;
      runTimers();
      stepAnimations(dt);
      const list = rafs;
      rafs = [];
      for (const [, cb] of list) {
        try { cb(now); } catch (e) { console.error(e); }
      }
      return now;
    },
    now: () => now,
  };
})();
