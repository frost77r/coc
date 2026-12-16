# COC 图标迁移说明

## 当前状态

- 真实图标已部署到自托管后端 `/opt/coc-api/public/icons/`，由 `coc-api` 的 `/icons/*` 静态路由提供。
- manifest 位于 `server/data/icon-manifest.json`，当前版本为 `heroes-equipment-pets-2026-12-16-v6-webp`，共 224 项（含 1 个默认部落徽章）。真实素材图标使用 WebP；默认徽章保留 PNG 兼容前端硬编码路径。
- manifest 的 `baseUrl` 保持为 `https://api.frost77r.cn/icons`；版本号已递增，用于刷新小程序端 manifest 和图标缓存。
- 本次实际部署 223 个 WebP 图标及 1 个 PNG 默认徽章；候选 WebP 总大小约 2.4 MB，图标二进制不提交仓库，保留在服务器自托管目录；仓库仅保留 `images/default-badge.png`、manifest、部署脚本和说明。此前 224 个 PNG 共 12,117,215 bytes（约 11.55 MiB）。
- `rainbow` 条目已删除；魔法零食未加入 manifest，也未部署。
- 后端仍只监听 `127.0.0.1:3100`；本次未改动 `coc-proxy`、Metapi、muse2api、小说进程或 PostgreSQL。

## 来源与清单

- 真实图标以 ClashKing Assets 为主，候选清单和来源记录在部署机 `/root/coc-icons/icon-list.json`。
- `Blizzard Axe` 使用 Goblins Farm COC Wiki 的图标（ClashKing 暂无该项）。
- 新增并纳入 manifest 的内容包括 squads、guardians、19 本及 19 本驻防外观、th19 建筑/防御和新增装备、法术等。
- manifest 中真实图标路径以 `.webp` 结尾；部署脚本从候选目录直接复制 WebP，不转码，并清除对应旧 PNG。小程序 tab 图标和默认部落徽章存在硬编码 PNG 路径，均不属于该 manifest；默认徽章 PNG 保留。静态路由按扩展名返回正确 MIME。

## 20 项存疑内容

负责人已确认按当前候选版本部署，20 项存疑不再阻塞上线：

- 夜世界相关 12 项：`babydragon`（夜世界飞龙宝宝与主村同图）以及 11 个夜世界联赛徽章（`brass`、`emerald`、`iron`、`platinum`、`ruby`、`steel`、`stone`、`titanium`、`wood`、`clay`、`copper`）；徽章候选采用带数字标记的 1 档图。
- 功能图标 7 项：`battle`、`clan-cwl`、`clan-war`、`league_i`、`league_ii`、`league_iii`、`lv-bg`；按当前候选图标部署。
- 默认徽章 1 项：`default-badge`；使用候选游戏内盾牌图标，并同步到仓库 `images/default-badge.png`。

## 生成与部署

真实图标部署脚本：`server/scripts/deploy-real-icons.py`。脚本直接复制 WebP，并严格校验候选清单、manifest 路径和 224 项数量；默认徽章要求已有 PNG 兼容文件。

```bash
# 在部署机执行；二进制写入后端目录，默认徽章 PNG 保留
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
- `GET http://127.0.0.1:3100/icons/<manifest 相对路径>`：按扩展名返回 WebP 或 PNG 图标，限制在图标根目录内，拒绝目录穿越和未知扩展名。
- 部署后 manifest 返回版本 `heroes-equipment-pets-2026-12-16-v6-webp`、224 项，`baseUrl` 为 `https://api.frost77r.cn/icons`，不含 `rainbow` 或魔法零食。
- 实测应按每个 manifest URL 检查 HTTP 200、WebP/PNG 响应和文件大小；每个分类至少抽查 2 项（默认徽章分类仅 1 项）。所有真实文件大小均明显大于原占位图。
- 静态路由按扩展名设置正确 `Content-Type`、`Content-Length` 和 `Cache-Control: public, max-age=300`；manifest 版本负责客户端缓存换代。
