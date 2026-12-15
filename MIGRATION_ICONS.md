# COC 图标迁移说明

## 当前状态

- 图标 manifest 已由后端本地提供：`server/data/icon-manifest.json`。
- 当前 197 个图标均为占位图，不是真实游戏图标；真实图标待项目负责人逐个核对确认后再提供。
- 占位图只用于先打通 manifest、缓存和静态资源链路，未下载或热链任何真实游戏图标。
- manifest 的 `baseUrl` 为 `https://api.frost77r.cn/icons`，版本为 `heroes-equipment-pets-2026-12-15-v4`。

## 生成占位图

生成脚本：`server/scripts/generate-placeholder-icons.js`。脚本只使用 Node 内置模块，按 manifest 清单生成分类配色的 PNG：普通图标为 160x160，默认部落徽章为 64x64。

```bash
# 在仓库根目录执行；生成到默认的 server/public/icons/（该目录被 gitignore）
node server/scripts/generate-placeholder-icons.js \
  --output server/public/icons \
  --default-badge images/default-badge.png

# 直接生成到后端运行目录（部署机执行）
node server/scripts/generate-placeholder-icons.js \
  --output /opt/coc-api/public/icons
```

脚本只创建缺失文件，不覆盖已有文件。manifest 中每个相对路径必须是安全的 `目录/文件.png` 格式；重复路径会失败。生成完成后，把 `server/public/icons/`（或指定目录）的产物同步到 `/opt/coc-api/public/icons/`。图标产物不提交进仓库。

## 替换为真实图标

负责人确认真实图标后，只需：

1. 用同名文件覆盖 `/opt/coc-api/public/icons/` 下对应占位图；不要修改前端页面逻辑，也不要改 manifest 中的相对路径。
2. 将 `server/data/icon-manifest.json` 的 `version` 递增 1（例如改为 `...-v5`），以便小程序缓存失效并重新拉取。
3. 提交 manifest 版本变更并同步 `server/`；如需让客户端使用新版本，重启 `coc-api`。

无需改 `baseUrl`，也无需开放新的公网端口。静态路由会返回正确的 PNG content type，并设置 `Cache-Control: public, max-age=300`；manifest 版本负责客户端缓存换代。

## 接口与安全

- `GET /icons/<manifest 相对路径>`：从 `/opt/coc-api/public/icons/` 提供图标，限制在图标根目录内，拒绝目录穿越和未知扩展名。
- `POST /api/cocApiService`，body `{ "action": "getIconManifest" }`：返回本地 manifest。
- 生产服务仍只监听 `127.0.0.1:3100`，本次未改动 `coc-proxy`、Metapi、muse2api 或小说进程。
