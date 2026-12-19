# 平台能力矩阵

核对日期 2026-11-29；B站 Toy 一列 2026-12-03。状态：✅ 官方文档或平台自带 skill 写明；🔬 本机项目实测；❓ 没有依据。
这张表只用来做选型判断，动手时以各平台 skill 和在线文档为准；那边变了，回来改这里。

| | 小红书小工具 | TapTap H5 | 快手 Yoola | 抖音兴趣卡 | B站 Toy |
| --- | --- | --- | --- | --- | --- |
| 运行时 | ✅ 离线 H5，WebView；基线 Chrome 61 + ES2017 | ❓ 内核未知；🔬 普通网页能跑，ES2022 产物过审 | ✅ 独立 JS 运行时，没有 DOM / CSS；ES5 风格，CommonJS | ✅ 卡面是 Lynx，落地页是 tt 小程序端；Taro 工程，都没有 DOM | ✅ 普通网页，跨域 iframe（带 sandbox），B站 App 和网页端都能开；🔬 沙箱没给 `allow-modals` |
| 渲染 | ✅ Canvas 2D、WebGL；WebGL2 不保证有；🔬 WebGPU 单台 iPhone 可用 | ❓ | ✅ Canvas 2D / WebGL / WebGL2，只能画在 `window.canvas` | ✅ Canvas 2D；3D 只能用 `@open-dy/threejs`（three r160.1） | ❓ 按普通浏览器，未验 |
| three.js | ✅ 可用；🔬 0.187（只走 WebGL2）已有多个项目上线，官方说 WebGL2 不保证有 | 🔬 没试过 three，普通 Canvas 游戏可跑 | ❓ 没有依据能跑；各种 Loader 肯定不能原样用 | ✅ 只有 SDK 内置的 OrbitControls、GLTFLoader、后期四件；卡面不收拖动 | ❓ 应可用，未验 |
| WebAssembly | ✅ 禁用，Worker 里也禁 | ❓ | ❓ 上传白名单有 `.wasm`，运行时支不支持没写 | ❓ | ❓ |
| Worker | ✅ 客户端 9.53+，包内 classic 脚本，每页 1 个，隐藏 30 秒被回收；不能用 blob URL；用了要标高消耗（默认 Android 13+） | ❓ | ✅ 没有 | ✅ 卡面没有；❓ 落地页 | ❓ |
| 联网 | ✅ 禁 `fetch` / XHR | ❓ 目前不联网 | ✅ 禁，静态扫描会拦 | ✅ 可以，走工程自带的服务端和合法域名 | ❓ 外域没写；平台接口经 `window.toy` |
| 包体 | 🔬 zip ≤ 10 MiB（skill 的审计脚本按这个卡；在线文档没写数字）；❓ 文件数上限（冰岛环线的脚本按 200 卡，出处不明） | ❓ 🔬 5 MB、27 个文件过审 | ✅ zip ≤ 200 MiB；解压后主包 ≤ 6 MiB、单个子包 ≤ 6 MiB、合计 ≤ 30 MiB；主包 `res/` 下的图片音视频转 CDN 不计入 | ❓ | ✅ 入口 `index.html` 解压后 ≤ 1 MB；整包上限因账号而异 |
| 能进包的文件 | ✅ 只有 html、css、js、json、png/jpg/gif/webp/svg、woff/woff2；12-04 版文档起另加 mp3/m4a/aac/wav/mp4 | 🔬 m4a、webp、woff2、png 都行 | ✅ 白名单很宽，含 glb、gltf、bin、mp3、wav、ogg、mp4、ktx、astc | ✅ 素材要先传到平台，用平台返回的地址 | ✅ 传 zip / html / 文件夹；文件类型没写限制 |
| 模型怎么放 | 🔬 `.glb` 进不了包：转成 base64 或 JSON 写进 `.js`，用 `loader.parse()` | ❓ 应可直接放文件 | ✅ `.glb` 可入包；加载器要自己接 | ✅ `GLTFLoader.loadAsync(url)`；不能用 Draco、KTX2 | ❓ 应可直接放 glb |
| 音频 | ✅ 文件可直接打包（12-04 版文档起；🔬 12-05 双端实测可用，送审未验证）；音效用 Web Audio 合成 | 🔬 文件直接放，Web Audio 可用 | ✅ 没有 Web Audio；`KwaiMedia.Audio` 播 wav / mp3 | ✅ 背景音由宿主播（`BgMusicUrl`）；❓ 自己播音效 | ❓ 应可直接放文件 |
| 本地存档 | ✅ 容器 Storage，单 key 1 MB、共 10 MB | 🔬 localStorage | ✅ `kwai-storage` | ✅ `setStorage` 单 key 1M、共 10M；也可存服务端 | ✅ 云存储要登录，单 Toy ≤ 128 key、value ≤ 1 KB；另有跨 Toy 的共享存档 |
| 变现与社交 | 赞赏（内测）、付费小工具、发笔记、排行榜（内测） | 激励视频、插屏、排行榜、分享 | 激励视频、分享 | 无广告；可接抖音开放能力 | 充电解锁（档位见 [B站 Toy 接入要点](../../way-game-devkit/references/bili-toy.md)）、排行榜、粉丝关系和三连状态、分享、二维码、存相册；无广告 |
| 交互限制 | 宿主按钮避让 | 胶囊避让，`safe-area-inset-top` 为 0 | 触摸事件要转换 | 卡面禁长按、禁拖动滑动，只能点 | App 内按 `safeArea` 避让；资源只能用相对路径，路由用 hash |
| 审核要点 | 模拟器过了不算，要安卓、iOS 真机 | 屏幕方向传错不会被拦；广告有首次启动保护期 | 加载时报错直接拒；任何联网行为被拦 | 14 类题材直接拒；不能导流、留资 | 先出预览链接，确认后才进审核；slug 发布后不可改 |
| 上传 | `redapp` CLI；带赞赏的版本用户手动送审 | `taptap-cli upload-h5-package` | 只能网页手动上传 | 只能网页端发布 | `toy` CLI（`toy create` / `update`） |
| 细则在哪 | `way-minitool-zip-builder`、`redapp-cli` | 本仓库不含 | 本仓库不含 | 本仓库不含 | SDK 要点见 way-game-devkit 的 `bili-toy.md` |

## 由此得出的几条硬约束

- **只要发小红书，运行时就不能有 WASM**，也不能有 `.glb`、联网请求。库和资源管线按它设计，TapTap 也能过。
- **要发 Yoola，界面只能用 canvas 画**，代码要能降到 ES5 并打成单文件；不能依赖 DOM、Web Audio、`performance`、`URLSearchParams` 等浏览器全局。
- **要发抖音兴趣卡，等于重做一套界面**：Taro 工程、平台 three SDK、卡面只能点。能复用的是不碰 DOM 的模拟层和渲染核心。
- **发 B站 Toy 要守入口 HTML 1 MB 和相对路径**：单文件内联打包（音频、模型 base64 进 HTML）的方案直接发不出去，资源要做成独立文件。其余按普通网页，限制最松。
- **TapTap H5 的限制大多未知。** 依赖 WASM、Worker 或联网的方案，先做最小包用自测二维码在真机验证。

## 待确认清单

验证出结果后改上表，并把这条删掉。

1. TapTap H5：内核与版本、WASM、Worker、联网、包体与文件数上限、WebGL2 / WebGPU。
2. 小红书：10 MiB 和「文件数 200」的官方出处；Android 上的 WebGPU。
3. Yoola：运行时有没有 `WebAssembly`；three.js 能不能在它的极简 `document` 上跑；第三方库源码能不能拷进包；单文件上限。
4. 抖音兴趣卡：卡面和落地页有没有 `WebAssembly`；落地页能不能用 Worker；代码包、模型、纹理的大小上限；落地页能不能自己播音效。
5. B站 Toy：WASM、Worker、外域 `fetch`、WebGL2 / WebGPU、音频自动播放；整包上限的具体数字。
