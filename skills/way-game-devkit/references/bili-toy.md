# B站 Toy：接入要点

出处：官方 SDK 文档 `bilibili.com/toy/publish/sdk`（2026-12-16 核过，要登录）和 `toy` skill。发布、预检、视频绑定、通知全按 `toy` skill 走，这里只记写代码要知道的。SDK 有变化以开发者后台的文档为准，回来改这里。

## 运行环境

- 作品是普通网页，地址 `bilibili.com/toy/<slug>/index.html`，内容放在一个跨域 iframe 里（`bilibilitoy.com`，带 sandbox）。B站 App 和网页端都能打开，能力不一样，**先 `toy.isSupport(名)` 再调**。
- 资源全用相对路径，路由用 hash。入口 `index.html` 解压后 ≤ 1 MB（超了预览都过不了）；整包上限因账号而异。
- SDK：`<head>` 里同步引入 `//s1.hdslb.com/bfs/seed/toy/app/sdk/toy-sdk.js`，全局 `window.toy`，方法都返回 Promise（三个 `on*` 同步返回取消函数）。starter 的 `build.mjs` 只在 bili 产物里注入它。
- 站外链接、外部 iframe、直写的 `bilibili://` 都被拦（2026-12-16 起，已上线的也算）；跳站内一律 `toy.navigate({type, id})`。
- 2026-12-14 起新发或更新的 Toy 用新版详情页，页面按钮会压在作品上方：按 `getContainerState().safeArea` 避让，更新前真机看一眼顶部。**横屏沉浸时按钮只在右上角**（没有状态栏）：`safeArea.top` 只给贴右上角的元素（如一个 `--host-tr` 变量），左上和居中的界面不下移；整页按 top 往下推是错的（2026-12-19 纽博格林真机）。
- 🔬 沙箱没给 `allow-modals`，不要用 `alert` / `confirm`。❓ WASM、Worker、`fetch` 外域、音频文件都没有文档，按普通浏览器估，依赖前先发个私密 Toy 验证。

## 能力

| 类别 | 方法 | App | 网页 | 要点 |
| --- | --- | --- | --- | --- |
| 存档 | `get/set/removeCloudStorage` | ✅ | ✅ | 按「玩家 + Toy」；要登录，游客调用失败；单 Toy ≤ 128 个 key，key `[A-Za-z0-9_-]` ≤ 128 B、不能以 `__` 开头，value ≤ 1024 B |
| 共享存档 | `get/set/removeSharedStorage(storageId, …)` | ✅ | ✅ | 多个作者的多个 Toy 读写同一份；`storageId` 在创作中心建；`toy shared-storage` 可查 |
| 排行榜 | `submitScore({board, score})`、`getRankList`、`getRankInfo`（带 `total` 参与人数）、`getMyRank`、`clearScore({boards})`（清本人成绩） | ✅ | ✅ | 榜位 1–5；整数 ±16777215，只留最高分；周期 all / month / week / day；平台没有榜单页，自己画；上没上榜看 `ranked` |
| 用户 | `getUserProfile` | ✅ | ✅ | 头像、昵称、`level`、本 Toy 内的 `toyOpenId`；首次要用户手势触发并弹确认框。自建后端验身份用 `getIdentityToken()` |
| 作者与粉丝 | `getAuthorProfile`、`getAuthorRelation`、`getAuthorVideos`、`getAuthorVideoRange`、`getVideoUserActions` | ✅ | ✅ | 关注、老粉、粉丝勋章、包月充电；对作者视频的赞、币、藏（三连解锁）；不弹确认框 |
| 付费 | `getChargeUnlock({minPrice})`、`openChargePanel`、`onChargeUnlockChange` | ✅ | ✅ | 不用白名单，6 元档也能解锁（2026-12-16 文档），预览态不可用；**单位是分，12 元传 1200**，`minPrice` 对着作者实际开的档位填；作者查自己恒为 `unlocked`，门槛要用别的号测；只有 `status === 'ok'` 才读 `unlocked`，其余一律按未解锁；拉收银台要手势；付款回来别整页刷新 |
| 小站站友 | `getTribeeMembership({tribeeId})` | | | 返回 `status`：`member` / `not_member` / `anonymous` / `station_unavailable`；每 Toy 每天最多查 20 个小站；预览页不可用 |
| 分享 | `share({path})`、`sharePicture`、`saveImageToAlbum`、`getQrCode` | ✅ | 只有 `getQrCode` | `path` 相对本 Toy 根，不能写完整 URL；存图 base64 ≤ 5 MB（建议 ≤ 2 MB）；网页端存图用 `<a download>` |
| 容器 | `getContainerState`、`onContainerChange`、`setContainerMode` | ✅ | ❌ | `safeArea.top` 已含胶囊；竖屏整排留白，横屏沉浸只给右上角的元素留白；横屏要同时开沉浸；`setContainerMode` 的 Promise 不代表生效 |
| 视频播放器 | `get/setPlayerState`、`onPlayerChange` | ✅ | ❌ | 控制所在视频页的播放器 |
| 生命周期 | `onPageClose`、`closeBrowser` | ✅ | ❌ | 关闭通知不保证送达，不能当唯一存档时机 |
| 其他 | `navigate`、`requestCamera` / `requestMicrophone` / `stopMedia`、`checkInputSafety`、`getAnnualReport` | ✅ | ✅ | 跳转和媒体要手势；`navigate` 类型 `video`（BV）、`space`（UID）、`live`、`pgc`（ss/ep）、`article`、`dynamic`、`favorite`、`audio`、`cheese`（ss/ep）、`game`、`manga`、`shop`、`creative` 等，新类型先 `isSupport('navigate.<type>')`；方向和运动传感器已放行；玩家输入给别人看前要过 `checkInputSafety`，`unavailable` 不算通过；年报 2027-03-31 下线 |

没有广告、震动、常亮接口。

## 作者身份与视频互动

2026-12-12 B 站 iOS 真机样例。作者打开自己的 Toy 时，两个接口都正常返回。

```js
// getAuthorRelation()
({ status: 'ok', data: { isFollowing: false, isAuthor: true, isOldFan: false, hasFanMedal: false, isCharging: false } })
// getVideoUserActions() 中对应视频的一项
({ status: 'ok', liked: false, coinCount: 0, favorited: false })
```

- 先检查成功响应中的 `data.isAuthor === true`。作者免关注时，即使 `isFollowing === false` 也隐藏关注入口并放行。保留 SDK 的 `viewer_is_author`（307091）处理。普通查询失败不能证明作者身份。
- 按目标视频匹配 `items`，检查响应和单项状态。投币看数字 `coinCount > 0`，零表示未投，缺失按未知处理。作者是否免三连由游戏决定。付费资格单独查询。
- 回归测试覆盖上面的作者样例、普通未关注用户、已关注用户和旧存档。检查异步查询完成后的实际入口。若用 `Object.assign` 合并平台对象，动态身份用方法读取，避免复制 getter 的初始值。

## 真机诊断与安全区

- 2026-12-12 iOS 真机样例可用于回归测试。横屏沉浸模式下，视口为 874 × 402，设备像素比为 3，`safeArea` 为上 54、右 0、下 0、左 62。这个样例的避让值直接对应 CSS 像素。按容器返回的四边分别处理，别把左右强制对称，也别按机型写死。横屏成功后检查实际视口和容器变化，避免重复旋转。
- 分享诊断截图时只展示必要字段。B 站 App 的 UA 可能带设备和会话标识，可提取 `BiliApp/` 后的版本标记，缺失时省略。启动链接只展示业务参数是否存在及解析结果。避免输出完整 UA、URL、referrer 或约战原文。平台水印仍可能显示昵称和 UID，公开贴图前检查。
- 将 SDK 能力、查询结果、游戏最终判定分开记录。充电诊断可列出 `getChargeUnlock`、`openChargePanel`、`onChargeUnlockChange` 的支持情况。只有查询成功且满足指定档位才计入充电资格，不能从粉丝字段 `isCharging` 或接口可用性推断。诊断页不要主动弹出充电面板。
- `getAuthorRelation` 的 `data.isOldFan`、`hasFanMedal` 和 `isCharging` 是独立字段。作者样例里三项均为 false，不能据此否定作者身份。测试时区分明确的 false、字段缺失和查询失败。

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
