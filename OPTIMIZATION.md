# 自托管后端优化记录

更新日期：2026-12-22

## 1. Node 22 并行迁移与回滚

- `/opt/node22/bin/node` 为 Node `v22.24.0`；系统 `/usr/bin/node` 保持 Node 18，不替换系统运行时。
- 仓库和生产 `/opt/coc-api/ecosystem.config.js` 均使用绝对路径 `interpreter: '/opt/node22/bin/node'`，PM2 进程 `coc-api` 以 fork、单实例运行，继续监听 `127.0.0.1:3100`。
- 迁移前先记录 PM2、PID、`/proc/<pid>/exe`、RSS 和监听 socket；切换时删除旧 PM2 进程后用 ecosystem 重新拉起，单纯 `pm2 restart` 不作为切换方法。
- 当前生产验收：PID 452148 的 `/proc/452148/exe` 为 `/opt/node22/bin/node`，Node `22.24.0`；12 次 `/health` 全部 200；`getLocations` 真实只读请求 200；无 token 业务请求 401；`dev-login` 404；socket 仅 `127.0.0.1:3100`；RSS 66376 KiB；`coc-proxy` PID 27774 仍使用 `/usr/bin/node` 18.20.8。
- 回滚：保存当前证据后执行 `pm2 delete coc-api`，再用 `/usr/bin/node`、`src/index.js`、原 `--max-old-space-size=256` 拉起 `coc-api`，确认 `/health` 200 和 `127.0.0.1:3100` 后 `pm2 save`。不要回滚或重启 `coc-proxy`。
- Node 18 的 `node_modules.bak-node18` 已在 Node 22 线上运行、健康检查和真实 Clash 只读调用通过后删除；生产旧代码回滚副本仍在 `/opt/coc-api/migration-backup-node22/`，不入仓库。

## 2. SQLite 备份与恢复

- `coc-api-backup.timer` 每日 03:30 CST 运行 `scripts/backup-sqlite.js`。
- 脚本使用 better-sqlite3 在线 backup API，从 WAL 数据库生成 gzip 文件，写入权限 0700 目录、文件 0600；生成后执行 `integrity_check`，并对解压副本再次检查。
- 保留策略：daily 14 份、weekly 4 份；周日文件标记 weekly。备份文件位于生产 `data/backups/`，不进 Git。
- 恢复步骤（先停写入、保留原库）：
  1. `pm2 stop coc-api`。
  2. 将目标备份解压到同一受保护目录的临时文件，例如 `gzip -dc coc-daily-....db.gz > coc.restore.db`。
  3. 用 better-sqlite3 只读打开临时文件执行 `PRAGMA integrity_check`，必须为 `ok`；再按运维窗口将其原子替换为 `coc.db`，确认 `coc.db-wal`/`coc.db-shm` 与替换库一致或由服务重新生成。
  4. `pm2 start ecosystem.config.js`，检查 `/health`、业务链路和 `ss`。
- 同盘局限：备份与数据库位于同一磁盘，不能抵御整盘损坏、主机丢失或误删后无权限恢复；需要把已验证的 gzip 备份定期复制到独立存储，当前不自动外传。

## 3. 测试运行

```bash
cd /opt/coc-repo/server
npm test
```

测试使用 Node 内置 `node:test`，临时 SQLite、随机空闲端口、临时 Clash mock、`ALLOW_DEV_LOGIN=1` 和测试 `TOKEN_SECRET`，不会接触生产库或生产端口。覆盖：12 个 health、无 token 401、dev-login 换 token、用户资料、部落组创建/邀请、联赛开启/报名/getMySignupStatus、错误 admin 口令、图标 manifest action 和静态 PNG、Clash locations 响应结构。外部请求只断言结构，不断言动态数量。

已验证一次故意改坏断言为红灯（退出码 1），恢复后再次全绿（1 个测试、1 个通过、0 失败）。

## 4. P1 硬化审计

### 已有

- 请求体上限：router `readJson` 限制 1 MiB，超限返回 413。
- 上游超时：微信 code2session 10 秒；Clash/coc-proxy 15 秒并返回可控错误。
- 访问控制：生产 `ALLOW_DEV_LOGIN=0`；未授权业务 action 返回 401；服务绑定 localhost。
- PM2 内存阈值：`max_memory_restart=256M`，Node 参数 `--max-old-space-size=256`。
- health：只返回服务名、时间戳或布尔配置状态，不返回 token、数据库路径、密钥；cwl report health 的路径为固定逻辑名。
- 图标路径有 decode、realpath 和扩展名校验。

### 已补并部署

- HTTP `requestTimeout=30s`、`headersTimeout=10s`、`keepAliveTimeout=5s`。
- SIGTERM/SIGINT 优雅停机：停止接收新连接，最多等待 10 秒后退出。
- JSON、图标响应加入 `nosniff`、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`、CSP；JSON 使用 `no-store`。
- PM2 进程列表已 `pm2 save`，系统 `logrotate.timer` 为 active。

### 不做及理由

- 未安装 `pm2-logrotate`：部署环境没有该 PM2 module，且当前 coc-api/coc-proxy 日志很小（约 0～1.4 KiB）；贸然安装全局模块会改变 PM2 运行环境。现阶段依赖系统 logrotate.timer，后续应补一份针对 `/root/.pm2/logs/*.log` 的明确 rotation 配置并演练。
- 不开放公网端口、不迁移 PostgreSQL、不改 coc-proxy/Metapi/muse2api，不读取或修改生产 `.env`。

## 5. 遗留问题

- `server/node_modules/better-sqlite3` 原生扩展曾由 Node 18 编译；本机测试时已用 Node 22 headers 重建。生产 `node_modules` 已是可运行的 Node 22 版本，后续部署必须继续在 Node 22 下安装/重建 native addon。
- 备份仍是同盘方案，异地/独立存储复制和恢复演练待运维安排。
- PM2 日志轮转的显式大小/保留策略待补充；当前系统 logrotate timer 仅作为基础设施证据，未宣称已配置 PM2 专用规则。
- 微信真实登录依赖生产后台 AppID/AppSecret；本次测试仅覆盖隔离 dev-login，生产 dev-login 仍关闭。
