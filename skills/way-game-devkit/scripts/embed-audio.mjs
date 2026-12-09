#!/usr/bin/env node
// 把音频文件写成按需加载的经典脚本（小红书小工具的 zip 不收音频文件）。
// 每个文件出一个 <out>/<name>.js：(window.__AUDIO=window.__AUDIO||{})["name"]="<base64>";
// 运行时首次要用时插入 <script src>，再 atob → decodeAudioData（用回调写法）。
//
//   node embed-audio.mjs <音频目录> <输出目录> [--global __AUDIO]
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';

const [src, out] = process.argv.slice(2);
const gi = process.argv.indexOf('--global');
const G = gi < 0 ? '__AUDIO' : process.argv[gi + 1];
if (!src || !out) { console.error('usage: embed-audio.mjs <音频目录> <输出目录> [--global 名字]'); process.exit(1); }

const LIMIT = 1048576; // 平台规则：单条 Base64 解码后 ≤ 1 MiB
mkdirSync(out, { recursive: true });
let failed = false;
for (const file of readdirSync(src).filter((f) => /\.(mp3|m4a|ogg|wav)$/i.test(f)).sort()) {
  const data = readFileSync(join(src, file));
  const name = basename(file, extname(file));
  if (data.length > LIMIT) {
    console.error(`✗ ${file} ${(data.length / 1024).toFixed(0)} KiB，超过 1 MiB：裁短或降码率，不要拆成多条`);
    failed = true;
    continue;
  }
  writeFileSync(join(out, `${name}.js`), `(window.${G}=window.${G}||{})[${JSON.stringify(name)}]="${data.toString('base64')}";\n`);
  console.log(`${name}.js  ${(data.length / 1024).toFixed(0)} KiB`);
}
if (failed) process.exit(1);
