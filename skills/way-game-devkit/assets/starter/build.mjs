// node build.mjs <web|debug|xhs|tap|bili> [--serve]
// web = 网页版；debug = 网页版 + 调试接口（peek 和开发用）；xhs / tap / bili = 平台包的产物目录。
// 各产物各在 dist-<mode>/。调试接口只存在于 debug：代码里用 if (__DEBUG__) 包住，其余构建整段摇掉。
import { build, context } from 'esbuild';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const mode = process.argv[2] || 'web';
if (!['web', 'debug', 'xhs', 'tap', 'bili'].includes(mode)) { console.error('mode: web | debug | xhs | tap | bili'); process.exit(1); }

// TapTap 的 ID 放 .env.tap（不进仓库）。没有这个文件也能构建，出的是无广告无榜单的包。
function tapEnv() {
  const env = {};
  if (existsSync('.env.tap')) {
    for (const line of readFileSync('.env.tap', 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (m && m[2]) env[m[1]] = m[2];
    }
  }
  const boards = {};
  for (const k in env) if (k.startsWith('TAP_BOARD_')) boards[k.slice(10).toLowerCase()] = env[k]; // TAP_BOARD_BEST → boards.best
  return { adRewarded: env.TAP_AD_REWARDED, adInterstitial: env.TAP_AD_INTERSTITIAL, shareTemplate: env.TAP_SHARE_TEMPLATE, boards };
}

// B站 Toy 的榜位放 .env.bili（可进仓库，没有密钥）：BILI_BOARD_BEST=1 → boards.best = 1，榜位只能 1–5；
// BILI_PERIOD=week 定榜单周期（all / month / week / day，默认 all）。没有这个文件出的是无榜单的包。
function biliEnv() {
  const boards = {};
  let period;
  if (existsSync('.env.bili')) {
    for (const line of readFileSync('.env.bili', 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
      if (!m || !m[2]) continue;
      if (m[1].startsWith('BILI_BOARD_')) boards[m[1].slice(11).toLowerCase()] = Number(m[2]);
      if (m[1] === 'BILI_PERIOD') period = m[2];
    }
  }
  return { boards, period };
}

// three.js 载入贴图模块时会探测 OffscreenCanvas，小红书出包审计按「离屏渲染」拦下（只在 Android 13+ 跑）。
// 用 three 的项目在 xhs 产物里把探测钉成 false；没用 three 的项目这个插件什么也不做。
const noOffscreenCanvas = {
  name: 'no-offscreen-canvas',
  setup(b) {
    b.onLoad({ filter: /three[\\/]build[\\/]three\.(module|core)\.js$/ }, (args) => {
      let code = readFileSync(args.path, 'utf8');
      const probe = /useOffscreenCanvas = typeof OffscreenCanvas !== 'undefined'\s*&& \( new OffscreenCanvas\( 1, 1 \)\.getContext\( '2d' \) \) !== null;/;
      const create = 'new OffscreenCanvas( width, height )';
      if (!probe.test(code) && !code.includes(create)) return null;
      code = code.replace(probe, 'useOffscreenCanvas = false;').split(create).join("document.createElement( 'canvas' )");
      return { contents: code, loader: 'js' };
    });
  },
};

const target = mode === 'debug' ? 'web' : mode;
const outdir = 'dist-' + mode;
rmSync(outdir, { recursive: true, force: true });
mkdirSync(outdir, { recursive: true });
// Toy 的 SDK 只进 bili 产物，同步加载，main.js 运行时 window.toy 已在
const html = readFileSync('index.html', 'utf8');
writeFileSync(outdir + '/index.html', target === 'bili'
  ? html.replace('</head>', '<script src="//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js"></script>\n</head>')
  : html);
cpSync('style.css', outdir + '/style.css');

const options = {
  entryPoints: ['src/main.ts'],
  bundle: true,
  format: 'iife',
  // 小红书最低 Chrome 61；其余平台也按它出，省得维护两套
  target: ['es2017', 'chrome61'],
  minify: mode !== 'debug',
  outfile: outdir + '/main.js',
  define: {
    __TARGET__: JSON.stringify(target),
    __DEBUG__: String(mode === 'debug'),
    ...(target === 'tap' ? { __TAP__: JSON.stringify(tapEnv()) } : {}),
    ...(target === 'bili' ? { __BILI__: JSON.stringify(biliEnv()) } : {}),
  },
  logLevel: 'warning',
  plugins: target === 'xhs' ? [noOffscreenCanvas] : [],
};

if (process.argv.includes('--serve')) {
  const ctx = await context(options);
  await ctx.watch();
  const { port } = await ctx.serve({ servedir: outdir, port: 5199 });
  console.log(`http://127.0.0.1:${port}/?debug=1&save=0`);
} else {
  const r = await build({ ...options, metafile: true });
  console.log(`✓ ${outdir}/main.js  ${(Object.values(r.metafile.outputs)[0].bytes / 1024).toFixed(1)} KiB`);
}
