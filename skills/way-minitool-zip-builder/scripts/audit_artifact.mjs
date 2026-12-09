#!/usr/bin/env node
/** Audit deterministic mini-tool package rules: file types, size limits, default-gesture blocking and Chrome 61 syntax. */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const MIB = 1024 * 1024;
const ZIP_LIMIT = 10 * MIB;
const ZIP_RECOMMENDED = 2 * MIB;
const TEXT_FILE_WARNING = 2 * MIB;
const TEXT_TOTAL_WARNING = 5 * MIB;
const TEXT_SUFFIXES = new Set([".html", ".css", ".js", ".json"]);
// What the platform accepts on upload; anything else fails the whole package.
const ALLOWED_SUFFIXES = new Set([".html", ".css", ".js", ".json", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".mp3", ".m4a", ".aac", ".wav", ".mp4"]);

function formatSize(size) {
  return `${(size / MIB).toFixed(2)} MiB`;
}

function walkDirectory(root) {
  const files = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === ".git") continue;
      const target = path.join(current, entry.name);
      if (entry.isDirectory()) walk(target);
      else if (entry.isFile()) files.push(target);
    }
  }
  walk(root);
  return files;
}

function refusedTypes(names) {
  return names
    .filter((name) => !ALLOWED_SUFFIXES.has(path.posix.extname(name).toLowerCase()))
    .map((name) => `${name}: file type refused on upload; allowed: ${[...ALLOWED_SUFFIXES].join(" ")}`);
}

// File names from the zip's central directory; the standard library has no zip reader.
function zipEntries(file) {
  const data = fs.readFileSync(file);
  let end = data.length - 22;
  while (end >= 0 && data.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const entries = [];
  let at = data.readUInt32LE(end + 16);
  for (let i = data.readUInt16LE(end + 10); i > 0; i--) {
    if (data.readUInt32LE(at) !== 0x02014b50) throw new Error("bad zip central directory");
    const nameLength = data.readUInt16LE(at + 28);
    const name = data.toString("utf8", at + 46, at + 46 + nameLength);
    const method = data.readUInt16LE(at + 10);
    const compressed = data.readUInt32LE(at + 20);
    const local = data.readUInt32LE(at + 42);
    if (!name.endsWith("/")) {
      entries.push({ name, read() {
        const start = local + 30 + data.readUInt16LE(local + 26) + data.readUInt16LE(local + 28);
        const raw = data.subarray(start, start + compressed);
        return (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
      } });
    }
    at += 46 + nameLength + data.readUInt16LE(at + 30) + data.readUInt16LE(at + 32);
  }
  return entries;
}

// Browser default gestures (long-press menu, text selection, pinch/double-tap zoom) must be blocked.
function gestureChecks(read) {
  const errors = [];
  const warnings = [];
  const html = read("index.html");
  if (html === null) return { errors, warnings };
  const css = html + read(".css");
  const js = read(".js");
  const viewport = (html.match(/<meta[^>]+name=["']viewport["'][^>]*>/i) || [""])[0];
  if (!/user-scalable\s*=\s*no/i.test(viewport) || !/maximum-scale\s*=\s*1/i.test(viewport)) {
    errors.push("index.html: viewport needs maximum-scale=1.0, user-scalable=no");
  }
  if (!/(^|[^-])user-select\s*:\s*none/i.test(css)) errors.push("CSS: no user-select: none; text selection is not blocked");
  if (!/-webkit-touch-callout\s*:\s*none/i.test(css)) errors.push("CSS: no -webkit-touch-callout: none; long-press callout is not blocked");
  if (!/touch-action\s*:\s*(none|pan-|manipulation)/i.test(css)) errors.push("CSS: no touch-action rule; double-tap zoom is not blocked");
  if (!/overscroll-behavior/i.test(css)) warnings.push("CSS: no overscroll-behavior; page bounce is not blocked");
  if (!/gesturestart/.test(js)) warnings.push("JS: no gesturestart handler; iOS pinch zoom is not blocked");
  if (!/contextmenu/.test(js)) warnings.push("JS: no contextmenu handler; simulator right-click menu is not blocked");
  return { errors, warnings };
}

// ── Chrome 61 compatibility of the shipped CSS / JS (css-compatibility.md, js-compatibility.md) ──
// Chrome 61 drops what it cannot parse without an error, so these must be caught in the artifact.

const CSS_RULES = [
  // [pattern on a declaration value or property, level, what to do]
  [/\b(oklab|oklch|lab|lch|hwb|color-mix)\(/i, "ERROR", "modern color function; write #hex/rgb()/rgba() first"],
  [/\bin\s+(oklab|oklch|srgb|srgb-linear|hsl|lab|lch|display-p3)\b/i, "ERROR", "gradient color-space interpolation (Tailwind v4 output); use a plain gradient"],
  [/\b\d*\.?\d+(dvh|svh|lvh|dvw|svw|lvw)\b/i, "WARN", "dynamic viewport unit; write %/100vh first"],
  [/\b(min|max|clamp)\(/i, "WARN", "min()/max()/clamp(); write a fixed value first"],
];
const CSS_PROPS = [
  [/^aspect-ratio$/i, "WARN", "aspect-ratio; give a fixed size or padding-top box first"],
  [/^(inset|inset-inline|inset-block|margin-inline|margin-block|padding-inline|padding-block)(-start|-end)?$/i, "WARN", "logical property; use physical top/left/margin-left etc."],
  [/^(gap|column-gap|row-gap)$/i, "WARN", "gap in Flexbox is not in Chrome 61; use child margins (grid-gap is fine)"],
];
const CSS_AT = [
  [/@property\b/i, "ERROR", "@property; Chrome 61 drops the rule (Tailwind v4 output)"],
  [/@layer\b/i, "ERROR", "@layer; Chrome 61 drops the whole block and every rule inside it"],
  [/@container\b/i, "ERROR", "@container; Chrome 61 drops the whole block"],
  [/:(has|is|where)\(/i, "WARN", ":has()/:is()/:where(); Chrome 61 drops the whole selector list"],
];

function lineOf(text, index) {
  return text.slice(0, index).split("\n").length;
}

function cssCompat(name, raw) {
  const found = new Map();
  const note = (level, why, index, sample) => {
    const key = `${level}|${why}`;
    const hit = found.get(key);
    if (hit) hit.count++;
    else found.set(key, { level, why, line: lineOf(css, index), sample: sample.replace(/\s+/g, " ").trim().slice(0, 70), count: 1 });
  };
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "));
  for (const [re, level, why] of CSS_AT) {
    const g = new RegExp(re.source, "gi");
    let m;
    while ((m = g.exec(css))) note(level, why, m.index, css.slice(m.index, m.index + 50).split("{")[0]);
  }
  // Innermost blocks: a declaration with a modern value is fine when the same block declares that property earlier.
  const block = /\{([^{}]*)\}/g;
  let b;
  while ((b = block.exec(css))) {
    const seen = new Set();
    let offset = b.index + 1;
    for (const decl of b[1].split(";")) {
      const at = decl.indexOf(":");
      const start = offset;
      offset += decl.length + 1;
      if (at < 0) continue;
      const prop = decl.slice(0, at).trim().toLowerCase();
      const value = decl.slice(at + 1);
      if (!prop || /[\s{}]/.test(prop)) continue;
      let bad = null;
      for (const [re, level, why] of CSS_RULES) if (re.test(value) && (!bad || (bad[0] !== "ERROR" && level === "ERROR"))) bad = [level, why];
      for (const [re, level, why] of CSS_PROPS) if (re.test(prop) && !bad) bad = [level, why];
      if (!bad) { seen.add(prop); continue; }
      if (seen.has(prop) && !prop.startsWith("--")) continue;
      const why = prop.startsWith("--") ? `${bad[1]} (in custom property ${prop}: every var() use breaks)` : bad[1];
      note(bad[0], why, start, decl);
    }
  }
  return [...found.values()].map((f) => [f.level, `${name}:${f.line}: ${f.why}; ${f.count} place(s), e.g. "${f.sample}"`]);
}

// Blanks out comments and string/template/regex bodies (same length, so offsets stay valid) and returns regex bodies.
// Template literals keep their ${...} expressions as code, nested templates included.
function scanJs(src) {
  const out = src.split("");
  const regexes = [];
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== "\n") out[k] = " "; };
  const regexStart = (i) => {
    let e = i;
    while (e > 0 && /\s/.test(src[e - 1])) e--;
    const c = src[e - 1];
    if (c === undefined || "(,=:[!&|?{};+-*%<>~^".includes(c)) return true;
    return /\b(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$/.test(src.slice(Math.max(0, e - 12), e));
  };
  // Scans code from i; stops at an unmatched "}" when inTemplate (end of ${...}). Returns the index reached.
  const code = (i, inTemplate) => {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      const n = src[i + 1];
      if (c === "/" && n === "/") { const e = src.indexOf("\n", i); const end = e < 0 ? src.length : e; blank(i, end); i = end; continue; }
      if (c === "/" && n === "*") { const e = src.indexOf("*/", i + 2); const end = e < 0 ? src.length : e + 2; blank(i, end); i = end; continue; }
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") j++; j++; }
        blank(i + 1, j); i = j + 1; continue;
      }
      if (c === "`") { i = template(i + 1); continue; }
      if (c === "/" && regexStart(i)) {
        let j = i + 1; let cls = false;
        while (j < src.length && src[j] !== "\n" && (cls || src[j] !== "/")) {
          if (src[j] === "\\") j++; else if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false;
          j++;
        }
        let k = j + 1;
        while (k < src.length && /[a-z]/i.test(src[k])) k++;
        regexes.push({ body: src.slice(i + 1, j), flags: src.slice(j + 1, k), index: i });
        blank(i + 1, j); i = k; continue;
      }
      if (c === "{") depth++;
      if (c === "}") { if (inTemplate && depth === 0) return i + 1; depth--; }
      i++;
    }
    return i;
  };
  // Scans a template body from i (after the opening backtick); returns the index after the closing one.
  const template = (i) => {
    while (i < src.length) {
      if (src[i] === "\\") { blank(i, i + 2); i += 2; continue; }
      if (src[i] === "`") return i + 1;
      if (src[i] === "$" && src[i + 1] === "{") { i = code(i + 2, true); continue; }
      blank(i, i + 1); i++;
    }
    return i;
  };
  code(0, false);
  return { code: out.join(""), regexes };
}

const JS_RULES = [
  [/\?\.(?!\d)/, "ERROR", "optional chaining ?. (ES2020)"],
  [/\?\?/, "ERROR", "nullish coalescing ?? (ES2020)"],
  [/(\|\||&&)=/, "ERROR", "logical assignment (ES2021)"],
  [/(^|[^\w$#])#[A-Za-z_$]/, "ERROR", "class private field/method # (ES2022)"],
  [/\bstatic\s*\{/, "ERROR", "class static block (ES2022)"],
  [/\b\d+_\d/, "ERROR", "numeric separator (ES2021)"],
  [/\bcatch\s*\{/, "ERROR", "optional catch binding (ES2019, Chrome 66)"],
  [/(^|[;}\n])\s*(import(?:\s+[\w{*]|\s*[{*'"])|export\s+(default\b|const\b|let\b|var\b|function\b|class\b|async\b|\{|\*))/, "ERROR", "ES module import/export; ship classic scripts"],
  [/\bimport\s*\(/, "ERROR", "dynamic import() (Chrome 63)"],
  [/\bfor\s+await\b/, "ERROR", "for await (ES2018, Chrome 63)"],
  [/\b\d+n\b/, "ERROR", "BigInt literal (Chrome 67)"],
];
const REGEX_RULES = [
  [(r) => /\(\?<[=!]/.test(r.body), "regex lookbehind (Chrome 62)"],
  [(r) => /\(\?<[A-Za-z_$]/.test(r.body), "regex named group (Chrome 64)"],
  [(r) => /\\[pP]\{/.test(r.body), "regex Unicode property escape (Chrome 64)"],
  [(r) => /s/.test(r.flags), "regex s flag (Chrome 62)"],
];

function jsCompat(name, src) {
  const { code, regexes } = scanJs(src.replace(/^#!.*/, ""));
  const out = [];
  for (const [re, level, why] of JS_RULES) {
    const g = new RegExp(re.source, "g");
    let m; let count = 0; let first = -1;
    while ((m = g.exec(code))) { if (first < 0) first = m.index; count++; if (!m[0].length) g.lastIndex++; }
    if (count) out.push([level, `${name}:${lineOf(src, first)}: ${why}; ${count} place(s), e.g. "${src.slice(Math.max(0, first - 15), first + 35).replace(/\s+/g, " ").trim()}"`]);
  }
  for (const [test, why] of REGEX_RULES) {
    const hits = regexes.filter(test);
    if (hits.length) out.push(["ERROR", `${name}:${lineOf(src, hits[0].index)}: ${why}; ${hits.length} place(s)`]);
  }
  return out;
}

/** files: [{ name, read() }]. Inline <style>/<script> in HTML are checked too. */
function compatChecks(files) {
  const errors = [];
  const warnings = [];
  const add = (list) => { for (const [level, msg] of list) (level === "ERROR" ? errors : warnings).push(`Chrome 61: ${msg}`); };
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith(".css")) add(cssCompat(f.name, f.read()));
    else if (lower.endsWith(".js")) add(jsCompat(f.name, f.read()));
    else if (lower.endsWith(".html")) {
      const html = f.read();
      for (const m of html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)) add(cssCompat(`${f.name}<style>`, m[1]));
      for (const m of html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type=["'](?:application\/json|text\/template)["'])[^>]*>([\s\S]*?)<\/script>/gi)) add(jsCompat(`${f.name}<script>`, m[1]));
      if (/<script[^>]*type=["']module["']/i.test(html)) errors.push(`Chrome 61: ${f.name}: <script type="module">; ship classic defer scripts`);
    }
  }
  return { errors, warnings };
}

function textReader(entries) {
  return (key) => {
    if (key.startsWith(".")) return entries.filter((e) => e.name.toLowerCase().endsWith(key)).map((e) => e.read()).join("\n");
    const hit = entries.find((e) => e.name === key);
    return hit ? hit.read() : null;
  };
}

function auditDirectory(root) {
  const errors = [];
  const warnings = [];
  const files = walkDirectory(root);
  errors.push(...refusedTypes(files.map((file) => path.relative(root, file).split(path.sep).join("/"))));
  let textTotal = 0;

  for (const file of files) {
    if (!TEXT_SUFFIXES.has(path.extname(file).toLowerCase())) continue;
    const size = fs.statSync(file).size;
    const name = path.relative(root, file).split(path.sep).join("/");
    textTotal += size;
    if (size > TEXT_FILE_WARNING) {
      warnings.push(`${name}: text file is ${formatSize(size)}; review parse and memory cost`);
    }
  }
  if (textTotal > TEXT_TOTAL_WARNING) {
    warnings.push(`uncompressed HTML/CSS/JS/JSON total is ${formatSize(textTotal)}; review for embedded databases or generated content`);
  }
  const gesture = gestureChecks(textReader(files.map((file) => ({
    name: path.relative(root, file).split(path.sep).join("/"),
    read: () => fs.readFileSync(file, "utf8"),
  }))));
  errors.push(...gesture.errors);
  warnings.push(...gesture.warnings);
  const compat = compatChecks(files.map((file) => ({
    name: path.relative(root, file).split(path.sep).join("/"),
    read: () => fs.readFileSync(file, "utf8"),
  })));
  errors.push(...compat.errors);
  warnings.push(...compat.warnings);
  return { errors, warnings, count: files.length };
}

function auditZip(file) {
  const entries = zipEntries(file);
  const names = entries.map((e) => e.name);
  const gesture = gestureChecks(textReader(entries));
  const compat = compatChecks(entries);
  const errors = [...refusedTypes(names), ...gesture.errors, ...compat.errors];
  const warnings = [...gesture.warnings, ...compat.warnings];
  const size = fs.statSync(file).size;
  if (size > ZIP_LIMIT) errors.push(`${path.basename(file)}: zip is ${formatSize(size)}; hard limit is 10 MiB`);
  else if (size > ZIP_RECOMMENDED) warnings.push(`${path.basename(file)}: zip is ${formatSize(size)}; recommended target is 2 MiB`);
  return { errors, warnings, count: names.length, note: "Node zip audit skips text sizes; audit them on the directory before packaging" };
}

function main() {
  const target = process.argv[2];
  if (!target) {
    console.error("Usage: node audit_artifact.mjs <artifact-directory-or-zip>");
    return 2;
  }
  const resolved = path.resolve(target);
  if (!fs.existsSync(resolved)) {
    console.error(`ERROR: path not found: ${resolved}`);
    return 2;
  }

  let result;
  try {
    result = fs.statSync(resolved).isDirectory()
      ? auditDirectory(resolved)
      : auditZip(resolved);
  } catch (error) {
    console.error(`ERROR: cannot inspect ${resolved}: ${error.message}`);
    return 2;
  }

  for (const message of result.errors) console.log(`ERROR: ${message}`);
  for (const message of result.warnings) console.log(`WARN: ${message}`);
  if (result.note) console.log(`NOTE: ${result.note}`);
  if (result.errors.length) {
    console.log(`FAILED: ${result.errors.length} error(s), ${result.warnings.length} warning(s)`);
    return 1;
  }
  console.log(`PASS: ${result.count} file(s), ${result.warnings.length} warning(s)`);
  return 0;
}

process.exitCode = main();
