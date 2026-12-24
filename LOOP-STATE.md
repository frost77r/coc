# Loop Engineering 状态

- 当前阶段：P0–P3 全面优化已完成（分支 `migration/self-hosted`）
- 最近更新：2026-12-24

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

## 校验结果

- 全仓 JS 语法检查（`app.js`、`pages/`、`utils/`、`components/`、`custom-tab-bar/`、`server/src/` 共 88 个文件）：`88/88` 通过（`fail=0`）。
- 38 页静态核对（事件处理器、导航路由、TabBar 跳转、下拉刷新、占位文案）：死按钮 `0`、断链 `0`、Tab 误跳 `0`、占位文案 `0`。
- 全仓 UI Emoji/符号复扫：`0` 文件、`0` 行、`0` 字符。
- 生产服务只读校验：`GET https://api.frost77r.cn/health` 返回 `200`；匿名 `POST /api/accountService` (`listPlayers`) 返回 `401`；224 个生产图标 URL 全部 `GET 200`。
- 后端源码 `server/src/` 本轮未改动，未重启或触碰服务器其他服务。

## 剩余待用户决策 / 真机验证事项

1. **微信开发者工具与真机验证**：请在开发者工具中核验分包后的主包/分包实际压缩体积、真机首屏瀑布与 `setData` 耗时，以及暗亮主题下新 PNG 图标和 CSS 徽标的视觉效果。
2. **后端本地测试说明**：`server/test/*.test.js` 硬编码 `/opt/node22/bin/node` 且本地 Windows 未安装 `server/node_modules`（`better-sqlite3` 原生扩展），本轮未改动 `server/` 代码；若后续修改后端，建议将测试脚本的 Node 路径改为 `process.execPath` 兼容跨平台执行。
3. **待决策清理项**（仅记录未删除）：未注册的遗留目录 `pages/signup/`（17.3 KB）及仓库根目录历史批处理脚本（已在 `project.config.json` 中排除打包，是否从 git 仓库删除待确认）。
4. **待决策产品新增功能**（按约定仅记录不擅自开发）：赛季结束提醒/订阅消息、战绩趋势图表、个性化配兵推荐等涉及新数据源或类目/推送能力的功能。

## 全局完成状态

`ALL_DONE`（P0–P3 已全部完成并提交推送，剩余项为真机验收与产品决策项）。
