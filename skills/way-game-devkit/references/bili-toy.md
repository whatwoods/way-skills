# B站 Toy：接入要点

出处：官方《Toy JS SDK 能力清单》（2026-11-17 版，用户提供）和 `toy` skill。发布、预检、视频绑定、通知全按 `toy` skill 走，这里只记写代码要知道的。SDK 有变化以开发者后台的文档为准，回来改这里。

## 运行环境

- 作品是普通网页，地址 `bilibili.com/toy/<slug>/index.html`，内容放在一个跨域 iframe 里（`bilibilitoy.com`，带 sandbox）。B站 App 和网页端都能打开，能力不一样，**先 `toy.isSupport(名)` 再调**。
- 资源全用相对路径，路由用 hash。入口 `index.html` 解压后 ≤ 1 MB（超了预览都过不了）；整包上限因账号而异。
- SDK：`<head>` 里同步引入 `//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js`，全局 `window.toy`，方法都返回 Promise（三个 `on*` 同步返回取消函数）。starter 的 `build.mjs` 只在 bili 产物里注入它。
- 🔬 沙箱没给 `allow-modals`，不要用 `alert` / `confirm`。❓ WASM、Worker、`fetch` 外域、音频文件都没有文档，按普通浏览器估，依赖前先发个私密 Toy 验证。

## 能力

| 类别 | 方法 | App | 网页 | 要点 |
| --- | --- | --- | --- | --- |
| 存档 | `get/set/removeCloudStorage` | ✅ | ✅ | 按「玩家 + Toy」；要登录，游客调用失败；单 Toy ≤ 128 个 key，key `[A-Za-z0-9_-]` ≤ 128 B、不能以 `__` 开头，value ≤ 1024 B |
| 共享存档 | `get/set/removeSharedStorage(storageId, …)` | ✅ | ✅ | 多个作者的多个 Toy 读写同一份；`storageId` 在创作中心建；`toy shared-storage` 可查 |
| 排行榜 | `submitScore({board, score})`、`getRankList`、`getMyRank` | ✅ | ✅ | 榜位 1–5；整数 ±16777215，只留最高分；周期 all / month / week / day；平台没有榜单页，自己画；上没上榜看 `ranked` |
| 用户 | `getUserProfile` | ✅ | ✅ | 头像、昵称、本 Toy 内的 `toyOpenId`；首次要用户手势触发并弹确认框 |
| 作者与粉丝 | `getAuthorProfile`、`getAuthorRelation`、`getAuthorVideos`、`getAuthorVideoRange`、`getVideoUserActions` | ✅ | ✅ | 关注、老粉、粉丝勋章、包月充电；对作者视频的赞、币、藏（三连解锁）；不弹确认框 |
| 付费 | `getChargeUnlock({minPrice})`、`openChargePanel`、`onChargeUnlockChange` | ✅ | ✅ | 要平台白名单；**单位是分，12 元传 1200**，6 元档解锁不了内容；只有 `status === 'ok'` 才读 `unlocked`，其余一律按未解锁；拉收银台要手势；付款回来别整页刷新 |
| 分享 | `share({path})`、`sharePicture`、`saveImageToAlbum`、`getQrCode` | ✅ | 只有 `getQrCode` | `path` 相对本 Toy 根，不能写完整 URL；存图 base64 ≤ 5 MB（建议 ≤ 2 MB）；网页端存图用 `<a download>` |
| 容器 | `getContainerState`、`onContainerChange`、`setContainerMode` | ✅ | ❌ | `safeArea.top` 已含胶囊，顶部按它留白；横屏要同时开沉浸；`setContainerMode` 的 Promise 不代表生效 |
| 视频播放器 | `get/setPlayerState`、`onPlayerChange` | ✅ | ❌ | 控制所在视频页的播放器 |
| 生命周期 | `onPageClose`、`closeBrowser` | ✅ | ❌ | 关闭通知不保证送达，不能当唯一存档时机 |
| 其他 | `navigate`、`requestCamera` / `requestMicrophone` / `stopMedia`、`checkInputSafety`、`getAnnualReport` | ✅ | ✅ | 跳转和媒体要手势；玩家输入给别人看前要过 `checkInputSafety`，`unavailable` 不算通过；年报 2027-03-31 下线 |

没有广告、震动、常亮接口。

## 调用节奏

云存储、共享存档、排行榜、输入检测都按 Toy 共享一份调用额度，超限 reject `{type: 'http_error', code: 307044}`。自测不会触发，玩家一多才爆：

- 存档只在结算、过关、页面隐藏时写，批量写；榜单读一次本地缓存，不轮询；分数只在结算时提交。
- 307044 要退避，不能立刻重试。阈值不公开，不要写死数字。

## 适配层 `bili.ts` 的做法

- 存档：`save` 先写内存和 `localStorage` 镜像，`flush()`、页面隐藏、`onPageClose` 时把脏存档批量写云端。一个存档按 UTF-8 切成 ≤ 1000 B 的块（`<键>-0…`）外加 `<键>-m`（块数和时间戳），启动时云端和本地比时间戳取新的。云端合计约 100 KB，超了只存本地并触发 `onUnsaved`。游客或读云失败时整场只用本地。
- 游戏在结算、过关时要自己调 `platform.flush()`。
- 排行榜：`.env.bili` 里 `BILI_BOARD_<名>=<1–5>`、`BILI_PERIOD=week`；只实现 `submit` 和 `top`。
- 分享：有画布时 `sharePicture`，否则分享首页链接；存图在 App 内走相册，网页端退回下载。
- 付费、共享存档、三连解锁这些是玩法相关的，没进通用接口，项目里直接调 `window.toy`，照上表的规则写。

验证状态：严格模式类型检查、四个目标的构建、`toy_doctor.py`、用模拟的 `window.toy` 跑通了存取（含分块和从云端恢复）、安全区、排行榜。**没在真 Toy 上跑过**，第一个项目发私密 Toy 时验一遍再写回这里。
