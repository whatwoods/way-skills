#!/usr/bin/env node
/**
 * 作者页同步：
 *   --refresh      用 redapp list 拉已发布作品，更新 assets/author-page/works.json，补下缺的图标
 *   --to <dir>     把组件、图片和生成的 author-data.js 复制到项目目录（整目录覆盖），带 VERSION 版本戳
 *   --check <dir>  发布前检查（出包脚本调）：先 --refresh，再比这份副本，过期退出码 1
 *   --status [root] 找 root（默认 ~/Developer）下所有 vendor/author-page 副本，逐个和当前源比，列出旧的和缺哪些作品
 * 两个参数可以同时给。账号介绍、隐藏项、单个作品的介绍覆盖（intro）改 assets/author-page/profile.json。
 * 作品介绍默认取平台上的简介（redapp list 的 description）。
 * 上线时间取 redapp history 里最早一个版本的提交时间（list 的 gmtCreate 是最新版本的，不能用）。
 * 分类在 profile.json 的 category 里配；作者页按当前游戏的分类把同类排前面，最新上线的一款带「新作」角标。
 * 图标转换用 macOS 的 sips 和 cwebp。
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "assets", "author-page");
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const to = value("--to");
const checkDir = value("--check") ? resolve(value("--check")) : null;
const statusRoot = flag("--status") ? (value("--status") && !value("--status").startsWith("--") ? resolve(value("--status")) : join(homedir(), "Developer")) : null;
if (!flag("--refresh") && !to && !statusRoot && !checkDir) {
  console.error("用法：node sync-author-page.mjs [--refresh] [--to <项目里的目录>] [--status [根目录，默认 ~/Developer]] [--check <项目里的目录>]");
  process.exit(1);
}

const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const iconName = (appId) => `${appId.slice(-8)}.webp`;
const coverName = (appId) => `${appId.slice(-8)}-cover.webp`;

async function refresh() {
  const gate = join(homedir(), ".agents/skills/redapp-cli/scripts/ensure-cli.mjs");
  const gateOut = execFileSync("node", [gate], { encoding: "utf8" });
  const cli = JSON.parse(gateOut.split("\n").find((line) => line.startsWith("CLI_VERSION_JSON:")).slice(17));
  if (!["current", "installed"].includes(cli.status) || !cli.source) throw new Error(`redapp 不可用：${gateOut}`);
  const apps = [];
  for (let page = 1; page < 20; page++) {
    const out = execFileSync(cli.command, ["list", "--source", cli.source, "--page-num", String(page), "--page-size", "50", "--agent"], { encoding: "utf8" });
    const line = out.split("\n").find((row) => row.startsWith("RESULT_JSON:"));
    if (!line) throw new Error(`redapp list 没有返回结果，可能需要先登录：${out.slice(-400)}`);
    const data = JSON.parse(line.slice(12)).data;
    if (!data || !Array.isArray(data.apps)) throw new Error(`redapp list 返回格式不对：${line.slice(0, 400)}`);
    apps.push(...data.apps);
    if (apps.length >= data.total || !data.apps.length) break;
  }
  // list 含审核中和未发布的记录，只收已发布的。
  const works = apps.filter((app) => app.statusText === "已发布").map((app) => ({
    appId: app.appId, name: app.appName, intro: app.description || "", icon: iconName(app.appId), cover: coverName(app.appId), updated: app.gmtUpdate,
    iconUrl: app.iconUrl, coverUrl: app.coverUrl
  }));
  // 上线时间不会变，已记录的直接沿用；新作品逐个查 history，间隔 1.2 秒，被限流时退避重试。
  const known = new Map();
  if (existsSync(join(src, "works.json"))) for (const work of readJson(join(src, "works.json")).works) if (work.created) known.set(work.appId, work.created);
  const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
  for (const work of works) {
    if (known.has(work.appId)) { work.created = known.get(work.appId); continue; }
    let line = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      await sleep(attempt ? 4000 * attempt : 1200);
      let out;
      try {
        out = execFileSync(cli.command, ["history", "--source", cli.source, "--app-id", work.appId, "--agent"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      } catch (error) { out = `${error.stdout || ""}${error.stderr || ""}`; }
      line = out.split("\n").find((row) => row.startsWith("RESULT_JSON:"));
      if (line && JSON.parse(line.slice(12)).status === "ok") break;
      if (!line || !/频繁/.test(line)) break;
    }
    const result = line ? JSON.parse(line.slice(12)) : null;
    const times = (result && result.status === "ok" && result.data && result.data.versions || []).map((version) => version.gmtCreate).filter(Boolean).sort();
    if (!times.length) throw new Error(`${work.name} 读不到版本历史：${(line || "无输出").slice(0, 300)}`);
    work.created = times[0];
  }
  const tmp = join(tmpdir(), `author-page-${process.pid}`);
  mkdirSync(tmp, { recursive: true });
  let downloaded = 0;
  // 图标 112×112；封面是平台的 3:4 竖图，缩到 216×288（3 列网格的 2 倍图）。
  const images = [];
  for (const work of works) {
    images.push({ name: work.name, url: work.iconUrl, file: work.icon, size: ["112", "112"], quality: "72" });
    if (work.coverUrl) images.push({ name: work.name, url: work.coverUrl, file: work.cover, size: ["288", "216"], quality: "70" });
    else delete work.cover;
  }
  for (const image of images) {
    const dest = join(src, "img", image.file);
    if (existsSync(dest) && !flag("--icons")) continue;
    const response = await fetch(image.url);
    if (!response.ok) throw new Error(`${image.name} 图片下载失败：${response.status}`);
    const raw = join(tmp, "raw"), png = join(tmp, "image.png");
    writeFileSync(raw, Buffer.from(await response.arrayBuffer()));
    execFileSync("sips", ["-s", "format", "png", "-z", ...image.size, raw, "--out", png], { stdio: "ignore" });
    execFileSync("cwebp", ["-quiet", "-q", image.quality, png, "-o", dest]);
    downloaded++;
  }
  rmSync(tmp, { recursive: true, force: true });
  const list = works.map(({ iconUrl, coverUrl, ...work }) => work);
  const prev = existsSync(join(src, "works.json")) ? readJson(join(src, "works.json")) : null;
  // 作品没变就不改快照日期，免得每次出包检查都弄脏 skills 仓库
  if (!prev || JSON.stringify(prev.works) !== JSON.stringify(list))
    writeFileSync(join(src, "works.json"), JSON.stringify({ fetchedAt: new Date().toISOString().slice(0, 10), works: list }, null, 1) + "\n");
  console.log(`已发布 ${works.length} 款，新下载图片 ${downloaded} 张（--icons 强制全部重下）`);
}

// 按当前源生成项目副本的全部文件：{ 相对路径: Buffer }，外加摘要
function build() {
  const profile = readJson(join(src, "profile.json"));
  const hidden = new Set(profile.hide || []);
  const snapshot = readJson(join(src, "works.json"));
  const works = snapshot.works.filter((work) => !hidden.has(work.appId)).map((work) => {
    const intro = (profile.intro && profile.intro[work.appId]) || work.intro;
    const out = { appId: work.appId, name: work.name, icon: work.icon, created: work.created };
    if (work.cover && existsSync(join(src, "img", work.cover))) out.cover = work.cover;
    if (intro) out.intro = intro;
    const category = profile.category && profile.category[work.appId];
    if (category) out.category = category;
    else console.warn(`未配分类：${work.name}（${work.appId}），作者页里排在最后`);
    return out;
  });
  const files = {};
  for (const file of ["author-page.js", "author-page.css"]) files[file] = readFileSync(join(src, file));
  // 有封面的只带封面，没有的用图标兜底。
  for (const file of ["avatar.webp", "banner.webp", ...works.map((work) => work.cover || work.icon)]) {
    const from = join(src, "img", file);
    if (!existsSync(from)) throw new Error(`缺少图片 ${file}，先跑 --refresh`);
    files["img/" + file] = readFileSync(from);
  }
  // bio 里的 {count} 换成展示中的作品总数（含当前游戏）。
  const bio = (profile.bio || "").replace("{count}", String(works.length));
  const data = { name: profile.name, xhsId: profile.xhsId, bio, followHint: profile.followHint,
    wishLabel: profile.wishLabel, categories: profile.categories || [], works };
  files["author-data.js"] = Buffer.from("/* 由 way-game-devkit/scripts/sync-author-page.mjs 生成，不要手改。 */\n" +
    `window.AuthorPageData = ${JSON.stringify(data, null, 1)};\n`);
  // 版本戳：作品快照日期、作品数、全部文件内容的摘要（项目里 cat VERSION 就知道是哪一版）
  const hash = createHash("sha1");
  for (const name of Object.keys(files).sort()) hash.update(name).update(files[name]);
  const version = `${snapshot.fetchedAt} · ${works.length} 款 · ${hash.digest("hex").slice(0, 8)}`;
  files.VERSION = Buffer.from(version + "\n");
  return { files, works, version };
}

function copyTo(dir) {
  const { files, works, version } = build();
  const out = resolve(dir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, "img"), { recursive: true });
  for (const [name, buf] of Object.entries(files)) writeFileSync(join(out, name), buf);
  console.log(`作者页已同步到 ${out}（${version}；${works.length} 款作品，当前游戏由 open({ appId }) 排除）`);
}

// 找出 root 下所有带作者页副本的项目，和当前源比
// 一份项目副本和当前源比：返回过期的部分（组件 / 数据 / 图片）和缺的作品名
function compare(dir, built) {
  const { files, works } = built;
  const stamp = existsSync(join(dir, "VERSION")) ? readFileSync(join(dir, "VERSION"), "utf8").trim() : "无版本戳（12-06 之前同步的）";
  const diff = [];
  for (const [file, buf] of Object.entries(files)) {
    if (file === "VERSION") continue;
    const p = join(dir, file);
    if (!existsSync(p) || !readFileSync(p).equals(buf)) diff.push(file.startsWith("img/") ? "图片" : file === "author-data.js" ? "数据" : "组件");
  }
  const kinds = [...new Set(diff)];
  let lack = [];
  if (kinds.includes("数据") && existsSync(join(dir, "author-data.js"))) {
    const old = readFileSync(join(dir, "author-data.js"), "utf8");
    // 项目源码里出现的 appId 当作本作：运行时由 open({ appId }) 排除，不算缺
    const own = (appId) => { try { execFileSync("grep", ["-rqs", appId, join(dir, "../../src")]); return true; } catch { return false; } };
    lack = works.filter((work) => !old.includes(work.appId) && !own(work.appId)).map((work) => work.name);
  }
  return { stamp, kinds, line: `${stamp}${kinds.length ? `；${kinds.join("、")}旧${lack.length ? `，缺 ${lack.join("、")}` : ""}` : ""}` };
}

// 找出 root 下所有带作者页副本的项目，和当前源比
function status(root) {
  const built = build();
  const found = execFileSync("find", [root, "-type", "f", "-name", "author-data.js", "-path", "*/vendor/author-page/*",
    "-not", "-path", "*/node_modules/*", "-not", "-path", "*/dist*", "-not", "-path", "*/release/*"], { encoding: "utf8" })
    .split("\n").filter(Boolean).map(dirname).sort();
  console.log(`源：${built.version}`);
  for (const dir of found) {
    const r = compare(dir, built);
    console.log(`${r.kinds.length ? "✗" : "✓"} ${dir.replace(root + "/", "").replace("/vendor/author-page", "")}：${r.line}`);
  }
}

// 发布前检查（出包脚本调）：先从平台拉一次作品列表，拉不到就按本地源比；副本过期退出码 1
async function check(dir) {
  try { await refresh(); } catch (error) { console.warn(`⚠ 作者页：拉不到平台作品列表，按本地源检查（${String(error.message).split("\n")[0].slice(0, 120)}）`); }
  const built = build(), r = compare(dir, built);
  if (!r.kinds.length) { console.log(`✓ 作者页是最新的（${built.version}）`); return; }
  console.error(`✗ 作者页过期：${r.line}\n  修：node ${join(here, "sync-author-page.mjs")} --to ${relativeTo(dir)}，提交后重新出包`);
  process.exitCode = 1;
}
const relativeTo = (dir) => { const rel = dir.startsWith(process.cwd() + "/") ? dir.slice(process.cwd().length + 1) : dir; return rel; };

if (flag("--refresh")) await refresh();
if (to) copyTo(to);
if (statusRoot) status(statusRoot);
if (checkDir) await check(checkDir);
