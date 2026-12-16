# 自托管后端迁移说明

## 数据库选型

使用 SQLite + `better-sqlite3@11.10.0`（Node 18.20.8 环境通过原生模块安装验证），不使用 PostgreSQL、不尝试连接 PG。服务为单机单 PM2 fork 进程、数据规模小，无独立数据库凭据；备份可直接复制数据库文件。数据库路径为 `/opt/coc-api/data/coc.db`，`SQLITE_PATH` 可覆盖；启用 WAL、`synchronous=NORMAL` 和外键检查。数据目录权限 700，数据库及 WAL/SHM 文件权限 600；`.gitignore` 排除 `*.db*`。迁移文件在 `server/migrations/NNN_*.sql`，服务启动时按迁移名幂等执行。

`DATABASE_URL`/PostgreSQL 未用于本实现。WAL 模式备份建议在应用停止后复制 `coc.db`，或使用 SQLite backup API；不要只在活动写入时直接复制主文件而忽略 WAL。

## 表清单

对应用户要求的 18 个集合，复杂嵌套结构存 JSON 文本列；业务 ID、查询列、唯一约束和索引在 SQL 迁移中定义。

1. `coc_users`
2. `coc_user_settings`
3. `coc_player_bindings`
4. `coc_clan_bindings`
5. `clan_groups`
6. `clan_group_members`
7. `clan_group_clans`
8. `clan_group_invites`
9. `clan_group_join_requests`
10. `cwl_events`
11. `cwl_signups`
12. `cwl_note_templates`
13. `coc_api_cache`
14. `cwl_report_cache`
15. `player_rank_battle_cache`
16. `playerInfo`（原云函数集合名；表名 `player_info`）
17. `rankLogs`（原云函数集合名；表名 `rank_logs`）
18. `signups`（`leagueBattleService` 读取的独立集合）

另有内部 `schema_migrations` 表用于跟踪 SQL 版本，不计入上述 18 张业务表。

## 已迁移 service action

### `userService`（4）

- `getProfile`：首次访问创建空资料。
- `updateProfile`：复刻昵称（最多 20 字）和头像 URL 校验。
- `getLoginState`：返回登录状态及打码 openid。
- `health`。

### `accountService`（8）

- `bindPlayer`、`listPlayers`、`setDefaultPlayer`、`removePlayer`、`syncPlayer`、`getPlayerFull`、`getPlayerBindingStatus`、`health`。
- 玩家 API 仍经现有 Clash client/代理；详情缓存使用 `coc_api_cache`，10 分钟，支持强制刷新及缓存回退。

### `clanService`（7）

- `bindClan`、`followClan`、`listClans`、`setDefaultClan`、`removeClan`、`syncClan`、`health`。
- 管理绑定需要 SQLite 玩家绑定中存在已验证的 leader/coLeader。

### `signupService`（4）

- `submitSignup`、`getMySignups`、`deleteSignup`、`health`。
- 报名入口读取 `cwl_events` 和 `clan_group_members`；玩家资料和可选 Token 验证沿用 Clash API。

### `groupService`（22）

- 全部 21 个业务 action 与 `health` 已实现：部落组创建/详情/搜索/编辑、成员角色和退出、部落关联、邀请、加入申请及审核。
- 数据写入 `clan_groups`、`clan_group_members`、`clan_group_clans`、`clan_group_invites`、`clan_group_join_requests`；成员与附加字段保存在 JSON 列，移除操作保留软删除状态。

### `leagueService`（27）

- 注册 action 现为原 26 个（含 `health`）及前端调用补充 `getMySignupStatus`；后者返回 `{ ok, signedUp, signup }`，报名数据按当前用户与 eventId 检索。
- 原 6 个匿名业务 action 继续匿名：`listOpenEvents`、`getEvent`、`getOpenMonthlyLeague`、`verifyJoinAccess`、`fetchClanForLeague`、`getSignupEntryForPlayer`；其他 action 需要登录。
- 赛事、报名和备注分别落在 `cwl_events`、`cwl_signups`、`cwl_note_templates`，组联赛管理以 active group membership 授权。

累计 **72 个已迁移 action**（user/account/clan/signup/group/league），不含 `cocApiService` 的 34 个原有查询；12 个服务 `health` 均可用。

## 登录与开发开关

- 微信登录仍调用 `jscode2session`。`WX_APPID` 或 `WX_APPSECRET` 缺失时返回 503；成功后按 `_openid` upsert `coc_users`。
- `session_key` 不写入数据库、不下发客户端。
- `/api/auth/dev-login` 仅在 `ALLOW_DEV_LOGIN=1` 时可用，且只允许以 `dev-` 开头的测试身份；开发签发的 token 带 `dev` 标记，开关关闭后立即被拒绝。
- `.env.example` 注明生产必须关/移除此开关；线上 `.env` 已确认不含 `ALLOW_DEV_LOGIN`。

## 实测结果（2026-12-16）

- Node `v18.20.8`，`better-sqlite3@11.10.0` 安装及 SQLite 初始化成功；本次 group/league handler 语法检查及临时 SQLite 创建组、列表、详情、邀请、邀请查询、open monthly event 与 signup status smoke test 通过。
- 后续完成部署回归：12/12 health 为 ok；groupService 创建组、详情、邀请及联赛 setup/openMonthlyLeague action 成功；leagueService 六个匿名 action 均无需令牌可达，受保护的 `getMySignupStatus` 无令牌返回 HTTP 401。匿名 `getOpenMonthlyLeague` 对空 groupId 返回预期 `missingGroupId`；本组自测传 groupId 的匿名请求返回非成员错误，符合内部成员限制。
- 真实 `cocApiService/getLocations` 再次返回 Europe 数据。WebP 图标 manifest v6 为 224 项，223 WebP + 1 PNG 默认徽章；分类抽查 12 个路径均 HTTP 200，WebP 返回 `image/webp`，badge 返回 `image/png`。目录从 12,117,215 bytes PNG（约 11.55 MiB）瘦身至 WebP/PNG 合计 2,024,718 bytes（约 1.93 MiB）。
- 临时 `ALLOW_DEV_LOGIN` 已从服务器 `.env` 移除并以 `ALLOW_DEV_LOGIN=0` 重启；旧开发 token 返回 401，开发登录接口返回 404。测试创建的 SQLite 组/赛事/用户记录已清理。服务只监听 `127.0.0.1:3100`。
- `npm run check` 通过；在临时库验证创建用户、更新资料、玩家/部落空列表、有效成员报名查询。
- 部署至 `/opt/coc-api`，保留服务器原 `.env`、`public/icons`、`data`；PM2 `coc-api` 重启后在线，监听 `127.0.0.1:3100`。
- `GET /health` 成功；12 个函数的 `health` action 全部成功。
- 真实 `cocApiService/getLocations` 返回 `ok:true` 和 Europe location 数据。
- 临时开启开发登录后成功签发测试 token；携 token 调用 `userService/getProfile` 与 `accountService/listPlayers` 成功；无 token 的用户请求返回 HTTP 401。
- 移除服务器 `.env` 的临时开发登录标志并重启，同时以 `ALLOW_DEV_LOGIN=0` 清除 PM2 继承值：旧开发 token 请求返回 HTTP 401，dev-login 返回 HTTP 404 `开发登录未启用`。
- SQLite 业务表计数 18；目录 700、DB/WAL/SHM 600。服务仍只监听 loopback，没有开放公网端口。

## 遗留与限制

- `adminService`、`cwlReportService`、`leagueBattleService`、`rankService`、`cacheWarmService` 业务 action 尚未迁移；12 个函数 `health` 已可用。
- schema 已为其常见集合准备表，但没有云端旧数据导入工具；全新 SQLite 库不会自动导入 CloudBase 数据。上线切流前应确认是否需要受控导出/导入及字段兼容测试。
- `cwl_report_cache`、`player_rank_battle_cache` 当前只建表，尚未接入各服务读写。`coc_api_cache` 已供通用 API 缓存及玩家详情缓存使用。
- 微信 AppID/AppSecret 未通过线上真实 wx.login 交换验证；服务器缺失 AppSecret 时 503 的逻辑保持有效。真实 Clash 查询通过现有代理验证成功。
- 多实例部署尚未设计；当前约束为 PM2 单实例。未来扩容需重新审视 SQLite 写竞争、WAL 和备份策略。
- `getPlayerFull` 的失败缓存回退与 CloudBase 行为一致；目前返回旧缓存时没有新的更新时间。
