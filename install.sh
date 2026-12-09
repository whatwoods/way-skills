#!/usr/bin/env bash
# 把 skills/ 下的每个 skill 软链到 ~/.agents/skills（Codex、agy 直接读）和 ~/.claude/skills（Claude Code 读）
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p ~/.agents/skills ~/.claude/skills
for d in "$HERE"/skills/*/; do
  n="$(basename "$d")"
  ln -sfn "$HERE/skills/$n" ~/.agents/skills/"$n"
  ln -sfn ~/.agents/skills/"$n" ~/.claude/skills/"$n"
  echo "linked $n"
done
