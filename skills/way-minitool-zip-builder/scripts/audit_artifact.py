#!/usr/bin/env python3
"""Audit deterministic mini-tool package rules: file types, size limits, default-gesture blocking and Chrome 61 syntax."""

from __future__ import annotations

import re
import sys
from typing import Callable, Optional
import zipfile
from pathlib import Path, PurePosixPath

MIB = 1024 * 1024
ZIP_LIMIT = 10 * MIB
ZIP_RECOMMENDED = 2 * MIB
TEXT_FILE_WARNING = 2 * MIB
TEXT_TOTAL_WARNING = 5 * MIB
TEXT_SUFFIXES = {".html", ".css", ".js", ".json"}
# What the platform accepts on upload; anything else fails the whole package.
ALLOWED_SUFFIXES = {".html", ".css", ".js", ".json", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".mp3", ".m4a", ".aac", ".wav", ".mp4"}


def format_size(size: int) -> str:
    return f"{size / MIB:.2f} MiB"


def refused_types(entries: list[tuple[str, int]]) -> list[str]:
    allowed = " ".join(sorted(ALLOWED_SUFFIXES))
    return [
        f"{name}: file type refused on upload; allowed: {allowed}"
        for name, _ in entries
        if PurePosixPath(name).suffix.lower() not in ALLOWED_SUFFIXES
    ]


def audit_entries(entries: list[tuple[str, int]]) -> list[str]:
    warnings: list[str] = []
    text_total = 0
    for name, size in entries:
        if PurePosixPath(name).suffix.lower() not in TEXT_SUFFIXES:
            continue
        text_total += size
        if size > TEXT_FILE_WARNING:
            warnings.append(
                f"{name}: text file is {format_size(size)}; review parse and memory cost"
            )

    if text_total > TEXT_TOTAL_WARNING:
        warnings.append(
            f"uncompressed HTML/CSS/JS/JSON total is {format_size(text_total)}; "
            "review for embedded databases or generated content"
        )
    return warnings


def gesture_checks(read: Callable[[str], Optional[str]]) -> tuple[list[str], list[str]]:
    """Browser default gestures (long-press menu, selection, pinch/double-tap zoom) must be blocked."""
    errors: list[str] = []
    warnings: list[str] = []
    html = read("index.html")
    if html is None:
        return errors, warnings
    css = html + (read(".css") or "")
    js = read(".js") or ""
    match = re.search(r"<meta[^>]+name=[\"']viewport[\"'][^>]*>", html, re.I)
    viewport = match.group(0) if match else ""
    if not re.search(r"user-scalable\s*=\s*no", viewport, re.I) or not re.search(r"maximum-scale\s*=\s*1", viewport, re.I):
        errors.append("index.html: viewport needs maximum-scale=1.0, user-scalable=no")
    if not re.search(r"(^|[^-])user-select\s*:\s*none", css, re.I):
        errors.append("CSS: no user-select: none; text selection is not blocked")
    if not re.search(r"-webkit-touch-callout\s*:\s*none", css, re.I):
        errors.append("CSS: no -webkit-touch-callout: none; long-press callout is not blocked")
    if not re.search(r"touch-action\s*:\s*(none|pan-|manipulation)", css, re.I):
        errors.append("CSS: no touch-action rule; double-tap zoom is not blocked")
    if not re.search(r"overscroll-behavior", css, re.I):
        warnings.append("CSS: no overscroll-behavior; page bounce is not blocked")
    if "gesturestart" not in js:
        warnings.append("JS: no gesturestart handler; iOS pinch zoom is not blocked")
    if "contextmenu" not in js:
        warnings.append("JS: no contextmenu handler; simulator right-click menu is not blocked")
    return errors, warnings


# ── Chrome 61 compatibility of the shipped CSS / JS (css-compatibility.md, js-compatibility.md) ──
# Chrome 61 drops what it cannot parse without an error, so these must be caught in the artifact.
# Keep in step with audit_artifact.mjs.

CSS_RULES = [
    (re.compile(r"\b(oklab|oklch|lab|lch|hwb|color-mix)\(", re.I), "ERROR", "modern color function; write #hex/rgb()/rgba() first"),
    (re.compile(r"\bin\s+(oklab|oklch|srgb|srgb-linear|hsl|lab|lch|display-p3)\b", re.I), "ERROR", "gradient color-space interpolation (Tailwind v4 output); use a plain gradient"),
    (re.compile(r"\b\d*\.?\d+(dvh|svh|lvh|dvw|svw|lvw)\b", re.I), "WARN", "dynamic viewport unit; write %/100vh first"),
    (re.compile(r"\b(min|max|clamp)\(", re.I), "WARN", "min()/max()/clamp(); write a fixed value first"),
]
CSS_PROPS = [
    (re.compile(r"^aspect-ratio$", re.I), "WARN", "aspect-ratio; give a fixed size or padding-top box first"),
    (re.compile(r"^(inset|inset-inline|inset-block|margin-inline|margin-block|padding-inline|padding-block)(-start|-end)?$", re.I), "WARN", "logical property; use physical top/left/margin-left etc."),
    (re.compile(r"^(gap|column-gap|row-gap)$", re.I), "WARN", "gap in Flexbox is not in Chrome 61; use child margins (grid-gap is fine)"),
]
CSS_AT = [
    (re.compile(r"@property\b", re.I), "ERROR", "@property; Chrome 61 drops the rule (Tailwind v4 output)"),
    (re.compile(r"@layer\b", re.I), "ERROR", "@layer; Chrome 61 drops the whole block and every rule inside it"),
    (re.compile(r"@container\b", re.I), "ERROR", "@container; Chrome 61 drops the whole block"),
    (re.compile(r":(has|is|where)\(", re.I), "WARN", ":has()/:is()/:where(); Chrome 61 drops the whole selector list"),
]


def line_of(text: str, index: int) -> int:
    return text.count("\n", 0, index) + 1


def css_compat(name: str, raw: str) -> list[tuple[str, str]]:
    css = re.sub(r"/\*[\s\S]*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), raw)
    found: dict[str, dict] = {}

    def note(level: str, why: str, index: int, sample: str) -> None:
        key = f"{level}|{why}"
        if key in found:
            found[key]["count"] += 1
        else:
            found[key] = {"level": level, "why": why, "line": line_of(css, index),
                          "sample": re.sub(r"\s+", " ", sample).strip()[:70], "count": 1}

    for pattern, level, why in CSS_AT:
        for m in pattern.finditer(css):
            note(level, why, m.start(), css[m.start():m.start() + 50].split("{")[0])
    # Innermost blocks: a declaration with a modern value is fine when the same block declares that property earlier.
    for b in re.finditer(r"\{([^{}]*)\}", css):
        seen: set[str] = set()
        offset = b.start() + 1
        for decl in b.group(1).split(";"):
            start = offset
            offset += len(decl) + 1
            if ":" not in decl:
                continue
            prop, value = decl.split(":", 1)
            prop = prop.strip().lower()
            if not prop or re.search(r"[\s{}]", prop):
                continue
            bad = None
            for pattern, level, why in CSS_RULES:
                if pattern.search(value) and (bad is None or (bad[0] != "ERROR" and level == "ERROR")):
                    bad = (level, why)
            for pattern, level, why in CSS_PROPS:
                if pattern.search(prop) and bad is None:
                    bad = (level, why)
            if bad is None:
                seen.add(prop)
                continue
            if prop in seen and not prop.startswith("--"):
                continue
            why = f"{bad[1]} (in custom property {prop}: every var() use breaks)" if prop.startswith("--") else bad[1]
            note(bad[0], why, start, decl)
    return [(f["level"], f'{name}:{f["line"]}: {f["why"]}; {f["count"]} place(s), e.g. "{f["sample"]}"') for f in found.values()]


def scan_js(src: str) -> tuple[str, list[tuple[str, str, int]]]:
    """Blanks out comments and string/template/regex bodies (same length) and returns regex bodies.
    Template literals keep their ${...} expressions as code, nested templates included."""
    out = list(src)
    regexes: list[tuple[str, str, int]] = []
    n = len(src)

    def blank(a: int, b: int) -> None:
        for k in range(a, min(b, n)):
            if out[k] != "\n":
                out[k] = " "

    def regex_start(i: int) -> bool:
        e = i
        while e > 0 and src[e - 1].isspace():
            e -= 1
        if e == 0 or src[e - 1] in "(,=:[!&|?{};+-*%<>~^":
            return True
        return re.search(r"\b(return|typeof|case|do|else|in|of|void|yield|await|delete|throw|new)$", src[max(0, e - 12):e]) is not None

    def template(i: int) -> int:
        while i < n:
            if src[i] == "\\":
                blank(i, i + 2)
                i += 2
                continue
            if src[i] == "`":
                return i + 1
            if src[i] == "$" and i + 1 < n and src[i + 1] == "{":
                i = code(i + 2, True)
                continue
            blank(i, i + 1)
            i += 1
        return i

    def code(i: int, in_template: bool) -> int:
        depth = 0
        while i < n:
            c = src[i]
            nx = src[i + 1] if i + 1 < n else ""
            if c == "/" and nx == "/":
                e = src.find("\n", i)
                end = n if e < 0 else e
                blank(i, end)
                i = end
                continue
            if c == "/" and nx == "*":
                e = src.find("*/", i + 2)
                end = n if e < 0 else e + 2
                blank(i, end)
                i = end
                continue
            if c in "'\"":
                j = i + 1
                while j < n and src[j] != c and src[j] != "\n":
                    if src[j] == "\\":
                        j += 1
                    j += 1
                blank(i + 1, j)
                i = j + 1
                continue
            if c == "`":
                i = template(i + 1)
                continue
            if c == "/" and regex_start(i):
                j = i + 1
                cls = False
                while j < n and src[j] != "\n" and (cls or src[j] != "/"):
                    if src[j] == "\\":
                        j += 1
                    elif src[j] == "[":
                        cls = True
                    elif src[j] == "]":
                        cls = False
                    j += 1
                k = j + 1
                while k < n and src[k].isalpha():
                    k += 1
                regexes.append((src[i + 1:j], src[j + 1:k], i))
                blank(i + 1, j)
                i = k
                continue
            if c == "{":
                depth += 1
            if c == "}":
                if in_template and depth == 0:
                    return i + 1
                depth -= 1
            i += 1
        return i

    sys.setrecursionlimit(max(sys.getrecursionlimit(), 10000))
    code(0, False)
    return "".join(out), regexes


JS_RULES = [
    (r"\?\.(?!\d)", "ERROR", "optional chaining ?. (ES2020)"),
    (r"\?\?", "ERROR", "nullish coalescing ?? (ES2020)"),
    (r"(\|\||&&)=", "ERROR", "logical assignment (ES2021)"),
    (r"(^|[^\w$#])#[A-Za-z_$]", "ERROR", "class private field/method # (ES2022)"),
    (r"\bstatic\s*\{", "ERROR", "class static block (ES2022)"),
    (r"\b\d+_\d", "ERROR", "numeric separator (ES2021)"),
    (r"\bcatch\s*\{", "ERROR", "optional catch binding (ES2019, Chrome 66)"),
    (r"(^|[;}\n])\s*(import(?:\s+[\w{*]|\s*[{*'\"])|export\s+(default\b|const\b|let\b|var\b|function\b|class\b|async\b|\{|\*))", "ERROR", "ES module import/export; ship classic scripts"),
    (r"\bimport\s*\(", "ERROR", "dynamic import() (Chrome 63)"),
    (r"\bfor\s+await\b", "ERROR", "for await (ES2018, Chrome 63)"),
    (r"\b\d+n\b", "ERROR", "BigInt literal (Chrome 67)"),
]
REGEX_RULES = [
    (lambda body, flags: re.search(r"\(\?<[=!]", body) is not None, "regex lookbehind (Chrome 62)"),
    (lambda body, flags: re.search(r"\(\?<[A-Za-z_$]", body) is not None, "regex named group (Chrome 64)"),
    (lambda body, flags: re.search(r"\\[pP]\{", body) is not None, "regex Unicode property escape (Chrome 64)"),
    (lambda body, flags: "s" in flags, "regex s flag (Chrome 62)"),
]


def js_compat(name: str, src: str) -> list[tuple[str, str]]:
    src = re.sub(r"^#!.*", "", src)
    code, regexes = scan_js(src)
    out: list[tuple[str, str]] = []
    for pattern, level, why in JS_RULES:
        hits = list(re.finditer(pattern, code))
        if hits:
            first = hits[0].start()
            sample = re.sub(r"\s+", " ", src[max(0, first - 15):first + 35]).strip()
            out.append((level, f'{name}:{line_of(src, first)}: {why}; {len(hits)} place(s), e.g. "{sample}"'))
    for test, why in REGEX_RULES:
        hits = [r for r in regexes if test(r[0], r[1])]
        if hits:
            out.append(("ERROR", f"{name}:{line_of(src, hits[0][2])}: {why}; {len(hits)} place(s)"))
    return out


def compat_checks(texts: dict[str, Callable[[], str]]) -> tuple[list[str], list[str]]:
    """Inline <style>/<script> in HTML are checked too."""
    errors: list[str] = []
    warnings: list[str] = []

    def add(items: list[tuple[str, str]]) -> None:
        for level, msg in items:
            (errors if level == "ERROR" else warnings).append(f"Chrome 61: {msg}")

    for name, load in texts.items():
        lower = name.lower()
        if lower.endswith(".css"):
            add(css_compat(name, load()))
        elif lower.endswith(".js"):
            add(js_compat(name, load()))
        elif lower.endswith(".html"):
            html = load()
            for m in re.finditer(r"<style[^>]*>([\s\S]*?)</style>", html, re.I):
                add(css_compat(f"{name}<style>", m.group(1)))
            for m in re.finditer(r"<script(?![^>]*\bsrc=)(?![^>]*type=[\"'](?:application/json|text/template)[\"'])[^>]*>([\s\S]*?)</script>", html, re.I):
                add(js_compat(f"{name}<script>", m.group(1)))
            if re.search(r"<script[^>]*type=[\"']module[\"']", html, re.I):
                errors.append(f'Chrome 61: {name}: <script type="module">; ship classic defer scripts')
    return errors, warnings


def make_reader(texts: dict[str, Callable[[], str]]) -> Callable[[str], Optional[str]]:
    def read(key: str) -> Optional[str]:
        if key.startswith("."):
            return "\n".join(load() for name, load in texts.items() if name.lower().endswith(key))
        return texts[key]() if key in texts else None
    return read


def read_directory(path: Path) -> list[tuple[str, int]]:
    return [
        (file.relative_to(path).as_posix(), file.stat().st_size)
        for file in sorted(path.rglob("*"))
        if file.is_file() and ".git" not in file.relative_to(path).parts
    ]


def read_zip(path: Path) -> tuple[list[tuple[str, int]], list[str], list[str]]:
    errors: list[str] = []
    warnings: list[str] = []
    if path.stat().st_size > ZIP_LIMIT:
        errors.append(
            f"{path.name}: zip is {format_size(path.stat().st_size)}; hard limit is 10 MiB"
        )
    elif path.stat().st_size > ZIP_RECOMMENDED:
        warnings.append(
            f"{path.name}: zip is {format_size(path.stat().st_size)}; recommended target is 2 MiB"
        )

    with zipfile.ZipFile(path) as archive:
        infos = [info for info in archive.infolist() if not info.is_dir()]
        entries = [(info.filename, info.file_size) for info in infos]
    return entries, errors, warnings


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python3 audit_artifact.py <artifact-directory-or-zip>")
        return 2

    path = Path(sys.argv[1]).resolve()
    if not path.exists():
        print(f"ERROR: path not found: {path}")
        return 2

    errors: list[str] = []
    warnings: list[str] = []
    try:
        if path.is_dir():
            entries = read_directory(path)
        elif zipfile.is_zipfile(path):
            entries, zip_errors, zip_warnings = read_zip(path)
            errors.extend(zip_errors)
            warnings.extend(zip_warnings)
        else:
            print(f"ERROR: expected a directory or zip file: {path}")
            return 2
    except (OSError, zipfile.BadZipFile) as exc:
        print(f"ERROR: cannot inspect {path}: {exc}")
        return 2

    errors.extend(refused_types(entries))
    warnings.extend(audit_entries(entries))

    try:
        if path.is_dir():
            texts = {name: (lambda f=path / name: f.read_text("utf-8", "replace")) for name, _ in entries}
            g_errors, g_warnings = gesture_checks(make_reader(texts))
            c_errors, c_warnings = compat_checks({k: v for k, v in texts.items() if PurePosixPath(k).suffix.lower() in {".html", ".css", ".js"}})
        else:
            with zipfile.ZipFile(path) as archive:
                loaded = {name: archive.read(name).decode("utf-8", "replace") for name, _ in entries
                          if PurePosixPath(name).suffix.lower() in {".html", ".css", ".js"}}
            readers = {k: (lambda v=v: v) for k, v in loaded.items()}
            g_errors, g_warnings = gesture_checks(make_reader(readers))
            c_errors, c_warnings = compat_checks(readers)
    except (OSError, zipfile.BadZipFile) as exc:
        print(f"ERROR: cannot read {path}: {exc}")
        return 2
    errors.extend(g_errors + c_errors)
    warnings.extend(g_warnings + c_warnings)

    for message in errors:
        print(f"ERROR: {message}")
    for message in warnings:
        print(f"WARN: {message}")

    if errors:
        print(f"FAILED: {len(errors)} error(s), {len(warnings)} warning(s)")
        return 1
    print(f"PASS: {len(entries)} file(s), {len(warnings)} warning(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
