(function () {
  'use strict';

  // Worker 仅客户端 9.53+ 可用；版本未知时（模拟器）在 try/catch 内尝试
  window.PROBE_WORKER = function (api) {
    var sec = api.sec;
    return new Promise(function (resolve) {
      if (typeof window.Worker !== 'function') {
        api.pill('worker', 'no');
        resolve();
        return;
      }
      if (api.clientVersion && api.clientVersion < 9530) {
        api.row(sec, 'Worker 实测', '客户端低于 9.53', 'no');
        api.pill('worker', 'no');
        resolve();
        return;
      }
      var worker = null;
      var done = false;
      var timer = 0;
      var finish = function () {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (worker) worker.terminate();
        resolve();
      };
      try {
        worker = new Worker('./probe-worker.js');
      } catch (e) {
        api.row(sec, 'Worker 实测', String(e.name || e.message || e), 'no');
        api.pill('worker', 'no');
        finish();
        return;
      }
      api.has(sec, '回收通知 onTerminate', typeof worker.onTerminate === 'function');
      var t0 = performance.now();
      worker.onmessage = function (e) {
        var m = e.data || {};
        if (m.type !== 'done') return;
        var total = performance.now() - t0;
        var r = m.r;
        api.row(sec, 'Worker 实测', '运行正确', 'ok');
        api.row(sec, 'Worker 50 万排序 ms', r.sort.toFixed(1));
        api.row(sec, '4MB 往返 ms', Math.max(0, total - r.elapsed).toFixed(1));
        api.has(sec, 'Worker 内 OffscreenCanvas', r.offscreen);
        api.has(sec, 'Worker 内 WebGL 2', r.gl2);
        api.has(sec, 'Worker 内 WebGL 1', r.gl1);
        api.has(sec, 'Worker 内 WebGPU', r.gpu);
        api.pill('worker', 'ok');
        finish();
      };
      worker.onerror = function (e) {
        api.row(sec, 'Worker 实测', '脚本错误 ' + String((e && e.message) || ''), 'no');
        api.pill('worker', 'no');
        finish();
      };
      timer = setTimeout(function () {
        api.row(sec, 'Worker 实测', '超时', 'no');
        api.pill('worker', 'no');
        finish();
      }, 10000);
      var buf = new ArrayBuffer(4 * 1024 * 1024);
      worker.postMessage({ type: 'run', buf: buf }, [buf]);
    });
  };
})();
