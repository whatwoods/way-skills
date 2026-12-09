---
name: way-minitool-zip-builder
description: >-
  小红书小工具构建开发指南：把 H5 页面打包成符合容器规范的离线 zip。
  新建或改写小工具 / H5 页面、打包小工具 zip、处理端能力限制与容器 CSP 约束、宿主按钮避让与分享图（可选搜索引导）时使用。
metadata:
  version: "1.12.0-local"
---

# 小工具 ZIP 构建指南

**小工具是一种基于离线 H5 实现的 app 形式**：你写一套标准网页（以 `index.html` 为入口），打包成 `.zip`，由容器（PC 模拟器 / 真机 WebView）加载运行。它本质就是 Web，HTML/CSS/JS 经验直接适用——只是运行在受控容器里：**页面资源必须本地打包，网页不能直接联网**，可用平台能力以在线文档的对外内容为准，且部分 Web 能力被收紧。

目标产物：可直接上传的 **`.zip` 静态包**，并附带创服平台模拟器、Android 真机和 iOS 真机的验证提醒。

本地定制版基于官方 1.10.0，并并入官方 1.11.1 的首屏设计步骤与离线 H5 性能章节（其余沿用本定制版，官方 1.11.1 的 API 基线较旧未采用），并保留官方 1.9.0-beta.20261023.1 的高消耗标记（官方 1.10.0 已不含，见 [mini-tool-manifest.md](references/mini-tool-manifest.md)）；API 比较基线已按官方在线文档 2026-12-05 核对版更新（文档标注 2026-12-04：AI 模型换 `DeepSeek-V4.1-Flash-1017`、旧 `deepseek-v4-flash` 12-07 下线，新增 9.56 `saveMediaToPhotosAlbum`，包内音视频文件可上传，Canvas / WebGL 作品提交前须做 Android 图形稳定性自检；此前 11-27 核对版内容：Storage 不得回退浏览器存储、9.55 胶囊避让、实况照片字段 `live_photo_resources`、§7.4 框架与引擎；含 9.53 Worker、share、9.53.3 赞赏 / 赞赏挽留与 9.55 屏幕常亮；关注作者接口已从文档删除，但平台 2026-12-02 确认内测用户保留，见 js-api.md）。开发任务仍须获取在线文档并对比，不能仅凭此日期认定规则未变。

## 已开通的补充能力

用户于 2026-10-22 确认已开通 AI、云存储和排行榜内测白名单；2026-11-10 确认已有赞赏（`rewardAuthor`）与赞赏挽留（`setCloseRetentionEnabled`）内测权限，接入见 [js-api.md](references/js-api.md) 对应章节。涉及跨设备存档、记录同步或公开排名时，读取 [cloud-storage-ranking.md](references/cloud-storage-ranking.md)，优先使用对应平台能力，不重复要求申请白名单。开通按 appId 生效，实际环境仍须逐方法探测并处理灰度 / 授权失败；未记录具体 appId，不将开通状态推广到其他 appId。

云存储与排行榜已列入在线文档 §3.15–3.16；该参考另含用户提供的开发者内测说明，属于本定制版认可的补充契约。相关任务同时核对主文档与补充说明，主文档未列出不能单独作为禁用依据；冲突按来源日期、适用范围及明确替代关系核对。

付费小工具（上架时选付费、定价、购买链路）和小工具互跳（`navigateToMiniTool`、`referrerInfo`）读 [paid-navigation.md](references/paid-navigation.md)，来源是用户 2026-11-17 提供的付费功能内测指南；用户 2026-12-03 实测同一作者的免费小工具之间也能用它互跳（作者页作品墙就靠它）。

AI 接入还须读取 [js-api.md](references/js-api.md) 的 AI 内测章节，其中包含用户提供的保密补充约束；AI 白名单已由用户明确确认，无需重复要求申请；未经授权不将保密材料或含其补充内容的 Skill 对外发布。在线文档（2026-11-08 核对）说明使用内测 AI 接口的小工具尚无法通过第三方 Agent 上传，交接 redapp-cli 前先提醒用户。

## 何时使用

- 从零新建小工具页面并打包成 `.zip`
- 将已有纯 H5 页面改写为小工具规范并打包

## 工作流程

开始任何实现前，先完成在线能力发现与基线比对；后续每一步动手前再读对应 reference，不要凭记忆产出：

1. **读取随包基线** — 每个任务开始时先读 [js-api.md](references/js-api.md)，提取其中已有的公开 API、方法与支持场景，作为识别在线新增能力的冻结比较基线。它不是当前契约，不得据此覆盖在线文档
2. **获取当前规范** — 随后获取一次[小工具在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)，确认当前容器规则与完整能力。若受网络或沙箱限制无法访问，按当前工具的授权机制请求用户仅批准访问该链接和在当前工作区保存文档副本；不得试图绕过限制。授权后仍无法获取时，可用本地基线兜底实现，但必须明确未完成在线核验
3. **识别并播报在线变化** — 在线文档获取成功后，与本地基线（相关任务含云存储 / 排行榜补充参考）做语义比较；将在线新增的公开 API、方法或支持场景列为“新增能力”，将已有能力的参数、限制、配额、白名单、客户端版本或内测状态变化列为“能力更新”。只有在线文档明确面向开发者开放且提供完整使用说明的内容才可播报；内部、预留或未明确对外的能力不得提及。开始实现前先向用户逐项、简洁播报新增能力；存在能力更新时一并说明，没有变化时无需额外播报。不要把纯文案调整当作能力变化，也不要把基线中存在但在线文档未声明的内容当作可用能力。在线文档不可用时不得声称发现了新增能力
4. **以在线契约实现** — 在线文档成功获取后以其中明确对外的内容及本定制版认可的开发者内测补充说明作为对应能力的 API 契约；实现每项需求前先查找匹配的容器能力，文档明确支持时必须优先使用，仅在没有匹配能力或当前环境不满足文档条件时才采用兼容的 Web 方案。在线文档不可用时，才可依据本地基线保守实现并提示用户后续核验
5. **先写设计稿，再设计首屏，再编写 / 适配 HTML** — 新建或改版界面时，先按 [design-brief.md](references/design-brief.md) 在项目根写 `DESIGN.md`（视觉方向、素材、状态表、交互表、文字与尺寸预算），只改逻辑时跳过。出码前读 [index.html 首屏设计](references/offline-h5-performance/startup.md)，确定 JS 执行前可见的内容、首屏关键资源和核心操作就绪条件。再读 [zip-artifact-spec.md](references/zip-artifact-spec.md)：目录结构、`index.html` 模板、路径与资源引用规则，按其编写
6. **端能力合规** — 先读 [device-capabilities.md](references/device-capabilities.md)：对照「不可用能力 / 行为」逐项核对；存在在线文档声明的替代能力时按文档改写，否则移除不可用能力
7. **JS 兼容性** — 先读 [js-compatibility.md](references/js-compatibility.md)：以 Chrome / WebView 61（系统门槛 Android 10+ / iOS 18.4+，但 61 不是 Android 10 出厂内核，两个门槛分开判断） 为最低内核基线；直接交付的 JS 可使用 ES2017，更新语法须由已有构建链转译，Web API 须做能力检测
8. **CSS 兼容性** — 先读 [css-compatibility.md](references/css-compatibility.md)：采用“Chrome 61 基线层 + 能力检测增强层”；只为实际使用的新能力提供局部回退，不维护两套完整 CSS
9. **跨端适配** — 先读 [cross-platform-h5.md](references/cross-platform-h5.md)：触摸、滚动、安全区、PC vs 真机差异
10. **性能设计** — 先读 [performance-budget.md](references/performance-budget.md)：另读 [离线 H5 性能优化](references/offline-h5-performance/README.md)，按瓶颈选择分章，复杂业务与游戏需拆分启动阶段和交付加载态。控制源码 / 静态数据 / Base64 / 媒体体积；使用 WebGL 时必须控制 GPU 资源，并提供运行时降级
11. **正确性自查** — 检查最终入口在 JS 延迟或失败时的静态首屏，再核对页面能正常运行、无违规能力（被禁 API 无调用 / 残留、脚本加载顺序、引用资源都在 zip 内、改写时未误改业务逻辑），见 [zip-artifact-spec.md](references/zip-artifact-spec.md) 自检清单
12. **审计并打包** — 先按 [mini-tool-manifest.md](references/mini-tool-manifest.md) 对最终产物完成高消耗能力识别、清理旧标记并生成 `mini_tool.json`；实际使用 Unity、Cocos 等游戏引擎、Worker、离屏渲染或 WebAssembly（含动画效果）时，必须将 `is_high_consumption_scene` 标记为布尔值 `true`，并按标记规则向用户提示命中的能力及默认 Android 13 及以上运行要求，交付时再次说明。代码再次变化后必须重新识别。随后按 [performance-budget.md](references/performance-budget.md) 的环境分支选择 Node、Python 或人工审计；修复全部错误，逐条核对各 reference 末尾的自检清单后生成待上传 zip。审计脚本同时扫描最终 CSS/JS 的 Chrome 61 语法（Tailwind v4 的 `oklch`/`@property`/`in oklab`、ES2019+ 语法、module 脚本等）：ERROR 必须修；WARN 逐条确认同一规则里已有基线写法，确认不了就改。审计脚本是辅助工具，不得因运行时缺失跳过门禁
13. **交接 redapp-cli：模拟器与扫码预览** — zip 交付后，若 `redapp-cli` Skill 可用，读取它并接续：
    - **本地模拟器（默认执行）**：对生成 zip 所用的同一产物目录（根目录含 `index.html` 与 `mini_tool.json`，不是 zip 文件或项目根目录）先按 redapp-cli 运行版本门禁，再运行 `redapp dev --dir "<产物目录>" --no-open --agent`，在当前 Agent 的浏览器面板打开返回的 URL，按 [visual-acceptance.md](references/visual-acceptance.md) 截图验收（首屏、交互反馈、结果、长内容、小屏），过了缺陷检查再做盲评打分，7 项都到 4 分，最多 3 轮。它不登录、不上传，不需要单独授权；运行结束关闭进程。
    - **扫码预览（需用户授权）**：用户要求预览、上传或送审时，按 redapp-cli 的流程上传本次 zip 并生成预览二维码，请用户分别用 Android 和 iOS 真机扫码；送审仍须用户明确回复“预览通过”。高消耗标记为 true 时，在二维码交接中再次提示 Android 版本要求。Canvas 2D / WebGL 作品交接时附上 [Android 图形稳定性自检](references/offline-h5-performance/graphics.md) 清单，请用户用同一个 ZIP 在 Android 真机逐项记录。
    - 未经用户要求不登录创服、不上传、不送审；redapp-cli 不可用或模拟器启动失败时，退回提醒用户自行在创服平台模拟器、Android 真机和 iOS 真机验证，标记为待用户验证，不阻塞 zip 交付
    - 代码再次修改后，重新执行第 12 步再交给模拟器或预览，不复用旧 zip 的结论

> **浏览器直运行不可信**：仅将代码在普通浏览器中直接运行所得结果不可置信，不得作为小工具功能、兼容性或交付验收的依据。`redapp dev` 连接的是平台模拟器，不属于普通浏览器直运行，但同样不能替代真机扫码。交付时再次提醒用户完成创服平台模拟器、Android 真机扫码与 iOS 真机扫码验证。

> **产出前提**：交付的 zip 必须同时满足 `zip-artifact-spec.md`、`device-capabilities.md`、`js-compatibility.md`、`css-compatibility.md`、`performance-budget.md` 与小工具在线文档的全部约束；交付说明必须包含模拟器结果（或未运行原因）、最后一轮审美评分表，以及 Android、iOS 真机扫码验证状态。

## 本地补充

- **静态资源优化**：图片、字体较多时读 [zip-artifact-spec.md §4](references/zip-artifact-spec.md) 的 `assets/` 规则；入口 JS / CSS 不放进 `assets/`。
- **内置音频**：12-04 版文档起 mp3 / m4a / aac / wav / mp4 可以直接打包，用包内相对路径引用（`<audio src>`，或 `fetch` 包内路径后 `decodeAudioData`；12-05 双端真机实测可用，送审未验证）。名单外的格式仍整包被拒，模拟器不报错。音效用 Web Audio 合成，音乐做法见 [performance-budget.md §3](references/performance-budget.md)。
- **宿主按钮避让**：布局顶部控件时读 [cross-platform-h5.md](references/cross-platform-h5.md) 的本地补充。优先使用 9.49+ 的 getWindowInfo 返回的容器坐标（9.55+ 胶囊容器按 `menuButtons.capsule` 避让）；仅在不可用时使用经校准的降级布局，避免安全区重复累加。
- **分享图搜索引导（可选，默认不加）**：分享笔记会自带小工具组件（用户 2026-12-05 确认），分享图和视频片尾默认不画小红书搜索框。只有用户要求、或图片会离开笔记单独传播时才加；加的话读 [share-image-search.md](references/share-image-search.md)，用随 Skill 提供的 Logo 资产。
- **发笔记默认话题**：用 `postNote` 预填正文时，末尾另起一行写话题：作品名、`小红书小工具`，游戏再加 `小红书小游戏`，每个写成 `#名字[话题]#`（纯 `#文字` 不会变成话题，`tags`/`topics` 参数无效），见 [js-api.md](references/js-api.md) 的 postNote 一节。
- **WebGPU 与重图形**：在线文档未提及 WebGPU，真机实测见 [webgpu-field-notes.md](references/webgpu-field-notes.md)。
- **可选备份**：仅在用户要求或产品需要导出难以重建的数据时设计备份与恢复。若提供备份，需验证导出内容、恢复输入及覆盖前的用户确认。端上 Storage / 文件系统的版本、参数和失效边界以在线文档为准。

## Reference

| 文档 | 何时读 |
| --- | --- |
| [小工具在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc) | 每个任务开始时获取：与随包基线比较并播报新增能力；以当前页面为主能力契约；云存储 / 排行榜结合补充说明 |
| [js-api.md](references/js-api.md) | 每个任务开始时读取：作为识别在线新增能力的冻结比较基线，并在在线文档不可用时保守兜底；不得覆盖在线契约 |
| [design-brief.md](references/design-brief.md) | 新建或改版界面、出码前：DESIGN.md 要写的视觉方向、状态表、交互表、文字与尺寸预算 |
| [visual-acceptance.md](references/visual-acceptance.md) | 模拟器跑起来后：截哪几张、缺陷检查、盲评打分和停止规则 |
| [zip-artifact-spec.md](references/zip-artifact-spec.md) | 写 HTML / 打包时：目录结构、`index.html` 模板、路径与资源引用规则、打包自检 |
| [device-capabilities.md](references/device-capabilities.md) | 处理端能力时：哪些 Web 能力可用 / 不可用及替代写法、如何实现常见交互（手势、拍照、选图等） |
| [js-compatibility.md](references/js-compatibility.md) | 写 JS / 选择构建产物时：Chrome / WebView 61 最低内核基线（系统 Android 10+ / iOS 18.4+）、Web API 检测与局部降级 |
| [css-compatibility.md](references/css-compatibility.md) | 写 CSS / 选择构建产物时：Chrome 61 基线、能力检测、现代 CSS 增强与局部回退 |
| [cross-platform-h5.md](references/cross-platform-h5.md) | 适配多端时：触摸、滚动、安全区、PC 模拟器与真机差异 |
| [performance-budget.md](references/performance-budget.md) | 开发和交付前：包体、静态数据、Base64、媒体、长列表与 WebGL 资源控制和降级 |
| [离线 H5 性能优化](references/offline-h5-performance/README.md) | 首屏、资源、构建、性能观测和图形优化 |
| redapp-cli Skill | zip 交付后：本地模拟器、上传、扫码预览与送审 |
| [fullscreen-experience.md](references/fullscreen-experience.md) | 小工具面向全屏笔记时，主动向作者推荐适合该工具的首屏内容和操作布局，供作者按需采用 |
| [mini-tool-manifest.md](references/mini-tool-manifest.md) | 最终代码完成后、打包前：实际能力识别、唯一布尔字段及未知状态处理 |
| [share-image-search.md](references/share-image-search.md) | 用户要在分享图里加搜索引导时（可选，默认不加）：样式与 Logo 资产 |
| [cloud-storage-ranking.md](references/cloud-storage-ranking.md) | 已开通内测：跨设备数据、云存储 CRUD、排行榜及对账规则 |
| [webgpu-field-notes.md](references/webgpu-field-notes.md) | 做 WebGPU / 重图形时：真机实测结论与注意事项 |
| [paid-navigation.md](references/paid-navigation.md) | 付费小工具上架定价、用户购买链路，同一作者小工具互跳（含免费跳免费）及带参数 |
