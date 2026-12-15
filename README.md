# COC万能助手

非官方部落冲突 (Clash of Clans) 玩家工具箱微信小程序。

## 架构

```
小程序前端 → CloudBase 云函数 → 轻量服务器代理 → Clash of Clans API
```

- **小程序前端**：通过 `wx.cloud.callFunction` 调用云函数，不直接访问 Clash API
- **CloudBase 云函数**：业务逻辑层，通过 `COC_PROXY_BASE_URL` 环境变量连接代理服务器
- **轻量服务器代理**：持有 Clash API Key，转发请求到 Clash API，返回结果
- **Clash API Key**：仅存放在轻量服务器 `/opt/coc-proxy/.env`，不放在 CloudBase

> 图标素材署名：ClashKing Assets（主要来源）；Blizzard Axe 图标来自 Goblins Farm COC Wiki。

## 底部 Tab 结构

| Tab | 页面路径 | 功能说明 |
|-----|----------|----------|
| 村庄 | `pages/index/index` | 展示默认玩家完整 Clash API 资料（村庄页） |
| 部落 | `pages/village/index/index` | 展示默认部落完整 Clash API 资料、成员列表、都城数据 |
| 对战 | `pages/clan/index/index` | 部落战 + 部落联赛数据展示 |
| 更多 | `pages/league/index/index` | 功能入口页（绑定管理、数据工具、管理后台等） |
| 我的 | `pages/me/index/index` | 微信登录、用户资料、绑定管理、设置 |

## 功能模块

- **村庄页**：COC 风格深色渐变玩家资料面板，展示默认玩家完整资料。顶部面板包含玩家头像、名称、标签、角色、联赛段位图标、部落徽章、战星、捐赠等核心数据。下方白色卡片展示主村数据、建筑大师基地、部落信息、联赛赛季、英雄、装备、兵种、法术、成就、标签、玩家房屋等。支持切换账号（wx.showActionSheet）和新增账号。全量移除 `<page-meta>`，基于原生视图节点实现深色/浅色动态主题。
- **部落页**：展示默认部落完整资料，顶部部落卡含徽章、名称、标签、等级、成员数、积分、联赛段位。下方卡片展示基础数据、战争数据（含联赛段位中文翻译）、都城数据、标签、成员列表（支持排序和搜索，成员头像优先使用联赛段位图标）。支持切换部落和新增部落。
- **对战页**：两个 tab——部落战和部落联赛。部落战模块展示对阵、战斗统计（已用攻击、漏打、总星数、平均摧毁率）、成员攻击详情、战争日志。部落联赛模块展示联赛状态、参赛部落、轮次详情（含漏打统计）。支持切换部落和刷新。已移除联赛报名卡片和首领后台入口以保持极简风格。
- **排行榜页**：支持拉取全球或各个国家的前 200 名顶尖排行。包含部落排行、玩家排行、大师基地部落、大师基地玩家以及都城排行 5 个子榜单。大师基地完美内置动态颜色图标识别，排行列表支持直接点击下钻查看详情、长按复制标签等便捷交互。
- **更多页**：功能入口分组——绑定管理（绑定村庄、绑定/关注部落）、数据工具（排行榜、标签查询、金票赛季、部落搜索，部分即将上线）、其他（管理后台、API 调试）。
- **我的页**：微信头像昵称选择、用户资料保存、绑定统计、默认账号、设置（清除缓存、重新同步、管理后台）、关于。
- **村庄绑定**：绑定玩家账号，支持 Token 验证身份，完成后设置 needReloadVillage 和 needReloadWar 标志并跳转到村庄页
- **部落绑定**：关注或管理部落（管理需要已验证的首领/副首领身份），完成后设置 needReloadClan 和 needReloadWar 标志并跳转到部落页
- **部落联赛报名**：首领先创建赛事，成员在已开放赛事中报名，首领审核并分配 15/30 人阵容
- **阵容整理**（开发中）：编排出战阵容
- **战绩统计**（开发中）：查看对战记录
- **设置/管理后台**：口令保护的管理功能

## 技术栈

- 微信小程序原生开发
- 微信云开发 CloudBase
- 云函数 Node.js 20.19（使用内置 `http`/`https` 模块，无第三方网络依赖）
- 轻量服务器代理（Node.js + Express）

## 项目结构

```
coc/
├── app.js                    # 小程序入口（CLOUD_ENV 常量）
├── app.json                  # 小程序配置（TabBar + 页面路由）
├── app.wxss                  # 全局样式（明亮专业风格）
├── project.config.json       # 项目配置
├── sitemap.json              # 站点地图
├── images/tab/               # TabBar 图标（自绘几何图形，非官方素材）
├── utils/
│   ├── cocFormat.js          # Clash of Clans 通用格式化工具
│   ├── cocI18n.js            # 中文翻译工具（枚举、字段名、成就、联赛等）
│   ├── storageKeys.js        # 统一管理本地缓存 key
│   ├── navigation.js         # 底部 Tab 导航工具
│   └── cache.js              # 统一本地缓存工具（30分钟 TTL）
├── pages/
│   ├── index/                # 村庄页（完整玩家资料展示，Tab: 村庄）
│   ├── village/index/        # 部落页（完整部落资料展示，Tab: 部落）
│   ├── village/bind/         # 绑定村庄
│   ├── village/detail/       # 账号详情
│   ├── clan/index/           # 对战页（部落战 + 部落联赛，Tab: 对战）
│   ├── clan/bind/            # 绑定/关注部落
│   ├── clan/detail/          # 部落详情
│   ├── clan/manage/          # 部落管理工具
│   ├── league/index/         # 更多功能入口页（Tab: 更多）
│   ├── league/signup/        # 部落联赛报名（赛事报名）
│   ├── league/manage/        # 赛事管理（首领）
│   │   ├── events/           # 赛事列表
│   │   ├── create/           # 创建/编辑赛事
│   │   ├── detail/           # 赛事详情
│   │   └── signups/          # 报名审核
│   ├── league/roster/        # 阵容整理（开发中）
│   ├── league/stats/         # 战绩统计（开发中）
│   ├── me/index/             # 我的（微信登录、用户资料、设置，Tab: 我的）
│   ├── signup/               # 部落联赛报名（旧版，保留兼容）
│   └── admin/                # 首领后台
└── cloudfunctions/
    ├── common/               # clashClient.js 源码（参考，不部署）
    │   └── clashClient.js
    ├── cocApiService/        # Clash API 代理云函数
    │   ├── index.js
    │   ├── clashClient.js    # 统一 Clash API 请求模块（随函数部署）
    │   └── package.json
    ├── accountService/       # 玩家账号绑定管理云函数
    │   ├── index.js
    │   ├── clashClient.js
    │   └── package.json
    ├── userService/          # 用户资料管理云函数（新增）
    │   ├── index.js
    │   └── package.json
    ├── signupService/        # 报名服务云函数（服务端获取玩家数据）
    │   ├── index.js
    │   ├── clashClient.js
    │   └── package.json
    ├── adminService/         # 管理后台云函数（口令 + openid 双重校验）
    │   ├── index.js
    │   └── package.json
    ├── clanService/          # 部落绑定与管理云函数
    │   ├── index.js
    │   ├── clashClient.js
    │   └── package.json
    └── leagueService/        # 部落联赛赛事管理云函数
        ├── index.js
        ├── clashClient.js
        └── package.json
```

## 部署步骤

### 1. 创建小程序项目

1. 打开**微信开发者工具**
2. 新建项目，选择**云开发**模板（或普通模板后手动开启云开发）
3. 项目名称填写 `coc-universal-assistant`
4. AppID 使用你自己的小程序 AppID

### 2. 复制代码

将本项目所有文件复制到微信开发者工具创建的项目目录中，覆盖原有文件。

### 3. 确认 CloudBase 环境 ID

`app.js` 顶部已配置环境 ID 常量：

```javascript
const CLOUD_ENV = 'coc-d8gwox6bb6b09df4d';
```

请将 `coc-d8gwox6bb6b09df4d` 修改为你自己的 CloudBase 环境 ID。环境 ID 可在微信开发者工具 → 云开发控制台 → 设置 中查看。

### 4. 创建数据库集合

在云开发控制台 → 数据库中创建以下集合：

| 集合名 | 用途 | 权限建议 | 使用方 |
|--------|------|----------|--------|
| `cwl_events` | 部落联赛赛事 | 仅云函数可读写 | leagueService |
| `cwl_signups` | 部落联赛报名记录 | 仅云函数可读写 | signupService, adminService, leagueService |
| `coc_player_bindings` | 用户绑定的玩家账号 | 仅云函数可读写 | accountService, adminService, clanService, leagueService |
| `coc_user_settings` | 用户默认账号/部落设置 | 仅云函数可读写 | accountService |
| `coc_clan_bindings` | 用户绑定/关注的部落 | 仅云函数可读写 | clanService |
| `coc_users` | 用户资料（头像、昵称） | 仅云函数可读写 | userService |

> MVP 阶段至少创建以上 5 个集合。`coc_rosters`、`coc_war_stats` 等集合在对应功能上线时再创建。

**重要**：所有集合权限必须设为**仅服务端可读写**或**无权限**，所有读写通过云函数处理，客户端不直接访问数据库。

### 5. 处理已存在的失败云函数

如果你之前创建过云函数且状态为 **CreateFailed** 或 **异常**，必须先删除：

1. 进入**云开发控制台** → **云函数 / 托管 / 主机** → **函数管理**
2. 找到以下函数，如果状态异常则逐一删除：
   - `cocApiService`
   - `signupService`
   - `adminService`
   - `accountService`
   - `clanService`
3. 状态正常的云函数可以不删，直接重新部署即可

### 6. 新建并部署云函数（运行环境选择 Nodejs20.19）

**重要**：CloudBase 按云函数目录打包部署，不会自动包含同级的 `common/` 目录。每个需要访问 Clash API 的云函数目录内都有一份 `clashClient.js`，部署时必须一起上传。

每个云函数目录应包含以下文件：
- `index.js`
- `clashClient.js`（cocApiService、accountService、clanService、signupService、leagueService）
- `package.json`

#### 方式一：通过微信开发者工具部署

1. 在微信开发者工具中，右键点击 `cloudfunctions/cocApiService` 目录
2. 选择 **上传并部署：云端安装依赖**
3. **注意**：必须右键单个云函数目录，不要右键 `cloudfunctions` 总目录
4. 确认每个目录下的 `clashClient.js` 一并上传
5. 对 `signupService`、`adminService`、`accountService`、`clanService`、`leagueService` 重复上述操作

> 如果微信开发者工具没有提供 Nodejs20.19 选项，请使用方式二。

#### 方式二：通过 CloudBase 控制台部署

1. 进入**云开发控制台** → **云函数 / 托管 / 主机** → **函数管理**
2. 点击**新建云函数**
3. 函数名称输入 `cocApiService`
4. **运行环境选择 `Nodejs20.19`**（关键步骤）
5. 上传代码（将 `cloudfunctions/cocApiService/` 目录下的 `index.js`、`clashClient.js` 和 `package.json` 打包上传）
6. 对 `signupService`、`adminService`、`accountService`、`clanService`、`leagueService` 重复上述操作

#### 方式三：本地安装依赖后上传（解决依赖安装失败）

如果「云端安装依赖」报错，在每个云函数目录本地执行：

```bash
cd cloudfunctions/cocApiService
npm install

cd ../signupService
npm install

cd ../adminService
npm install

cd ../accountService
npm install

cd ../clanService
npm install

cd ../leagueService
npm install
```

然后在微信开发者工具中，右键每个云函数目录 → 选择 **上传并部署：所有文件**

### 7. 确认云函数运行环境

部署完成后，到 CloudBase 控制台确认每个云函数的运行环境：

1. **云开发控制台** → **云函数 / 托管 / 主机** → **函数管理**
2. 点击每个函数名进入详情
3. 在**函数配置**中确认**运行环境**为 `Nodejs20.19`
4. 如果不是，在配置中修改为 `Nodejs20.19` 并保存

### 8. 配置云函数环境变量

以下 5 个云函数都需要 `COC_PROXY_BASE_URL` 环境变量：

- `cocApiService`：API 代理
- `signupService`：服务端获取玩家数据 + 身份验证
- `accountService`：玩家账号绑定与同步
- `clanService`：部落绑定与管理
- `leagueService`：部落联赛赛事管理（创建赛事时验证部落存在）

以下云函数**不需要** `COC_PROXY_BASE_URL`：

- `userService`：用户资料管理（不访问 Clash API）
- `adminService`：管理后台（仅需要 `ADMIN_CODE`）

对每个需要的函数：

1. 在云开发控制台 → 云函数 → 找到函数名
2. 点击函数名进入详情 → **环境变量**
3. 添加环境变量：
   - 名称：`COC_PROXY_BASE_URL`
   - 值：`http://你的代理服务器IP:3000`

**CloudBase 中不需要配置 `COC_API_KEY`。** Clash API Key 只放在轻量服务器代理的 `/opt/coc-proxy/.env` 中。

#### adminService 环境变量

1. 在云开发控制台 → 云函数 → 找到 `adminService`
2. 点击函数名进入详情 → **环境变量**
3. 添加环境变量：
   - 名称：`ADMIN_CODE`
   - 值：你自定义的后台管理口令（如 `mySecretCode123`）

### 9. 部署轻量服务器代理

1. 在轻量服务器上部署代理服务（代码位于 `/opt/coc-proxy/`）
2. 确保 `/opt/coc-proxy/.env` 中配置了 `COC_API_KEY`
3. 确保服务器防火墙放行 TCP 3000 端口
4. 将轻量服务器的**公网 IP** 添加到 Clash of Clans 开发者后台的 **Allowed IP** 列表
   - 访问 https://developer.clashofclans.com/ → API Keys → 编辑你的 Key → Allowed IP

### 10. 测试

#### CloudBase 云函数测试

在云开发控制台 → 云函数 → 对应函数 → 测试 中输入以下 JSON：

**cocApiService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 玩家查询 | `{ "action": "getPlayer", "tag": "#G0UQ9R2UP" }` |
| 部落查询 | `{ "action": "getClan", "tag": "#2Q9000029" }` |
| 部落成员 | `{ "action": "getMembers", "tag": "#2Q9000029", "limit": 10 }` |
| 当前战争 | `{ "action": "getCurrentWar", "tag": "#2Q9000029" }` |
| 联赛分组 | `{ "action": "getLeagueGroup", "tag": "#2Q9000029" }` |
| 战争日志 | `{ "action": "getWarLog", "tag": "#2Q9000029", "limit": 5 }` |
| 都城突袭 | `{ "action": "getCapitalRaidSeasons", "tag": "#2Q9000029", "limit": 3 }` |
| 金票赛季 | `{ "action": "getGoldPassSeason" }` |
| 搜索部落 | `{ "action": "searchClans", "name": "test", "limit": 5 }` |
| 地点列表 | `{ "action": "getLocations", "limit": 10 }` |
| 玩家排行 | `{ "action": "getPlayerRankings", "locationId": 32000006, "limit": 10 }` |
| 部落排行 | `{ "action": "getClanRankings", "locationId": 32000006, "limit": 10 }` |
| 部落标签 | `{ "action": "getClanLabels" }` |
| 玩家标签 | `{ "action": "getPlayerLabels" }` |
| 联赛列表 | `{ "action": "getLeagues", "limit": 10 }` |
| 战争联赛 | `{ "action": "getWarLeagues", "limit": 10 }` |
| 都城联赛 | `{ "action": "getCapitalLeagues", "limit": 10 }` |
| 建筑大师联赛 | `{ "action": "getBuilderBaseLeagues", "limit": 10 }` |

**signupService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 赛事报名 | `{ "action": "submitSignup", "eventId": "赛事ID", "playerTag": "#真实玩家标签", "status": "报名", "mode": "都可以" }` |
| 旧版报名 | `{ "action": "submitSignup", "clanTag": "#真实部落标签", "playerTag": "#真实玩家标签", "status": "报名", "mode": "都可以" }` |

**accountService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 绑定玩家 | `{ "action": "bindPlayer", "playerTag": "#真实玩家标签" }` |
| 获取完整玩家资料 | `{ "action": "getPlayerFull", "playerTag": "#真实玩家标签" }` |
| 获取默认玩家完整资料 | `{ "action": "getPlayerFull" }` |

**clanService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 关注部落 | `{ "action": "followClan", "clanTag": "#真实部落标签" }` |

**leagueService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 创建赛事 | `{ "action": "createEvent", "clanTag": "#真实部落标签", "title": "测试赛事", "season": "2026-05" }` |
| 查看开放赛事 | `{ "action": "listOpenEvents" }` |
| 查看我的赛事 | `{ "action": "listMyManagedEvents" }` |
| 赛事详情 | `{ "action": "getEvent", "eventId": "创建后返回的ID" }` |
| 关闭赛事 | `{ "action": "closeEvent", "eventId": "赛事ID" }` |
| 查看报名列表 | `{ "action": "listEventSignups", "eventId": "赛事ID" }` |
| 审核报名 | `{ "action": "reviewSignup", "signupId": "报名记录ID", "adminReviewStatus": "approved" }` |

**userService：**

| 测试用例 | 输入 JSON |
|----------|-----------|
| 健康检查 | `{ "action": "health" }` |
| 获取用户资料 | `{ "action": "getProfile" }` |
| 更新用户资料 | `{ "action": "updateProfile", "nickName": "昵称", "avatarUrl": "头像URL" }` |
| 获取登录状态 | `{ "action": "getLoginState" }` |

#### 小程序端测试

1. **底部 Tab**：确认显示 5 个 tab——村庄、部落、对战、更多、我的
2. **村庄页**：
   - 未绑定时显示绑定引导
   - 绑定玩家后自动调用 `getPlayerFull` 获取完整资料
   - 顶部深色渐变面板显示玩家头像、名称、标签、角色、联赛段位、部落徽章
   - 底部统计栏显示捐赠/收到/进攻胜利/防守胜利
   - 能看到主村数据、建筑大师基地、部落信息、英雄、装备、兵种、法术、成就、标签、玩家房屋
   - 点击「切换账号」弹出 ActionSheet 选择，点击「新增账号」跳转绑定页
   - 所有英文枚举（角色、联赛、战星偏好等）显示为中文
3. **部落页**：
   - 自动读取默认部落并显示完整资料
   - 顶部部落卡显示徽章、名称、标签、等级、成员数、积分、联赛段位（中文）
   - 能看到基础数据、战争数据、都城数据、标签、成员列表
   - 成员列表支持排序（奖杯/捐赠/角色）和搜索，成员头像优先使用联赛段位图标
   - 成员角色显示为中文（首领/副首领/长老/成员）
   - 点击「切换部落」弹出 ActionSheet，点击「新增部落」跳转绑定页
4. **对战页**：
   - 部落战模块：能读取当前部落战，显示对阵、战斗统计、成员攻击、战争日志
   - 部落联赛模块：显示功能入口网格（报名、活动管理等），能读取联赛数据
   - 如果无联赛数据，居中显示"当前没有进行中的部落联赛"和"可以先完成报名和阵容准备"
   - 展开轮次可加载每场 war 详情，含漏打统计
   - 顶部 tab 栏有「切换」和「刷新」按钮
   - 如果 warlog 私密，显示"该部落战争日志未公开"
5. **更多页**：所有入口能正常跳转或显示"即将上线"，底部提示"部落联赛相关功能请前往「对战 → 部落联赛」"
6. **我的页**：
   - 能选择微信头像、输入昵称、保存资料
   - `coc_users` 集合中能看到当前用户资料
   - 绑定统计显示正确数量
   - 清除缓存、重新同步功能正常
7. **村庄绑定**：输入玩家标签 → 点击「绑定玩家」→ 确认显示玩家信息
   - 不填 Token：显示"未验证身份（可继续绑定）"
   - 填错误 Token：显示"Token 验证失败（仍可绑定）"
   - 填正确 Token：显示"已验证身份"
   - 绑定后返回村庄页自动刷新数据
8. **赛事管理**（首领）：对战 → 部落联赛 → 活动管理 → 创建赛事 → 确认创建成功
9. **部落联赛报名**（成员）：对战 → 部落联赛 → 部落联赛报名 → 选择赛事 → 填写表单 → 提交 → 确认提示成功
10. **后台测试**：更多 → 管理后台 → 输入管理口令 → 确认能查看报名列表
11. **远程图片**：真机测试远程图片能显示；如果不显示，检查 `api-assets.clashofclans.com` 是否已配置合法域名
12. **全局中文化**：所有页面不出现英文枚举值（role、warState、warResult、clanType 等均显示中文）

## 数据库集合说明

### cwl_events（部落联赛赛事）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 创建者 openid |
| clanTag | string | 部落标签 |
| clanName | string | 部落名（自动从 API 获取） |
| title | string | 赛事名称 |
| description | string | 赛事说明 |
| season | string | 赛季，如 2026-05 |
| status | string | 状态：open/closed/archived |
| maxPlayers | number | 最大报名人数（默认 50） |
| leaguePreference | string | 参赛规模：15v15/30v30/both |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |

### cwl_signups（部落联赛报名记录）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 微信用户 openid |
| eventId | string | 关联赛事 ID（空=旧版报名） |
| clanTag | string | 报名部落标签 |
| signupClanTag | string | 赛事指定的部落标签 |
| clanName | string | 报名部落名 |
| playerTag | string | 玩家标签 |
| playerName | string | 玩家名 |
| townHallLevel | number | 大本等级 |
| heroTotalLevel | number | 英雄等级总和（HOME_VILLAGE） |
| heroes | array | 英雄详情数组 |
| trophies | number | 奖杯数 |
| warPreference | string | 参战偏好 |
| playerClanTag | string | 玩家实际所在部落标签 |
| playerClanName | string | 玩家实际所在部落名 |
| status | string | 报名状态：报名/替补/请假 |
| mode | string | 参赛规模：15v15/30v30/都可以/不参加 |
| leaguePreference | string | 赛事指定的参赛规模 |
| availableTime | string | 在线时间 |
| heroUpgrading | string | 英雄是否升级中：是/否 |
| note | string | 备注 |
| verified | boolean | 是否验证身份 |
| source | string | 数据来源：api |
| adminReviewStatus | string | 审核状态：pending/approved/rejected |
| assignedMode | string | 分配模式：15v15/30v30/reserve |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |

### coc_player_bindings（玩家账号绑定）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 微信用户 openid |
| playerTag | string | 玩家标签 |
| playerName | string | 玩家名 |
| townHallLevel | number | 大本等级 |
| trophies | number | 奖杯数 |
| expLevel | number | 经验等级 |
| clanTag | string | 所在部落标签 |
| clanName | string | 所在部落名 |
| role | string | 部落角色（leader/coLeader/admin/member） |
| warPreference | string | 参战偏好 |
| heroes | array | 英雄详情 |
| heroTotalLevel | number | 英雄等级总和 |
| verified | boolean | 是否通过 token 验证身份 |
| verifyStatus | string | 验证状态描述 |
| isDefault | boolean | 是否为默认账号 |
| rawPlayerSnapshot | object | Clash API 原始数据快照（仅数据库，不返回前端） |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |
| lastSyncAt | date | 最后同步时间 |

### coc_user_settings（用户设置）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 微信用户 openid |
| defaultPlayerTag | string | 默认玩家标签 |
| defaultClanTag | string | 默认部落标签 |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |

### coc_users（用户资料）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 微信用户 openid |
| nickName | string | 用户昵称（最长 20 字符） |
| avatarUrl | string | 头像 URL（微信 chooseAvatar 返回或云存储 fileID） |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |

### coc_clan_bindings（部落绑定/关注）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 微信用户 openid |
| clanTag | string | 部落标签 |
| clanName | string | 部落名 |
| type | string | 绑定类型：manage（管理）/ follow（关注） |
| description | string | 部落描述 |
| clanType | string | 部落类型 |
| clanLevel | number | 部落等级 |
| members | number | 成员数 |
| warLeague | string | 部落联赛段位 |
| requiredTrophies | number | 所需奖杯数 |
| clanPoints | number | 部落积分 |
| clanBuilderBasePoints | number | 建筑大师基地积分 |
| warFrequency | string | 战争频率 |
| warWinStreak | number | 连胜场次 |
| warWins | number | 胜场数 |
| warTies | number | 平局数 |
| warLosses | number | 败场数 |
| isWarLogPublic | boolean | 战争日志是否公开 |
| capitalHallLevel | number | 都城大厅等级 |
| labels | array | 部落标签列表 |
| badgeUrl | string | 部落徽章 URL |
| badgeUrls | object | 部落徽章 URL 集合 |
| rawClanSnapshot | object | Clash API 原始数据快照（仅数据库，不返回前端） |
| createdAt | date | 创建时间 |
| updatedAt | date | 更新时间 |

### coc_rosters（阵容整理，后续上线）

| 字段 | 类型 | 说明 |
|------|------|------|
| _openid | string | 创建者 openid |
| clanTag | string | 部落标签 |
| rosterName | string | 阵容名称 |
| members | array | 成员列表 |
| createdAt | date | 创建时间 |

### coc_war_stats（战绩统计，后续上线）

| 字段 | 类型 | 说明 |
|------|------|------|
| clanTag | string | 部落标签 |
| warTag | string | 战争标签 |
| season | string | 赛季 |
| result | string | 结果 |
| stats | object | 统计数据 |
| createdAt | date | 创建时间 |

## 安全说明

- Clash API Key 仅存放在轻量服务器代理 `/opt/coc-proxy/.env`，不放在 CloudBase
- CloudBase 云函数通过 `COC_PROXY_BASE_URL` 连接代理服务器，不直接持有 API Key
- 前端所有 API 请求通过 `wx.cloud.callFunction` 调用云函数
- 管理后台使用口令验证，口令存储在云函数环境变量 `ADMIN_CODE` 中
- 数据库集合设置为仅云函数可读写
- `rawPlayerSnapshot` 保存在数据库中用于调试，但不返回给前端

## 本地缓存策略

小程序会缓存玩家、部落、对战等接口数据，避免每次切换页面都重新请求云函数。

- **默认缓存时间**：30 分钟
- **缓存范围**：玩家完整资料、部落资料、成员列表、都城突袭、当前部落战、战争日志、部落联赛小组、联赛战争详情、用户资料
- **缓存位置**：用户本机 `wx.setStorageSync`，不包含 API Key 和 Token
- **缓存 key 前缀**：所有 COC 业务缓存 key 以 `coc_cache_` 开头

### 缓存行为

| 场景 | 行为 |
|------|------|
| 页面进入（缓存未过期） | 优先使用本地缓存，不请求云函数 |
| 页面进入（缓存已过期） | 请求云函数并更新缓存 |
| 用户点击刷新 | 强制请求云函数并更新缓存 |
| 网络请求失败 | 降级使用过期缓存（如有） |
| 我的页点击清除缓存 | 删除所有 `coc_cache_` 前缀的缓存 |

### 缓存的接口数据

| 页面 | 缓存的接口 | 缓存 key |
|------|-----------|----------|
| 村庄页 | `getPlayerFull` | `coc_cache_player_full_{TAG}` |
| 部落页 | `getClan` | `coc_cache_clan_full_{TAG}` |
| 部落页 | `getMembers` | `coc_cache_clan_members_{TAG}` |
| 部落页 | `getCapitalRaidSeasons` | `coc_cache_capital_raid_{TAG}` |
| 对战页 | `getCurrentWar` | `coc_cache_current_war_{TAG}` |
| 对战页 | `getWarLog` | `coc_cache_war_log_{TAG}` |
| 对战页 | `getLeagueGroup` | `coc_cache_league_group_{TAG}` |
| 对战页 | `getLeagueWar` | `coc_cache_league_war_{TAG}` |
| 我的页 | `getProfile` | `coc_cache_user_profile` |

### UI 显示

- 缓存细节不对用户展示，用户仅看到数据内容
- 用户可通过「刷新」按钮强制拉取最新数据
- 「我的页」提供「清除本地数据」按钮

## accountService Actions 说明

### getPlayerFull

返回 Clash API `/players/{tag}` 完整数据，供账号详情页使用。

**入参：**
```json
{
  "action": "getPlayerFull",
  "playerTag": "#G0UQ9R2UP"  // 可选，不传则使用默认玩家
}
```

**返回：**
```json
{
  "ok": true,
  "data": { /* Clash API 完整玩家数据 */ },
  "playerTag": "#G0UQ9R2UP",
  "updatedAt": 1716864000000
}
```

**说明：**
- `getPlayerFull` 返回 Clash API 完整玩家资料，包含英雄、兵种、法术、成就等所有字段
- `listPlayers` 只返回轻量数据（名称、大本、奖杯、英雄总级等），用于列表展示
- `bindPlayer` 保存完整 `rawPlayerSnapshot` 到数据库，但返回时仍使用轻量数据

## 合法域名配置

小程序需要加载 Clash API 资源图片，需在微信公众平台配置合法域名：

1. 登录 [微信公众平台](https://mp.weixin.qq.com/)
2. 进入 **开发** → **开发管理** → **开发设置** → **服务器域名**
3. 在 **downloadFile 合法域名** 中添加：
   ```
   https://api-assets.clashofclans.com
   ```
4. 该域名用于加载：
   - 联赛图标 `league.iconUrls`
   - 联赛段位图标 `leagueTier.iconUrls`
   - 部落徽章 `clan.badgeUrls`
   - 标签图标 `labels.iconUrls`

> 开发阶段可在微信开发者工具中勾选「不校验合法域名」临时跳过。

## 常见问题

### 云函数报错 "后端未配置 COC_PROXY_BASE_URL 环境变量"

**原因**：云函数未配置代理地址。

**解决**：到 CloudBase 控制台 → 云函数 → 对应函数 → 环境变量，添加 `COC_PROXY_BASE_URL`。

### 代理请求超时

**原因**：轻量服务器未启动、防火墙未放行 3000 端口、或代理服务异常。

**解决**：
1. 确认轻量服务器上代理服务正在运行
2. 确认防火墙已放行 TCP 3000
3. 在浏览器访问 `http://服务器IP:3000` 确认服务可达

### Clash API 返回 403 invalidIp

**原因**：轻量服务器的公网 IP 未添加到 Clash API 白名单。

**解决**：将轻量服务器公网 IP 添加到 https://developer.clashofclans.com/ 的 Allowed IP。

### 云函数报错 [ResourceNotFound.Package]BuildCodeViaSCF Failed

**原因**：云函数依赖安装失败。

**解决**：
1. 本项目已移除所有第三方网络依赖，使用 Node.js 内置 `http`/`https` 模块
2. 如果仍报错，先删除失败的云函数，再重新创建
3. 或者在本地 `npm install` 后选择「上传并部署：所有文件」

### 云函数报错 Cannot find module '../common/clashClient'

**原因**：CloudBase 按单个云函数目录打包，不会包含同级的 `common/` 目录。

**解决**：每个云函数目录内已有一份 `clashClient.js`，使用 `require('./clashClient')` 引用。部署时确保 `clashClient.js` 随 `index.js` 和 `package.json` 一起上传。

## 免责声明

本工具为非官方玩家辅助工具，未获 Supercell 认可，仅用于资料查询、报名统计和部落管理辅助，不自动操作游戏账号或客户端。
