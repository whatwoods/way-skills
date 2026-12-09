# 开源库清单

版本和体积是 2026-11-29 从 npm 取的；gz 是 `gzip -9` 实测。引入前再查一次当前版本。
「替身」指在禁 WASM 的平台（目前确定的是小红书）上顶替它的纯 JS 方案。

## 构建期工具（四个平台都能用）

| 工具 | 用途 | 注意 |
| --- | --- | --- |
| gltfpack（meshoptimizer，MIT） | 压模型：量化、重排、合并 | 不加 `-c` / `-cc` 时只做量化（`KHR_mesh_quantization`），运行时不需要解码器，最省事。加了就要解码器，见下 |
| gltf-transform（MIT） | `dedup`、`prune`、`weld`、`quantize`、`resample`（动画重采样） | — |
| sharp（Apache-2.0） | 压图、转 WebP | 不要用 `@squoosh/lib`，2023 年起没更新 |
| ffmpeg | 音频裁剪、循环、降码率 | 用 devkit 的 `loop-audio.sh` |
| Material Maker（MIT） | 程序化材质，导出 PNG 贴图 | 产出再转 WebP；是否无缝平铺要自己在图里看 |
| FastNoise2（MIT）+ NoiseTool | 调噪声 | 节点树只有 FastNoise2 自己读得了，没有 JS 版。两种用法：构建期烘成高度图 PNG；或只拿它找感觉，运行时用 fastnoise-lite 重调 |

## 运行时库

| 需求 | 首选（纯 JS） | 依赖 WASM 的强方案 | 说明 |
| --- | --- | --- | --- |
| 模型解压 | 只做量化，不用解码器 | `meshopt_decoder`（默认版内嵌 WASM，gz 7.7 KB） | 包里还有一份纯 JS 的 `meshopt_decoder_reference.js`（gz 4.1 KB，接口相同，官方说没做性能优化）。要按文件路径引入；在 Chrome 61 上的耗时没测过，用之前先测 |
| 3D 物理 | `cannon-es`（MIT，gz 约 75 KB，2022 年后没更新） | Jolt（`jolt-physics`）、Rapier、Havok | Rapier 和 Havok 只有 WASM 版。Jolt 另有 asm.js 构建（`jolt-physics/asm`，不含 WASM，但 5.5 MB、gz 1.23 MB），老机器上的解析时间没测过。多线程版要 SharedArrayBuffer，哪个平台都别用。纯 JS 的新引擎有 `crashcat`（MIT，0.0.5）和 `@perplexdotgg/bounce`（MIT，1.10.0），都没试过、体积没测；crashcat 的射线车辆只是示例代码，不是库接口。cannon-es 的 RaycastVehicle 没有轮胎滑移曲线和传动系，赛车手感是核心时不要用它（2026-11-30 查） |
| 2D 物理 | `matter-js`（三个项目在用）、`planck` | — | — |
| 寻路 | `navcat`（MIT，纯 JS，算法同 recast，recast-navigation-js 的 README 自己推荐它）；或构建期烘 navmesh + `three-pathfinding` 查询 | `recast-navigation-js`（gz 约 190 KB，无 asm.js 版） | 网格地图直接写 A*，不用引库。navmesh 可以在构建期用 Node 跑 recast-navigation-js 烘，也可以在 Blender 里烘后导出。`three-pathfinding` 只管路径，人群避让要自己写分离转向 |
| 粒子特效 | `three.quarks`（MIT）、自写 GPU 粒子 | Effekseer for WebGL | Effekseer 有 asm.js 版，但特效文件靠 XHR 加载、扩展名也进不了小红书的包，等于用不了 |
| 骨骼动画 | three 自带 `AnimationMixer` | — | ozz-animation 没有 JS 绑定，网页端用不上；动画压缩放构建期做 |
| 噪声 | `fastnoise-lite`（MIT，单文件，gz 23 KB）、`simplex-noise` | — | 现有项目都是自写的，够用就不换 |
| 模型压缩（Draco） | 用量化代替 | Draco | three 有 JS 版解码器，但 `DRACOLoader` 用 fetch 取解码器、用 blob URL 起 Worker，小红书两样都禁；抖音 SDK 也不带 |
| 纹理压缩 | WebP / PNG，构建期压尺寸 | Basis / KTX2（转码器 gz 245 KB，还要 Worker + fetch） | 小红书、抖音都用不了 KTX2 |
| 音频 | 自写 Web Audio（`decodeAudioData`） | — | howler 靠 XHR 或 `<audio src>`，小红书上两条路都不通；Yoola 没有 Web Audio |

## 着色器参考（抄函数，不当库引）

- **glsl-studies**（`gokayfem/glsl-studies`，MIT，另有 `THIRD_PARTY_NOTICES.md`）：454 个程序化 GLSL，带预览图。材质、磨损、金属、路面、地形、体积、4 组游戏 VFX。自写特效和材质前先去翻。
  - 只支持 WebGL2（GLSL ES 3.00）。
  - 多数是整屏光线步进，不要原样全屏跑。抽图案和噪声函数嵌进现有材质，或构建期烘成贴图。
  - 每个写法都不一样，没有逐个测过；用哪个就在目标机型上测哪个。

## 只能借鉴思路的

- **Terrain3D、Voxel Tools**（Godot 插件）、**The Forge**（原生渲染框架）：没有可复用到 three.js 的代码，可借鉴 clipmap 地形、splat 控制图、体素分块加 LOD 这些做法。

## 按平台看

| 库 | 小红书 | TapTap H5 | Yoola | 抖音兴趣卡 |
| --- | --- | --- | --- | --- |
| 构建期工具 | 可用，产物要装进 js / json / 图片 | 可用 | 可用 | 可用，产物传平台 |
| 纯 JS 库（cannon-es、navcat、fastnoise-lite、matter-js） | 可用，转成 ES2017 经典脚本 | 应可用 | 纯计算的可用，要降到 ES5 | 纯计算的可用 |
| three 生态库（three.quarks、three-pathfinding） | 可用 | 应可用 | 待确认（three 能不能跑） | 待确认（要适配平台 SDK） |
| WASM 库（Jolt、Rapier、recast、Effekseer、Basis、Draco、meshopt 默认解码器） | 不可用，用替身 | 待确认 | 待确认 | 待确认 |

## 引入新库前的检查

1. 搜一下它的产物里有没有 `WebAssembly`、`new Worker`、`fetch(`、`eval(`、`new Function`、`import(`。小红书的出包脚本也会拦，但早查早换。
2. 看许可证，以及最近一次发版时间。
3. 量 gzip 后体积，对照包体预算。
4. 要发几个平台，就确认它在最紧的那个平台上能跑；不能跑就在选型阶段定好替身和切换方式（构建别名，见 devkit 的 `platform-layer.md`）。
