---
name: way-game-devkit
description: >-
  网页小游戏的开发规范和共享脚本：多端平台适配层（含 B站 Toy）、小红书统一出包、音频循环与内嵌、虚拟时钟截图自查、项目 AGENTS.md 模板。
  新建小游戏工程、写平台相关代码（存档、震动、分享、广告、排行榜、胶囊避让）、给项目加打包或截图脚本、
  要把一个游戏多发一个平台时使用；看到项目里又在手写 pack.mjs、platform.js、vclock、音频转 base64 时也用，先看这里有没有现成的。
  小红书的具体规则不在这里，用 way-minitool-zip-builder；选库和选技术方案用 way-game-stack。
---

# 小游戏开发工具箱

三十多个项目里重复写过的东西收在这里。脚本直接从 skill 目录调用，不要再抄进项目；适配层是模板，抄进项目后按需删改。

`<devkit>` 指本 skill 的目录（`~/.agents/skills/way-game-devkit`）。

## 开工

1. 还没有设计文档：先走 `way-game-design`；平台和技术方案还没定：先走 `way-game-stack`。
2. 把 `assets/starter/` 抄成工程骨架（pnpm + esbuild + TypeScript）：`index.html` 和 `style.css` 已带小红书审计要查的手势屏蔽，`build.mjs` 出 web、debug、xhs、tap、bili 五个产物（bili 自动注入 Toy SDK），`pnpm-workspace.yaml` 放行 esbuild 的安装脚本。`main` 启动时调一次 `gestures.ts` 的 `blockGestures()`。用 vite 的项目照 `build.mjs` 里的 `define` 配。
3. 把 `assets/platform/` 抄到 `src/platform/`，删掉不发的平台和用不到的能力；小红书要关注作者再抄 `assets/follow-card/`。见 [platform-layer.md](references/platform-layer.md)。
4. 从 [assets/AGENTS.template.md](assets/AGENTS.template.md) 起项目的 `AGENTS.md`，`CLAUDE.md` 里写一行 `@AGENTS.md`。
5. 按 [conventions.md](references/conventions.md) 写玩法：模拟层与表现层分开、带种子的随机数、数值集中、带版本的存档、`?debug=1` 与 `window.__game`。

搭骨架和打包不需要走小红书 skill 的全套流程；开始做界面和接小红书能力时，再按 `way-minitool-zip-builder` 从头走（取在线文档、写 `DESIGN.md`、模拟器和真机验收）。

## 脚本

| 脚本 | 做什么 | 用法 |
| --- | --- | --- |
| `scripts/pack-xhs.mjs` | 小红书出包：查违禁能力、文件类型、Base64 上限、`index.html` 内联脚本，调 way-minitool-zip-builder 的审计，写 `mini_tool.json`，打 zip，再审计 | `node <devkit>/scripts/pack-xhs.mjs --dist dist --zip release/名.zip [--high true] [--ban '名=正则']` |
| `scripts/embed-audio.mjs` | 音频文件 → 按需加载的 base64 脚本（老项目用；12-04 起小红书包可直接放音频文件），超 1 MiB 报错 | `node <devkit>/scripts/embed-audio.mjs src/music dist/assets/music` |
| `scripts/loop-audio.sh` | 从一首歌切出无缝循环的 MP3，打印循环点 | `sh <devkit>/scripts/loop-audio.sh 源.m4a out.mp3 26 60 [32k] [22050] [1]` |
| `scripts/peek.mjs` | 在虚拟时钟上按脚本走帧、点击、截图；页面报错则退出码非 0 | 在项目目录：`node <devkit>/scripts/peek.mjs 场景.mjs --dist dist-debug --query 'debug=1&seed=7&save=0'`；截没有调试接口的平台产物加 `--hook none` |
| `scripts/store-check.mjs` | 小红书存档模块的故障测试：读写报错、没回执、迟到落盘、随机故障 | `node <devkit>/scripts/store-check.mjs [项目里的 xhs-store.js] [--rounds 300] [--seed 1]` |
| `scripts/vclock.js` | `peek.mjs` 注入的虚拟时钟；逐帧录视频时也用它（见 code-video-studio） | — |
| `scripts/sync-author-page.mjs` | 作者页：`--refresh` 用 redapp list 更新已发布作品和图标，`--to` 把组件、图片和 `author-data.js` 复制进项目，`--status` 列出各项目副本是否过期，`--check` 是出包前的检查 | 在项目目录：`node <devkit>/scripts/sync-author-page.mjs --refresh --to vendor/author-page` |

注意：

- `pack-xhs.mjs` 是规则的执行者，不是规则本身。小红书规则变了，改 way-minitool-zip-builder，再回来对齐这里的禁词表。出包之后的模拟器、预览、送审仍按那个 skill 的第 13 步走。
- `pack-xhs.mjs` 的正则只能发现明显的违禁调用。高消耗标记要看代码实际有没有启用 Worker、离屏渲染或引擎，脚本扫不到不代表没有。
- `peek.mjs` 需要项目里装了 `puppeteer-core`，用本机 Chrome。它验证的是普通浏览器里的画面，用来自己看改动，不能当平台验收。场景脚本照 `assets/starter/tools/scenarios/example.mjs` 写。
- 项目专属的检查（演示模式不进包、某张退役贴图不进包）用 `--ban` 传，不要为此另写一份出包脚本。
- TapTap、Yoola 的打包不在本仓库；B站 Toy 不用打包，直接传 `dist-bili` 目录。

## 作者页

`assets/author-page/` 是各游戏共用的作者页：账号介绍、关注提示、按分类分区的封面墙（平台 3:4 封面）、许愿按钮。源只在这里改，项目里的 `vendor/author-page/` 是同步出来的副本，提交进项目仓库，发版前重新同步一次。

- 账号文案（`bio` 里的 `{count}` 同步时换成作品数）、隐藏的作品（`hide`，填 appId）、个别作品的介绍覆盖（`intro: { appId: 文案 }`，默认用平台简介）、分类（`category: { appId: 分类 }`，`categories` 定分区顺序（现为 赛车、模拟经营、休闲、解谜），当前游戏的分类排第一；新作品必须补，漏配归「其他」并警告）改 `profile.json`；最新上线的一款自动带「新作」角标；`works.json` 由脚本生成。
- 项目接法：`index.html` 引入 `author-page.css`、`author-data.js`、`author-page.js`，入口按钮调 `AuthorPage.open({ base, appId, top, wide, wish, open, follow })`。`appId` 填本作的，列表里会排除；`AuthorPage.count(appId)` 为 0 时隐藏入口。
- 组件不直接调平台 API：`anchor` 传胶囊左半（「更多」）的矩形才画箭头，旧容器分不清「更多」就不传；`top` 传宿主按钮下沿；`wish` 默认要接：小红书用 `interactionOpenApi` 拉评论区、草稿「想玩的新游戏：」（会关掉小工具，先存档），平台没有评论区才不传；横屏游戏传 `wide: true`（左栏头部和按钮、右边四列作品墙），整页转 90 度的还要自己给返回的根节点里的 `.ap-list` 接拖动滚动（原生滚动方向不对）；`hint` 可覆盖箭头下的提示文字。
- 作品跳转：传 `open(work)` 后作品卡片变成按钮，小红书用 `xhs.miniTool.navigateToMiniTool({ appId: work.appId })`（同一作者免费互跳已实测可用，见 way-minitool-zip-builder 的 paid-navigation.md）；方法不存在就不传。`open` 返回 Promise，resolve(false) 时卡片全部退回只能看（10002 不支持、10003 非同一作者），出错提示由游戏自己弹。
- 关注：**主推拉起分享面板（share card），面板里能关注；状态要退出重进才更新**（2026-12-10，见 way-minitool-zip-builder 的 js-api.md）。平台层用 `social.follow()` / `followStatus()`（`assets/platform/xhs.ts`），拉面板时配 `assets/follow-card/` 的说明卡。作者页传 `follow: { status, run, note }`：`run` 调 `social.follow()` 加说明卡，结束后提示重进并返回 false；`note` 只在关注真有奖励、作者页上说得清时写（如「关注后重进游戏解锁皮肤」），没有就不传，别为了显得有理由硬写；`status` 返回 -1/0/1/2，-1 不能当成已关注。传了 `follow` 就不画胶囊箭头；只有拉不起面板的老客户端才不传 `follow`、传 `anchor`，退回 `followHint` 文字加箭头指胶囊「···」。关注奖励由游戏自己在查到已关注后发。横屏、整页转 90 度的游戏可以只用同步来的数据和封面、按本作风格自己画（如 HOTLAP：澜湾的 `src/ui/more.ts`）。出包脚本要把 `vendor/author-page/` 的脚本加进校验列表、图片加进资源列表。
- 只用于小红书版；其他平台对推广自家作品的规则没核对过，不要直接接。
- 维护：发布前检查。`pack-xhs.mjs` 出包前发现 `vendor/author-page/`（`--author` 可改）就跑 `sync-author-page.mjs --check`：先从平台拉一次作品列表（约 2 秒，拉不到只警告、按本地源比），副本过期就不出包并给出同步命令；自写出包脚本的项目在出包最前面调同一条（如跳吧小球）。副本里的 `VERSION` 是「作品快照日期 · 款数 · 内容摘要」，`--status` 扫 `~/Developer` 下所有副本看谁旧。新作品要在 `profile.json` 补分类，付费附加包这类单独打开没意义的进 `hide`。

## 音频

- 音效优先用 Web Audio 实时合成，不占包体。
- 音乐先用 `loop-audio.sh` 切成循环段。包体宽裕用立体声 128k 44.1 kHz，10 MiB 包吃紧才用单声道 32–64k；解码后的 PCM 和码率无关（立体声 2 分钟约 45 MB），只留正在播的一首。
- 小红书：12-04 版文档起包里可以直接放 mp3 / m4a / aac / wav / mp4，用 `<audio src="./assets/xx.mp3">` 播，或 `fetch` 包内路径后 `decodeAudioData`（12-05 双端实测都通，送审未验证）。新项目不再用 `embed-audio.mjs`，它只留给还没迁移的老项目；1 MiB 上限也只是 base64 方案的限制。
- Yoola：没有 `AudioContext`，只能用 `KwaiMedia.Audio` 播 wav / mp3 文件，合成音效要离线渲染成文件。
- 所以音频模块要经适配层切换，不要在玩法代码里直接碰 `AudioContext`。

## 何时读哪份

| 文档 | 何时读 |
| --- | --- |
| [conventions.md](references/conventions.md) | 新建工程、搭骨架、写存档或调试接口时 |
| [platform-layer.md](references/platform-layer.md) | 写或改 `src/platform/`、新增一个发布平台时 |
| [bili-toy.md](references/bili-toy.md) | 发 B站 Toy、写 `bili.ts` 或直接调 `window.toy`（付费、共享存档、三连解锁）时 |
| [long-run-save.md](references/long-run-save.md) | 长期运营、多设备接续、给上线游戏加要存的新系统、换存档格式时；单局游戏不用读 |

## 维护

脚本或模板在某个项目里出了问题、或某段代码又在第二个项目里手写了一遍，就回来改这里：修脚本、补模板或加一条规范，改完在一个现成项目的副本上跑通，在 `~/.agents/skills` 里提交，并在回复里告诉用户改了什么。只收跨项目都成立的东西，项目专属的检查用参数传。改脚本的参数或接口形状这类会影响老项目的改动先问用户。
