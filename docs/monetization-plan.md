# 赚钱方案 - COC API 代理服务

## 一、市场分析

### 目标用户
1. **COC 部落首领/管理者** - 需要批量查询部落数据、联赛管理
2. **COC 工具开发者** - 需要稳定 API 代理（避免 IP 被封）
3. **数据分析师** - 需要大量 COC 数据做分析

### 竞品分析
- **Clash of Clans 官方 API** - 免费但需要绑定 IP，个人开发者不方便
- **RoyaleAPI** - 主要做 Clash Royale，不是 COC
- **ClashSpot** - 只做排行榜展示，不提供 API
- **ClashSearch** - 桌面应用，不提供 API 服务

### 我们的优势
- ✅ 已有 coc-proxy 基础设施（Node.js + Express）
- ✅ 61 个代理节点，IP 轮换防封
- ✅ 已有 COC API Key
- ✅ 2核/1.9GB 服务器足够支撑初期用户

## 二、定价方案

### 方案 A：免费试用
- 每天 50 次免费调用
- 限制：只能查询公开数据（排行榜、玩家基本信息）
- 目的：吸引用户注册

### 方案 B：基础版 - ¥10/月
- 每月 1000 次调用
- 所有公开 API 端点
- 邮件支持

### 方案 C：专业版 - ¥30/月
- 每月 5000 次调用
- 所有 API 端点（包括部落战争日志）
- 优先技术支持
- 响应时间 < 200ms

### 方案 D：企业版 - ¥100/月
- 每月 30000 次调用
- 所有 API 端点
- 专属 IP 白名单
- API 文档定制
- 7x24 支持

## 三、技术架构

### 系统组成
```
用户 → API Gateway (Node.js) → 限流/鉴权 → coc-proxy → COC API
                                    ↓
                              用量统计 (SQLite)
                                    ↓
                              用户管理 (SQLite)
```

### 核心功能
1. **用户注册/登录** - 邮箱 + 密码
2. **API Key 管理** - 生成、查看、删除
3. **调用限流** - 按套餐限制调用次数
4. **用量统计** - 实时查看已用/剩余次数
5. **API 文档** - 在线文档 + 示例代码

### 数据库设计
```sql
-- 用户表
CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE,
  password_hash TEXT,
  plan TEXT DEFAULT 'free', -- free/basic/pro/enterprise
  api_key TEXT UNIQUE,
  monthly_quota INTEGER DEFAULT 50,
  used_this_month INTEGER DEFAULT 0,
  created_at TEXT,
  updated_at TEXT
);

-- 调用日志
CREATE TABLE api_logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER,
  endpoint TEXT,
  method TEXT,
  status_code INTEGER,
  response_time_ms INTEGER,
  created_at TEXT
);
```

## 四、API 端点设计

### 基础信息
- Base URL: `https://api.cochelper.com/v1`
- 认证方式: `Authorization: Bearer {API_KEY}`
- 响应格式: JSON

### 端点列表
```
GET  /player/{tag}           - 玩家信息
GET  /clan/{tag}             - 部落信息
GET  /clan/{tag}/members     - 部落成员
GET  /clan/{tag}/warlog      - 战争日志
GET  /rankings/clan          - 部落排行榜
GET  /rankings/player        - 玩家排行榜
GET  /rankings/builder       - 建筑大师排行榜
GET  /rankings/versus        - 都城排行榜
GET  /leagues/cwl            - CWL 联赛信息
GET  /leagues/cwl/group      - CWL 小组信息
GET  /leagues/cwl/round      - CWL 轮次信息
GET  /locations              - 地区列表
GET  /labels/clan            - 部落标签
GET  /labels/player          - 玩家标签
GET  /goldpass               - 金票赛季信息
```

## 五、实施计划

### 第一阶段（1-2 周）
- [ ] 用户注册/登录系统
- [ ] API Key 生成和管理
- [ ] 调用限流和统计
- [ ] 基础 API 文档

### 第二阶段（2-3 周）
- [ ] 支付集成（微信支付）
- [ ] 套餐升级/降级
- [ ] 用量报表
- [ ] 邮件通知（即将到期、超限提醒）

### 第三阶段（持续）
- [ ] 推广（COC 社区、论坛、QQ群）
- [ ] 用户反馈收集
- [ ] 功能迭代

## 六、成本估算

### 服务器成本
- 当前服务器：¥0（已有）
- 预计月流量：< 10GB
- 数据库：SQLite（免费）

### 月收入预估
- 100 个基础版用户：¥1,000/月
- 30 个专业版用户：¥900/月
- 5 个企业版用户：¥500/月
- **总计：约 ¥2,400/月**

### 年收入预估（稳定后）
- 500 个付费用户（混合套餐）
- **约 ¥10,000-20,000/月**

## 七、风险和对策

### 风险
1. COC API 政策变化 - Supercell 可能限制第三方 API 使用
2. 用户增长缓慢 - 需要持续推广
3. 竞争加剧 - 其他类似服务出现

### 对策
1. 多元化收入来源（小程序广告 + 会员 + API 代理）
2. 持续优化用户体验
3. 建立用户社区，提高粘性
