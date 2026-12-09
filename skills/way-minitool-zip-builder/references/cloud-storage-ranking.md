# 云存储与排行榜（已开通的开发者内测能力）

来源：用户提供的[平台开发者内测接入说明](https://fe-video-qc.xhscdn.com/fe-platform-file/104101b8326pon4td5q05kgr1s91s6k0u17qeq9sp0vjfg)，2026-10-26 核对（替代 10-22 版）。用户已明确确认开通云存储与排行榜白名单，不重复要求申请或确认开通。开通按 appId 生效；未记录具体 appId，不能给其他项目编造开通状态。AI 的独立开通确认与接入约束见 [js-api.md](js-api.md) 的 AI 内测章节。

2026-11-05 起，两项能力已列入[在线文档](https://miniapp-sandbox.xiaohongshu.com/minitool/doc) §3.15–3.16（2026-11-25 版编号），标注为内测、尚未正式开放，能力与限制可能调整，不作为核心功能的唯一依赖。本文已按该版本核对。

## 使用条件与选型

- 小红书 App 9.51+（版本比较值 9510），随版灰度；PC 模拟器也支持。无需额外 SDK，入口 `window.xhs.miniTool`。
- 需求涉及跨设备进度 / 记录恢复时优先使用云存储；公开成绩排名优先使用平台排行榜。无需云端能力的设置和临时状态仍可本地保存，不为所有项目自动添加云同步或排行榜。
- 检测实际所需的每个方法，SDK 没有 `isSupport`。方法存在仍可能被拒；低版本、灰度未覆盖或未授权时降级本地存档 / 单机模式，明确状态，不伪装已上传或已同步。
- 云存储按“用户 × 小工具”隔离，同账号可跨设备恢复。用户关闭云存储时平台清空其在该工具中的云数据；本地副本不等于云备份，也不能假设关闭后云数据仍在。
- 本文是面向开发者且用户已开通的补充契约。主能力文档暂未列出不能单独作为禁用理由；实现相关功能时核对本说明的当前内容。来源冲突时核对日期、适用范围和明示替代关系，不凭遗漏推断撤销。

## 调用与返回

不传 success / fail / complete 返回 Promise；传任一个则返回 undefined，先 success 或 fail，再 complete。

- queryCloudStorage / submitScore / getMyRank 返回业务对象加 `errMsg: "<api>:ok"`。
- addCloudStorage / updateCloudStorage / removeCloudStorage / getRankList 返回 `{ data: T[], errMsg }`，不是裸数组。
- reject / fail 为同一错误对象 `{ errMsg, errCode }`；按整数 errCode 判断。

## 云存储接口

| 方法 | 入参 | 返回要点 |
| --- | --- | --- |
| `addCloudStorage` | collection、items：每项 `{ content }` | data 逐项 `{ id, status }`，服务端生成 24 位十六进制 id；与输入等长同序，按位置对应，不用 id 对应；UNKNOWN 且后端未返回 id 时为空串 |
| `updateCloudStorage` | collection、items：每项 `{ id, content }`；同批禁重复 id | data 逐项 `{ id, status }` |
| `queryCloudStorage` | collection + ids 点查；只传 collection 分类分页；都不传跨分类查询；分页 cursor + limit | items：`{ id, collection, content }`；分页 nextCursor?、hasMore，limit 默认 20 |
| `removeCloudStorage` | collection、ids | data 逐项 `{ id, status }`；不存在也 SUCCESS |

**content 是对象**（传字符串本地报错），与本地 setStorage.data 必须为 JSON 字符串的规则不同。update 为完整覆盖，不合并字段；保留的字段须一起提交。查询失败不能按空存档初始化并覆盖云端；成功且 items 为空才表示无记录。

```js
async function addTodo(text) {
  const miniTool = window.xhs && window.xhs.miniTool;
  if (!miniTool || typeof miniTool.addCloudStorage !== "function") {
    throw new Error("当前环境不支持云存储");
  }
  const result = await miniTool.addCloudStorage({
    collection: "todos",
    items: [{ content: { text: text, done: false } }],
  });
  const item = result && result.data && result.data[0];
  if (!item) throw new Error("云写入结果缺失，需对账，不能直接重发");
  return item; // 调用方分别处理 SUCCESS、FAILED、UNKNOWN。
}
```

- 批量写非事务；顶层成功或 2003 部分成功均不能当整批成功。逐项检查 SUCCESS / FAILED / UNKNOWN；仅确认 FAILED 的项可按原因修复后重试。
- **无幂等键。** errCode 2004 或逐项 UNKNOWN 时禁止就地重发；标记待确认，下次进入通过 queryCloudStorage 对账。不要自动重放整个批次，也不要将未确认写入宣称已保存。
- update 无版本校验，多端并发编辑同一记录时以后生效的写入为准。
- 分页使用返回的 nextCursor；末页 hasMore=false，nextCursor 缺省。limit 须为正整数，翻页时查询参数保持一致；不保证跨页快照一致，游标版本变更后旧游标失效，需从首页重查。ids 须非空且不重复；remove 的重复 id 在 SDK 本地以 10001 拒绝，请求不发出。点查不返回分页字段，只返回命中记录，长度可能少于输入。
- 删除是硬删除，不可恢复；不存在也成功、不重复扣额度。删除前确认无在途写入，延迟写入可能重建同 id 记录。
- 单批最多 100 条（items / ids，超限 1002 拆批）；单条 content JSON 序列化（UTF-8）后 ≤ 65536 字节（超限 1003）。存档只存必要字段，超大存档自行拆成主记录 + 分段记录。

## 排行榜接口

| 方法 | 入参 | 返回 |
| --- | --- | --- |
| `submitScore` | board：1–5，默认 1；score：绝对分数 | score：合并本次提交后的总榜历史最高分 |
| `getRankList` | board、period：all / month / week / day，默认 all | data：最多前 100 名 `{ rank, score, nickname }` |
| `getMyRank` | 同上 | status、rank、score；先检查 status |

- **上传授权：** 使用 submitScore 的小工具，上传到创服平台时必须勾选「用户头像昵称授权」，否则排行榜调用按未授权失败（1005）。用 redapp-cli 时在 `authorizations` 中选对应项，code 以本次 config 返回为准。这项授权只用于平台返回昵称，下方“禁止使用用户头像”仍然适用。
- board 为整数 1–5；period 非法值本地以 10001 报错，请求不发出。
- score 原值传入，不乘 100、不取整，必须有限且在 -1,000,000 ~ 1,000,000 内（超出 1004）。量级大的游戏先换算单位（如以「万」计），同榜单位一致。
- 各周期仅更高成绩覆盖；低分提交也可成功，submitScore 返回的是总榜历史最高分，不代表当前日榜分数。同分先写入者靠前，名次唯一。
- 一次提交由服务端事务写入总 / 月 / 周 / 日榜。周期按**北京时间**每日 0 点、每周一、每月 1 日重置；新一期不沿用旧分，不提供历史榜查询。
- 本人 status：EXACT 为前 500 名精确排名（rank 1–500）；OVER_LIMIT 时 rank 与 score 均为 null，展示 500+；NO_SCORE 为本期无成绩的成功状态，不能渲染成失败或第 0 名。
- 2002 榜单未就绪须显示加载 / 待重试，有限退避（如 500ms、1s、2s、4s），不能当空榜或榜外。重试耗尽显示暂不可用。
- 提交结果未知时不直接重发，标记待确认，后续用 getMyRank 对账；不能根据一次超时判定未写入。
- nickname 可能为 null，准备展示兜底；只用平台返回昵称，不自行采集或存储用户小红书资料。
- **禁止使用用户头像**：榜单不提供头像，不得展示、采集或以任何方式获取；头像位用默认占位图或名次 / 昵称首字。

- 限频：云存储 / 排行榜按「小工具 × 接口」默认 150 QPS，一次调用计一次。不要在游戏循环 / 高频定时器里调用；写入本地节流合并（分钟级落云），榜单结果本地缓存 30–60 s。

## 错误处理

| errCode | 处理 |
| --- | --- |
| 1001 / 10001 | 后端 / SDK 参数不合法，修正参数，不盲目重试 |
| 1002 / 1003 | 批量超限 / 单条过大，拆批或精简 |
| 1004 | 分数越界或非有限，修正计分 |
| 1005 / 1006 | 排行榜 / 云存储未授权，隐藏对应入口并降级 |
| 2001 | 读写失败，不能当无数据 |
| 2002 | 榜单未就绪，有限退避 |
| 2003 | 批量部分成功，走 success 路径，逐项检查 |
| 2004 | 写入结果未知，禁止重发，查询对账 |
| 2005 | 存储记录唯一键冲突，核对冲突来源后再决定重试策略 |
| 2008 | 授权服务不可用，稍后重试一次，仍失败则降级 |
| 2009 | 限频（每个小工具每个接口 150 QPS，鉴权前判定），降频，勿密集轮询 |
| 2999 | 内部错误，可重试一次并控频；不能覆盖“结果未知禁止重发”的规则 |
| 10003 | 容器白名单拒绝，报告当前 appId 的运行证据交平台排查，不重复泛泛要求申请 |
| 其他整数 / 无 errCode | 未登记错误 / 网关或响应异常，按未知失败处理并保留排查信息；写结果不明时先对账 |

## 数据与验证边界

业务代码在用户设备上的工具实例执行；开发者后台不提供真实用户数据查看或导出，测试环境无权访问生产用户数据。不要在 content 中诱导存储第三方账号密码等敏感凭据。

验证应覆盖方法缺失、授权拒绝、批量部分成功与 UNKNOWN、读失败不覆盖、分页末页、完整更新、低分提交、NO_SCORE / OVER_LIMIT、2002 退避和资料缺失。只能用平台模拟器 / 真机证据确认端到端可用；普通浏览器或模拟 API 测试只验证业务逻辑。备份保持可选。
