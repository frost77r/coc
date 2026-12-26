# Loop Engineering 状态

- 当前阶段：P0–P3 全面优化已完成（分支 `migration/self-hosted`）
- 最近更新：2026-12-26

## 任务20：官方资讯视觉升级与 AI 专属配图（进行中）
- **需求**：每条新闻新增 AI 配图 URL；syncNews 每次最多补 3 条（失败留待下次重试），getNews 返回 `aiImageUrl`，前端优先 AI 图并回退官方封面；完成资讯页视觉、Hero 头图与 `/news/` 静态路由验收。
- **进度**：迁移、后端生图逻辑、资讯页样式和测试已改；资讯测试 5/5 通过；完整服务端测试 9/10，通过，失败项为 meta-armies HTTP 测试预期 403、实际 401。
- **约束**：不读取/打印密钥，不真实触发生图，不部署、不 push；完成验证后本地 commit。
- **待办**：生图落盘/内容校验与调用上限审查；确认 Hero 资产与静态路由；运行测试并提交。

## 任务16：全村建筑图标（完成，公网验收受网络限制）
- **官方资源与转换**：通过 `http://127.0.0.1:7890` 代理访问 ClashKing 官方 `manifest.json` / `static_data.json`，按官方 manifest 中建筑/陷阱 `level_1.webp` 路径串行下载 55 个官方 WebP 至生产 `/opt/coc-api/public/icons/village/`；下载成功 **55/55**，实际内容均为 WebP。原先直接按英文 slug 猜路径造成 43 个 404 的探测没有纳入资产，已改为对照官方 manifest 的精确路径。
- **清单版本**：`server/data/icon-manifest.json` 与 `utils/cocIconManifestFallback.js` 增加 55 个 village 名称→`village/<slug>.webp` 映射，版本升为 `heroes-equipment-pets-village-2026-12-24-v7-webp`。同时将 `server/src/handlers/cocApiService.js` 的 manifest 缓存 scope 由 v3 更新为 v4，避免服务重启后持久缓存继续返回旧清单。
- **部署**：备份 `/opt/coc-api/src` 至 `src.bak-village-*`，按要求 rsync 本地 `server/src`、同步 icon-manifest 文件，并重启 PM2 `coc-api`；服务在线。`http://127.0.0.1:3100/health` HTTP 200，manifest action 返回新版本及 55 项；本机 55 个图标 URL **55/55 HTTP 200**。
- **公网验收限制**：通过代理访问 `https://api.frost77r.cn` 时 TLS 握手返回 `SSL_ERROR_SYSCALL`，因此公网图标 URL 检查为 **0/55 成功、55/55 未能验收（HTTP 000，非确认资源 404）**；公网 health / manifest 同样未能验收。ClashKing CDN 访问均按要求走代理并成功。
- **测试**：`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过 **2/2**；JS 语法、manifest JSON 与 `git diff --check` 通过。
- **前端接线**：`bc4008c` 已完成 `getMetaIcon` 的 village/squads/guardians 分类接线；本轮不重复改动。

## 任务18：全村图标公网验收与 manifest 核对（完成）
- **公网 URL**：使用 `curl --noproxy '*'` 直连 `https://api.frost77r.cn/icons/village/*.webp`，55 个 manifest URL 全部 **HTTP 200（55/55）**，失败 **0**。此前任务16受代理/TLS 影响的验收阻塞已由本轮直连复验解除。
- **公网 manifest**：直连 POST `getIconManifest` 返回 HTTP 200，版本为 `heroes-equipment-pets-village-2026-12-24-v7-webp`，含 `village` 分类 **55 项**。
- **本地核对**：`server/data/icon-manifest.json` 与 `utils/cocIconManifestFallback.js` 的版本一致，village 分类各 55 项且名称/路径逐项完全相同；`server/src/handlers/cocApiService.js` manifest 缓存 scope 已为 `manifest-v4-village-webp`。无差异需要修复，未触碰 `/opt/coc-api` 或 PM2。
- **测试**：`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过 **2/2**；`git diff --check` 通过。未修改 `share-poster`。
- **提交**：本轮验收结果仅更新本状态文件并提交；不 push。

## 本轮完成汇总（`750fe89..HEAD`）

### 前置已完成（`750fe89` 及之前）
- `a121b3f` 建立持续优化路线图与性能审计基线（`ROADMAP.md`）
- `cd2307e` 避免 TabBar 绑定状态不变时重复 `setData`
- `c5c50c1` 首页复用绑定列表缓存
- `1eaf403` 首页玩家资料请求增加并发去重
- `09fc891` 首页绑定列表加载增加并发门闩
- `afcd317` 排行榜请求增加同榜单并发去重
- `94771f0` 绑定/关注成功后失效绑定列表缓存

---

### P0 性能、缓存闭环与包体优化

1. **冷启动登录合并与 401 重试消除** — `3469ccf`
   - 改动：`utils/api.js` 导出 `ensureLogin` / `refreshLogin` 并让 `callApi` 在无 token 且登录进行中时复用同一次 `loginPromise`；`app.js` 改用 `ensureLogin()`。
   - 前后对比：冷启动无本地 token 场景由 2 次 `wx.login` + `/api/auth/login` + 首次 401 重试往返降为 1 次登录、0 次多余 401 重试。
2. **绑定/关注/删除/设默认缓存失效闭环与 TabBar 同步** — `476bdc6`
   - 改动：`utils/cache/domains/binding.js` 透传 `defaultPlayerTag`/`defaultClanTag` 到 `isDefault` 并导出 `peekPlayersDirty`/`peekClansDirty`；`custom-tab-bar/index.js` 感知 dirty 并原子同步 `list` 与 `selected`；5 个 Tab 页改用 `syncSelectedByRoute()`（修复未验证用户 4 Tab 下索引错位）；修复 `pages/binding/manage/manage.js` 默认标记恒为 false 与缺失脏标记问题；`pages/me/index/index.js` 统计改为复用 `bindingDomain` 缓存、`onShow` 按需更新、`onResync` 刷新缓存与 TabBar；`pages/index/index.js` 切换默认账号后同步失效 `bindingDomain`。
   - 前后对比：「我的」页面每次进入由 2 次裸接口请求（`listPlayers`+`listClans`）降至缓存命中 0 次；TabBar 路由切换消除硬编码索引错位导致的额外 1 次 `setData`；绑定/删除/设默认后首页、绑定管理、「我的」与 TabBar 立即闭环同步。
3. **首页、排行榜、对比页、联盟、联赛报名 `setData` 瘦身与并发缓存复用** — `d77f038`
   - 改动：`pages/index/index.js` 移除视图未用的 `playerFull`、`playerList` 与冗余派生数组（仅保留实例引用），精简 `playerProcessed` 为 WXML 实际渲染字段；`pages/ranking/index/index.js` 将 200 条 `allRankings` 移出 `this.data` 改为实例属性，分页改为增量 key-path `setData`，地区列表改走 `cocDomain.getLocations()`（24h 缓存），合并 `loadLocations` 双次 `setData`；`pages/compare/index/index.js` 下拉刷新由串行两次请求改为 `Promise.all` 并行；`pages/group/index/index.js` 报名入口改走 `leagueDomain.getOpenEvent` 缓存；`pages/league/signup/signup.js` 与 `setup/setup.js` 改走 `groupDomain.getList` 缓存并合并连续 `setData`。
   - 前后对比（以真实 19 本账号 `#G0UQ9R2UP` 实测 JSON 字节为准）：
     - 首页单次 `setData`：约 `52,729 B`（双份原始玩家 + 派生数组）→ `1,185 B`，**下降 97.8%**。
     - 排行榜首次/翻页 `setData`：不再传输 200 条完整 `allRankings`，首屏仅传前 50 条（减少约 75%），翻页按增量索引追加；地区列表重复进入由每次 1 次请求降为 24h 内 0 次。
     - 对比页下拉刷新：由 2 次串行请求改为并行，减少约一半网络等待耗时。
4. **全站图片 `lazy-load` 与主包分包瘦身** — `7a44e56`、`19d4333`
   - 改动：为 `pages/` 下 25 个 WXML 共 73 处 `<image>` 补齐 `lazy-load`；`app.json` 将 `pages/league/*` 8 个页面（330.5 KB，占全部 `pages/` 源码约 30%）拆为独立分包（`root: "pages/league"`，路由路径零变更，确认无跨包 JS 依赖）；`project.config.json` `packOptions.ignore` 排除 `server/`（227 KB）、`scripts/`、`pages/signup/`（未注册目录）、根目录开发脚本、`*.md` 与未使用的 `images/tabbar/*.svg`（合计排除约 386 KB 非运行文件）。

---

### P1 去掉 Emoji 图标（清零验证通过）

- **提交**：`9a7e6bc`、`349d247`、`bc8d0d2`
- **新增资产与样式**：生成 21 个 64×64 扁平抗锯齿 PNG 图标至 `images/icons/`（合计 44.1 KB，配色与 `#3B82F6` / `#F59E0B` / `#64748B` / `#EF4444` 体系一致），在 `app.wxss` 新增 `.ui-icon-*`、`.ui-star-icon`、`.ui-check`、`.ui-close`、`.ui-chevron-right`、`.ui-medal-*` 等通用样式。
- **替换范围**：全仓 25 个文件、83 行、95 处 emoji/符号全部替换为统一 PNG 图标、纯 CSS 图形或文字徽标：
  - 空态组件 `components/empty-state`：`📭` → `/images/icons/empty-box.png`（兼容图片路径与文字回退）
  - 功能与状态图标：`🏆` → `trophy.png`，`👥` → `users.png`，`👤` → `user.png`，`⚔️` → `sword.png`，`🛡️` → `shield.png`，`🔗` → `link.png`，`🗑️` → `trash.png`，`📷` → `camera.png`，`🎫` → `ticket.png`，`💡` → `bulb.png`，`✏️` → `edit.png`，`🏠` → `home.png`，`📋` → `clipboard.png`，`⚠️` → `warning.png`，`🔒` → `lock.png`，`🔄` → `sync.png`，`🔍` → `search.png`，`⚙` → `filter.png`（白色高对比版）
  - 排行奖牌与地区：`🥇🥈🥉` → 金/银/铜圆形数字徽标 `.ui-medal-1/2/3`；`🌍` → `GLOBAL`；工具页 `★` → 文字徽标 `成`；主世界弹窗 `满级 ✓` → `已满级`
  - 交互符号：`✓` / `✅` → CSS `.ui-check` / `已报` 徽标；`✕` → CSS `.ui-close`；`❯` → CSS `.ui-chevron-right`
  - 评分语义保留：`★`/`☆`/`⭐`（成就、部落战、联赛战绩、排位日志、部落都城 MVP）全部替换为 `star-filled.png` / `star-empty.png`
- **验证结果**：对 `pages/`、`components/`、`custom-tab-bar/` 全量复扫结果 `files=0 lines=0 chars=0`。

---

### P2 最新装备/兵种图标对齐与显示开发

- **提交**：`ee144b1`、`a42f8cf`
- **实测样本与生产图标核对**：
  - 拉取线上真实 19 本 / 夜世界 10 本账号 `#G0UQ9R2UP` 数据（8 英雄、42 英雄装备、73 主村兵种/超级兵/宠物/攻城/小队、10 夜世界兵种、18 法术）。
  - 对生产 `https://api.frost77r.cn/icons/*` 对应 `heroes-equipment-pets-2026-12-16-v6-webp` 清单全量 **224 个 URL** 逐一执行 HTTP GET 校验：**224/224 全部 HTTP 200**，且真实账号全部单位在生产图标库中 **0 缺失**（无需修改服务器 `/opt/coc-api` 后端源码或增补图标文件）。
- **前端对齐与显示补齐**：
  1. `utils/cocIconManifestFallback.js`：由旧 `v5`（`.png`）同步为生产 `heroes-equipment-pets-2026-12-16-v6-webp`（`.webp`），消除回退清单 404。
  2. `utils/cocIconService.js`：补齐 `squad`/`squads`、`guardian`/`guardians` 类型归一化与导出。
  3. `utils/cocI18n.js`：补齐最新装备（`Blizzard Axe` 暴雪战斧、`Portal Pendant` 传送吊坠、`Revenge Deck` 复仇卡组）、法术（`Heroic Spell` 英雄法术）、12 个 19 本小队与 3 个守护者中文翻译。
  4. `utils/cocArmy.js`：修复第 76 行 `heroIdStr` 未定义导致的 `ReferenceError`；`pages/league/signup/signup.js` 补齐 `Dragon Duke` 中文简称。
  5. `pages/homeworld/index/index.js` & `.wxml`：补齐 3 件新装备归属、补齐 `Heroic Spell`、新增「超级兵」（17 种，带生效标记 `超`）与「小队」（12 种）分组与筛选胶囊、新增未知新单位/新装备动态兜底展示（不再静默丢弃）、修复 `onIconError` 失败回退、移除 `this.data` 中多余原始整包与重复 `sections`，并改为先渲染主体再异步补齐 `leagueHistory`。
  6. `pages/compare/index/index.js` & `.wxml` & `.wxss`：新增英雄图标与英雄装备、英雄宠物、攻城器械满级进度对比，修正普通兵种计数口径。
  7. `pages/builder/index/index.js`：接入 `initIconManifest`/`onManifestUpdated` 与未知夜世界单位动态兜底。
- **验证结果**：以 `#G0UQ9R2UP` 实测校验 `missingEq=0 missingHomeTroops=0 missingSpells=0 missingZh=0`。

---

### P3 38 页逐页核对与功能闭环

- **提交**：`8cf45af`、`9a38ece`
- **静态全量审计与修复**：
  1. **死按钮修复**：`pages/group/index/index` 补齐 `onCreateGroup`（原按钮绑定无对应方法）；`pages/currentwar/index/index` 补齐 `onRefresh`（原刷新按钮无对应方法），并在切换默认部落后失效 `bindingDomain`。
  2. **Tab 跳转修复**：`pages/league/setup/setup.js` `goToGroupList` 由失败的 `wx.navigateTo` 改为 `wx.switchTab`。
  3. **CWL 报表下载修复**：`pages/tools/cwl_analysis/index.js` & `.wxml` 补齐相对下载路径 `/api/cwlReportService/download?...` 自动拼接 `https://api.frost77r.cn`，补充下载/打开失败提示、防重复导出锁、`#` 自动补全、中文状态显示与点击部落进详情。
  4. **占位与体验修复**：`pages/tools/index/index.js` 移除「敬请期待/暂未开放」占位文案并区分部落/玩家绑定跳页参数；`pages/search/index/index` 搜索结果部落支持点击进入部落详情、搜索自动收起筛选面板；`pages/me/index/index` 补齐 `onPullDownRefresh`（匹配 JSON 配置）与昵称 20 字校验；`pages/achievement/index/index` 补齐错误状态与重试按钮；`pages/group/index/index` 补齐加载错误态与重试按钮。
  5. **表单校验/防重/刷新闭环**：`pages/group/profile/profile.js` 根据 `openid` 回填当前成员资料并增加非空/长度校验与防重；`pages/group/edit/edit.js`、`join/join.js`、`search/search.js`、`clan/index/index.js`、`league/manage/create.js` 全部补齐防重提交、标签 `#` 规范化或链接校验；`pages/group/requests/requests.js` 补齐网络失败提示；`pages/league/manage/events.js` 与 `detail.js` 补齐 dirty 刷新与下拉刷新闭环；`pages/player/detail/detail.js` 同步首页 `setData` 瘦身并补齐无部落/无对战点击提示。

---

## 任务19：海报 WebP 验收与真机前检查（完成，2026-12-24）

- **公网资源逐个验收**：`https://api.frost77r.cn/poster-bg/` 下 9 张 WebP 全部 HTTP `200`，响应类型均为 `image/webp`；体积如下：`profile-1` 19,206 B、`profile-2` 38,150 B、`profile-3` 45,960 B、`ranked-1` 25,296 B、`ranked-2` 44,180 B、`ranked-3` 36,712 B、`war-1` 26,852 B、`war-2` 43,620 B、`war-3` 27,182 B，均小于 350 KB。
- **前端核对**：`pages/toolbox/share-poster/index.js` 已统一引用 `.webp`；`profile` / `ranked` / `war` 三种 mode 均从 `[1, 2, 3]` 随机选择背景，生成代次门闩可避免旧图片覆盖新绘制；背景加载失败继续走渐变兜底。现有 Canvas 导出、保存相册与 `wx.showShareImageMenu` / 预览回退代码完整保留，未发现问题。
- **语法与差异检查**：`/opt/node22/bin/node --check pages/toolbox/share-poster/index.js` 通过；`git diff --check` 通过。
- **范围约束**：本任务未修改任何 `village` 相关文件、后端源码或海报资源文件，仅追加本状态记录。

## 校验结果

- 全仓 JS 语法检查（`app.js`、`pages/`、`utils/`、`components/`、`custom-tab-bar/`、`server/src/` 共 96 个文件）：`96/96` 通过（`fail=0`）。
- 43 页静态核对（30 主包页 + `pages/league` 8 页 + `pages/toolbox` 5 页）：缺文件 `0`、死按钮 `0`、断链 `0`、占位文案 `0`。
- 全仓 UI Emoji/符号复扫（95 个页面/组件文件）：`0` 命中。
- 微信开发者工具 CLI 实测构建预览（`cli.bat preview --port 60923`）：`√ preview` 零报错；总包体 `1.2 MB`（主包 `840.3 KB`，`/pages/league/` `244.4 KB`，`/pages/toolbox/` `110.0 KB`）。
- 生产服务只读校验：`GET https://api.frost77r.cn/health` 返回 `200`；匿名 `POST /api/accountService` (`listPlayers`) 返回 `401`；224 个生产图标 URL 全部 `GET 200`。
- 后端源码 `server/src/` 未改动，未重启或触碰服务器其他服务。

---

### 后续增强：视觉修复与「工具中心 + 5 大新实用工具分包」开发（`30b84fe..HEAD`）

1. **体验与界面细节修复** — `30b84fe`、`84c5c33`、`5b6114b`、`6eb936a`
   - `utils/warStatus.js`：普通部落战进行中时跳过多余 `getLeagueGroup` 调用，消除控制台 400 报错日志。
   - `army-id-map.latest.js` / `utils/cocArmy.js` / `pages/leaguerecord`：补全 19 本 12 个小队、新装备/法术与活动单位映射，并为未知单位提供可读回退徽章。
   - 7 个页面修复 `lv-bg.webp` 经验等级徽标过度缩放问题；首页与玩家详情顶部玩家卡片重排为双行 + 右轨布局，适配超长用户名省略显示。
2. **工具页重塑与官方数值库** — `7139c01`
   - 新增 7 枚 64×64 扁平图标至 `images/icons/`（`compare/tag/chart/checklist/medal/plus/award.png`）。
   - 重构 `pages/tools/index` 为「顶部默认绑定账号快捷条 + 2×2 游戏原图渐变特色主卡 + 2 列彩色图标网格 + 底部 3 列账号快捷条」。
   - 基于官方静态数据在 `pages/toolbox/data/` 建立 `oreData.js`（普通 1–18 / 史诗 1–27 矿石表）、`zapData.js`（13–19 本 15 种核心/合并防御与闪电 1–14 / 地震 1–8 / 火球 1–27 数值）与 `cwlMedalData.js`（18 段位官方奖章与发奖名额表）。
3. **独立分包 `pages/toolbox` 5 大新工具与跨页联动** — `baa99c1`、`7eca3a0`、`8482eda`、`8c35102`、`7baeb19`
   - **英雄装备矿石计算器** (`pages/toolbox/ore-calc/index`)：自动读取绑定账号装备与等级，按英雄筛选/勾选目标等级，结合背包存矿、星级奖励与部落战频率估算蓝/紫/星矿缺口与瓶颈天数。
   - **闪震 / 火球计算器** (`pages/toolbox/zap-calc/index`)：支持闪震与大火球双模式、绑定账号法术/火球等级同步、TH13–TH19 满级预设、全部备选组合对比及当前大本全防御一图速查表。
   - **配兵收藏库 & 战报一键收藏** (`pages/toolbox/army-book/index` + `pages/leaguerecord/index`)：本地 `coc_saved_armies_v1` 分类管理，支持直接粘贴分享链接/代码可视化预览与直达链接复制；排位日志战报底部新增「收藏」按钮直通收藏库。
   - **CWL 奖章估算与部落发奖助手** (`pages/toolbox/cwl-medal/index`)：18 段位奖章/之锤换算，并支持拉取当前赛季 CWL 全部场次统计成员星数/出刀/均毁/漏刀，自动预选发奖名额并一键复制群发名单。
   - **多号待办与催刀 + 跨页快捷选择** (`pages/toolbox/todo/index` + `currentwar` / `compare` / `cwl_analysis`)：汇总全部绑定账号开战状态与待出刀数、生成部落未出刀催刀名单；当前部落战新增「复制催刀」并修复刷新传参；玩家对比与 CWL 报表导出新增已绑账号/部落快捷选择条。

### 第二阶段（v1.1）：3-Tab 过审收敛、样式精修、云同步与趋势图（`279b3e3..HEAD`）

1. **底部 3-Tab 收敛与全局样式精修** — `279b3e3`、`96285f2`、`070131f`
   - 隐藏「联盟」Tab 并将「阵型库」并入工具页常用工具首位（8 格对称 4×2 网格），底部精简为 3 Tab（首领 / 工具 / 我的）。
   - 修复 `app.wxss` 中 `.btn-primary::before`/`.btn-gold::before` 劫持微信 `<button loading>` 原生转圈导致左上角错位的问题，并补齐全局 `.loading-wrap` 居中样式。
   - 修复绑定管理/我的/排行榜/搜索/标签/排位日志/配兵库中圆形或紧贴容器截断图标与缺失 `mode="aspectFit"` 导致的拉伸变形；精简全站冗余小字说明。
2. **后端工具箱云同步与玩家每日趋势快照** — `71730c8`
   - 新增 SQLite 迁移 [server/migrations/003_toolbox_sync_and_trends.sql](file:///f:/weixin/coc/server/migrations/003_toolbox_sync_and_trends.sql)（`coc_saved_armies`、`coc_saved_layouts`、`coc_player_snapshots`）。
   - 新增 `toolboxService`（`listArmies/saveArmy/deleteArmy/syncArmies`、`listLayouts/saveLayout/deleteLayout/syncLayouts`、`health`，全非 health 接口强鉴权 401）。
   - `accountService` 在 `bindPlayer/syncPlayer/getPlayerFull` 时自动按北京时间写入每日玩家快照（零额外 Clash API 请求），新增 `getPlayerSnapshots` 查询接口。
   - 修复 `server/package.json` 与 `server/test/*.test.js` 跨平台 Node 路径（`process.execPath`）并补齐云同步与快照集成测试断言。
3. **前端本地优先云端静默同步** — `56453c5`
   - 新增 [utils/toolboxSync.js](file:///f:/weixin/coc/utils/toolboxSync.js)，接入 `pages/toolbox/army-book`、`pages/clan/index` 与 `pages/leaguerecord` 战报收藏；后端未上线或离线时自动静默降级纯本地，不影响已提审的 v1.0。
4. **奖杯趋势柱状图组件** — `147bec1`
   - `pages/leaguerecord/index` 赛季历史页新增原生纯 CSS 柱状趋势图：即时渲染近 10 赛季奖杯走势（峰值高亮 + 涨跌额），后端部署快照表后自动支持「赛季 / 每日」双视角切换。
5. **主题接入与仓库卫生清理** — `3762f76`
   - 为 `pages/tools/index` 及全部 5 个 `pages/toolbox/*` 页面补齐 `themeStyle` 动态注入；清理遗留未注册的 `pages/signup/` 目录与 7 个历史一次性根目录脚本（净减 1,176 行）。
- **本阶段校验**：JS 语法 `97/97` 通过，Emoji `0` 命中，43 页 `0` 死按钮/断链，端到端测试全通过；开发者工具构建 `√ preview`（总包 `1.2 MB`，主包 `847.4 KB`，`/pages/league/` `244.4 KB`，`/pages/toolbox/` `110.3 KB`）。

### 第三批深度补齐（6 项清单全部清零：`1665bbc..HEAD`）

1. **单位/配兵字典云端化 & 后端零红字优化（#1 + #6）** — `1665bbc`
   - 后端新增 `server/data/army-id-map.json`、`cocApiService/getArmyIdMap` 与每周自动同步脚本 `server/scripts/sync-static-data.js`；前端 `utils/cocArmy.js` 支持本地缓存 + 后台版本热更新 + 内置字典兜底，`app.js` 冷启动静默刷新。
   - `server/src/router.js` 对正常业务无数据态（`notFound`/`accessDenied`/`notInWar`/`noDefaultPlayer` 及 `cocApiService` 404/403）返回 HTTP `200` + `{ ok: false }`，根治小程序控制台非异常 400 红字。
2. **粘贴「游戏内导出 JSON」全村进度追踪器（#2）** — `ef30e94`
   - 编译 165 项官方主村数据至 `pages/toolbox/data/villageMeta.js`（52.1 KB 源码），新增 `pages/toolbox/village-progress/index`（支持一键剪贴板导入 / 手动粘贴 / 19 本示例体验 / 本地持久化），展示全村满本 %、5/6 工人建造天数、实验室/战宠天数、剩余金/水/黑油、正在升级倒计时队列及 6 大分类筛选明细。
3. **对比页部落成员快选 & 部落详情成员活跃度视图（#3 + #4）** — `77253ad`
   - `pages/compare/index` 新增「我的账号 / 部落成员」双快选标签，按需拉取默认部落成员一键点选对比。
   - `pages/clan/detail` 新增「成员活跃度」折叠分析卡，融合捐兵、捐收比与最近一期突袭掠夺/出刀数，支持 4 维度排序与 `高活跃/正常/低活跃` 徽章展示。
4. **Canvas 2D 名片与战报海报生成器（#5）** — `fd7fe96`
   - 新增 `pages/toolbox/share-poster/index`，支持「首领名片 / 排位战报 / 部落战报」3 模板 2× 高清 Canvas 2D 绘制、保存到相册与 `wx.showShareImageMenu` 一键发微信群，并接入工具页、当前部落战与排位日志快捷入口。
- **全量校验**：JS 语法 `100/100` 通过，Emoji `0` 命中，45 页 `0` 死按钮/断链/告警，全量端到端测试通过；微信开发者工具实测构建 `√ preview`（总包 `1.3 MB`，主包 `857.7 KB`，`/pages/league/` `244.4 KB`，`/pages/toolbox/` `190.3 KB`）。

### 第四批深度增强：海报背景接入（任务 15）

- **当前状态：代码与测试完成，生产部署受 SSH 主机密钥校验阻塞，未提交**。
- `pages/toolbox/share-poster/index.js`：名片/排位/部落战生成时按当前 mode 从对应三张背景随机选择，Canvas 2D 按铺满裁切绘制，图片加载失败回退原渐变；保留现有生成、下载和分享出口。
- `server/src/router.js`：新增匿名 `/poster-bg/*` 静态路由，沿用 icons 的解码、路径穿越/符号链接防护和响应安全头；icons 路由抽成共用静态图片服务，原有 PNG/WebP/JPG/JPEG/SVG 类型及缓存策略保持不变，海报背景支持 PNG/WebP。
- **本地验证**：两个改动 JS 均 `node --check` 通过，`git diff --check` 通过；`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过（2/2）。Node 18 下测试因 better-sqlite3 原生模块 Node ABI 不匹配失败，改用项目 Node 22 后通过。
- **生产部署未执行**：连接 `root@api.frost77r.cn` 时 SSH 返回 `Host key verification failed`。为避免未经验证的服务器身份而关闭校验或覆盖 known_hosts，未同步源码、备份/重启 PM2 或执行线上 URL 验收。待恢复/确认服务器主机密钥后，按用户要求仅备份并同步 `server/src`，再执行健康、匿名 401、9 张背景 URL 200、icons 与 loopback 验收。
- **提交未执行**：部署验收仍未完成；当前工作树仅含本任务的 `pages/toolbox/share-poster/index.js`、`server/src/router.js` 与本状态文件。

### 第五批：海报背景瘦身与排版精修（任务 17）

- `/opt/coc-api/public/poster-bg/` 的 9 张 PNG 保留作为回退；新增同名 WebP，统一缩放至宽 750、质量 80，单张约 19–45 KB（全部小于 350 KB）。前端 `pages/toolbox/share-poster/index.js` 已切换为 `.webp`，mode 随机选择逻辑保持不变。
- 海报 Canvas 排版已精修三种 mode：背景整体压暗并增加高对比深色信息容器与描边；名片强化昵称/副标题、指标标签与数值层级和进度条区；排位/部落战增强指标卡与战绩区对比度；统一页脚深色底、描边、品牌文案与日期对齐。
- **验证结果**：9 个公网 WebP URL 逐个 `curl` 返回 HTTP `200`；`/opt/node22/bin/node --check pages/toolbox/share-poster/index.js` 通过；`git diff --check` 通过。未修改 `village-progress`、`villageMeta`、manifest 文件、后端路由或 PNG 回退资产。

---

## 任务20：部落组搜索输入期间忽略过期响应（完成，2026-12-24）

- **问题**：搜索请求进行中用户编辑标签时，页面虽然清空了结果，但旧请求完成后仍会写回旧标签的结果或错误；同时 `searching` 未随输入解除，导致新查询入口被锁住，交互状态不一致。
- **改动**：`pages/group/search/search.js` 为每次查询分配递增 requestId；用户编辑输入会使进行中的请求失效并清除旧结果/错误、解除搜索锁。已失效请求的成功与失败回调均不再触碰页面状态。只修改该页面，不涉及 `share-poster`、`village-progress` 或后端。
- **验证**：`/opt/node22/bin/node --check pages/group/search/search.js` 通过；`git diff --check` 通过；运行模拟页面与延迟 Promise 的回归检查，确认编辑新标签后旧响应不覆盖状态（passed）；`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过 **2/2**。未执行微信开发者工具/真机验收（本改动没有实际设备环境）。
- **提交**：本轮代码与状态记录一并中文提交，不 push。

---

## 剩余待用户决策 / 真机验证事项

1. **微信开发者工具与真机验证**：请在开发者工具中核验分包后的主包/分包实际压缩体积、真机首屏瀑布与 `setData` 耗时，以及暗亮主题下新 PNG 图标和 CSS 徽标的视觉效果。
2. **后端本地测试说明**：`server/test/*.test.js` 硬编码 `/opt/node22/bin/node` 且本地 Windows 未安装 `server/node_modules`（`better-sqlite3` 原生扩展），本轮未改动 `server/` 代码；若后续修改后端，建议将测试脚本的 Node 路径改为 `process.execPath` 兼容跨平台执行。
3. **待决策清理项**（仅记录未删除）：未注册的遗留目录 `pages/signup/`（17.3 KB）及仓库根目录历史批处理脚本（已在 `project.config.json` 中排除打包，是否从 git 仓库删除待确认）。
4. **待决策产品新增功能**（按约定仅记录不擅自开发）：赛季结束提醒/订阅消息、战绩趋势图表、个性化配兵推荐等涉及新数据源或类目/推送能力的功能。

## 全局完成状态



### 任务21：续跑 B——工具箱收藏查询索引（完成，2026-12-24）

- **选择理由**：与任务20范围独立，避开 `share-poster` / village；优化后端工具箱已存在的云端收藏列表接口。
- **实现**：新增 `server/migrations/004_toolbox_list_order_indexes.sql`，为 `coc_saved_armies` 与 `coc_saved_layouts` 增加按 `(_openid, created_at DESC)` 排序的复合索引，匹配列表查询过滤与排序，避免用户收藏增多时按创建时间额外排序。
- **回归校验**：`server/test/smoke.test.js` 在隔离 SQLite 集成测试中通过 `EXPLAIN QUERY PLAN` 断言两个列表查询均使用新索引；同步修正 `syncArmies` 批量上限使用既有 `MAX_ARMIES_PER_USER` 常量（行为仍为 200 条输入上限）。
- **验证**：Node 22 下相关 JS `node --check` 通过，`git diff --check` 通过；`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过 **2/2**。
- **范围说明**：未连接 SSH、未触碰生产服务/数据库；本轮不涉及 share-poster、village 和其它页面。
- **提交**：待提交（提交前发现工作区另有并行改动 `pages/group/search/search.js`，不纳入本轮提交）。

### 任务22：续跑 A——部落组申请列表错误态与重试（完成，2026-12-24）

- **选择理由**：`pages/group/requests` 仅在首次列表加载失败时收起 loading 并提示 toast，页面随后被误显示为“暂无待审核申请”，无法区分真实空列表与请求失败；属于独立页面交互/错误状态完善，避开了任务约束中的搜索、海报、全村进度与后端范围。
- **改动**：`pages/group/requests/requests.js` 增加显式 `error` 状态和 `onRetry`；首次业务失败/网络失败显示可读错误文案，成功响应清除错误，重试强制刷新并恢复 loading。`pages/group/requests/requests.wxml` 将错误态置于空态之前，提供“重新加载”操作；保留已加载缓存数据时后台刷新失败不清空旧列表。
- **验证**：`/opt/node22/bin/node --check pages/group/requests/requests.js` 通过；通过模拟 `Page`/`callApi` 的回归脚本确认网络失败显示错误、真实空结果显示空态且成功重试清除错误；`git diff --check` 通过。未执行微信开发者工具/真机验收。
- **范围说明**：仅修改本页面 JS/WXML 与本状态文件；未触碰后端、搜索、海报或全村进度相关文件。
- **提交**：中文提交，不 push。

### 任务24：部落组关联部落列表失败态与重试（完成，2026-12-24）

- **选择理由**：`pages/group/clans` 首次读取失败时只结束 loading，页面会误显示“暂无部落”，无法区分真实空列表与请求失败，也没有可用重试入口。该改动是独立前端交互闭环，不涉及 `server/`、`share-poster`、`village`、`group/search` 或 `group/requests`。
- **改动**：增加显式 `error` 状态；首次业务失败或网络失败时显示错误文案和“重新加载”按钮；重试强制绕过缓存。请求成功清除错误；已有成功数据后后台刷新失败仍保留旧列表。
- **验证**：`node --check pages/group/clans/clans.js` 与 `git diff --check` 通过；模拟 `Page`/`callApi` 检查首次网络错误进入错误态、成功重试恢复正常，真实空列表仍显示空态。未执行微信开发者工具/真机验收。
- **范围**：仅改 `pages/group/clans/clans.js`、`pages/group/clans/clans.wxml` 与本状态文件；不纳入并行后端工作区改动。
- **提交**：中文提交，不 push。

### 任务25：标签列表刷新错误态与过期响应保护（完成，2026-12-24）

- **选择理由**：`pages/labels` 已有首次加载错误态，但已成功加载后两个标签请求任一失败都会静默忽略；连续下拉刷新时较早的请求也可能后完成并覆盖新结果。属于独立前端列表状态优化，避开 `server/`、海报、全村进度及已完成的部落组搜索/关联部落区域。
- **改动**：新增刷新失败提示并保留已有列表；每次加载用递增 requestId，仅允许最新请求更新数据或错误态；下拉刷新在当前请求结束后关闭刷新动画；请求成功清除刷新错误。
- **验证**：`node --check pages/labels/index/index.js`、`git diff --check` 通过；使用 Node 模拟 `Page` 与标签请求，检查成功加载两类标签并完成状态清理（passed）。未执行微信开发者工具/真机验收。
- **范围**：仅修改 `pages/labels/index/index.js`、`pages/labels/index/index.wxml`、`pages/labels/index/index.wxss` 与本状态文件；未修改后端，不连接 SSH。
- **提交**：中文提交，不 push。

### 任务23：续跑 B——Clash API 缓存并发击穿去重（完成，2026-12-24）

- **选择理由**：与任务22的前端申请列表错误态独立，选择后端查询与缓存优化；同一缓存键在过期或 `forceRefresh` 时此前会并发触发多次 Clash API 请求。
- **改动**：`server/src/handlers/cocApiService.js` 增加按缓存键的进程内 in-flight Promise 去重；首个请求负责写入缓存，同键并发请求复用同一上游结果并正确返回缓存元数据；请求失败时始终清理门闩，避免后续请求永久等待。
- **回归测试**：`server/test/smoke.test.js` 的隔离 Clash mock 增加延迟与请求计数，使用三个并发 `getLocations(forceRefresh)` 断言三次业务请求只产生一次上游请求，且全部响应成功。
- **验证**：`/opt/node22/bin/node --check server/src/handlers/cocApiService.js`、`/opt/node22/bin/node --check server/test/smoke.test.js` 通过；`PATH=/opt/node22/bin:$PATH npm --prefix server test` 通过 **2/2**；`git diff --check` 通过。
- **范围说明**：仅修改 `server/src/handlers/cocApiService.js`、`server/test/smoke.test.js` 与本状态文件；未修改 `pages/`，未部署、未连接 SSH、未触碰生产服务或数据库迁移文件。
- **提交**：待提交，提交前已确认工作树仅含本任务后端文件，不纳入另一路并行改动。

### 任务26：图标本地缓存并发下载去重（完成，2026-12-24）

- **选择理由**：独立优化前端非 `pages/` 的资源缓存层，避开 `server/`、`share-poster`、village 与 group-search。主世界图标预加载和页面按需解析可能同时请求同一个远程图标；原实现只在下载完成后缓存，落盘前并发会重复下载并重复占用临时/本地文件。
- **改动**：`utils/iconCacheService.js` 增加按 manifest 版本、刷新模式与远程 URL 组合的 in-flight Promise 表。同键并发请求共用下载/保存结果；完成或异常后均清理门闩；普通缓存命中逻辑与 `forceRefresh` 独立语义保持不变。
- **验证**：`node --check utils/iconCacheService.js`、`git diff --check` 通过；用模拟微信存储与文件系统验证并发同图标仅调用一次下载、之后缓存命中不再下载、强制刷新仍会单独下载，回归检查通过。
- **范围**：仅修改 `utils/iconCacheService.js` 与本状态文件；未修改 `pages/`、`server/`，未连接 SSH 或触碰生产服务。
- **提交**：中文提交，不 push。

---

### 第六批：全站冰霜蓝毛玻璃视觉统一与定制美术资产美化（完成，2026-12-25）

1. **全站冰霜蓝毛玻璃视觉统一** — `2f0335f`、`b8ae944`、`ec1c9aa`
   - 根治 `utils/themeManager.js` 默认主题遗留紫色（`#6D5DFB`/`#7C3AED`）与主色冲突，全面统一为冰霜蓝 `#3B82F6` / `#2563EB` + `#F5F9FF` 清透底色，替换 28 个 WXSS 文件中 165 处遗留紫蓝样式（保留矿石紫矿与联赛徽标语义色）；在 `app.wxss` 补齐全局统一卡片/按钮/分段胶囊/步进器覆盖规则与纯 UTF-8 页面背景配置。
2. **定制美术背景与统一空态插画资产** — `4a60534`、原生 PNG/JPG 打包修复
   - 外部生图网关探测返回 `403 Invalid API key`（已如实汇报且零密钥写入仓库）；综合采用内置 AI 生图与 2× 超采样合成管线生成 8 张高清晰度定制美术资产，并在微信开发者工具实测构建时捕获「本地 `.webp` 会被 `wxapkg` 打包器静默跳过」的隐患，随即转换为全端原生优化 `.jpg`/`.png`：
     - 主包（3 张，仅 **34.5 KB**）：`images/art/hero-tools-banner.jpg`、`images/art/hero-me-banner.jpg`、`images/art/empty-village-art.png`。
     - 工具分包（5 张，仅 **74.7 KB**，零主包增量）：`pages/toolbox/assets/banner-ore.jpg`、`banner-zap.jpg`、`banner-cwl.jpg`、`banner-village.jpg`（AI 建筑蓝图要塞）、`banner-todo-overlay.png`（透明战争纹章叠加层）。
3. **页面视觉融合、轻触感反馈与微动效打磨** — `4724c6c`
   - 将 7 张定制 Hero 背景融入工具页、「我的」资料卡及 5 大工具页顶部主卡（均配 `position: relative; overflow: hidden`、防干扰 `z-index` 分层与柔光文字对比度遮罩），并强化黄金令牌页光环层次。
   - 将首领首页、阵型库、全村进度、配兵库、战争待办 5 处空态统一升级为浮动底座主城插画（`/images/art/empty-village-art.png` + `agy-gentle-float` 轻呼吸浮起动效）。
   - 新增安全降级触感工具 `utils/haptics.js`（轻点 `light` / 成功操作 `medium`），接入 7 大工具页及排位日志；在 `app.wxss` 补充底部弹窗滑入（`agy-sheet-up` / `agy-modal-fade`）与全站卡片/胶囊/步进器按压回弹过渡。
4. **多轮审查与实测构建验证**
   - 视觉/资产/图层/安全专项审计：13 处新美术路径 100% 存在且为合法原生 PNG/JPG、7 个 Hero 容器 `position/overflow/z-index` 全检通过、安全检索 0 密钥泄露、`haptics.js` 无 `wx` 环境安全回退通过。
   - 全量自动化校验：JS 语法 `101/101` 通过（0 失败），Emoji `0` 命中（98 文件），45 页 `0` 死按钮/断链，6 项对抗边界测试 + 8 项端到端 & 线上 API 烟雾测试全绿。
   - 微信开发者工具实测构建预览（`cli.bat preview --port 60923`）：`√ preview` 零报错；总包体 **`1.4 MB`**（`1,456,710 B`），主包 **`902.9 KB`**（`+34.4 KB`，确认 3 张主包原生图全量打入），`/pages/league/` **`244.4 KB`**，`/pages/toolbox/` **`275.2 KB`**（`+74.6 KB`，确认 5 张工具分包原生图全量打入）。
5. **深度全仓代码与视觉细节二次复检修复**
   - 修复首领首页（`pages/index/index.wxss`）与玩家详情页（`pages/player/detail/detail.wxss`）在浅色底下的空态/错误态/加载文案白字看不清的对比度 Bug，统一收敛为居中毛玻璃卡片与高对比深色文字。
   - 修复部落搜索页（`pages/search/index`）两个肉眼缺陷：`images/icons/filter.png` 原为纯白图标置于近白按钮导致筛选按钮空白（已重绘为冰霜蓝 `#3B82F6` 并配蓝调毛玻璃按钮），以及 `.search-bar` 内嵌套 `.search-input` 触发全局边框规则导致的双层矩形框冲突（已改胶囊搜索框）。
   - 修复全村进度页（`pages/toolbox/village-progress/index.js`）`setData` 传入 `unmaxedItems: undefined` 的运行期告警，改为解构剔除。
   - 清零全仓最后 6 处遗留紫靛色（`#667eea`/`#764ba2`/`#8B5CF6`/`#7B68EE`/`rgba(124,92,255,0.08)`）；零增量复用主包图美化首页与玩家详情主卡、升级绑定管理空态插画、为工具页 2×2 精装卡补齐顶部玻璃高光并把搜索/排行/阵型/绑定管理顶栏升级为半透明毛玻璃吸顶栏。
6. **响应速度、GPU 帧率与感知体验深度优化**
   - **分包预下载（`app.json` `preloadRule`）**：进入工具页全网络静默预载 `toolbox` 分包（275 KB），进入首页在 Wi-Fi 下自动预载 `toolbox`，点击 7 大工具实现近零下载等待。
   - **冷启动 SWR 瞬时预渲染与 `setData` 消重**：
     - 首页（`pages/index/index.js`）冷启动 `onLoad` 优先同步绘制本地缓存玩家资料（即使缓存过期也先秒出界面再后台刷新），将 3 个纯内部状态字段移出 `this.data`，无报名活动时 `loadLeagueSignupEntry` 由每次 2 次 `setData` 降至 **0 次**。
     - 工具页（`pages/tools/index/index.js`）合并 `defaultPlayer` 与 `featuredTools` 为单次 `setData` 并加状态签名去重，重复切回工具 Tab 由 **3 次 `setData` → 0 次**。
     - 多号待办页（`pages/toolbox/todo/index.js`）新增 10 分钟 SWR 本地快照，重开即秒显战况；装备矿石计算器（`pages/toolbox/ore-calc`）补齐下拉刷新强制同步线上装备等级。
   - **部落详情下拉刷新不闪屏**：修复 `pages/clan/detail/detail.js` 刷新前提前 `stopPullDownRefresh()` 且把页面置白的问题，改为保留已渲染内容并等待请求完成后收起刷新态。
   - **滚动 GPU 帧率与加载体验**：移除首页与全局普通白底卡片的 16 处嵌套重度 `backdrop-filter: blur(22px–36px)`（保留吸顶栏/底栏/弹窗轻度毛玻璃），大幅降低中端机滚动合成开销；为多号待办、CWL 发奖与矿石计算器换上闪烁骨架屏，并为底部 3-Tab 切换补齐轻触感反馈。
7. **本地媒体瘦身（`210.3 KB → 143.4 KB`）与名片/战报海报重塑**
   - 清理 4 张闲置 Tab 图标并无损调色板压缩默认徽章/UI 小图标与 `banner-village.jpg`，本地媒体总计压至 **`143.37 KB`**（通过微信 200 KB 代码质量红线）；同步将 3 枚选中态底部 Tab 图标由旧紫色 `#6c5cfa` 重绘为冰霜蓝 `#3B82F6`（`d7dcc4d`）。
   - 全面重构 `pages/toolbox/share-poster`：逻辑画布扩至 **`750×1200`**（2×–3× 导出最高 `2250×3600` 高清长图），页面预览区放大至 `702×1123 rpx` 撑满屏宽并支持点击全屏看图、3 套背景风格切换与多账号/部落快捷切换。
   - 重塑三套电竞杂志风 Canvas 排版：顶部 0..240px 原始插画 100% 透亮无遮挡，平滑过渡到深色玻璃数据舞台；接入官方 3D 大本营、段位徽章、6 英雄头像 2×3 阵列与满级金标（首领名片）、混合发光柱 + 渐变面积折线图与峰值高亮（排位战报）、双边矢量盾牌 + 赛事状态缎带 + 星数拔河条 + MVP 金标五角星榜（部落战报）。
8. **全站逐页视觉精修（零额外图片增量，保持本地媒体 `143.37 KB`）**
   - **核心详情与战况页**：夜世界（`pages/builder`）全面重构为冰霜蓝毛玻璃主卡并接入浮动空态插画；主世界（`pages/homeworld`）与排位战绩（`pages/leaguerecord`）顶部主卡融合柔光背景、消除旧暗紫卡片与冗余滚动模糊、补齐左饰条历史战绩卡；部落战（`pages/currentwar`）升级半透明吸顶 Tab 栏与徽章悬浮阴影。
   - **高频工具与功能页**：排行榜（`pages/ranking`）新增 Top 1/2/3 金银铜柔光领奖台卡片；玩家对比（`pages/compare`）打造蓝金对决头部与发光 VS 圆章、翡翠绿胜出高亮；游戏成就（`pages/achievement`）修复经验徽标偏移与零间距 Tab 栏并升级圆角胶囊切换与冰霜进度条；部落搜索/标签查询/CWL 报表/黄金令牌/阵型库/绑定管理/新增绑定/我的/配兵收藏库全面升级为冰霜毛玻璃卡片、蓝色左饰条标题、胶囊按钮与统一空态插画。
9. **全站卡片专属定制背景图全覆盖（总媒体 `178.33 KB < 200 KB`）**
   - 新增 **6 张** 2× 超采样定制卡片背景（透明白底柔和光晕零灰边、渐进式优化 JPG，共仅 **`34.96 KB`**）：
     - `images/art/card-goldpass.jpg`（6.06 KB，皇家流金宝库 + 联赛金徽星芒）
     - `images/art/card-compare-vs.jpg`（5.22 KB，冰蓝 vs 鎏金对决竞技场 + 双王剪影）
     - `images/art/card-clan-hero.jpg`（6.22 KB，冰霜要塞玻璃纹章 + 部落战徽标）
     - `images/art/card-war-arena.jpg`（4.59 KB，冰火战术竞技场 + 双剑同心光环）
     - `images/art/card-achievement.jpg`（6.63 KB，星辉深蓝奖杯殿堂 + 金星光辉）
     - `images/art/card-builder-night.jpg`（6.23 KB，极光冰青夜世界玻璃 + 官方 BH10 3D 图标）
   - 将这 6 张新背景与已有背景全面接入全站 **13 个页面 / 25+ 张卡片**（均严格配置 `position: relative; overflow: hidden`、底层 `.hero-art-bg` 与前景 `z-index: 1` 分层及对比度透明度微调）：黄金令牌主卡与倒计时卡、玩家对比输入卡与 VS 对决头卡、部落详情深蓝主卡与战况入口卡、当前部落战顶部部落卡与对战总览卡、玩家成就头卡、夜世界主卡、排位日志传奇日卡/赛季汇总卡/奖杯趋势卡、CWL 报表预览卡、首领首页与玩家详情 4 大入口卡（主世界/夜世界/部落战联赛/排位日志）、工具页 2×2 精装卡、CWL 发奖汇总卡、「我的」默认账号卡、阵型库顶栏横幅。
   - 复检结果：本地媒体总计 **`178.33 KB`**（49 个文件，距微信 `200 KB` 代码质量上限保留 `21.67 KB` 余量）；全套 6 组 QA 与端到端测试全绿；微信开发者工具实测预览编译（`--port 36463`）`√ preview` 零报错，主包 `894.0 KB`、工具分包 `288.1 KB`、总包 `1.4 MB`。
10. **主世界隐藏超级兵 & 部落详情页全面重构（对齐冰霜蓝清透毛玻璃体系）**
    - **隐藏超级兵展示**（`pages/homeworld/index/index.{js,wxml}`）：移除「超级兵」分组卡片、顶部「超级兵」筛选标签、对应预加载任务及「超」角标，同时保留 `HOME_SUPER_TROOP_NAMES` 在 `specialTroopSet` 中以确保超级兵不会误混入常规「兵种」列表。
    - **部落详情页彻底重塑**（`pages/clan/detail/detail.{wxml,wxss,js}`）：
      - 清理 1,083 行新旧冲突 CSS 为 640 行干净冰霜毛玻璃样式，修复顶部名片卡深色背景与深色文字对比度冲突，切换为清透浅色背景图 `/images/art/card-clan-hero.jpg`；
      - 重构顶部名片信息层级（徽章底座 + 名称与冰霜蓝等级徽章 + 标签/联赛胶囊 + 部落宣言左蓝饰条引用框 + 3 列核心数据栏 + 底部入群门槛条）；
      - 将原本厚重暗红/暗棕的大块对战入口替换成柔和浅粉/浅金冰霜横向动态横幅，并把「部落战表现」独立为 4 色轻质感指标卡（胜/平/负/连胜）；
      - 统一「成员活跃度 / 成员列表 / 战争日志 / 都城突袭」4 大折叠分区卡片（统一 6rpx 蓝渐变左饰条标题、圆形折叠箭头、规范内边距、战争日志左彩条战果卡、香槟金柔光都城突袭周卡），并补齐闪烁骨架屏加载态与带重试按钮的统一空/错态。
11. **「国服 + 国际服」双服全链路兼容开发（方案 1 本地持久化 + 方案 A 升级版）**
    - **统一数据底座**：
      - 新增 `utils/villageJsonAdapter.js`（容错解析剪贴板 JSON，利用 `army-id-map.latest.js` 与内置夜世界 `buildings2/heroes2/units2` 及主世界建筑 ID 字典，1:1 转化为与国际服 Clash API 完全同构的标准 `player` 对象，并实时计算正在升级项目与剩余倒计时）。
      - 新增 `utils/cnAccountStore.js`（多国服号本地持久化、自定义昵称、同标签覆盖更新、精准全村完成度回写、当前默认号偏好记录，预留云同步边界）。
      - 升级 `utils/cache/domains/binding.js` 与 `utils/cache/domains/coc.js`：统一合并国际服云端账号与国服本地账号、提供双服无缝 `setActiveDefaultPlayer` 切换，`cocDomain.getPlayerFull` 对国服号 0ms 本地直出。
    - **新增 2 张定制卡片背景（总媒体 `190.24 KB < 200 KB`）**：
      - `images/art/card-cn-hero.jpg`（5.37 KB，琉璃冰蓝 × 晨金宫阙光环）与 `images/art/card-json-import.jpg`（6.54 KB，冰霜科技蓝图矩阵），严守微信 200 KB 本地媒体质量红线。
    - **全站双服体验打通**：
      - 添加账号（`pages/binding/add`）：国际服 API / 国服 JSON 导入双服切换，支持剪贴板一键粘贴解析、自动识别重复标签更新与自定义昵称。
      - 绑定管理与个人页（`pages/binding/manage`、`pages/me/index`）：双服统一展示、清晰 `国际服`/`国服` 徽标、国服支持一键更新 JSON / 改名 / 设默认 / 删除。
      - 首领首页 / 主世界 / 夜世界（`pages/index`、`pages/homeworld`、`pages/builder`）：国服账号自动展示专属总览卡（全村进度%、英雄总级、已解锁装备、正在升级数 + 即将完工快报条 + 一键更新 JSON），4 大入口自动切换为主世界 / 夜世界 / 全村进度 / 装备矿石；双服账号随时一键互切。
      - 工具生态全面联动（`pages/tools`、`village-progress`、`ore-calc`、`zap-calc`、`share-poster`、`todo`、`compare`）：国服模式下常用工具置顶且国际服专属实时工具轻标 `国际服` 角标；全村进度自动按国服号隔离快照并回写完成度；矿石/闪震自动同步 JSON 装备与法术等级；名片海报自动渲染国服专属荣耀名片（0 越界）；多号待办新增国服升级完工提醒；玩家对比支持跨服/国服双号 PK。


---

### 第七批（v1.2）：全村进度 2.0、双服体检单海报、原生意见反馈与传奇杯热门流派榜（完成，2026-12-25）

1. **传奇杯实时「热门流派榜」后端链路** — `cd7d9ec`
   - 新增 SQLite 迁移 `server/migrations/005_meta_armies.sql`（`meta_army_snapshots` 快照表）。
   - 新增流派聚类引擎 `server/src/metaArmyClassifier.js`（解析 `armyShareCode`，覆盖 11 大主流高本体系与 19 本小队、去重聚合出场率 / 三星率 / 均毁 / Top 3 代表配兵，并内置首次采样前参考基准）。
   - 新增只读服务 `server/src/handlers/metaArmyService.js`（`getHotArmies` 匿名只读 + 30 分钟缓存，`syncHotArmies` 严格限内部定时触发、外部请求返回 401/403），接入 `server/scripts/scheduled-maintenance.js meta-armies`（2 并发 + 250ms 限速，适配 1.6GB 内存）。
   - 新增 `server/test/meta-armies.test.js` 单测与接口鉴权测试。
2. **全村进度 2.0** — `547b2ec`
   - 抽取共享引擎 `pages/toolbox/data/progressEngine.js` 与夜世界元数据 `pages/toolbox/data/builderMeta.js`（BH1–BH10 满级表 + 第六工人 B.O.B 4 项条件自动判定，兼容高本合并改装防御）。
   - `pages/toolbox/village-progress` 新增：**金票折扣（0/10/15/20%）+ 村落助手真实加速配置条**（本地持久化）、**魔法书/锤最优推荐 Top 5**（建筑·陷阱 / 英雄 / 实验室·战宠三栏）、**夜世界进度 & 第六工人追踪卡**、以及顶部「体检海报」直达按钮。
3. **双服通用「村庄进度体检单」长图海报 & 原生意见反馈** — `1dba7b0`
   - `pages/toolbox/share-poster` 顶部升级为 4 模板（首领名片 / 进度体检 / 排位战报 / 部落战报），新增 Canvas 2D `750×1200`（导出 `1500×2400`）双服通用「村庄进度体检单」（总进度评级、6 大分类条、4 宫格摘要与拍书最优推荐，自动沿用金票/助手口径）。
   - `pages/me/index` 设置卡片新增微信原生 `<button open-type="feedback">` 意见反馈与建议入口。
4. **传奇杯「热门流派榜」分包页 & 工具页特色横卡入口** — `1f88ead`
   - 新建分包页 `pages/toolbox/meta-armies/*`（零主包增量）：支持按出场率/三星率排序、展开查看 Top 3 实战代表配兵（英雄/装备/宠物/兵种/法术/援兵全解码图标）、一键复制导入链接与一键收藏到配兵收藏库（接入 `toolboxSync`），服务端未同步前自动回退内置参考基准。
   - `pages/tools/index` 按方案 A 在「更多工具」顶部新增整行特色横卡入口，保持下方 4×2 对称网格。
5. **生产后端增量同步核对发现**
   - 实测线上 `https://api.frost77r.cn`：`GET /health` 200、`toolboxService/health` 200，但 `cocApiService/getArmyIdMap` 返回 `读取单位字典失败`（生产缺少 `/opt/coc-api/data/army-id-map.json`），且 `icon-manifest.json` 需同步本地已修的 `builder-s-hut-*` 路径。待按同步清单上线 `data/army-id-map.json`、`data/icon-manifest.json` 与 `metaArmyService`。
6. **验收结果**
   - JS 语法 `108/108` 通过（0 失败），Emoji `0` 命中（102 文件），46 页 `0` 缺失/死按钮/断链，视觉/资产/图层/安全审计 `0` 问题；本地媒体总计 **`178.67 KB < 200 KB`**；`npm --prefix server run check` 与 `meta-armies.test.js` 通过。
