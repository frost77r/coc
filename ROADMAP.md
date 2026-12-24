# COC 小程序持续优化路线图

审计基线：2026-12-24；仓库分支 `migration/self-hosted`。本文以当前仓库代码、配置和可访问的生产公开接口为依据。生产数据类接口未提供授权凭据，本次仅验证匿名拒绝，不读取用户数据，也不写入生产。

## 当前量化基线

| 项目 | 当前测量 | 说明 |
|---|---:|---|
| 小程序注册页面 | 38 页 | `app.json` 的 `pages` 数量；README 中“39 页”与实况不符，`subPackages` 为 0 |
| 分包 | 0 | 全部页面当前均在主包配置中；需要微信开发者工具的真实包分析确认主包限制/分包空间 |
| 页面源文件占用 | 约 1.09 MB | `pages/` 工作树目录统计；不是压缩后的微信包体积 |
| 前端页面/组件/配置源 | 约 1.55 MB | git 跟踪 JS/WXML/WXSS/JSON 总字节数，不等同微信最终包体积 |
| 仓库 `images/` | 21 个文件，约 47 KB（按 git 跟踪文件字节） | 11 PNG、10 SVG；玩家资料图标另由自托管服务提供，不计入此值 |
| 服务端源码 | 20 个文件，约 224 KB | 统计 `server/src` |
| API 健康检查 | HTTP 200，约 96 ms | 2026-12-24 一次 HTTPS 公开请求；仅作单次基线，非性能分位数 |
| 匿名受保护接口 | HTTP 401，约 107 ms | `accountService` 的 `listPlayers`；验证未授权响应符合预期 |
| 页面 `setData` | 549 处，38 个页面 JS 文件 | 静态出现次数，不等于一次用户会话调用次数或传输字节 |
| Emoji/符号扫描 | 25 个文件、79 行、91 个字符命中 | 扫描 pages/components/custom-tab-bar 的 JS/WXML/WXSS/JSON；包括游戏星级、勾叉、方向符号等。真正需换成图标的部分须逐项分类，不能误删语义星级/状态符号 |
| 图标 manifest | `heroes-equipment-pets-2026-12-16-v6-webp` | 包含 heroes 6、equipment 44、troops 49、spells 19、sieges 9、pets 12 等分类；数量是 manifest 条目数，不代表已与最新官方数据完全一致 |

### 性能审计与建议

- **首屏/请求**：页面通过 `utils/api.js` 统一请求，未登录/401 会串行触发一次 `wx.login` 重试；登录 promise 有并发合并。首页先取绑定列表，再取玩家详情等流程需用真机网络面板量化，当前没有真实授权账号可测，不能伪造首屏耗时/请求数。
- **setData/数据量**：静态扫描 549 处调用。优先用微信开发者工具的性能面板识别首页、玩家详情、联赛统计中高频/大对象更新，再做字段裁剪、分段渲染或合并更新；避免为了降低调用次数把交互变迟钝。
- **长列表/图片**：对成员、战绩、兵种清单检查分页/虚拟列表与按需渲染；远程图标尺寸/懒加载、失败回退在真机验证。当前可见仓库 `images/` 很小，远程自托管 icons 才是需重点检查的图像流量。
- **请求与缓存**：已有页面级缓存和 `preferCache`/`forceRefresh` 机制；逐一验证缓存失效与下拉刷新，特别是重复进入页面的请求去重、过期缓存优先展示及后台刷新失败反馈。不要重复实现已有缓存域。
- **服务端**：已有 SQLite WAL、缓存与健康接口；为慢接口增加低开销计时/采样，先观测再针对性优化。生产健康/匿名请求单次约 96/107ms，仅代表网络往返。
- **包体**：无分包配置。使用开发者工具分别测主包/总包（本仓库 Node 命令不能替代微信构建分析），先将低频页面按依赖关系规划分包，再确认共享组件、跳转及审核规则。

## Emoji/图标清单（静态命中逐文件）

下列是扫描到的命中行（行号为本次审计时行号）；同一行多字符按单行列出。P1 改动时必须复扫并对每处分类，尤其星级、勾选、关闭/箭头等不是一概换成图片：星级可保留为评分语义或换统一矢量星形资源，关闭/箭头/勾选优先 CSS 线条/现有 SVG，游戏对象用现有远程 WebP，功能性概念用统一 SVG/图片或短文字徽标。文案装饰 emoji 也清理。

| 文件 | 行号及命中 | 初步替换 |
|---|---|---|
| `components/empty-state/index.js` | 16 📭 | 默认空态使用统一插画/线性图标，调用者可传资源路径 |
| `pages/achievement/index/index.wxml` | 53–55 ★ | 统一星级组件/图标资源，保留评分含义 |
| `pages/binding/add/index.wxml` | 57 ✓ | CSS/图片勾选状态标记 |
| `pages/binding/manage/manage.wxml` | 50 🏆；106 👥 | 奖杯/成员用游戏 WebP 或统一 SVG |
| `pages/clan/detail/detail.wxml` | 143 🏆；254 ⚔；258 🛡；274 👥 | 远程奖杯/游戏资源或统一 SVG |
| `pages/clan/index/index.wxml` | 36 🔗；40 🗑；50 🛡；61 ✕；85 📷 | 统一线性 SVG/纯 CSS close；盾牌优先已有资源 |
| `pages/currentwar/index/index.wxml` | 50、67、141、156–158、192、207–209 ★ | 统一星级显示，避免当装饰 emoji 扫除 |
| `pages/goldpass/index/index.wxml` | 21 🎫；52 💡 | 主题资源/WebP 或文字徽标 |
| `pages/group/clans/clans.wxml` | 74 ✓ | CSS 勾选标记 |
| `pages/group/detail/detail.wxml` | 14 ✏ | SVG/纯 CSS 编辑图标 |
| `pages/group/index/index.wxml` | 25 🏠 | 统一 SVG 或文字徽标 |
| `pages/group/join/join.wxml` | 14 ✓ | CSS 勾选标记 |
| `pages/group/requests/requests.wxml` | 8 📋 | SVG/空态资源 |
| `pages/homeworld/index/index.js` | 708 ✓ | 状态文本改为纯“满级/差N级”，移除装饰勾 |
| `pages/league/manage/signups.wxml` | 133 ✕ | CSS close |
| `pages/league/setup/setup.wxml` | 5 📋；28 ⚠；42 🔒；76 ✏；159 ✓；224 ✕ | 统一状态/操作 SVG，CSS 勾叉 |
| `pages/league/signup/signup.wxml` | 78 ✅；108、138 ✓ | SVG/CSS 状态标记，文案保持明确 |
| `pages/league/stats/stats.wxml` | 75、91、174–176、222–224、251 ★ | 统一星级资源/组件，保留统计语义 |
| `pages/leaguerecord/index/index.js` | 188–191、407、431 星级字符串 | 保留评分语义但交由星级组件呈现；勿将字符串当图标散落 |
| `pages/leaguerecord/index/index.wxml` | 32、35 ❯；70、93、103、111、121 🏆 | CSS 箭头、奖杯 SVG/WebP |
| `pages/me/index/index.wxml` | 40 👤；48 🛡；85 🗑；90、107 ❯；102 🔄 | 统一线性 SVG/CSS；盾牌优先现有游戏图标 |
| `pages/ranking/index/index.js` | 88 🌍 | 文字“全球”或统一地球 SVG |
| `pages/ranking/index/index.wxml` | 70 🥇🥈🥉 | 用排名数字/统一奖牌图形，不能依赖系统 emoji |
| `pages/search/index/index.wxml` | 7、73 🔍；18 ✕；22 ⚙ | 统一搜索/筛选 SVG、CSS close |
| `pages/tools/index/index.js` | 13 ★ | 使用成就/星级图标资源或文字徽标 |

## 逐页功能完整度初始盘点（38 页）

每页已按注册路由与对应 JS/WXML 文件核对存在；代码静态审计需要进一步核对状态闭环。下列“待核”不是确认缺陷，开发中按该页验收，不将静态扫描结果冒充完整真机测试。最低验收为：加载/空/错误/刷新/操作成功失败状态明确，所有按钮可达且反馈；受保护操作有登录与权限兜底。

| 页面 | 重点闭环/优先检查 |
|---|---|
| `pages/index/index` | 首页绑定列表、玩家详情、切换默认、刷新和加载失败；P0首屏性能重点 |
| `pages/player/detail/detail` | 玩家数据、装备/军队展示、无绑定/错误/刷新 |
| `pages/clan/index/index` | 阵型列表、上传、链接校验、删除/空态 |
| `pages/clan/detail/detail` | 部落成员、战绩、分页/失败/刷新 |
| `pages/clan/manage/manage` | 路由文件名与配置核验、管理入口及空状态 |
| `pages/league/signup/signup` | 报名码、动态表单、提交/重复提交/成功失败 |
| `pages/league/setup/setup` | 联赛配置、模板、成员/部落选择、保存闭环 |
| `pages/league/manage/events` | 联赛事件列表、无数据/刷新/导航 |
| `pages/league/manage/create` | 创建校验、重复操作、成功回列表 |
| `pages/league/manage/detail` | 赛况数据、刷新、错误及管理动作 |
| `pages/league/manage/signups` | 报名审核、分配部落、权限与失败回滚 |
| `pages/league/roster/roster` | 花名册筛选/分配及空状态 |
| `pages/league/stats/stats` | 统计字段、长列表/分页、数据缺失处理 |
| `pages/group/index/index` | 群组列表、邀请/加入入口、空状态 |
| `pages/group/detail/detail` | 群组详情、角色权限、刷新、离组闭环 |
| `pages/group/edit/edit` | 表单校验、保存/取消、失败反馈 |
| `pages/group/members/members` | 成员列表、角色/转让/移除操作及权限 |
| `pages/group/clans/clans` | 关联部落增删、类型变更、缓存刷新 |
| `pages/group/join/join` | 邀请信息过期、加入成功/失败 |
| `pages/group/profile/profile` | 昵称/玩家资料编辑、校验与保存 |
| `pages/group/search/search` | 搜索输入、无结果、失败/防重复请求 |
| `pages/group/requests/requests` | 请求审批/拒绝、列表刷新、空状态 |
| `pages/builder/index/index` | 建筑大师数据与兵种/英雄完整度 |
| `pages/me/index/index` | 玩家/部落绑定入口、偏好、同步及空状态 |
| `pages/theme/index/index` | 主题设置保存、重开持久化 |
| `pages/ranking/index/index` | 排行筛选/榜单加载、空数据及分页 |
| `pages/labels/index/index` | 标签列表、搜索/筛选、数据来源与失败 |
| `pages/goldpass/index/index` | 金卡进度展示、周期/未绑定提示与刷新 |
| `pages/search/index/index` | 部落搜索筛选、无结果、请求节流与重试 |
| `pages/compare/index/index` | 双玩家输入校验、并行/串行请求优化、缺失数据 |
| `pages/tools/index/index` | 工具入口逐个验证；发现“敬请期待”入口需隐藏/标注计划而非假可用 |
| `pages/tools/cwl_analysis/index` | 分析输入、加载/失败/结果空态 |
| `pages/achievement/index/index` | 成就目录、等级/满级显示、空数据/刷新 |
| `pages/homeworld/index/index` | 兵种/法术/攻城机器/宠物/英雄装备字段覆盖（P2重点） |
| `pages/leaguerecord/index/index` | 历史/日志切换、战斗记录缺字段、刷新与分页 |
| `pages/binding/manage/manage` | 绑定增删/默认/同步、缓存失效和失败恢复 |
| `pages/binding/add/index` | 玩家 token 验证、部落绑定、重复/网络失败 |
| `pages/currentwar/index/index` | 当前战况、下拉刷新、战斗成员与攻击空状态 |

### 初步发现与建议（价值/成本排序）

1. **高价值/低成本**：清理已确认占位入口（工具页“敬请期待”），或明确标记不可用；补齐关键页面一致的加载/空/错误/刷新反馈。
2. **高价值/中成本**：对首页玩家详情、对比页和长列表做请求合并/去重、缓存命中与响应字段裁剪；以真机请求数、首屏时间和 setData 数据量验收。
3. **高价值/中成本**：玩家详情/主世界数据统一呈现最新英雄装备、兵种、法术、攻城机器与宠物，补足图标回退和版本维护。
4. **中价值/中成本**：排行榜/战绩等长列表增加分页或分段渲染、筛选重置和空结果状态。
5. **中价值/高成本，需用户决策**：赛季提醒、个性化数据对比、阵容推荐等新增能力；涉及数据源、维护成本或产品取舍时先写入 LOOP-STATE 待决策，不擅自开发。

## 装备/兵种字段与图标对齐审计

- 仓库 player full 数据消费点已发现 `heroes`、`heroEquipment`、`troops`、`spells`；`pages/homeworld/index/index.js` 把 `siegeMachines`（攻城机器）与 `pets`（宠物）从 `player.troops` 中按名称筛选（约 243–255 行），需要对照当前 Clash API 实际返回样本确认字段来源/命名，避免漏项或重复归类。
- 主世界页面目前按静态名称目录过滤，若官方新增名称不在 `HOME_*_NAMES` 会静默不显示；图标 manifest 分类含 heroes 6、equipment 44、troops 49、spells 19、sieges 9、pets 12。是否覆盖当前 API 全量名称及文件 URL 需由脚本做集合差异和逐项 HTTP 验证，不能仅凭条目数宣称对齐。
- `pages/compare/index/index.js` 已读 troops/spells 和英雄等级；尚需确认装备、宠物、攻城机器有没有展示及是否有图标。
- `pages/builder/index/index.js` 有 builder troops/heroes 数据；需按 village 区分与对应图标键核验。
- 下一步审计应生成 API 名称→规范化键→manifest URL→页面落点矩阵；以官方 API 文档/受控真实返回为准，列出未匹配项。资源补齐只能新增到生产 `/opt/coc-api/public/icons`，保留已部署 WebP，不从仓库旧 PNG 覆盖。生产部署须逐 URL 验证 200 并更新 manifest 版本。

## 分阶段计划与验收

| 阶段 | 范围 | 验收标准 |
|---|---|---|
| P0 性能与缓存 | 首页请求与缓存、请求去重、长列表/图片、接口采样和包体分析 | 写出前后同条件真机数据；不回归登录/绑定/首页/排行榜/联盟/联赛报名；页面 JS `node --check` 通过，缓存刷新闭环验证 |
| P1 Emoji 图标替换 | 按上述逐行清单替换，保留必要的评分语义；统一资源风格 | 限定 UI 源码扫描确认无 emoji 图标/文案装饰；资源引用存在；真机检查暗亮状态、尺寸和缺图回退 |
| P2 数据与图标对齐 | API 字段映射、最新目录、装备/兵种显示和图标部署 | 逐项映射矩阵无未解释缺项；安全增量部署、manifest 版本更新；生产图标 URL 全部 200，已有 WebP 保留 |
| P3 功能完善/新增 | 依价值顺序补齐错误/空/刷新/未实现入口，之后才做获批新增功能 | 逐页 checklist 关闭；核心登录/绑定/首页/排行榜/联盟/报名回归；用户决策项明确处理 |

每个开发轮次只完成一个可独立验证的改动单元，更新 `LOOP-STATE.md` 并提交；不 push。生产后端/图标操作严格按用户给定备份、同步、重启、端口及健康/401验收规则执行。所有阶段完成并自测通过后才标记 `ALL_DONE`。

## P0 首项：自定义 TabBar 重复 setData 收敛（已完成）

`custom-tab-bar/index.js` 的 `checkBindingAndFilter()` 会在组件 `attached` 与页面每次 `show` 时读取绑定缓存并执行 `_applyFilter()`；之前每次都会将相同的 tab 列表再次 `setData`。已增加浅比较：绑定检查已完成且列表路径顺序不变时不再更新视图；首次检查或真实绑定状态变化仍正常更新。静态改动可证明同状态重复进入页面由每次 1 次列表 `setData` 降至 0 次；真实请求次数不变（读取现有缓存域，非本轮优化对象），暂未有微信开发者工具/真机用于测量端上耗时或 setData 字节数。校验：`node --check custom-tab-bar/index.js`、`node --check pages/index/index.js`、`git diff --check` 均通过。后续用真机验证无 verified/有 verified 的列表切换及绑定后更新。

## 审计边界/下一步

本次基线不包含微信开发者工具包体报告、授权用户真实首屏网络瀑布、全量 Clash API 玩家响应样本以及每个页面的真机操作。它们是后续计划中的验证任务，不作为已验证事实。下一步继续核对逐页交互/错误分支与 API 字段/图标集合差异，再执行一个低风险、可测前后对比的 P0 小改动。
