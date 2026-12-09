# <游戏名>

<一句话：这是什么游戏，发哪些平台。> 设计文档：`docs/GDD.md`。通用规范见 skill `way-game-devkit`。

## 命令

- 开发：`pnpm dev`（端口 <端口>）
- 构建：`pnpm build`
- 数值模拟：`pnpm sim`
- 截图自查：`pnpm build && node ~/.agents/skills/way-game-devkit/scripts/peek.mjs tools/scenarios/<名>.mjs --dist dist-debug --query 'debug=1&seed=7&save=0'`
- 出包：
  - 小红书：`pnpm build:xhs && node ~/.agents/skills/way-game-devkit/scripts/pack-xhs.mjs --dist dist-xhs --zip release/<名>.zip --ban 'debug hook=__game'`
  - B站 Toy：`pnpm build:bili`
  - <其他平台>

## 改完之后

1. `pnpm build` 零错误零警告
2. `pnpm sim` 通过
3. 改到画面或流程：跑截图自查并看图
4. 同步 `docs/GDD.md`

## 平台与预算

| 平台 | 包体预算 | 特殊处理 |
| --- | --- | --- |
| 小红书 | zip ≤ <N> MiB | <如：物理换成 cannon-es> |

## 已锁定的设计

- <用户拍板过、不要再提的事>

## 存档

- 前缀 `<前缀>.`，当前版本 <n>，迁移在 `<文件>`。

## 调试

- `?debug=1`、`?seed=`、`window.__game`：<本项目额外的调试能力>
