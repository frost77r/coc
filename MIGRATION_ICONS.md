# COC 图标迁移说明

## 当前状态

- 真实图标已部署到自托管后端 `/opt/coc-api/public/icons/`，由 `coc-api` 的 `/icons/*` 静态路由提供。
- manifest 位于 `server/data/icon-manifest.json`，当前版本为 `heroes-equipment-pets-2026-12-16-v5`，共 224 项（含 1 个默认部落徽章）。
- manifest 的 `baseUrl` 保持为 `https://api.frost77r.cn/icons`；版本号已递增，用于刷新小程序端 manifest 和图标缓存。
- 本次实际部署 224 个 PNG 文件，总大小 12,117,215 bytes（约 11.55 MiB）。图标二进制不提交仓库，保留在服务器自托管目录；仓库仅保留 `images/default-badge.png`、manifest、转换部署脚本和说明。
- `rainbow` 条目已删除；魔法零食未加入 manifest，也未部署。
- 后端仍只监听 `127.0.0.1:3100`；本次未改动 `coc-proxy`、Metapi、muse2api、小说进程或 PostgreSQL。

## 来源与清单

- 真实图标以 ClashKing Assets 为主，候选清单和来源记录在部署机 `/root/coc-icons/icon-list.json`。
- `Blizzard Axe` 使用 Goblins Farm COC Wiki 的图标（ClashKing 暂无该项）。
- 新增并纳入 manifest 的内容包括 squads、guardians、19 本及 19 本驻防外观、th19 建筑/防御和新增装备、法术等。
- manifest 中保留原有相对路径（`.png`）；部署脚本将候选 WebP 转为 PNG，以匹配静态路由和客户端现有 URL。

## 20 项存疑内容

负责人已确认按当前候选版本部署，20 项存疑不再阻塞上线：

- 夜世界相关 12 项：`babydragon`（夜世界飞龙宝宝与主村同图）以及 11 个夜世界联赛徽章（`brass`、`emerald`、`iron`、`platinum`、`ruby`、`steel`、`stone`、`titanium`、`wood`、`clay`、`copper`）；徽章候选采用带数字标记的 1 档图。
- 功能图标 7 项：`battle`、`clan-cwl`、`clan-war`、`league_i`、`league_ii`、`league_iii`、`lv-bg`；按当前候选图标部署。
- 默认徽章 1 项：`default-badge`；使用候选游戏内盾牌图标，并同步到仓库 `images/default-badge.png`。

## 生成与部署

真实图标部署脚本：`server/scripts/deploy-real-icons.py`。脚本使用系统 `libwebp` 解码 WebP，生成带 RGBA 的 PNG，并严格校验候选清单、manifest 路径和 224 项数量。

```bash
# 在部署机执行；二进制写入后端目录，默认徽章同时写入仓库
python3 -I server/scripts/deploy-real-icons.py \
  /root/coc-icons \
  /opt/coc-api/public/icons \
  images/default-badge.png

# 更新后端 manifest 后，仅重启这一项服务使 Node 重新加载 JSON
cp server/data/icon-manifest.json /opt/coc-api/data/icon-manifest.json
pm2 restart coc-api --update-env
```

图标产物不要提交仓库（`server/public/icons/` 已被 gitignore）；服务器上的 `/opt/coc-api/public/icons/` 是自托管运行目录。

## 接口与实测

- `POST http://127.0.0.1:3100/api/cocApiService`，body `{ "action": "getIconManifest" }`：返回本地 manifest。
- `GET http://127.0.0.1:3100/icons/<manifest 相对路径>`：返回 PNG 图标，限制在图标根目录内，拒绝目录穿越和未知扩展名。
- 实测 manifest 返回版本 `heroes-equipment-pets-2026-12-16-v5`、224 项，`baseUrl` 为 `https://api.frost77r.cn/icons`，不含 `rainbow` 或魔法零食。
- 已按每个 manifest URL 实测 HTTP 200、PNG 响应和文件大小；每个分类至少抽查 2 项（默认徽章分类仅 1 项）。所有真实文件大小均明显大于原占位图。
- 静态路由设置 `Content-Type: image/png`、`Content-Length` 和 `Cache-Control: public, max-age=300`；manifest 版本负责客户端缓存换代。
