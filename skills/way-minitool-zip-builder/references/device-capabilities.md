# 小工具能力清单

> 小工具运行在受限容器中：页面资源本地加载，网页不能直接联网；可用平台能力以在线文档的对外内容为准。
> **以本文为基线**：命中「不可用」项必须移除或改用替代写法。
>
> **实现优先级**：先获取[小工具在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)并查找匹配的容器能力；文档明确支持时必须优先使用，仅在没有匹配能力或当前环境不满足文档条件时才采用兼容的 Web 方案。

## 目录

- §1 可用能力
- §2 不可用能力（Web API）
- §3 不可用行为
- §4 WebGL / 图形计算边界
- §4.1 Worker（9.53+）
- §5 常见交互怎么实现
- §6 能力扫描清单

---

## 1. 可用能力

### 页面与渲染

标准 HTML / CSS / JS 可用，但最终产物须满足目标内核基线：JS 见 [js-compatibility.md](./js-compatibility.md)，CSS 见 [css-compatibility.md](./css-compatibility.md)。可使用基线内的 Flexbox / Grid / 动画 / 媒体查询、Canvas 2D（`getContext('2d')`）、WebGL（`getContext('webgl'/'webgl2')`，能力边界见 §4、性能与低端机降级见 [performance-budget.md](./performance-budget.md) §4–5），文本选择不限制。

### 媒体与文件

| 能力 | 用法 | 约束 |
| --- | --- | --- |
| 摄像头 | `navigator.mediaDevices.getUserMedia({ video: true })` | 用户手势触发 + 系统弹窗授权 |
| 麦克风 | `navigator.mediaDevices.getUserMedia({ audio: true })` | 用户手势触发 + 系统弹窗授权 |
| 选择图片 / 拍照 | `<input type="file">` | 系统选择器接管，**仅能选图片和视频**（无论 `accept` 如何设置） |
| 音视频播放 | `<video>` / `<audio>` | 内联播放；包内不能放音视频文件，内置音乐和音效走 Web Audio，见 [performance-budget.md §3](./performance-budget.md)；运行期图片 / 视频可按文件系统契约使用容器文件句柄 |

### 数据存储

跨设备数据和公开成绩榜可使用用户已开通的[云存储与排行榜](./cloud-storage-ranking.md)（9.51+、灰度与 appId 白名单）。cloud content 为对象，本地 setStorage.data 为 JSON 字符串；网页联网限制仍有效。

本地键值统一用容器 Storage（9.46+），版本未知、缺方法或调用失败都不得回退 localStorage / IndexedDB 等；改写曾用浏览器存储的旧工具时须做数据衔接，见 [js-api.md](./js-api.md#storage-本地缓存)。

数据存储方案以[小工具在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)的当前规则为准。数据按小工具隔离，不保证永久持久化。

### 交互

`alert()` / `confirm()` 可用，以原生 UI 展示。

---

### 平台能力

API 契约以在线文档为准，本地比较基线见 [js-api.md](./js-api.md)。网页不能直接联网，但可按公开契约调用 window.xhs.AI 文本生成（内测；用户已确认开通白名单）、miniTool.getWindowInfo / getLocation（9.49+）、振动与陀螺仪（9.50+）、分享（9.53+，仅全屏容器）。方法存在仍须处理业务失败；平台开放不代表同名 Web API 可用。

## 2. 不可用能力（Web API）

以下 API 已禁用，调用会抛异常、返回空值或被拦截，必须移除或改用替代写法。

| 分类 | 涉及 API | 替代方案 |
| --- | --- | --- |
| 定位 | `navigator.geolocation.getCurrentPosition` / `watchPosition` | 单次定位用平台 getLocation（9.49+）；不提供持续定位 |
| 剪贴板 | `navigator.clipboard.readText` / `writeText`、`document.execCommand('copy'/'cut'/'paste')` | 展示可选中文本；手动复制须真机验证，不能依赖已禁用的长按菜单 |
| 硬件连接 | `navigator.bluetooth` / `navigator.usb` / `navigator.hid` / `navigator.serial` | 移除 |
| 传感器 | `new Accelerometer()` / `new Gyroscope()` / `new Magnetometer()`、环境光、`DeviceMotionEvent` / `DeviceOrientationEvent` | 角速度可用平台陀螺仪 API（9.50+）；其余需求按在线文档判断，不把角速度当姿态角或加速度 |
| 实时通信 | `new WebSocket()`、`new EventSource()`、`new RTCPeerConnection()` | 移除（页面不能直接联网，无网页轮询替代） |
| 共享 / 持久后台线程 | SharedWorker、Service Worker（`navigator.serviceWorker.register`） | 移除；计算任务可用 classic Dedicated Worker（9.53+，约束见 §4.1），低版本逻辑放主线程 |
| 屏幕 | `getDisplayMedia`（屏幕共享）、`Element.requestFullscreen`（全屏由容器统一管理）、`navigator.wakeLock`（Screen Wake Lock） | 全屏用 CSS 沉浸式布局实现视觉全屏；防熄屏用平台 `setKeepScreenOn`（9.55+） |
| 设备信息 | `navigator.getBattery`、`navigator.connection`、`navigator.mediaDevices.enumerateDevices` | 移除 |
| 存储进阶 | `navigator.storage.persist`（持久化）、跨域存储访问 | 移除；获取在线文档并按当前能力替代关系选择方案 |
| 凭据 | `navigator.credentials.get` / `create`（WebAuthn）、`navigator.locks` | 移除 |
| 窗口 | `window.open`（弹新窗口）、`window.prompt` | 单页内 JS 切换视图 DOM；输入用页内 Modal |

移动端 WebView 本身也不支持：支付 `PaymentRequest`、系统通知 / 推送、NFC、MIDI、XR / AR / VR、后台同步 / 下载、PWA 安装、窗口管理、指针 / 键盘锁定。一律移除。

---

## 3. 不可用行为

| 行为 | 说明 | 替代方案 |
| --- | --- | --- |
| 网页网络请求 | `fetch` / `XMLHttpRequest`、加载外部图片 / 字体 / 媒体等联网请求 | 所有资源打包在内，改本地相对引用（`fetch` / XHR 读包内相对路径不算联网，12-05 实测可用）；仅小型配置 / 数据可随包提供，大型只读数据集不适合小工具，见 [performance-budget.md](./performance-budget.md) §2 |
| 动态执行代码 | `eval()`、`new Function()` | 改写为静态逻辑 |
| WebAssembly | WASM 编译执行（依赖 WASM 的库无法运行） | 移除或改用纯 JS 实现 |
| iframe / object | 内嵌 iframe / object，或被外部页面嵌入 | 内容直接写进页面 |
| 表单跳转提交 | `<form>` 提交跳转 | `addEventListener('submit', e => e.preventDefault())` 后用 JS 处理 |
| 文件下载 | `a[download]`、blob 下载 | 移除 |
| 打开外链 / 新窗口 | `target="_blank"`、`window.open`、跳转站外 URL | 单页内 JS 切换视图 DOM |
| 跳转其他小工具 | 小工具间互相跳转 | 移除；例外是同一作者小工具之间用 `navigateToMiniTool` 互跳（免费跳付费、免费跳免费都已可用），见 [paid-navigation.md](./paid-navigation.md) |
| 长按菜单 | 系统长按菜单已禁用 | 用自定义交互替代 |
| 插件 | Flash 等浏览器插件 | 移除 |

---

## 4. WebGL / 图形计算边界

纯 WebGL 渲染可用，组合能力受限：

| 场景 | 是否可用 |
| --- | --- |
| 包内资源 / Canvas / 内存对象作为纹理 | ✅ |
| 外部域名图片作为纹理 | 🔴 不联网，纹理须打包在内 |
| 依赖 WASM 的加速库（Draco / Basis / ONNX / 抠图算法等） | 🔴 |
| 依赖 Worker 的离屏渲染（OffscreenCanvas + Worker） | 客户端 9.53+，且目标内核支持 OffscreenCanvas / WebGL；Worker 限制见 §4.1，须保留主线程渲染降级 |
| SharedArrayBuffer 多线程 | 🔴 |

WebAssembly、SharedArrayBuffer、`eval()` / `new Function()` 在 Worker 内同样禁用。

WebGL 适合用包内资源做本地渲染；依赖外部模型或 WASM 模型的重计算无法通过普通 Web 能力实现，当前平台 AI 仅提供非流式文本生成，不开放图像生成或图像处理。WebGL 可用不等于低端真机性能足够：DPR、像素、纹理、draw call、几何预算、动态降档与兜底必须遵守 [performance-budget.md](./performance-budget.md) §4–5。

WebGPU 未在在线文档中声明，实测见 [webgpu-field-notes.md](./webgpu-field-notes.md)；使用时必须能力检测并提供降级。

### 4.1 Worker（9.53+）

在线文档 §2.6 / §2.8：客户端 9.53 及以上支持 classic Dedicated Worker（`new Worker()`）；SharedWorker 和 Service Worker 仍禁用。

| 项目 | 约束 |
| --- | --- |
| 版本 | 按 [js-api.md](./js-api.md) 的版本判断，比较值 9530；低版本、模拟器或创建失败时回到主线程实现 |
| 脚本入口 | 仅包内 classic `.js`（如 `new Worker('./worker.js')`）；module Worker（`{ type: 'module' }`）、外部 URL、`blob:` / `data:` 和运行时生成的脚本不可用 |
| 依赖 | 预先打包进入口脚本；Worker 内禁止 `importScripts` 追加脚本，禁止创建子 Worker；CSP、联网与动态执行限制同容器 |
| 实例配额 | 每个页面同时最多 1 个，超出抛 `QuotaExceededError`；`terminate()` 或平台回收后释放名额。`error` 或 `self.close()` 后仍须由页面调用 `terminate()` |
| 后台回收 | 页面连续隐藏 30 秒后回收，提前返回取消计时，期间新建实例沿用本轮期限；到期仍隐藏时创建抛 `SecurityError`。返回页面后重新创建实例并恢复任务数据 |
| 终止通知 | `worker.onTerminate(callback)`：名额释放后异步回调，参数 `"system"` 表示平台回收，文档以 `"主动"` 表示页面调用了 `terminate()`；同一回调对同一实例只通知一次。`worker.offTerminate(callback?)` 注销指定回调，省略时清理本实例全部终止监听。回调可能延后，页面或进程销毁时不保证收到 |

实现要点：

- 全局只维护一个 Worker 实例，新建前先 `terminate()` 旧实例；用 `try/catch` 包住创建，`QuotaExceededError` / `SecurityError` 时降级或等页面可见后重建。
- 任务状态保存在主线程，Worker 只做可重放的计算；收到 `"system"` 终止或 `visibilitychange` 回到可见时重建并重发未完成任务。
- 判断终止原因只区分是否为 `"system"`，不硬编码其余字符串。
- 实际创建 Worker 或离屏渲染须按 [mini-tool-manifest.md](./mini-tool-manifest.md) 标记高消耗场景。

---

## 5. 常见交互怎么实现

| 需求 | 实现 |
| --- | --- |
| 容器提供的功能 | 获取[小工具在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc)，优先使用其中匹配的能力；仅在无匹配能力或不满足文档条件时采用兼容的 Web 方案 |
| 手势 / 拖拽 / 滑动 | `addEventListener('touchstart'/'touchmove'/'touchend')` 或 Pointer Events（`pointerdown`/`move`/`up`） |
| 拍照 / 录音 | `getUserMedia(...)`，由按钮点击等用户手势触发 + 授权 |
| 选择图片 / 视频 | `<input type="file">` |
| 复制文本 | 展示可选中文本；手动复制须真机验证，不承诺长按菜单可用 |
| 视觉全屏 | CSS 布局（`100vh` / flex + 隐藏滚动） |
| 页面跳转 | 单页内用 JS 切换视图 DOM |
| 输入弹窗 | 页内 Modal 组件 |
| 分享小工具 / 结果图 | 平台 `share`（9.53+，仅全屏容器），用户点击触发；见 [js-api.md](./js-api.md) |
| 保存图片 / 视频 / Live Photo 到相册 | 平台 `saveMediaToPhotosAlbum`（9.56+，可混合批量，逐项看 `results`）；低版本图片用 `saveImageToPhotosAlbum`；见 [js-api.md](./js-api.md) |
| 防止自动熄屏 | 平台 `setKeepScreenOn`（9.55+），仅持续交互期间开启，结束后传 `false`；见 [js-api.md](./js-api.md) |
| 重计算不阻塞界面 | classic Dedicated Worker（9.53+），约束见 §4.1；低版本放主线程分片执行 |

---

## 6. 能力扫描清单

扫描代码，命中下列模式则**必须删除或改用替代写法**：

```
fetch(（读包内相对路径除外） / XMLHttpRequest（同上） / new WebSocket( / new EventSource( / new RTCPeerConnection(
navigator.geolocation.getCurrentPosition / watchPosition
navigator.clipboard.readText / writeText  ·  document.execCommand('copy')
navigator.bluetooth / navigator.usb / navigator.hid / navigator.serial
navigator.getBattery / navigator.connection / navigator.credentials / navigator.locks / navigator.wakeLock
navigator.mediaDevices.enumerateDevices / navigator.mediaDevices.getDisplayMedia
navigator.storage.persist / navigator.serviceWorker.register
new SharedWorker( / importScripts(（Worker 内追加脚本）
new Worker(...{ type: 'module' }) / new Worker('https://...') / new Worker(blob: 或 data: URL)
new Accelerometer() / new Gyroscope() / new Magnetometer()
DeviceMotionEvent / DeviceOrientationEvent / addEventListener('devicemotion' / 'deviceorientation')
Element.requestFullscreen / webkitRequestFullscreen
eval( / new Function( / WebAssembly.
window.open( / window.prompt(
location.href = / location.assign(   （跳转站外 URL）
<form ...> 提交跳转  ·  <a ... download>  ·  target="_blank"
<iframe> / <object>
<script src="https://..."> / <link href="https://..."> / <img src="https://..."> / CSS url(https://...)
    —— 外部资源一律加载不到，须下载后打进 zip 改本地相对引用
```

**允许保留**：

```
navigator.mediaDevices.getUserMedia({ video / audio })   // 用户手势 + 授权
<input type="file">                                       // 选图片 / 视频
在线文档列出且满足目标版本要求的端能力                           // 按文档中的替代关系选择
miniTool.followAuthor / miniTool.getFollowStatus          // 文档已删，内测用户保留（2026-12-02 平台确认），见 js-api.md
浏览器本地存储                                                  // 仅明确低于 9.46 的必要兼容 / 旧数据迁移读取；版本未知或调用失败不得回退
alert() / confirm()
touch / pointer events                                    // 手势交互
标准 DOM / CSS / Canvas 2D / WebGL 渲染
new Worker('./worker.js')                                  // 9.53+，包内 classic 脚本，每页 1 个，约束见 §4.1
OffscreenCanvas + Worker                                  // 9.53+ 且内核支持，保留主线程降级
```
