(function () {
  'use strict';

  function sortBench(n) {
    var d = new Float32Array(n);
    var i;
    for (i = 0; i < n; i++) d[i] = Math.random() * 100;
    var idx = new Uint32Array(n);
    var keys = new Uint16Array(n);
    var counts = new Uint32Array(65536);
    var best = 1e9;
    for (var r = 0; r < 5; r++) {
      var t0 = performance.now();
      counts.fill(0);
      for (i = 0; i < n; i++) {
        var k = (d[i] * 655.35) | 0;
        keys[i] = k;
        counts[k]++;
      }
      var sum = 0;
      for (i = 0; i < 65536; i++) {
        var c = counts[i];
        counts[i] = sum;
        sum += c;
      }
      for (i = 0; i < n; i++) idx[counts[keys[i]]++] = i;
      var t = performance.now() - t0;
      if (t < best) best = t;
    }
    return best;
  }

  function context(kind) {
    try {
      return !!new self.OffscreenCanvas(64, 64).getContext(kind);
    } catch (e) {
      return false;
    }
  }

  self.onmessage = function (e) {
    var m = e.data || {};
    if (m.type !== 'run') return;
    var start = performance.now();
    var r = { offscreen: typeof self.OffscreenCanvas === 'function', gl2: false, gl1: false };
    if (r.offscreen) {
      r.gl2 = context('webgl2');
      r.gl1 = context('webgl');
    }
    r.gpu = !!(self.navigator && self.navigator.gpu);
    r.sort = sortBench(500000);
    r.elapsed = performance.now() - start;
    self.postMessage({ type: 'done', r: r, buf: m.buf }, m.buf ? [m.buf] : []);
  };
})();
