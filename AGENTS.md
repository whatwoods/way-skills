# 小红书小工具开发备忘

skill 在 `skills/`，`./install.sh` 软链到本机。改 skill 直接改这里，提交推送。

## 平台事实（非代码可查）
- 关注：`followAuthor` 2026-12-06 起拉起已关注不了；主推拉起分享面板（`share({ type: 'card' })`），面板里能关注，状态要退出重进才更新（2026-12-10）。胶囊「···」只留给拉不起面板的老客户端。
- 激励：只用关注换解锁和关注复活。点赞、收藏、评论、分享、发笔记不给奖励，按钮照常保留。
- 同一作者的免费小工具之间用 `navigateToMiniTool` 互跳（2026-12-03 实测可用）。
- 赞赏开关只能在创服平台手动开，redapp CLI 送审没有该字段。包里 `REWARD_ON` 为 true 的版本，我只传代码包和出预览码，送审由用户手动做。
- 关注激励的参考实现：跳吧小球 v1.0.14（`docs/GROWTH.md`、`src/follow-gate.js`、`src/check-in.js`），本仓库不含。

## 新机器要做的
- `redapp` 重新登录（登录态不在仓库里）。
- 作者页作品快照 `works.json` 和作品图是空的，登录后跑 `sync-author-page.mjs --refresh` 重新拉。
