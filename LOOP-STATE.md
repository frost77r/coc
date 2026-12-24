# Loop Engineering 状态

- 当前阶段：P0 性能与缓存
- 最近更新：2026-12-24

## 本轮完成

1. 首轮全面基线审计并建立 `ROADMAP.md`：38 个注册页面、无分包、前端 setData 静态 549 处、图标/emoji 字符静态扫描、图标 manifest 分类、公开 API health/匿名鉴权响应耗时及页面/资源体积等。明确列出逐页验收关注点、emoji 命中位置、数据/图标对齐待核项与分阶段计划。
   - 提交：`a121b3f 建立持续优化路线图与性能审计基线`
2. P0 小步：自定义 TabBar 在绑定列表相同且已完成检查时跳过重复 `setData`；状态真实变化仍更新。
   - 前后对比：相同绑定状态下每次检查的列表 `setData` 从 1 次降为 0 次；绑定状态变化仍为 1 次。尚无真机/开发者工具计时与 setData 字节数据，本轮不声称端上速度提升已测。
   - 校验：`node --check custom-tab-bar/index.js`、`node --check pages/index/index.js`、`git diff --check` 均通过。
   - 提交：`cd2307e 避免TabBar绑定状态不变时重复setData`

## 下一步

继续 P0：首页绑定列表已改为复用统一 `bindingDomain.getPlayers` 缓存域，避免首页独立调用 `callApi('accountService', listPlayers)` 绕过统一缓存；下一步检查首页 `listPlayers` 缓存命中与 player full 请求是否还存在竞态/重复触发，并补齐校验。然后按 roadmap 做性能优化前后基线，逐步验证首页、排行榜、联盟、联赛报名链路。

## 阻塞项/待验证

- 需要微信开发者工具/真机性能面板提供真实主包/分包体积、首屏网络瀑布、页面 setData 数据量和端上体验；当前无此测量结果。
- 玩家 full API 的最新受控返回样本、全量游戏单位目录以及 manifest URL 集合差异需要后续按官方/API 数据核验；本轮未访问生产用户数据，也未部署图标。
- 功能逐页闭环、Emoji 替换和装备/兵种图标对齐尚未完成，按 ROADMAP 阶段推进。
- 待用户决策：无新增功能取舍在本轮提出；若后续涉及付费数据源、产品新功能或发布，先记录并跳过。

## 全局完成状态

尚未完成；不得标记 `ALL_DONE`。
