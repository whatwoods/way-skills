# 小工具 JS API 本地参考

> 2026-12-05 核对的官方[在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)（标注 2026-12-04；相对 11-27 核对版：AI 默认模型换成 `DeepSeek-V4.1-Flash-1017`，`deepseek-v4-flash` 2026-12-07 00:00 下线；新增 §3.21 `saveMediaToPhotosAlbum`（9.56）；包内音视频文件 mp3 / m4a / aac / wav / mp4 列入白名单（见 zip-artifact-spec.md）；§7.6 新增 Android 图形稳定性自检（见 offline-h5-performance/graphics.md）；系统门槛写明 Android 10+ / iOS 18.4+（内核仍按 Chrome 61）；禁用表新增 Web Screen Wake Lock；顶部新增「关注弹窗接口下线」通知，本文件仍按平台 12-02 答复保留关注接口。11-27 版标注日期仍为 2026-11-25，但内容有改：Storage 禁止回退浏览器存储并新增历史数据衔接、版本未知判定、`getWindowInfo` 胶囊 `capsule`、实况照片字段改名 `live_photo_resources`；11-25 版相对 11-19 版删除关注作者接口（平台 2026-12-02 确认内测用户保留，本文件保留该节）、§3.16–3.21 前移为 §3.15–3.20、iOS `getStorage` 缺 key 返回 `""`）；标注日期不变不代表内容未变）的本地比较基线。先读本文件，再读取在线文档并比较新增能力和规则变化；在线内容优先。无法联网核验时才用此快照保守实现，并说明未完成在线核验。

容器自动注入 `window.xhs`，无需在包内引入 SDK。端能力从 `window.xhs.miniTool` 调用，AI 文本生成从 `window.xhs.AI` 调用。网页不能直接请求外部服务。

## 调用约定

- 以下 Promise / 回调规则仅用于 miniTool 的一次性异步接口；陀螺仪 on/off 是同步事件方法，AI 使用自身 Promise 接口。
- 传入 `success`、`fail`、`complete` 任一回调时，API 返回 `undefined`；均不传时返回 Promise。
- 成功结果包含 `errMsg: "<api>:ok"` 与对应业务字段；失败结果包含 `errMsg: "<api>:fail ..."` 与可选 `errCode`。
- 调用前检查 `window.xhs`、`window.xhs.miniTool` 和具体方法是否存在，并为低版本或未注入环境提供降级处理。
- 按各接口声明传入字段、类型和枚举值，表中未声明的字段不要传。
- 只调用当前官方文档或已认可的开发者内测补充说明列出的 API，不直接调用原生 bridge。云存储 / 排行榜见 [cloud-storage-ranking.md](./cloud-storage-ranking.md)。

```js
const miniTool = window.xhs && window.xhs.miniTool;

if (miniTool && typeof miniTool.saveImageToPhotosAlbum === "function") {
  try {
    await miniTool.saveImageToPhotosAlbum({ filePath });
  } catch (error) {
    console.log(error.errMsg, error.errCode);
  }
}
```

## API 一览

| API | 用途 | 最低客户端版本 |
| --- | --- | --- |
| `postNote` | 打开笔记发布页并携带内容和媒体 | — |
| `saveImageToPhotosAlbum` | 保存图片至系统相册（保留；新接入用 `saveMediaToPhotosAlbum`） | 9.42 |
| `saveMediaToPhotosAlbum` | 图片 / 视频 / Live Photo 单项或混合批量存相册 | 9.56（9560） |
| `writeTempFile` | 将 base64 写入临时文件 | — |
| `getLaunchOptions` / `window.xhs.launchOptions` | 获取启动参数和环境信息 | — |
| `setStorage` / `getStorage` / `getStorageInfo` / `removeStorage` / `clearStorage` | 小工具本地缓存 | 9.46 |
| `saveFile` / `writeFile` / `appendFile` / `readFile` / `readDir` / `statFile` / `unlink` / `mkdir` / `getFileStorageInfo` | 本地文件系统 | 9.49 |
| `interactionOpenApi` | 唤起评论区并携带评论草稿 | 9.49 |
| `AI.createModel(...).generateText(...)` | 非流式 AI 文本生成 | 内测 appId 加白；用户已确认开通；文档未给出最低版本 |
| `getWindowInfo` | 窗口、安全区和宿主按钮矩形 | 9.49 |
| `getLocation` | 单次定位 | 9.49 |
| `vibrateShort / vibrateLong` | 振动反馈 | 9.50 |
| `startGyroscope / stopGyroscope / onGyroscopeChange / offGyroscopeChange` | 角速度采集和监听 | 9.50 |
| `addCloudStorage / updateCloudStorage / queryCloudStorage / removeCloudStorage` | 云端用户数据，详见补充参考 | 9.51+、内测、灰度与 appId 白名单；用户已确认开通 |
| `submitScore / getRankList / getMyRank` | 平台排行榜，详见补充参考 | 9.51+、内测、灰度与 appId 白名单；用户已确认开通；上传须勾选「用户头像昵称授权」 |
| `followAuthor` / `getFollowStatus` | 拉起关注作者确认 / 查询关注状态 | 9.51（9510）；文档写明已下线，平台 12-02 答复内测用户保留；**12-06 实测 `followAuthor` 已关注不了；12-10 用户确认：拉起分享面板（`share` card）可以关注，`getFollowStatus` 能查但要退出重进才更新**，见下文 |
| `share` | 拉起分享面板，分享小工具卡片或指定图片 | 9.53；仅全屏容器 |
| `rewardAuthor` | 调起当前小工具的赞赏流程 | 9.53.3（9533）；内测；用户已确认开通 |
| `setCloseRetentionEnabled` | 设置关闭容器时是否拉起赞赏挽留，须配合赞赏 | 9.53.3（9533）；内测；用户已确认开通 |
| `setKeepScreenOn` | 设置当前小工具的屏幕常亮 | 9.55（9550） |
| `navigateToMiniTool` | 跳转同一作者的其他小工具（免费跳付费、免费跳免费，2026-12-03 实测免费互跳可用），可带 ≤8 KiB `extraData`；目标从 `launchOptions.miniToolBizQuery.referrerInfo` 读来源 | 付费功能内测；未给最低版本，按方法存在 + 10002 判断；见 [paid-navigation.md](./paid-navigation.md) |

标准 Web 能力补充：classic Dedicated Worker（`new Worker()`）9.53+ 可用，不经 `window.xhs`；约束见 [device-capabilities.md §4.1](./device-capabilities.md)。

图片、视频与封面等媒体字段只接受 `data:` base64 或本地文件路径；媒体不能使用网络地址；评论媒体的限制更严格，见对应章节。体积较大的 base64 建议先用 `writeTempFile` 换成 `filePath` 再传递。

## 启动参数与版本判断

同步读取启动参数：

```js
const launchOptions = window.xhs && window.xhs.launchOptions;
const userDataPath = launchOptions && launchOptions.miniToolEnv && launchOptions.miniToolEnv.userDataPath;
```

同步值不可用时，检查 `getLaunchOptions` 存在后异步读取：

```js
const miniTool = window.xhs && window.xhs.miniTool;
const launchOptions = await miniTool.getLaunchOptions();
const { userDataPath } = launchOptions.miniToolEnv;
```

`miniToolEnv.userDataPath` 是持久文件目录根路径。仅在它之后拼接相对路径；不要硬编码、解析或改写端上返回的文件句柄。

`miniToolEnv.buildVersion` 的末三位为编译序号，判断客户端版本时忽略。例如 `9462004` 代表客户端 `9.46.2`，用于版本比较的值为 `9462`：

```js
function readBuildVersion(launchOptions) {
  const miniToolEnv = launchOptions && launchOptions.miniToolEnv;
  const value = miniToolEnv && miniToolEnv.buildVersion;
  if (typeof value !== "number" && typeof value !== "string") return null;
  if (!/^[1-9]\d{6,}$/.test(String(value))) return null;
  const version = Number(value);
  return Number.isSafeInteger(version) ? version : null;
}

async function getBuildVersion() {
  const xhs = window.xhs;
  const sync = readBuildVersion(xhs && xhs.launchOptions);
  if (sync !== null) return sync;
  const miniTool = xhs && xhs.miniTool;
  if (!miniTool || typeof miniTool.getLaunchOptions !== "function") return null;
  try {
    return readBuildVersion(await miniTool.getLaunchOptions());
  } catch (error) {
    return null; // 版本未知
  }
}

function getClientVersion(buildVersion) {
  return Number.isSafeInteger(buildVersion) && buildVersion > 0
    ? Math.floor(buildVersion / 1000) : null;
}

function isClientVersionAtLeast(buildVersion, minimumClientVersion) {
  const v = getClientVersion(buildVersion);
  return v !== null && v >= minimumClientVersion;
}

// 版本达标且方法齐全才返回 miniTool，否则 null
async function getMiniToolForClient(minimumClientVersion, methodNames) {
  if (!isClientVersionAtLeast(await getBuildVersion(), minimumClientVersion)) return null;
  const miniTool = window.xhs && window.xhs.miniTool;
  if (!miniTool || !methodNames.every((n) => typeof miniTool[n] === "function")) return null;
  return miniTool;
}
```

两种方式都取不到有效版本号即**版本未知**（返回 `null`），不能当作低版本处理，尤其不能据此进入浏览器存储兼容路径。客户端版本只用于原生接口判断，不能代替系统、WebView 内核或权限检查。

## postNote

打开笔记发布页。`mediaInfo` 必传，`image_resources`、`video_resources`、`live_photo_resources` 至少提供一种。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `title` | string | 标题，最长 20 字 |
| `content` | string | 正文，最长 1000 字 |
| `pageType` | string | `video_publish`、`photo_publish` 或 `slides_edit`（9.43+） |
| `mediaInfo.image_resources` | `{ url }[]` | 图片，1–18 张；`url` 为 data URI 或本地路径 |
| `mediaInfo.video_resources` | `{ video_url, cover_url? }` | 单个视频及可选封面 |
| `mediaInfo.live_photo_resources` | `{ url, video_url }[]` | 实况照片，1–18 组（9.43+）；2026-11-27 前文档写作 `live_photo_sources` |

标题不要写死一句：按场景（战绩、新纪录、排名、晒皮肤、种草……）各备一组随机语料，填好变量后过滤掉超过 20 字的，同一次打开里最近用过的不再选，免得玩家发出满屏同一句（用户 2026-12-10 要求；跳吧小球 `src/share.js` 的 `NOTE_TITLES`）。

```js
await window.xhs.miniTool.postNote({
  title: "我的作品",
  content: "用小工具生成的",
  pageType: "photo_publish",
  mediaInfo: {
    image_resources: [{ url: "data:image/png;base64,..." }],
  },
});
```

```js
// 视频笔记
await window.xhs.miniTool.postNote({
  pageType: "video_publish",
  mediaInfo: {
    video_resources: { video_url: videoPath, cover_url: coverPath },
  },
});

// 实况笔记（客户端 9.43+）
await window.xhs.miniTool.postNote({
  pageType: "slides_edit",
  mediaInfo: {
    live_photo_resources: [{ url: coverPath, video_url: videoPath }],
  },
});
```

成功回调只表示发布页已被唤起并由用户点击发布，不代表笔记最终审核通过；不要据此做强一致业务状态。

话题（真机 2026-10-26，文档未列）：正文写 `#话题名[话题]#` 时发布页识别为可点击话题；纯 `#文字` 只是普通文本，`tags` / `topics` 参数无效。

预填正文默认在末尾另起一行带上话题：作品名、`小红书小工具`；作品是游戏时再加 `小红书小游戏`。例：`#去远星[话题]# #小红书小工具[话题]# #小红书小游戏[话题]#`。用户另有要求时以用户为准。

## saveImageToPhotosAlbum

客户端 9.42+（比较值 9420）。

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| `filePath` | string | 是 | 本地图片：`data:` base64 或 `writeTempFile` 返回的路径；不支持 `http(s)://` 网络地址 |

```js
const dataUrl = canvas.toDataURL("image/png");
await window.xhs.miniTool.saveImageToPhotosAlbum({ filePath: dataUrl });
```

应由用户点击等主动操作触发；首次调用可能请求相册权限，用户拒绝授权会走失败回调。大图建议先通过 `writeTempFile` 落成文件，再保存至相册。

## saveMediaToPhotosAlbum：统一媒体保存

客户端 9.56+（判断值 9560）；iOS / Android 都从 9.56 起支持 Live Photo。`saveImageToPhotosAlbum` 保留，新接入用本接口。由用户主动操作触发。

| 字段 | 说明 |
| --- | --- |
| `items` | 必填非空数组；一项即单次保存，多项为批量，数量上限未规定 |
| `items[].type` | `image` / `video` / `livePhoto` |
| `items[].filePath` | image / video 用 |
| `items[].coverFilePath` + `items[].videoFilePath` | livePhoto 用，与 `filePath` 不能混用 |

路径只收当前小工具的 `xhsfile://` 引用或对应 Data URI（`data:image/...`、`data:video/...`）；不收 http(s)、blob、`file://`、手机绝对路径、裸 base64。

- 成功返回 `{ errMsg: "saveMediaToPhotosAlbum:ok", results }`，`results[i] = { index, errCode, errMsg }` 按输入顺序，`errCode === 0` 才算该项成功。顶层 ok 只表示处理完，全部失败也走成功。
- 整批失败走 reject / fail，只有 `{ errCode, errMsg }`：参数非法 10001、拒绝相册权限 20001，一项都不保存。
- 逐项失败、其余继续：内容与 type 不符 10001；文件不存在 / 引用无效 50202 / 50203；设备不支持 Live 或 Android Live 视频为 MOV / WebM 10002；保存失败（含 iOS 拒收格式、Live 生成失败）15101。已成功的不撤销。
- 类型按实际内容判断。Android 普通视频收 MP4 / MOV / WebM 原样保存；Android Live 视频只收 MP4；iOS 不声明支持 WebM；iOS Live 会重新编码。

```js
const mt = await getMiniToolForClient(9560, ["saveMediaToPhotosAlbum"]); // §启动参数与版本判断
if (mt) {
  try {
    const { results } = await mt.saveMediaToPhotosAlbum({ items: [
      { type: "image", filePath: imagePath },
      { type: "livePhoto", coverFilePath: coverPath, videoFilePath: videoPath },
    ] });
    const failed = results.filter((r) => r.errCode !== 0);
  } catch (e) { /* 整批失败：e.errCode 10001 / 20001 */ }
}
```

## writeTempFile

将 Canvas 或选图结果等 base64 数据写为临时文件：

```js
const { filePath } = await window.xhs.miniTool.writeTempFile({
  data: canvas.toDataURL("image/png"),
});

await window.xhs.miniTool.saveImageToPhotosAlbum({ filePath });
await window.xhs.miniTool.postNote({
  mediaInfo: { image_resources: [{ url: filePath }] },
});
```

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `data` | string | 必填，base64 数据；支持带 `data:` 前缀的 data URI |
| `filePath` | string | 成功返回的临时文件路径 |

临时文件应即用即弃，不可作为长期持久化路径。支持常见图片与视频类型：png、jpeg、webp、gif、mp4。

## Storage 本地缓存

Storage API 在客户端 9.46+ 可用。`data` 只支持 JSON 字符串；对象或数组需要先序列化，读取后再解析。

| API | 参数 | 结果 / 说明 |
| --- | --- | --- |
| `setStorage` | `key: string`、`data: string`、`encrypt?: boolean` | 写入或覆盖缓存 |
| `getStorage` | `key: string`、`encrypt?: boolean` | 返回 `{ data }`；`encrypt` 与写入时一致。key 不存在时 iOS 仍走成功，`data` 为 `""` |
| `getStorageInfo` | 无业务参数 | 返回 `{ keys, usedBytes, limitBytes }`；`usedBytes` 为已用容量，`limitBytes` 为容量上限，单位均为字节 |
| `removeStorage` | `key: string` | 删除指定缓存 |
| `clearStorage` | 无业务参数 | 清空当前小工具缓存 |

单个 key 最大 1MB，当前小工具总缓存最大 10MB；`encrypt` 默认 `false`。

**不回退浏览器存储**（2026-11-27 文档）：正常业务只读写容器 Storage。版本未知、缺 SDK / 方法、权限拒绝、超额、调用失败，都不得改用 localStorage / sessionStorage / IndexedDB / Cookie / Cache API；此时提示未保存、保留当前输入或只在内存保留。只有拿到有效版本且 `clientVersion < 9460` 时，才可提示升级或单独实现必要兼容路径，不能从通用 catch 进入。

```js
async function setLocalData(key, data) {
  let serialized;
  try { serialized = JSON.stringify(data); } catch (e) { return false; }
  if (typeof serialized !== "string") return false;
  const miniTool = await getMiniToolForClient(9460, ["setStorage"]);
  if (!miniTool) return false; // 版本未知 / 过低 / 缺方法：不回退
  try {
    const r = await miniTool.setStorage({ key, data: serialized });
    return !!r && r.errMsg === "setStorage:ok";
  } catch (e) {
    return false;
  }
}

const miniTool = await getMiniToolForClient(9460, ["getStorage"]);
const { data } = await miniTool.getStorage({ key: "profile" });
// null 或 "" 都按无缓存处理：iOS 缺 key 时成功返回 ""，JSON.parse("") 会抛错
const profile = data === null || data === "" ? null : JSON.parse(data);
```

返回 `false` 时保留输入并提示未保存。读取或解析失败不等于没有历史数据：保留现状并提示，不得用默认值覆盖或改读浏览器存储；调用失败也不等于一定没写入。

**已有工具的数据衔接**（更新曾用浏览器存储的旧工具时必做）：

- 先查清旧版本的存储位置、key、结构、账号归属和有效期；没读到不能认定用户没存过。
- 以容器数据为准，只为未迁移的记录读旧存储；两边都有时先定冲突规则，旧值不能覆盖新修改。
- 按数据版本转换校验后逐项写入容器 Storage 并读回核对，全部成功才记迁移完成。可重试，重复执行不覆盖新数据；任一步失败保留旧数据、不标完成、不删唯一副本。
- 迁移只读旧存储、不双写；完成后业务只用容器存储，只清理已确认范围内的本工具旧 key，不全量清理。旧数据已被清理时如实提示。

## 文件系统

文件系统 API 在客户端 9.49+ 可用。文件和二进制数据使用文件系统保存，目录根路径来自 `miniToolEnv.userDataPath`。

| API | 参数 | 结果 / 说明 |
| --- | --- | --- |
| `saveFile` | `tempFilePath: string`、`filePath?: string \| null` | 将临时文件移动至持久目录，返回 `{ savedFilePath }` |
| `writeFile` | `filePath`、`data`、`encoding: "utf8" \| "base64"` | 覆盖写入，返回 `{ writtenBytes }` |
| `appendFile` | `filePath`、`data`、`encoding: "utf8" \| "base64"` | 追加写入，返回 `{ writtenBytes }` |
| `readFile` | `filePath`、`encoding`、`position?`、`length?` | 返回 `{ data, bytesRead, eof }` |
| `readDir` | `dirPath` | 返回 `{ files, truncated }` |
| `statFile` | `filePath` | 返回 `{ size, lastModified, isDir }` |
| `unlink` | `filePath` | 删除持久目录中的文件 |
| `mkdir` | `dirPath`、`recursive?` | 创建持久目录 |
| `getFileStorageInfo` | 无业务参数 | 返回 `{ usedBytes, limitBytes, fileCount, tmpUsedBytes, writeChunkMaxBytes, readChunkMaxBytes }` |

```js
const options = await window.xhs.miniTool.getLaunchOptions();
const filePath = options.miniToolEnv.userDataPath + "/drafts/note.json";

await window.xhs.miniTool.writeFile({
  filePath,
  data: JSON.stringify({ title: "草稿" }),
  encoding: "utf8",
});

const { data } = await window.xhs.miniTool.readFile({
  filePath,
  encoding: "utf8",
});
```

- `writeFile` 为覆盖写，`appendFile` 为追加写。写大文件时，第一片使用 `writeFile`，后续片串行使用 `appendFile`。
- 分片大小以 `getFileStorageInfo` 返回的 `writeChunkMaxBytes` 和 `readChunkMaxBytes` 为准，不要硬编码。
- 渲染图片或视频时直接使用文件句柄作为 `img.src`、`video.src` 或 CSS 资源；需要字节时才使用 `readFile`。
- `usr` 是本地工作区，不是备份空间。卸载、清数据或包清理后可能丢失，重要数据应可重建或由用户导出。

## interactionOpenApi 发布评论

评论区能力在客户端 9.49+ 可用，应由用户点击等主动操作触发。调用后容器会统一关闭小工具，再拉起评论区。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `payload` | object | 必填，评论草稿；字段由评论侧定义 |
| `payload.action` | string | 发布评论时使用 `post_comment` |
| `payload.content` | string | 可选，评论文本 |
| `payload.media_bean` | array | 可选，有序图片列表；媒体路径使用本地文件句柄 |
| `payload.miniToolSnapshotInfo` | string | 可选，小工具附加状态 JSON 字符串；最大 2KB，超限无效 |
| `saveToAlbum` | boolean | 可选，是否将图片同步保存到相册；默认 `true` |

```js
const result = await window.xhs.miniTool.interactionOpenApi({
  payload: {
    action: "post_comment",
    content: "快来和我 PK！",
    media_bean: [{
      media_type: "image",
      cover_image_url: imageFilePath,
    }],
    miniToolSnapshotInfo: JSON.stringify({ page: "result" }),
  },
  saveToAlbum: true,
});

// { routed, savedToAlbum, albumFailReason? }
```

- 评论文本和图片均可不传，仍可唤起评论区。
- 目前仅支持图片：`{ media_type: "image", cover_image_url }`；不支持视频或实况图。
- 媒体路径必须是容器可访问的本地文件句柄；不支持网络 URL、`data:` URI 或绝对路径。
- 用户从评论区重新打开小工具时，可读取有效的 `miniToolSnapshotInfo` 以恢复业务状态；恢复逻辑由开发者实现。
- `routed` 表示评论侧路由是否成功。相册保存失败时，原因通过可选字段 `albumFailReason` 返回。

## AI 文本生成（内测）

本节结合 2026-11-08 核对的在线文档与用户在本对话提供的 AI 开发者内测说明。内测材料标注保密，仅用于用户本地开发；未经授权不将材料或含其补充内容的 Skill 对外发布。用户于 2026-10-22 明确确认 AI 白名单已开通，无需重复要求申请。开通按 appId 生效，未记录具体 appId，不将此状态推广到其他 appId。测试客户端与入口以平台内测群通知为准。

入口是 `window.xhs.AI`，无需包内 SDK、API key、自定义模型服务地址或 token 费用。仅小红书 App 小工具容器可用；内测要求对应 appId 加白，用户已确认完成。运行时仍须探测能力并处理授权失败，不能仅凭对象存在认定调用可用。

| 项目 | 契约 |
| --- | --- |
| `createModel(modelName)` | `DeepSeek-V4.1-Flash-1017` 默认推荐；`dots-3-note-prev` 自带点点人格和小红书调性；`deepseek-v4-flash` 2026-12-07 00:00（北京时间）下线，之后平台尝试转到新模型但不保证可用，旧项目须改 ID 后重新发布 |
| `model.generateText(options)` | Promise，当前仅非流式文本生成 |
| `messages` | 最多 40 条、总计最多 12000 字符；role 为 system / user / assistant；tool 消息暂未开放 |
| `max_output_tokens` | 最大 2048，超出自动收敛 |
| `temperature` | 0–1.5 |
| 成功响应 | 从 `choices[0].message.content` 取文本；choices 可能为空；含 `request_id` 用于排查、`usage` 表示 token 用量；不臆造 usage 内部字段 |
| 配额 | 内测期每用户每日最多 100 次 |
| 平台错误 | `AI_NOT_ALLOWED` 当前 appId 未获授权；`AI_QUOTA_EXCEEDED` 配额耗尽；`AI_CONTENT_BLOCKED` 审核拦截 |

system prompt、输入和输出都会审核。处理异常、空结果，结束时恢复按钮和加载状态；无 SDK 或未开通时清晰提示。不要对权限、配额、审核错误自动循环重试。文档未声明统一错误对象字段，不臆造错误结构。

```js
async function generateText(messages) {
  const ai = window.xhs && window.xhs.AI;
  if (!ai || typeof ai.createModel !== "function") {
    throw new Error("请在支持 AI 的小红书小工具容器中打开");
  }
  const model = ai.createModel("DeepSeek-V4.1-Flash-1017");
  const result = await model.generateText({
    messages: messages,
    max_output_tokens: 800,
    temperature: 0.8,
  });
  const first = result && result.choices && result.choices[0];
  const text = first && first.message && first.message.content;
  if (typeof text !== "string" || !text.trim()) {
    const error = new Error("模型未返回文本");
    error.request_id = result && result.request_id;
    throw error;
  }
  return { text: text, request_id: result.request_id, usage: result.usage };
}
```

调用方在 try/catch/finally 中处理结果。用 `textContent` 渲染模型文本，不直接注入 HTML。平台不保存会话上下文：自行维护 messages，每次全量传入，保留 system 和近期对话，同时按条数及总字符裁剪；仅裁剪轮数不能保证字符限额。跨次打开继续聊天时，使用平台 setStorage / getStorage 保存裁剪后的 JSON 历史，并处理读写和解析失败；AI 会话不使用原生 localStorage。平台存储不可用时明确仅保留本次内存会话，不默默切换到 localStorage。服务端会将消息用于审核和排查，但不会替应用保存可续接的会话。

迁移外部模型时移除包内密钥和模型 URL，保留 prompt、人设、交互和裁剪逻辑。提供明确的“正在生成”等待态，结束后恢复交互；接口整段返回，不宣称支持 token 流。通过真机响应的 request_id 或平台 AI 错误码确认链路；收到 AI_NOT_ALLOWED 说明链路已通但当前 appId 未获授权，不能显示“AI 可用”；已确认开通的项目出现此码时，核对实际 appId 和测试入口，保留 request_id 供平台排查。空 choices 也保留 request_id 便于排查。当前不开放流式输出、图像生成或图像处理，不因平台 AI 可用而放开网页联网。

上传限制（在线文档 §1.1）：使用内测 AI 接口的小工具尚无法通过第三方 Agent 上传。用 redapp-cli 上传前先提醒用户，受阻时改由用户在创服平台手动上传。

## getWindowInfo：窗口与宿主按钮

客户端 9.49+（比较值 9490）；`getWindowInfo(options?)` 无业务参数，异步 Promise / 回调。

| 返回字段 | 含义 |
| --- | --- |
| `pixelRatio` | 无单位 DPR |
| `screenWidth / screenHeight` | 屏幕或承载窗口逻辑尺寸；分屏、折叠屏不能假设为整块屏幕 |
| `windowWidth / windowHeight` | 容器实际页面视口逻辑尺寸 |
| `statusBarHeight` | 状态栏逻辑高度 |
| `screenTop` | 容器顶部相对屏幕或承载窗口原点的 y 坐标 |
| `safeArea` | 容器坐标系内的安全矩形 |
| `menuButtons` | 始终存在，含 back / me / share；每项为矩形或 null（不可见） |
| `gestureArea` | 左边缘侧滑关闭热区；9.55+ 胶囊容器默认禁用，返回全 0 矩形，无需预留左侧空间 |

尺寸单位为逻辑像素，Android dp、iOS pt，保留小数。矩形含 `left / top / right / bottom / width / height`；以容器左上角为原点，right/bottom 为坐标，满足 left + width = right、top + height = bottom。不能把 screenTop 或状态栏高度再次叠加到容器矩形。

**胶囊（9.55+，比较值 9550）**：胶囊新容器把“更多”和“关闭”合成一个胶囊，返回 `menuButtons.capsule`（整颗胶囊矩形，未布局或不可见时为 null），此时 back / me / share 均为 null。避让顺序：有效 capsule 优先，否则用非空且宽高 > 0 的 back / me / share；内容顶部取 `max(safeArea.top, 按钮.bottom)` 再加自定间距，不再叠加 statusBarHeight。

```js
const mb = info.menuButtons || {};
const ok = (r) => r && r.width > 0 && r.height > 0;
const rects = ok(mb.capsule) ? [mb.capsule] : [mb.back, mb.me, mb.share].filter(ok);
const top = rects.reduce((t, r) => Math.max(t, r.bottom), info.safeArea.top);
```

`launchOptions.miniToolEnv.windowInfo`（若有）结构相同，可用于首帧布局；它是启动快照，按钮可能未布局完，布局后再调接口取实测值。

先检查方法和版本，获取失败时降级；窗口形态或尺寸变化后需要最新值时再次调用。实际布局见 [cross-platform-h5.md](./cross-platform-h5.md)，隐藏按钮无需避让。

## getLocation：单次定位

客户端 9.49+（9490）；`getLocation({ type? })`，type 为 `wgs84` 或 `gcj02`。未传由客户端决定；地图场景显式用 gcj02。由用户定位操作触发，客户端处理授权和定位开关，业务处理权限拒绝及定位失败。无持续、后台定位或轨迹监听，避免轮询。

返回业务字段均可选：latitude（−90 至 90）、longitude（−180 至 180）、speed（m/s）、accuracy（m）、altitude（m）、verticalAccuracy / horizontalAccuracy（m）。用 `Number.isFinite` 判断经纬度，0 是合法值；缺失字段不补 0，精度为 0 不代表完全精确。精确坐标只用于业务，不写日志或埋点。Web navigator.geolocation 仍禁止。

## 振动反馈

客户端 9.50+（9500）。`vibrateShort({ type })` 的 type 必填，枚举 heavy / medium / light，无默认值；`vibrateLong(options?)` 无业务参数。均异步，无额外成功字段；成功仅表示触发，不表示振动结束。

不支持自定义时长、波形或数值强度。无需运行时系统权限；结合用户交互使用，避免高频触发。无马达或系统关闭触感时可能成功但无体感，设备间效果不同。

## 陀螺仪

客户端 9.50+（9500），检测全部所需方法；Web 传感器接口仍禁止。

| API | 规则 |
| --- | --- |
| `startGyroscope({ interval? })` | 异步启动；normal 默认 200 ms，ui 60 ms；实际到达间隔受设备和状态影响 |
| `stopGyroscope(options?)` | 异步停止采集，保留监听；未启动时停止也可成功 |
| `onGyroscopeChange(callback)` | 同步注册，不启动采集，返回 undefined；同一函数引用去重 |
| `offGyroscopeChange(callback?)` | 同步移除指定监听；省略则移除全部，不停止采集 |

on/off 不接受 success / fail / complete，不返回 Promise；非法回调同步抛 TypeError。数据帧 `{ x, y, z }` 为各轴角速度，单位 rad/s，**不是姿态角**，无 errMsg。设备不支持等启动失败 errCode 为 10002。

先注册后启动；启动失败移除本次监听。业务结束先停止，并在 finally 中移除监听，不依赖卸载阶段异步操作完成。启停串行化，多个组件统一管理采集、仅移除各自监听。采集在后台或页面隐藏时暂停，回前台自动续采。回调避免逐帧重任务。

## followAuthor / getFollowStatus：关注作者（内测保留）

> **2026-12-10 用户确认（以此为准）：拉起分享面板（`share({ type: 'card' })`，9.53+）里可以关注；`getFollowStatus` 能查到状态，但关注后要退出小工具再进来才会变。** 所以：关注按钮改为拉分享面板，界面写明「关注后退出游戏重进解锁 / 领取」；奖励（含关注才有的福利）只在启动时查到 `follow_status === 1` 后发，查不到（-1）不发；关注后「立刻」兑现的设计（如关注复活）做不了，去掉。
>
> 分享面板从屏幕下方升起，拉起关注时在**上半屏**放一张说明卡（「关注后重启游戏才能检测到状态」，配一句真诚的致谢、作者头像、往下指的箭头），面板关掉后收起再 toast 一次；不挡点击。只在为关注拉面板时显示，普通分享不显示。
>
> 点赞、收藏这类拿不到回调的互动可以发奖励，玩家自报确认；互动奖励只给查到已关注的玩家（签到本身就在关注门槛后面）。按奖励是不是一次性的分两种（2026-12-11 用户定）：
> - **一次性的**（解锁一辆车、一个皮肤）：用 `interactionOpenApi` 拉起评论区（`post_comment`，草稿可空），笔记的点赞、收藏就在那页底栏。调用会关掉小工具，玩家回来多半是从笔记里的小工具组件重新打开，不会带快照，所以**调用前先在存档里记一笔「去点赞了」并等写完**，下次启动读到就让「我点过了」可点。去的是打开小工具的那篇笔记，可能是别人的分享笔记，照样算；`routed` 为 false（没有笔记可去）时退回下一种。
> - **每天要点不同帖子的**（签到）：引导去 ··· → 作者主页，离开页面 ≥3 秒回来后自报确认（容器不触发切后台时 30 秒后放开）。
> 发笔记有成功回调，发笔记复活这类可以不看关注。
>
> 【改 2026-12-11：关注主推拉分享面板，见本节开头；指胶囊「···」只留作拉不起面板的老客户端的备选】
> ~~**2026-12-06 用户实测：`followAuthor` 直接拉起已经关注不了。** 调用方法先留着（以后可能恢复），但暂时不要靠它关注：关注引导改成指向胶囊里的「···」（更多），提示用户在那里点关注；胶囊矩形从 `getWindowInfo` 的 `menuButtons.capsule` 拿，「···」是胶囊左半。`getFollowStatus` 能不能用没单独核对，查不到按「不知道」处理，不要因此把关注引导当成已关注收掉。关注奖励只在查到 `follow_status === 1` 后发。~~

2026-11-25 起从在线文档删除；12-04 版文档顶部另发通知，要求 11-30 24:00 前移除关注弹窗调用、称接口届时下线，并说明容器「更多」（···）里已有常驻关注入口（已关注时显示「已关注」）。但平台于 2026-12-02 向用户确认：**内测用户继续保留**。在线文档里写下线不代表我们不能用；以本节为准，运行时仍按方法存在 + 版本判断，失败时降级。容器「更多」（···）里另有常驻关注入口。

客户端 9.51+（判断值 9510），两个方法都存在才算可用。均遵循通用 Promise / 回调约定，无业务参数。

| API | 规则 |
| --- | --- |
| `getFollowStatus()` | 幂等查询当前用户对本小工具作者的关注状态；可在启动、进入页面时调用，加 5 秒超时 |
| `followAuthor()` | 拉起原生关注确认（容器自带确认框，页面不再另画）；可由按钮触发，也可在结算等停顿点主动拉起，不在对局中拉起；成功结果同样带 `follow_status` |

`follow_status` 严格按数字判断：`0` 未关注（含未登录）、`1` 已关注、`2` 作者本人；缺失或其他值按「未知」处理，不当未关注。

| errCode | 含义 | 处理 |
| --- | --- | --- |
| 20002 | 用户关掉确认框 / 放弃登录 | 静默；建议冷却几天再主动拉起 |
| 15404 | 当日关注引导次数达到宿主上限 | 提示后当天（北京时间）不再拉起 |
| 10003 | 上一次关注流程未结束 | 恢复按钮，不提示失败 |

- 按钮加 pending 防重复；成功后以返回或再次 `getFollowStatus` 的 `1` 为准，再隐藏入口。
- 关注奖励（平台允许）：只在确认 `follow_status === 1` 后发放，一个存档只发一次，记进存档和云存档；`2`（作者本人）可发也可不发，但不能靠失败响应发放。取关后再关注不重复发。
- 「关注才有」的持续福利（每日加成、关注复活等）在使用时重新查状态，查不到按未关注处理。
- 出包脚本、校验清单里如果还禁着 `followAuthor` / `getFollowStatus`，要解禁。

```js
const FOLLOW_MIN = 9510;
const mt = window.xhs && window.xhs.miniTool;
const canFollow = !!mt && typeof mt.followAuthor === "function" && typeof mt.getFollowStatus === "function"
  && isClientVersionAtLeast(await getBuildVersion(), FOLLOW_MIN);
const statusOf = (r) => { const v = r && r.follow_status; return v === 0 || v === 1 || v === 2 ? v : -1; };

async function onFollowClick() {
  try { return statusOf(await mt.followAuthor()); }          // 1 / 2 → 已关注，发奖
  catch (e) { return Number(e && e.errCode); }               // 20002 / 15404 / 10003
}
```

## share：分享

客户端 9.53+（9530）。`share({ type, image_resource? })` 遵循通用 Promise / 回调约定，小工具身份由容器提供，无需传工具 ID。

| 字段 | 规则 |
| --- | --- |
| `type` | 必填：`card` 分享小工具卡片；`image` 分享指定图片 |
| `image_resource` | `type: 'image'` 时必填，字符串：base64 图片 Data URI 或本地文件路径；不接受网络 URL |

| errCode | 含义 |
| --- | --- |
| 10001 | 参数错误：type 缺失或非法，或图片模式未传字符串 image_resource |
| 15501 | 图片解析、格式、文件、路径权限或大小校验失败，或来源不支持（含网络 URL） |
| 15502 | 面板展示 / 本地分发失败、模拟器不支持、非全屏容器调用，或上一次分享未结束时重复调用 |
| 15503 | 达到分享频次上限或频控记录校验失败 |

- 仅全屏容器可用，半屏调用不展示面板；模拟器不支持，须真机验证。
- 由用户点击触发；按钮加 pending 状态，分享流程结束前不重复调用。
- 每位用户每天每个小工具最多拉起 10 次，超出返回 15503，提示后不再重试。
- `type: 'image'` 的图片只用于站内私信；站外渠道使用当前页面截图生成的 H5 海报，不使用 image_resource。需要站外传播的结果不能只依赖指定图片。
- 成功只表示用户触发了分享或取消，不代表送达，不记录「分享成功」。平台已向用户确认允许按「发起分享」发奖励（如每天首次送星），奖励按发起计、要封顶。
- 分享笔记自带小工具组件，分享图默认不带搜索引导（可选，见 [share-image-search.md](./share-image-search.md)）；大图可先用 `writeTempFile` 换成路径。

## rewardAuthor：赞赏（内测）

在线文档 §3.18。用户于 2026-11-10 明确确认已有赞赏内测权限，无需重复要求申请；开通按 appId 生效，未记录具体 appId，运行时仍须处理失败。

客户端 9.53.3+（判断值 9533，按「启动参数与版本判断」取版本）。`rewardAuthor()` 无业务参数，可只传通用 success / fail / complete。赞赏对象、开关校验、面板、协议、充值支付与平台频控均由客户端处理。

- 成功只返回 `errMsg: "rewardAuthor:ok"`，不含金额、是否支付等字段；不得据此发放奖励、标记「已赞赏」或展示感谢金额。
- **方法存在不代表客户端支持**：旧客户端静默忽略未知事件，Promise 可能永不结束。入口只在版本 ≥ 9533 时展示，并先通过发布配置查询赞赏开关；低于版本或开关关闭时隐藏入口。
- 由用户点击自定义入口触发；按钮加 pending 状态防重复调用。为防旧端挂起，pending 可加超时（如 15 s）后恢复按钮，但不把超时当失败提示。
- 赞赏入口不得挡住核心玩法，核心功能在无赞赏时完整可用。分别验证 Android / iOS 支持与不支持的场景；模拟器不能作为支持依据。

```js
const REWARD_MIN_CLIENT_VERSION = 9533;

async function canReward() {
  const miniTool = window.xhs && window.xhs.miniTool;
  if (!miniTool || typeof miniTool.rewardAuthor !== "function") return false;
  return isClientVersionAtLeast(await getBuildVersion(), REWARD_MIN_CLIENT_VERSION);
}

async function onRewardClick() {
  try {
    await window.xhs.miniTool.rewardAuthor();
  } catch (error) {
    console.log(error.errCode, error.errMsg);
  }
}
```

## setCloseRetentionEnabled：赞赏挽留开关（内测）

在线文档 §3.19。权限同上（用户已确认开通）。客户端 9.53.3+（9533），低于版本时跳过，不影响核心功能。

`setCloseRetentionEnabled({ enabled })`：开启后用户关闭当前容器时，客户端**可能**拉起赞赏挽留。必须先开通赞赏能力，不能单独使用；设置 true 不会立即弹出，也不会开通赞赏。

| 规则 | 说明 |
| --- | --- |
| `enabled` | 必填，必须是布尔值；数字、字符串返回 10001 |
| 默认值 | false；重复设置以最后一次为准 |
| 作用域 | 仅当前容器，不跨容器、不跨次打开；每次打开须重新设置 |
| 10002 | 当前调用上下文没有可用的小工具容器 |

- 在用户已获得核心价值后再开启（如完成一局、生成结果后），首次打开即开启会打扰新用户；用户刚点过赞赏入口的这次会话可改回 false。
- 成功只表示开关已更新；实际是否弹出由客户端决定，不据此统计。

## setKeepScreenOn：屏幕常亮

在线文档 §3.20。客户端 9.55+（比较值 9550），iOS / Android 均支持。成功结果只含 `errMsg`。

`setKeepScreenOn({ keepScreenOn })`：`true` 申请常亮，`false` 撤销当前小工具的申请并恢复原值。

| 规则 | 说明 |
| --- | --- |
| `keepScreenOn` | 必填，必须是真正的布尔值；`null`、数字、字符串返回 10001 |
| 10002 | 当前客户端不支持 |
| 10102 | 会话失效或已关闭 |
| 90001 | 内部异常 |

```js
async function updateKeepScreenOn(keepScreenOn) {
  const miniTool = window.xhs && window.xhs.miniTool;
  if (!miniTool || typeof miniTool.setKeepScreenOn !== "function") return;
  try {
    await miniTool.setKeepScreenOn({ keepScreenOn });
  } catch (err) {
    console.log(err.errMsg || err.message, err.errCode);
  }
}
```

- 只在需要防止自动熄屏的持续交互期间使用（如游戏进行中），结束后及时传 `false`；用户主动锁屏仍按系统行为。
- 旧客户端或调用失败不阻塞业务。PC 模拟器只返回成功，不会真的保持常亮，效果以真机为准。
