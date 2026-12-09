#!/usr/bin/env node
// 小红书小工具统一出包：查违禁能力和文件类型 → 审计 → 写 mini_tool.json → 打 zip → 再审计。
// 规则来源是 way-minitool-zip-builder；这里只是把各项目重复写的外壳收成一个入口。
//
//   node pack-xhs.mjs --dist dist --zip release/name.zip
//     [--high false|true]        高消耗标记，默认 false；用了 Worker / 离屏渲染必须传 true
//     [--ban 名字=正则] ...       项目自己的禁词，如 --ban 'debug hook=__game|__DEV__'
//     [--max-files 200]          文件数上限，超过报错
//     [--author vendor/author-page] 作者页副本目录；存在就在出包前从平台拉作品列表检查，过期不出包
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
const one = (k, d) => { const i = argv.indexOf(k); return i < 0 ? d : argv[i + 1]; };
const many = (k) => argv.flatMap((a, i) => (a === k ? [argv[i + 1]] : []));
const DIST = resolve(one('--dist', 'dist'));
const ZIP = resolve(one('--zip', 'release/minitool.zip'));
const HIGH = one('--high', 'false');
const MAX_FILES = Number(one('--max-files', 200));
if (!['true', 'false'].includes(HIGH)) fail('--high 只能是 true 或 false');

// 发布前检查作者页：项目里有 vendor/author-page/ 就先从平台拉作品列表再比，过期不出包
const AUTHOR = resolve(one('--author', 'vendor/author-page'));
if (existsSync(join(AUTHOR, 'author-data.js'))) {
  try { execFileSync('node', [join(dirname(fileURLToPath(import.meta.url)), 'sync-author-page.mjs'), '--check', AUTHOR], { stdio: 'inherit' }); }
  catch { fail('作者页过期，按上面的命令同步后重新构建出包'); }
}
if (!existsSync(join(DIST, 'index.html'))) fail(`${DIST} 里没有 index.html`);

const here = dirname(realpathSync(fileURLToPath(import.meta.url)));
const SKILL = [resolve(here, '../../way-minitool-zip-builder/scripts'), `${process.env.HOME}/.agents/skills/way-minitool-zip-builder/scripts`]
  .find((p) => existsSync(join(p, 'audit_artifact.mjs')));
if (!SKILL) fail('找不到 way-minitool-zip-builder/scripts');

function fail(msg) { console.error('✗ ' + msg); process.exit(1); }

const files = readdirSync(DIST, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name !== '.DS_Store' && f.name !== 'mini_tool.json')
  .map((f) => join(f.parentPath || f.path, f.name));
const rel = (f) => relative(DIST, f);
const errors = [];

// 1. 平台上传时收的文件类型（音频、wasm、字体 ttf 等都不收）
const ALLOWED = /\.(html|css|js|json|png|jpe?g|gif|webp|svg|woff2?|mp3|m4a|aac|wav|mp4)$/i;
const refused = files.filter((f) => !ALLOWED.test(f));
if (refused.length) errors.push('平台不收的文件类型：' + refused.map(rel).join(', '));
if (files.length > MAX_FILES) errors.push(`文件数 ${files.length} 超过 ${MAX_FILES}`);

// 2. 违禁能力。Worker / 离屏渲染在 --high true 时放行（仍须满足 9.53+ 的 Worker 规则）。
const heavy = [
  ['Worker', /new Worker\(/],
  ['OffscreenCanvas', /new OffscreenCanvas|transferControlToOffscreen/],
];
const banned = [
  ['SharedWorker / ServiceWorker', /new SharedWorker\(|serviceWorker\.register/],
  ['WebAssembly', /WebAssembly\./],
  ['eval', /\beval\(|new Function\(/],
  // 包内相对路径的 fetch 放行（读包里的 mp3 等，2026-12-05 真机实测可用，用户同意放宽）；外链、变量地址仍拦
  ['network', /\bfetch\((?!\s*['"`](?!https?:|\/\/)[\w.\/-])|XMLHttpRequest|new WebSocket\(|new EventSource\(/],
  ['module syntax', /^\s*(import|export)\s/m],
  ...many('--ban').map((s) => { const i = s.indexOf('='); return [s.slice(0, i), new RegExp(s.slice(i + 1))]; }),
];
const usedHeavy = new Set();
for (const f of files.filter((x) => /\.js$/i.test(x))) {
  const js = readFileSync(f, 'utf8');
  for (const [name, re] of banned) if (re.test(js)) errors.push(`${rel(f)}：${name}`);
  for (const [name, re] of heavy) if (re.test(js)) usedHeavy.add(name);
}
if (usedHeavy.size && HIGH !== 'true') errors.push(`用了 ${[...usedHeavy].join('、')}，要么去掉，要么传 --high true（默认只在 Android 13+ 运行）`);
if (!usedHeavy.size && HIGH === 'true') console.warn('! 传了 --high true，但没扫到 Worker / 离屏渲染；确认是引擎等其他原因');

// 3. index.html：不能有内联脚本、行内事件、module、外链
for (const f of files.filter((x) => /\.html$/i.test(x))) {
  const html = readFileSync(f, 'utf8');
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) errors.push(`${rel(f)}：内联 <script>`);
  if (/\son[a-z]+=["']/i.test(html)) errors.push(`${rel(f)}：行内事件`);
  if (/type=["']module/i.test(html)) errors.push(`${rel(f)}：module 脚本`);
  if (/(src|href)=["']https?:\/\//i.test(html)) errors.push(`${rel(f)}：外链资源`);
}

// 4. 单条 Base64 解码后不超过 1 MiB
let biggest = 0;
for (const f of files.filter((x) => /\.(html|css|js|json|svg)$/i.test(x))) {
  for (const m of readFileSync(f, 'utf8').match(/[A-Za-z0-9+/]{4096,}={0,2}/g) || []) {
    const size = Math.floor((m.length * 3) / 4);
    if (size > biggest) biggest = size;
    if (size > 1048576) errors.push(`${rel(f)}：单条 Base64 ${(size / 1048576).toFixed(2)} MiB，超过 1 MiB`);
  }
}

if (errors.length) fail(errors.join('\n✗ '));

// 审计脚本自己会打印 ERROR / WARN；失败时不再叠一屏 Node 堆栈
const run = (script, ...args) => {
  try { execFileSync('node', [join(SKILL, script), ...args], { stdio: 'inherit' }); } catch { fail(`${script} 没通过，见上面的 ERROR`); }
};
run('audit_artifact.mjs', DIST);
run('write_manifest.mjs', DIST, HIGH);
mkdirSync(dirname(ZIP), { recursive: true });
rmSync(ZIP, { force: true });
execFileSync('zip', ['-r', '-q', '-9', '-X', ZIP, '.', '-x', '*.DS_Store'], { cwd: DIST, stdio: 'inherit' });
run('audit_artifact.mjs', ZIP);

const mib = (n) => (n < 1048576 ? (n / 1024).toFixed(1) + ' KiB' : (n / 1048576).toFixed(2) + ' MiB');
console.log(`✓ ${ZIP}  ${mib(statSync(ZIP).size)}（上限 10 MiB）  ${files.length + 1} 个文件  最大 Base64 ${mib(biggest)}  高消耗 ${HIGH}`);
