# WebGPU 与重图形：真机实测

> 本地实测，不是平台契约。在线文档没有提到 WebGPU。

## 实测范围

- 2026-11-24：一台 iPhone（402×874 @3，iOS 27），小红书 9.55.0
- 2026-12-06：iPhone（402×874 @3），小红书 9.58.0

Android、iOS 26 以下、其他机型均未测。

## 结论

| 项 | 结果 |
| --- | --- |
| WebGPU | 可用：设备、画布上下文（`bgra8unorm`）、计算着色器、`timestamp-query`；`featureLevel: 'compatibility'` 也能拿到适配器（给的是完整版） |
| WebGPU 上限与特性（12-06） | 纹理 16384、数组 2048 层、缓冲 1 GB、每级存储缓冲和采样纹理各 44、颜色附件 8 个 / 64 字节、工作组存储 32 KB、单组 1024 次调用；有 `shader-f16`、`float32-filterable`、`float32-blendable`、ASTC / ETC2 / BC |
| WebGL 2 | 可用：16 / 32 位浮点目标可写可读，浮点线性过滤和混合有，变换反馈正确，MSAA 8；没有 GPU 计时扩展 |
| 平台接口（9.58.0） | `getWindowInfo`、`startGyroscope`、`vibrateShort`、`setKeepScreenOn`、`share`、`writeTempFile`、`saveImageToPhotosAlbum` 方法都在；探针存图走通 |
| Worker | 真机可创建，内有 OffscreenCanvas、WebGL、WebGPU |
| SharedArrayBuffer、ImageDecoder | 无 |
| 陀螺仪 `ui` 档 | 实际约 62 ms 一帧（两次一致），只有角速度，需自行积分和平滑 |

性能（WebGPU 粒子流体，每帧 2 子步）：32 万粒子 60 fps，模拟 7 ms、渲染 3 ms；64 万掉到 30 fps。持续运行会发热。

性能（WebGL 2，12-06）：804×1748 画布上 80 万个实例化半透明片（叠绘 8 倍）59 fps；16 层 512×1024 纹理数组加权叠加到 `RGBA16F`，每遍约 0.25 ms（开混合测，不开会被隐藏面剔除掉）。

## 注意

- **不要用 UA 判断 iOS 版本**：iOS 26 起 UA 冻结在 18.x，只做能力检测。
- **覆盖面**：按 iOS 18.4–18.x 和 Android 没有 WebGPU 来设计，给降级或明确提示，不要黑屏。
- **`r32float` 纹理**：绑定布局要显式写 `sampleType: 'unfilterable-float'`，用 `textureLoad` 读。
- **着色器写成包内 `.js` 字符串**：不能 `fetch`，也不能打包 `.wgsl`。
- **错误显示在屏幕上**：监听 `uncapturederror`、`device.lost`、`getCompilationInfo()`。
- **高消耗标记**：只用 WebGPU 不命中，`is_high_consumption_scene` 为 `false`。
- **看性能用 `timestamp-query`**：帧率会被刷新率封顶。
- **`performance.now()` 精度约 1 ms**，Worker 内更粗。
- **手感和质感让用户在真机上对比选**，不要凭推算定参数。

## 本机验证的限制

- 浏览器面板在后台时 `requestAnimationFrame` 不触发、截图超时，帧率不可信。
- 模拟器里创建 Worker 报 `SecurityError`，真机可以。
- 模拟器的手机画面是缩放的，自动化点击落不到小工具内部。

## 探针

`assets/gpu-probe/` 是可直接打包的能力探针，新设备或新客户端上先跑它。`build.sh` 出两个包：基础版全机型可跑，Worker 版标记高消耗。新结果按上面的格式追加到本文件。
