#!/usr/bin/env node
/**
 * Checks publish fields before any upload (form-limits.md); the CLI and dry-run do not check these.
 * Usage: node check-form.mjs [--name <appName>] [--slogan <slogan>] [--icon <file>] [--cover <file>] [--version <x.y.z>]
 * Prints one line per field and exits 1 when any field fails.
 */

import fs from "node:fs";
import path from "node:path";

const MIB = 1024 * 1024;

function args() {
  const out = {};
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith("--") || argv[i + 1] === undefined) throw new Error(`bad argument: ${argv[i]}`);
    out[argv[i].slice(2)] = argv[i + 1];
  }
  return out;
}

/** Width, height and format from the PNG or JPEG header; null for anything else. */
function imageInfo(file) {
  const b = fs.readFileSync(file);
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504e47) return { format: "png", w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let at = 2;
    while (at + 9 < b.length) {
      if (b[at] !== 0xff) { at++; continue; }
      const marker = b[at + 1];
      const len = b.readUInt16BE(at + 2);
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { format: "jpeg", w: b.readUInt16BE(at + 7), h: b.readUInt16BE(at + 5) };
      }
      at += 2 + len;
    }
  }
  return null;
}

function text(label, value) {
  if (value.trim() === "") return [false, `${label}: 不能为空`];
  const n = value.length;
  return [n <= 14, `${label}「${value}」${n}/14${n > 14 ? "，超出上限" : ""}`];
}

function image(label, file, maxMiB, ratio) {
  if (!fs.existsSync(file)) return [false, `${label}: 找不到文件 ${file}`];
  const size = fs.statSync(file).size;
  const info = imageInfo(file);
  if (!info) return [false, `${label}: ${path.basename(file)} 不是 PNG/JPEG（按文件头判断，不看后缀）`];
  const problems = [];
  if (size > maxMiB * MIB) problems.push(`${(size / MIB).toFixed(2)} MiB 超过 ${maxMiB} MiB`);
  if (info.w * ratio[1] !== info.h * ratio[0]) problems.push(`比例不是 ${ratio[0]}:${ratio[1]}`);
  const desc = `${label} ${path.basename(file)}: ${info.format} ${info.w}×${info.h}，${(size / MIB).toFixed(2)} MiB`;
  return [problems.length === 0, problems.length ? `${desc}；${problems.join("；")}` : desc];
}

function main() {
  let a;
  try { a = args(); } catch (e) { console.error(e.message); return 2; }
  const results = [];
  if (a.name !== undefined) results.push(text("名称", a.name));
  if (a.slogan !== undefined) results.push(text("简介", a.slogan));
  if (a.icon !== undefined) results.push(image("图标", a.icon, 5, [1, 1]));
  if (a.cover !== undefined) results.push(image("封面", a.cover, 10, [3, 4]));
  if (a.version !== undefined) {
    const ok = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(a.version);
    results.push([ok, `版本 ${a.version}${ok ? "" : "：须为三段数字，除 0 外不以 0 开头，不带后缀"}`]);
  }
  if (!results.length) { console.error("至少给一个字段，例如 --name 实习造物主"); return 2; }
  for (const [ok, msg] of results) console.log(`${ok ? "OK  " : "FAIL"} ${msg}`);
  return results.every(([ok]) => ok) ? 0 : 1;
}

process.exitCode = main();
