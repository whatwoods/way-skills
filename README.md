# way-skills

从小游戏立项、开发到小红书小工具发布，再到录制玩法视频的 7 个 Agent 技能。已有 H5 页面要上小红书，可以直接从打包和预览开始。

## 按任务选技能

| 要做的事 | 技能 | 用途 |
| --- | --- | --- |
| 判断玩法值不值得做 | [way-game-design](skills/way-game-design/SKILL.md) | 写出 `docs/GDD.md`，用规则模拟和真人试玩验证玩法 |
| 选技术方案 | [way-game-stack](skills/way-game-stack/SKILL.md) | 按目标平台选渲染、构建工具和第三方库 |
| 搭建小游戏工程 | [way-game-devkit](skills/way-game-devkit/SKILL.md) | 接入平台能力、存档和作者页，处理音频、截图与出包 |
| 打包小红书小工具 | [way-minitool-zip-builder](skills/way-minitool-zip-builder/SKILL.md) | 检查离线资源、容器限制和宿主按钮避让，生成 ZIP |
| 调试和发布 | [redapp-cli](skills/redapp-cli/SKILL.md) | 启动模拟器、上传代码包、生成手机预览码、送审 |
| 策划视频 | [way-video-design](skills/way-video-design/SKILL.md) | 确定受众、开头和段落，写一页策划单 |
| 录制和剪辑 | [code-video-studio](skills/code-video-studio/SKILL.md) | 采集游戏或网页画面，配音、剪辑、检查成片并制作封面 |

## 安装与更新

需要 Git 和 Bash。首次安装前，检查 `~/.agents/skills` 和 `~/.claude/skills` 下是否有同名目录。**已有实体目录请先备份并移走**，否则安装脚本会把链接建在目录里面。已有同名软链接会被替换。

```bash
git clone https://github.com/whatwoods/way-skills.git
cd way-skills
./install.sh
```

脚本把技能链接到 `~/.agents/skills`（Codex、agy），再从 `~/.claude/skills`（Claude Code）链接过去。请保留仓库目录。以后在仓库里运行 `git pull --ff-only` 即可更新已有技能，新增技能时再运行一次 `./install.sh`。

## 从已有 H5 项目开始

在项目目录里打开 Agent，按需给出指令。

> 用 way-minitool-zip-builder 检查这个项目能否离线运行，修复资源引用和顶部按钮遮挡，生成小红书小工具 ZIP。

> 用 redapp-cli 启动模拟器，确认能进入游戏后，上传代码包并生成手机预览码。先不要送审。

安装脚本只创建链接。首次使用小红书 CLI 时，准备好 Node.js 和 pnpm，按 [redapp-cli 的版本检查和登录流程](skills/redapp-cli/SKILL.md) 操作。换机器需要重新登录。开启赞赏的版本只上传和预览，赞赏开关与送审在创服平台手动处理。

## 可选步骤

**刷新作者页**。仓库中的作品列表和图片初始为空。登录后，在 macOS 上准备好 `sips` 和 `cwebp`，从仓库根目录运行以下命令。生成的作品数据和图片留在本机，提交时排除。

```bash
node skills/way-game-devkit/scripts/sync-author-page.mjs --refresh
```

**制作循环音乐**。安装 FFmpeg 和 `bc` 后，以下命令从第 26 秒开始截取 60 秒，输出立体声 MP3。播放时使用脚本打印的循环点。

```bash
sh skills/way-game-devkit/scripts/loop-audio.sh source.m4a loop.mp3 26 60 128k 44100 2
```

**验证小红书存档**。从仓库根目录运行以下命令，模拟读写失败、超时和重进游戏。多设备接续和版本迁移另见[长期存档指南](skills/way-game-devkit/references/long-run-save.md)。默认检查模板，也可以在命令末尾追加项目里的 `xhs-store.js` 路径。接入时按[平台适配说明](skills/way-game-devkit/references/platform-layer.md)设置存档前缀和进度比较规则，发布前再做真机验证。

```bash
node skills/way-game-devkit/scripts/store-check.mjs
```
