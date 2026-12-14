#!/usr/bin/env node
// 在虚拟时钟上跑一段脚本并截图：改完画面或流程后看结果用。页面只在 step 时前进，
// 所以同一份脚本每次截到的是同一帧。在项目目录里运行，项目要装 puppeteer-core。
//
//   node peek.mjs scenario.mjs [--dist dist] [--url http://127.0.0.1:5173/?debug=1]
//        [--out peek] [--w 390 --h 844 --dpr 2] [--hook __game | none] [--query debug=1]
//        （--hook none：截没有调试接口的平台产物时用，不等接口出现）
//        [--chrome <路径>]
//
// scenario.mjs 默认导出 async (t) => {...}：
//   t.page                 puppeteer 的 page
//   t.step(frames)         前进 frames/60 秒；返回 window[hook].info()（没有就是 null）
//   t.until(cond, max)     一帧一帧走到 cond(info) 为真
//   t.js(code)             在页面里求值
//   t.tap(x, y)            点一下（CSS 像素）
//   t.shot(name)           截一张 PNG 到 out
//   t.reload(storage)      重开页面；storage 是先写进 localStorage 的 { key: value }
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const flag = (name, def) => {
  const i = args.indexOf(name);
  if (i < 0) return def;
  const v = args[i + 1];
  args.splice(i, 2);
  return v;
};
const out = resolve(flag('--out', 'peek'));
const W = Number(flag('--w', 390));
const H = Number(flag('--h', 844));
const DPR = Number(flag('--dpr', 2));
const HOOK = flag('--hook', '__game');
const QUERY = flag('--query', '');
// 默认用独立的 chrome-headless-shell：用系统 Chrome 跑无头，会导致桌面上点不开 Chrome
function headlessShell() {
  const root = join(homedir(), '.cache/puppeteer/chrome-headless-shell');
  const versions = existsSync(root) ? readdirSync(root).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })) : [];
  return versions.map((v) => join(root, v, 'chrome-headless-shell-mac-arm64/chrome-headless-shell')).find((p) => existsSync(p));
}
const CHROME = flag('--chrome', headlessShell());
const dist = resolve(flag('--dist', 'dist'));
let url = flag('--url', '');
if (!args[0]) { console.error('usage: peek.mjs scenario.mjs [--dist dir | --url URL] [--out dir] [--hook __game]'); process.exit(1); }

if (!CHROME) { console.error('没找到 chrome-headless-shell，先装：pnpm dlx @puppeteer/browsers install chrome-headless-shell@stable --path ~/.cache/puppeteer'); process.exit(1); }

// 依赖从项目里找，不从 skill 目录找
const puppeteer = createRequire(join(process.cwd(), 'package.json'))('puppeteer-core');
const scenario = (await import(pathToFileURL(resolve(args[0])).href)).default;
const vclock = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'vclock.js'), 'utf8');
mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm' };
let server = null;
if (!url) {
  server = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0]);
    const file = join(dist, path === '/' ? 'index.html' : path);
    if (!file.startsWith(dist) || !existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${server.address().port}/${QUERY ? '?' + QUERY : ''}`;
}

const profile = mkdtempSync(join(tmpdir(), 'peek-'));
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, userDataDir: profile,
  defaultViewport: { width: W, height: H, deviceScaleFactor: DPR, isMobile: true, hasTouch: true },
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run'],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pageErrors = 0;
const t = {
  page: null,
  async reload(storage) {
    if (t.page) await t.page.close();
    const page = await browser.newPage();
    page.on('pageerror', (e) => { pageErrors++; console.error('  [page error]', e.message); });
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) { pageErrors++; console.error('  [console]', m.text().slice(0, 300)); } });
    page.on('response', (r) => { if (r.status() >= 400 && !/favicon\.ico/.test(r.url())) { pageErrors++; console.error('  [' + r.status() + ']', r.url()); } });
    await page.evaluateOnNewDocument(vclock);
    if (storage) await page.evaluateOnNewDocument(`try{const s=${JSON.stringify(storage)};for(const k in s){if(s[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,s[k]);}}catch(e){}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    t.page = page;
    // 贴图等资源按真实时间加载；等调试接口出现（最多 10 秒），没有接口也继续
    for (let i = 0; i < (HOOK === 'none' ? 20 : 400); i++) {
      if (HOOK !== 'none' && await page.evaluate(`!!window[${JSON.stringify(HOOK)}]`)) break;
      await sleep(25);
    }
    await t.step(20);
  },
  js: (code) => t.page.evaluate(code),
  async step(frames = 1) {
    let info = null;
    for (let i = 0; i < frames; i++) {
      info = await t.page.evaluate(`(() => { window.__vt.step(1000 / 60); const g = window[${JSON.stringify(HOOK)}]; return g && typeof g.info === 'function' ? g.info() : null; })()`);
    }
    return info;
  },
  async until(cond, max = 6000) {
    for (let i = 0; i < max; i++) {
      const info = await t.step(1);
      if (cond(info)) return info;
    }
    throw new Error('until: 走了 ' + max + ' 帧还没等到');
  },
  async tap(x, y) {
    await t.page.touchscreen.tap(x, y);
    await t.step(2);
  },
  async shot(name) {
    await t.page.screenshot({ path: join(out, name + '.png') });
    console.log('shot', join(out, name + '.png'));
  },
};
try {
  await t.reload();
  await scenario(t);
} finally {
  await browser.close();
  if (server) { server.close(); server.closeAllConnections(); }
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* 还在关 */ }
}
if (pageErrors) { console.error(`✗ 页面报错 ${pageErrors} 条`); process.exit(1); }
