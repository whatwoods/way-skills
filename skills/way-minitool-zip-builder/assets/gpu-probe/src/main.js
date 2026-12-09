(function () {
  'use strict';

  ['contextmenu', 'selectstart', 'dragstart', 'gesturestart', 'gesturechange', 'gestureend'].forEach(function (type) {
    document.addEventListener(type, function (e) { e.preventDefault(); }, { passive: false });
  });

  var out = document.getElementById('out');
  var sections = [];
  var pills = {};

  // ---------- 输出 ----------
  function section(title) {
    var el = document.createElement('section');
    var h = document.createElement('h2');
    h.textContent = title;
    el.appendChild(h);
    out.appendChild(el);
    var sec = { title: title, rows: [], el: el };
    sections.push(sec);
    return sec;
  }

  function row(sec, k, v, s) {
    var r = document.createElement('div');
    r.className = 'row' + (s ? ' ' + s : '');
    var a = document.createElement('span');
    a.className = 'k';
    a.textContent = k;
    var b = document.createElement('span');
    b.className = 'v';
    b.textContent = String(v);
    r.appendChild(a);
    r.appendChild(b);
    sec.el.appendChild(r);
    var item = { k: k, v: String(v), s: s || '' };
    sec.rows.push(item);
    return item;
  }

  function has(sec, k, cond, extra) {
    return row(sec, k, (cond ? '有' : '无') + (extra ? ' ' + extra : ''), cond ? 'ok' : 'no');
  }

  function pill(id, state) {
    var el = document.getElementById('p-' + id);
    pills[id] = state;
    if (el) el.className = 'pill ' + state;
  }

  function errText(e) {
    if (!e) return '未知错误';
    return String(e.errMsg || e.message || e).slice(0, 120);
  }

  function timeout(promise, ms) {
    return Promise.race([
      promise,
      new Promise(function (resolve, reject) {
        setTimeout(function () { reject(new Error('超时 ' + ms + 'ms')); }, ms);
      })
    ]);
  }

  // ---------- 平台 ----------
  var miniTool = window.xhs && window.xhs.miniTool;

  function hasApi(name) {
    return !!(miniTool && typeof miniTool[name] === 'function');
  }

  function readBuildVersion(launchOptions) {
    var env = launchOptions && launchOptions.miniToolEnv;
    return Number(env && env.buildVersion) || 0;
  }

  async function getClientVersion() {
    var xhs = window.xhs;
    var v = readBuildVersion(xhs && xhs.launchOptions);
    if (!v && hasApi('getLaunchOptions')) {
      try {
        v = readBuildVersion(await miniTool.getLaunchOptions());
      } catch (e) {
        v = 0;
      }
    }
    return Math.floor(v / 1000);
  }

  async function layoutTop() {
    if (!hasApi('getWindowInfo')) return;
    try {
      var info = await miniTool.getWindowInfo();
      var scale = info.windowWidth ? window.innerWidth / info.windowWidth : 1;
      var bottom = info.safeArea ? info.safeArea.top : 0;
      var btns = info.menuButtons || {};
      ['back', 'me', 'share'].forEach(function (name) {
        if (btns[name] && btns[name].bottom > bottom) bottom = btns[name].bottom;
      });
      document.getElementById('top').style.paddingTop = Math.round(bottom * scale + 12) + 'px';
    } catch (e) {
      // 保留默认留白
    }
  }

  // ---------- 环境 ----------
  function probeEnv(clientVersion) {
    var sec = section('环境');
    var ua = navigator.userAgent || '';
    var chrome = /Chrome\/(\d+)/.exec(ua);
    var ios = /OS (\d+[_\d]*) like Mac/.exec(ua);
    var android = /Android (\d+(\.\d+)?)/.exec(ua);
    var cv = clientVersion ? String(clientVersion) : '';
    row(sec, '客户端', cv ? cv.slice(0, -3) + '.' + cv.slice(-3, -1) + '.' + cv.slice(-1) : '未知', cv ? '' : 'warn');
    if (android) row(sec, 'Android', android[1]);
    if (ios) row(sec, 'iOS（UA 值，26 起冻结）', ios[1].replace(/_/g, '.'));
    if (chrome) row(sec, '内核 Chrome', chrome[1]);
    row(sec, '视口', window.innerWidth + '×' + window.innerHeight + ' @' + (window.devicePixelRatio || 1));
    row(sec, 'CPU 核心', navigator.hardwareConcurrency || '未知');
    row(sec, '内存 GB', navigator.deviceMemory || '未知');
    row(sec, 'UA', ua);
  }

  // ---------- WebGL ----------
  function compile(gl, vsSrc, fsSrc, beforeLink) {
    function sh(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error(gl.getShaderInfoLog(s) || '着色器编译失败');
      }
      return s;
    }
    var p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
    if (beforeLink) beforeLink(p);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(p) || '程序链接失败');
    }
    return p;
  }

  function rendererName(gl) {
    var ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) return gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return gl.getParameter(gl.RENDERER);
  }

  function compressedFormats(gl) {
    var map = {
      ASTC: 'WEBGL_compressed_texture_astc',
      ETC2: 'WEBGL_compressed_texture_etc',
      ETC1: 'WEBGL_compressed_texture_etc1',
      S3TC: 'WEBGL_compressed_texture_s3tc',
      PVRTC: 'WEBGL_compressed_texture_pvrtc',
      BPTC: 'EXT_texture_compression_bptc'
    };
    var list = [];
    Object.keys(map).forEach(function (k) {
      if (gl.getExtension(map[k]) || gl.getExtension('WEBKIT_' + map[k])) list.push(k);
    });
    return list.length ? list.join(' ') : '无';
  }

  // 浮点纹理作为渲染目标：帧缓冲完整 + 写入 + 回读
  function floatTarget(gl, internal, format, type, readable) {
    var tex = gl.createTexture();
    var fb = gl.createFramebuffer();
    var result = null;
    try {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, format, type, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        result = '可写';
        if (readable) {
          gl.clearColor(2.5, -1, 0.25, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
          var px = new Float32Array(4);
          while (gl.getError() !== gl.NO_ERROR) { /* 清空错误队列 */ }
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, px);
          if (gl.getError() === gl.NO_ERROR && Math.abs(px[0] - 2.5) < 0.01 && Math.abs(px[1] + 1) < 0.01) {
            result = '可写可读';
          }
        }
      }
    } catch (e) {
      result = null;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(fb);
    gl.deleteTexture(tex);
    return result;
  }

  function transformFeedbackWorks(gl) {
    try {
      var p = compile(gl,
        '#version 300 es\nin float a; out float b; void main(){ b = a * 2.0 + 1.0; gl_Position = vec4(0.0, 0.0, 0.0, 1.0); gl_PointSize = 1.0; }',
        '#version 300 es\nprecision mediump float; out vec4 o; void main(){ o = vec4(1.0); }',
        function (prog) { gl.transformFeedbackVaryings(prog, ['b'], gl.SEPARATE_ATTRIBS); });
      var vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      var inBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, inBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([1, 2, 3, 4]), gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(p, 'a');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 1, gl.FLOAT, false, 0, 0);
      var outBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, outBuf);
      gl.bufferData(gl.ARRAY_BUFFER, 16, gl.STREAM_READ);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.useProgram(p);
      gl.enable(gl.RASTERIZER_DISCARD);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, outBuf);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, 4);
      gl.endTransformFeedback();
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
      gl.disable(gl.RASTERIZER_DISCARD);
      var res = new Float32Array(4);
      gl.bindBuffer(gl.ARRAY_BUFFER, outBuf);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, res);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      gl.bindVertexArray(null);
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(inBuf);
      gl.deleteBuffer(outBuf);
      gl.deleteProgram(p);
      return res[0] === 3 && res[1] === 5 && res[2] === 7 && res[3] === 9;
    } catch (e) {
      return false;
    }
  }

  function release(gl) {
    var ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  }

  function probeGL1() {
    var sec = section('WebGL 1');
    var gl = null;
    try {
      gl = document.createElement('canvas').getContext('webgl');
    } catch (e) {
      gl = null;
    }
    if (!gl) {
      row(sec, '上下文', '无', 'no');
      return false;
    }
    row(sec, 'GPU', rendererName(gl));
    row(sec, '最大纹理', gl.getParameter(gl.MAX_TEXTURE_SIZE));
    has(sec, '实例化', !!gl.getExtension('ANGLE_instanced_arrays'));
    has(sec, '32 位索引', !!gl.getExtension('OES_element_index_uint'));
    has(sec, '深度纹理', !!gl.getExtension('WEBGL_depth_texture'));
    has(sec, '多渲染目标', !!gl.getExtension('WEBGL_draw_buffers'));
    var f = gl.getExtension('OES_texture_float');
    var hf = gl.getExtension('OES_texture_half_float');
    gl.getExtension('WEBGL_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    var rt32 = f ? floatTarget(gl, gl.RGBA, gl.RGBA, gl.FLOAT, false) : null;
    var rt16 = hf ? floatTarget(gl, gl.RGBA, gl.RGBA, hf.HALF_FLOAT_OES, false) : null;
    row(sec, '32 位浮点目标', rt32 || '不可用', rt32 ? 'ok' : 'no');
    row(sec, '16 位浮点目标', rt16 || '不可用', rt16 ? 'ok' : 'no');
    release(gl);
    return true;
  }

  function probeGL2() {
    var sec = section('WebGL 2');
    var gl = null;
    try {
      gl = document.createElement('canvas').getContext('webgl2');
    } catch (e) {
      gl = null;
    }
    if (!gl) {
      row(sec, '上下文', '无', 'no');
      pill('gl2', 'no');
      pill('float', 'no');
      return false;
    }
    pill('gl2', 'ok');
    row(sec, 'GPU', rendererName(gl));
    row(sec, '最大纹理', gl.getParameter(gl.MAX_TEXTURE_SIZE));
    row(sec, '最大 3D 纹理', gl.getParameter(gl.MAX_3D_TEXTURE_SIZE));
    row(sec, '纹理数组层数', gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS));
    row(sec, '渲染目标数', gl.getParameter(gl.MAX_DRAW_BUFFERS));
    row(sec, 'MSAA 采样', gl.getParameter(gl.MAX_SAMPLES));
    row(sec, '顶点纹理单元', gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS));
    row(sec, 'UBO 字节', gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE));
    var hp = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT);
    row(sec, '片元 highp 位数', hp ? hp.precision : 0, hp && hp.precision >= 23 ? 'ok' : 'warn');

    var cbf = !!gl.getExtension('EXT_color_buffer_float');
    var cbhf = !!gl.getExtension('EXT_color_buffer_half_float');
    var rt16 = (cbf || cbhf) ? floatTarget(gl, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, true) : null;
    var rt32 = cbf ? floatTarget(gl, gl.RGBA32F, gl.RGBA, gl.FLOAT, true) : null;
    row(sec, '16 位浮点目标', rt16 || '不可用', rt16 ? 'ok' : 'no');
    row(sec, '32 位浮点目标', rt32 || '不可用', rt32 ? 'ok' : 'no');
    pill('float', rt32 ? 'ok' : (rt16 ? 'warn' : 'no'));
    has(sec, '浮点线性过滤', !!gl.getExtension('OES_texture_float_linear'));
    has(sec, '浮点混合', !!gl.getExtension('EXT_float_blend'));
    var tf = transformFeedbackWorks(gl);
    row(sec, '变换反馈', tf ? '运行正确' : '失败', tf ? 'ok' : 'no');
    has(sec, 'GPU 计时', !!gl.getExtension('EXT_disjoint_timer_query_webgl2'));
    has(sec, '并行编译', !!gl.getExtension('KHR_parallel_shader_compile'));
    has(sec, '多重绘制', !!gl.getExtension('WEBGL_multi_draw'));
    row(sec, '压缩纹理', compressedFormats(gl));
    row(sec, '扩展数', (gl.getSupportedExtensions() || []).length);
    release(gl);
    return true;
  }

  // ---------- WebGPU ----------
  async function gpuCompute(device) {
    var mod = device.createShaderModule({
      code: '@group(0) @binding(0) var<storage, read_write> d: array<u32>;\n' +
        '@compute @workgroup_size(4) fn main(@builtin(global_invocation_id) id: vec3<u32>) { d[id.x] = d[id.x] * 2u + 1u; }'
    });
    var pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
    var buf = device.createBuffer({
      size: 16,
      usage: window.GPUBufferUsage.STORAGE | window.GPUBufferUsage.COPY_SRC | window.GPUBufferUsage.COPY_DST
    });
    device.queue.writeBuffer(buf, 0, new Uint32Array([1, 2, 3, 4]));
    var rb = device.createBuffer({ size: 16, usage: window.GPUBufferUsage.MAP_READ | window.GPUBufferUsage.COPY_DST });
    var bg = device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: [{ binding: 0, resource: { buffer: buf } }]
    });
    var enc = device.createCommandEncoder();
    var pass = enc.beginComputePass();
    pass.setPipeline(pipe);
    pass.setBindGroup(0, bg);
    pass.dispatchWorkgroups(1);
    pass.end();
    enc.copyBufferToBuffer(buf, 0, rb, 0, 16);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(window.GPUMapMode.READ);
    var res = new Uint32Array(rb.getMappedRange().slice(0));
    rb.unmap();
    return res[0] === 3 && res[1] === 5 && res[2] === 7 && res[3] === 9;
  }

  async function probeGPU() {
    var sec = section('WebGPU');
    var gpu = navigator.gpu;
    if (!gpu) {
      row(sec, 'navigator.gpu', '无', 'no');
      pill('gpu', 'no');
      return;
    }
    row(sec, 'navigator.gpu', '有', 'ok');
    pill('gpu', 'warn');
    try {
      var adapter = await timeout(gpu.requestAdapter(), 6000);
      if (!adapter) {
        row(sec, '适配器', '无', 'no');
        pill('gpu', 'no');
        return;
      }
      var info = adapter.info;
      if (!info && typeof adapter.requestAdapterInfo === 'function') {
        info = await adapter.requestAdapterInfo();
      }
      var name = info ? [info.vendor, info.architecture, info.device, info.description].filter(Boolean).join(' ') : '';
      row(sec, '适配器', name || '有', 'ok');
      var lim = adapter.limits || {};
      row(sec, '最大纹理', lim.maxTextureDimension2D || '未知');
      row(sec, '存储缓冲 MB', lim.maxStorageBufferBindingSize ? Math.round(lim.maxStorageBufferBindingSize / 1048576) : '未知');
      row(sec, '计算调用数', lim.maxComputeInvocationsPerWorkgroup || '未知');
      var feats = [];
      if (adapter.features && adapter.features.forEach) {
        adapter.features.forEach(function (f) { feats.push(f); });
      }
      row(sec, '特性', feats.length ? feats.join(' ') : '无');
      var device = await timeout(adapter.requestDevice(), 6000);
      row(sec, '设备', '已创建', 'ok');
      var ctx = null;
      try {
        ctx = document.createElement('canvas').getContext('webgpu');
      } catch (e) {
        ctx = null;
      }
      has(sec, '画布上下文', !!ctx, ctx && gpu.getPreferredCanvasFormat ? gpu.getPreferredCanvasFormat() : '');
      var ok = false;
      try {
        ok = await timeout(gpuCompute(device), 6000);
      } catch (e) {
        row(sec, '计算错误', errText(e), 'no');
      }
      row(sec, '计算着色器', ok ? '运行正确' : '失败', ok ? 'ok' : 'no');
      pill('gpu', ok && ctx ? 'ok' : 'warn');
      if (device.destroy) device.destroy();
    } catch (e) {
      row(sec, '错误', errText(e), 'no');
      pill('gpu', 'no');
    }
  }

  // ---------- 线程与其他 ----------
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

  function probeMisc() {
    var sec = section('线程与其他');
    has(sec, 'Worker 构造器', typeof window.Worker === 'function');
    has(sec, 'OffscreenCanvas', typeof window.OffscreenCanvas === 'function');
    has(sec, 'SharedArrayBuffer', typeof window.SharedArrayBuffer === 'function');
    has(sec, 'WebAssembly 对象', 'WebAssembly' in window);
    has(sec, 'createImageBitmap', typeof window.createImageBitmap === 'function');
    has(sec, 'ImageDecoder', typeof window.ImageDecoder === 'function');
    has(sec, 'VideoDecoder', typeof window.VideoDecoder === 'function');
    has(sec, '摄像头接口', !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia));
    row(sec, '50 万排序 ms', sortBench(500000).toFixed(1));
    if (typeof window.PROBE_WORKER !== 'function') {
      pill('worker', typeof window.Worker === 'function' ? 'warn' : 'no');
    }
    return sec;
  }

  function probePlatform() {
    var sec = section('平台接口');
    ['getWindowInfo', 'startGyroscope', 'vibrateShort', 'setKeepScreenOn', 'share', 'saveImageToPhotosAlbum', 'writeTempFile']
      .forEach(function (name) { has(sec, name, hasApi(name)); });
  }

  // ---------- 跑分：实例化半透明高斯片 ----------
  var LEVELS = [50000, 100000, 200000, 400000, 800000];
  var OVERDRAW = 8;

  function nextFrame() {
    return new Promise(function (resolve) { requestAnimationFrame(resolve); });
  }

  async function runBench() {
    var sec = section('泼溅跑分');
    var stage = document.getElementById('stage');
    var label = document.getElementById('stage-label');
    var old = document.getElementById('bench');
    var canvas = document.createElement('canvas');
    canvas.id = 'bench';
    stage.replaceChild(canvas, old);
    stage.className = 'on';

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = Math.round(window.innerWidth * dpr);
    var H = Math.round(window.innerHeight * dpr);
    canvas.width = W;
    canvas.height = H;

    var lost = false;
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      lost = true;
    });

    var opts = { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' };
    var gl = null;
    var isGL2 = false;
    try {
      gl = canvas.getContext('webgl2', opts);
      isGL2 = !!gl;
      if (!gl) gl = canvas.getContext('webgl', opts);
    } catch (e) {
      gl = null;
    }
    var inst = gl && !isGL2 ? gl.getExtension('ANGLE_instanced_arrays') : null;
    if (!gl || (!isGL2 && !inst)) {
      row(sec, '结果', '无实例化渲染', 'no');
      stage.className = '';
      return;
    }

    try {
      var p = compile(gl,
        'attribute vec2 corner; attribute vec4 inst; attribute vec4 col;' +
        'uniform float t; uniform vec2 px; varying vec2 uv; varying vec4 c;' +
        'void main(){ float a = t * 0.5; float cs = cos(a); float sn = sin(a);' +
        'vec3 p = vec3(inst.x * cs - inst.z * sn, inst.y, inst.x * sn + inst.z * cs);' +
        'float w = 2.2 + p.z; vec2 q = p.xy / w * 1.6;' +
        'gl_Position = vec4(q + corner * px, 0.0, 1.0); uv = corner; c = col; }',
        'precision mediump float; varying vec2 uv; varying vec4 c;' +
        'void main(){ float a = exp(-4.0 * dot(uv, uv)) * c.a; gl_FragColor = vec4(c.rgb * a, a); }');
      gl.useProgram(p);

      var max = LEVELS[LEVELS.length - 1];
      var pos = new Float32Array(max * 4);
      var col = new Uint8Array(max * 4);
      for (var i = 0; i < max; i++) {
        pos[i * 4] = Math.random() * 2 - 1;
        pos[i * 4 + 1] = Math.random() * 2 - 1;
        pos[i * 4 + 2] = Math.random() * 2 - 1;
        col[i * 4] = 80 + Math.random() * 175;
        col[i * 4 + 1] = 80 + Math.random() * 175;
        col[i * 4 + 2] = 80 + Math.random() * 175;
        col[i * 4 + 3] = 150;
      }

      var divisor = function (loc, n) {
        if (isGL2) gl.vertexAttribDivisor(loc, n);
        else inst.vertexAttribDivisorANGLE(loc, n);
      };
      var quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      var lc = gl.getAttribLocation(p, 'corner');
      gl.enableVertexAttribArray(lc);
      gl.vertexAttribPointer(lc, 2, gl.FLOAT, false, 0, 0);

      var pb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, pb);
      gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
      var li = gl.getAttribLocation(p, 'inst');
      gl.enableVertexAttribArray(li);
      gl.vertexAttribPointer(li, 4, gl.FLOAT, false, 0, 0);
      divisor(li, 1);

      var cb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, cb);
      gl.bufferData(gl.ARRAY_BUFFER, col, gl.STATIC_DRAW);
      var lcol = gl.getAttribLocation(p, 'col');
      gl.enableVertexAttribArray(lcol);
      gl.vertexAttribPointer(lcol, 4, gl.UNSIGNED_BYTE, true, 0, 0);
      divisor(lcol, 1);

      var ut = gl.getUniformLocation(p, 't');
      var upx = gl.getUniformLocation(p, 'px');
      gl.viewport(0, 0, W, H);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 1);

      row(sec, '画布', W + '×' + H + (isGL2 ? ' GL2' : ' GL1') + ' 叠绘' + OVERDRAW + '倍');

      for (var li2 = 0; li2 < LEVELS.length && !lost; li2++) {
        var n = LEVELS[li2];
        var side = Math.sqrt(OVERDRAW * W * H / n);
        label.textContent = (n / 10000) + ' 万';
        gl.uniform2f(upx, side / W, side / H);
        var deltas = [];
        var last = 0;
        for (var f = 0; f < 52 && !lost; f++) {
          var now = await nextFrame();
          if (f > 12) deltas.push(now - last);
          last = now;
          gl.uniform1f(ut, now / 1000);
          gl.clear(gl.COLOR_BUFFER_BIT);
          if (isGL2) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
          else inst.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, n);
        }
        if (lost) {
          row(sec, (n / 10000) + ' 万', '上下文丢失', 'no');
          break;
        }
        deltas.sort(function (a, b) { return a - b; });
        var med = deltas[deltas.length >> 1] || 1000;
        var fps = 1000 / med;
        row(sec, (n / 10000) + ' 万', fps.toFixed(0) + ' fps', fps >= 50 ? 'ok' : (fps >= 28 ? 'warn' : 'no'));
        if (fps < 12) break;
      }
    } catch (e) {
      row(sec, '错误', errText(e), 'no');
    }
    if (!lost) release(gl);
    stage.className = '';
    sec.el.scrollIntoView();
  }

  // ---------- 陀螺仪 ----------
  async function runGyro() {
    var sec = section('陀螺仪');
    var names = ['startGyroscope', 'stopGyroscope', 'onGyroscopeChange', 'offGyroscopeChange'];
    if (!names.every(hasApi)) {
      row(sec, '接口', '无', 'no');
      sec.el.scrollIntoView();
      return;
    }
    var times = [];
    var peak = 0;
    var onFrame = function (frame) {
      times.push(performance.now());
      var m = Math.sqrt(frame.x * frame.x + frame.y * frame.y + frame.z * frame.z);
      if (m > peak) peak = m;
    };
    try {
      miniTool.onGyroscopeChange(onFrame);
      await miniTool.startGyroscope({ interval: 'ui' });
      await new Promise(function (resolve) { setTimeout(resolve, 3000); });
      await miniTool.stopGyroscope();
      var n = times.length;
      if (n > 1) {
        var avg = (times[n - 1] - times[0]) / (n - 1);
        row(sec, '平均间隔 ms', avg.toFixed(1), avg <= 70 ? 'ok' : 'warn');
        row(sec, '3 秒帧数', n);
        row(sec, '峰值 rad/s', peak.toFixed(2));
      } else {
        row(sec, '数据', '无帧', 'no');
      }
    } catch (e) {
      row(sec, '错误', errText(e), 'no');
    } finally {
      miniTool.offGyroscopeChange(onFrame);
    }
    sec.el.scrollIntoView();
  }

  // ---------- 存图 ----------
  function wrap(ctx, text, maxWidth) {
    var lines = [];
    var line = '';
    for (var i = 0; i < text.length; i++) {
      var test = line + text[i];
      if (line && ctx.measureText(test).width > maxWidth) {
        lines.push(line);
        line = text[i];
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
    return lines.length ? lines : [''];
  }

  function buildImage() {
    var W = 750;
    var pad = 32;
    var lh = 34;
    var font = '22px -apple-system, "PingFang SC", sans-serif';
    var m = document.createElement('canvas').getContext('2d');
    m.font = font;
    var colors = { ok: '#16a34a', no: '#dc2626', warn: '#d97706', '': '#111827' };
    var ops = [];
    var y = pad + 40;
    var names = { gl2: 'WebGL 2', float: '浮点渲染', gpu: 'WebGPU', worker: 'Worker' };
    var head = Object.keys(names).map(function (k) {
      var s = pills[k];
      return names[k] + (s === 'ok' ? ' ✓' : (s === 'no' ? ' ✗' : ' ?'));
    }).join('   ');
    ops.push({ t: '3D 探针', x: pad, y: y, c: '#111827', f: 'bold 34px -apple-system, "PingFang SC", sans-serif' });
    y += 48;
    ops.push({ t: head, x: pad, y: y, c: '#111827', f: font });
    y += 20;
    sections.forEach(function (sec) {
      y += 44;
      ops.push({ t: sec.title, x: pad, y: y, c: '#6b7280', f: 'bold 22px -apple-system, "PingFang SC", sans-serif' });
      y += 8;
      sec.rows.forEach(function (r) {
        var lines = wrap(m, r.v, W - pad * 2 - 250);
        lines.forEach(function (ln, i) {
          y += lh;
          if (i === 0) ops.push({ t: r.k, x: pad, y: y, c: '#374151', f: font });
          ops.push({ t: ln, x: pad + 250, y: y, c: colors[r.s], f: font });
        });
      });
    });
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = y + pad;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.textBaseline = 'alphabetic';
    ops.forEach(function (o) {
      ctx.font = o.f;
      ctx.fillStyle = o.c;
      ctx.fillText(o.t, o.x, o.y);
    });
    return canvas;
  }

  async function saveImage(btn) {
    if (!hasApi('saveImageToPhotosAlbum')) {
      btn.textContent = '不可用';
      return;
    }
    try {
      var data = buildImage().toDataURL('image/png');
      var path = data;
      if (hasApi('writeTempFile')) {
        var res = await miniTool.writeTempFile({ data: data });
        if (res && res.filePath) path = res.filePath;
      }
      await miniTool.saveImageToPhotosAlbum({ filePath: path });
      btn.textContent = '已存';
    } catch (e) {
      btn.textContent = '失败';
    }
  }

  // ---------- 启动 ----------
  function bind(id, fn) {
    var btn = document.getElementById(id);
    var text = btn.textContent;
    var busy = false;
    btn.disabled = false;
    btn.addEventListener('click', async function () {
      if (busy) return;
      busy = true;
      btn.disabled = true;
      btn.textContent = text;
      try {
        await fn(btn);
      } catch (e) {
        // 各任务自行输出错误
      }
      btn.disabled = false;
      busy = false;
    });
  }

  async function main() {
    layoutTop();
    var clientVersion = await getClientVersion();
    var wait = document.getElementById('wait');
    if (wait) out.removeChild(wait);

    probeEnv(clientVersion);
    probeGL2();
    probeGL1();
    await probeGPU();
    var misc = probeMisc();
    if (typeof window.PROBE_WORKER === 'function') {
      try {
        await window.PROBE_WORKER({ sec: misc, row: row, has: has, pill: pill, clientVersion: clientVersion });
      } catch (e) {
        row(misc, 'Worker 错误', errText(e), 'no');
        pill('worker', 'no');
      }
    }
    probePlatform();

    bind('b-bench', runBench);
    bind('b-gyro', runGyro);
    bind('b-save', saveImage);
  }

  main().catch(function (e) {
    var sec = section('探针错误');
    row(sec, '错误', errText(e), 'no');
  });
})();
