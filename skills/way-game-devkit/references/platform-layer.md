# 平台适配层

玩法代码只认 `src/platform/` 导出的 `platform` 对象。每个发布平台一份实现，构建时选一个，其余被摇掉。约 15 个项目各自手写过小红书那一份，这里是合并后的版本。

## 模板

`assets/platform/` 抄进项目的 `src/platform/`：

| 文件 | 内容 | 来源与状态 |
| --- | --- | --- |
| `types.ts` | `Platform`、`Social`、`Rank`、`Ads` 接口 | 合并自 moebius-voyage 和 pack-battle |
| `index.ts` | 按构建期常量 `__TARGET__` 选实现 | 每个实现只导出工厂函数、顶层无副作用，没选中的不进产物（esbuild 已验证） |
| `web.ts` | 普通网页：开发和自测用 | 可直接用 |
| `xhs.ts` + `xhs-store.js`（带 `.d.ts`） | 小红书：存档、震动、常亮、宿主按钮避让、赞赏 | 存图、发笔记、排行榜留空，按 way-minitool-zip-builder 的 `js-api.md` 现写 |
| `tap.ts` | TapTap H5：广告、排行榜、分享、震动、胶囊避让 | 写法出自 pack-battle，已过审；合成一个文件后还没在真机跑过 |
| `bili.ts` | B站 Toy：云存档（分块、本地镜像）、排行榜、分享、存图、安全区 | 2026-12-03 按官方 SDK 文档新写，只用模拟的 `window.toy` 跑通过，见 [bili-toy.md](bili-toy.md) |

模板过了严格模式的类型检查，并在一个最小工程里构建、出包过，但没在平台真机上跑过，接进项目后要在对应平台验一遍再发。

给实现加东西时保持「顶层不做事」：不在文件顶层读 `window.xhs`、`window.tap` 或调用任何函数，全部放进工厂函数里。不用 `globalThis`（Chrome 71 才有，小红书基线是 61）。

用不到的能力连接口字段一起删。界面按 `can*` 和 `ads` / `rank` 是否为 null 决定入口出不出现，不要让玩家点到一个没反应的按钮。

## 小红书存档

- 把 `xhs-store.js` 的 `PREFIX` 改成项目实际用的存档键前缀。已有项目保持原前缀，否则读不到旧档。
- 单个键读取失败时，`tempSave` 为真，照常调用 `save`，不要清空原档。其他键仍可正常保存。整个存储不可用时，`readFailed` 为真，提示玩家本次进度只在内存里。
- 重进时如果原档与临时档都可读，默认保留原档。若有只增不减的进度指标，在 `xhs.ts` 设置 `AHEAD(key, temp, main)`，仅当临时进度更靠前时返回 `true`。用 `lostItem(key)` 取回落选的内容。

## 构建期切换

- 常量都用 `define` 注入：`__TARGET__`（`'web' | 'xhs' | 'tap' | 'bili'`）、`__DEBUG__`（布尔）、`__TAP__`（只在 tap 构建里定义，内容是 `.env.tap` 里的 ID）、`__BILI__`（只在 bili 构建里定义，`.env.bili` 里的榜位）。bili 构建还会往 `index.html` 的 `<head>` 注入 Toy SDK。`assets/starter/build.mjs` 是 esbuild 的完整写法；vite 在 `defineConfig(({ mode }) => ...)` 里照样配 `define`，每个平台一个 mode 和产物目录。
- **整个模块要换**时（音频、物理、资源地址），用别名或 resolve 插件把同名模块指到平台版本。先例：还得捞把 rapier 换成 cannon-es 封装（`vite.minitool.config.ts`），pack-battle 把音频换成 Yoola 版（`vite.config.ts` 的 `YOOLA_SWAPS`）。
- 网页版里不应该残留任何平台代码或平台 ID。出包后搜产物确认，例如 `grep -c miniTool dist-tap/main.js` 应为 0。

## 各平台差异速查

| 能力 | 小红书 | TapTap H5 | Yoola | 抖音兴趣卡 | B站 Toy |
| --- | --- | --- | --- | --- | --- |
| 全局对象 | `window.xhs.miniTool` | `tap`（宿主注入） | `Kwai*`、`AIGCUtils` | `tt.*`、OpenAPI SDK | `window.toy`（自己引 `toy-sdk.js`） |
| 存档 | 容器 Storage（9.46+），不能退回 localStorage | localStorage | `kwai-storage` 模块 | 服务端数据库或 `tt` 存储 | 云存储（要登录，value ≤ 1 KB、≤ 128 key）+ localStorage 镜像 |
| 震动 | `vibrateShort({type})` 9.50+ | `tap.vibrateShort({type})` | `KwaiDevice.vibrateShort(type)` | `tt.vibrateShort`（先 `canIUse`） | 无接口，`navigator.vibrate` |
| 顶部避让 | `getWindowInfo().menuButtons` | `tap.getMenuButtonBoundingClientRect()`；`env(safe-area-inset-top)` 为 0 | `AIGCUtils.Layout.safeTop` | 卡面有固定版式 | App 内 `getContainerState().safeArea`（横屏沉浸时只给右上角元素留出顶部空间）；网页端为 0 |
| 广告 | 无 | 激励视频、插屏 | 激励视频 | 无 | 无；有充电解锁 |
| 排行榜 | 内测，自己画榜 | 平台榜单页 | — | — | 5 个榜位，日/周/月/总榜，自己画 |
| 分享 | 存图、发笔记、分享卡片 | 分享面板（要模板 ID） | 转发分享 | 平台自带 | App 内分享链接 / 图片、存相册；两端都能生成二维码 |
| 赞赏 | 内测，要在创服平台开开关 | 无 | 无 | 无 | 无 |
| 关注作者 | 拉分享面板（`share({type:'card'})`）里关注，配 `assets/follow-card/` 说明卡；重进才查得到；老客户端退回指胶囊「···」 | 无 | — | — | `getAuthorRelation` 查关注 |
| 音频 | Web Audio；文件要内嵌成 base64 脚本 | Web Audio，可直接放文件 | 只有 `KwaiMedia.Audio` 播文件 | 平台上传的地址 | ❓ 按普通网页，未验 |
| 时钟 | `performance.now()` | `performance.now()` | `AIGCUtils._now`，单位要校准 | — | `performance.now()` |

每一格的细节和版本要求以对应平台 skill 为准，这张表只用来估工作量。

## 作者本人和关注门槛

小红书 `getFollowStatus()` 返回数字 `follow_status`。0 未关注，1 已关注，2 作者本人。作者免关注时，1 和 2 都能通过关注门槛，保留 2 以便区分身份。未知值和失败不发奖励。分享面板关闭不代表关注成功。B 站的作者身份和关注是两个独立字段，见 [作者身份与视频互动](bili-toy.md#作者身份与视频互动)。两端都要单独判断付费权益。

## Yoola 和抖音兴趣卡

这两个平台不能靠换一份 `platform` 实现解决：

- **Yoola** 不是浏览器：没有 DOM，代码要降到 ES5、打成单文件 IIFE，音频、字体、图片加载、触摸、视口都要换。做法看 pack-battle 的 `src/platform/yoola/`（10 个文件）和 `scripts/pack-yoola.ts`。所以要发 Yoola 的游戏，从一开始就只用 canvas 画界面。
- **抖音兴趣卡** 是 Taro 工程，跑在平台沙箱里，卡面和落地页是两套运行时。可行的做法是把游戏的模拟层和渲染层作为一个目录原样同步进去（先例：实习造物主的 `src/game` + `scripts/sync-game.sh`），界面按平台规范重写。

所以「模拟层不碰 DOM、不碰平台」这条规范是多发一个平台的前提，见 [conventions.md](conventions.md)。
