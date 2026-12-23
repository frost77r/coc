# COC万能助手（frost助手）

非官方部落冲突 (Clash of Clans) 玩家工具箱微信小程序，个人主体。

## 架构（自托管，2026-12 迁移完成）

小程序前端经 wx.request 调用 https://api.frost77r.cn/api/ 下的接口，
到自有服务器 coc-api（Node 22，PM2，只绑 127.0.0.1:3100），
数据存 SQLite，Clash 数据经 coc-proxy，联赛战况经 ClashKing v2。

- 前端：原生微信小程序（WXML/WXSS/JS），39 页、5 Tab；utils/api.js 的 callApi 统一请求，wx.login 换 token 后带 Bearer 调用。
- 后端：server/ 单个 Node 服务（近零依赖，手写 HTTP），12 个 service、121 个 action，SQLite（WAL）存储，图标自托管 WebP。
- 原 CloudBase 云函数已于 2026-12-23 移除，历史版本见 Git 记录。
- 密钥只放在服务器 .env，不进仓库、不进前端。

## 文档

- MIGRATION_FRONTEND.md / MIGRATION_BACKEND.md / MIGRATION_ICONS.md：迁移记录
- OPTIMIZATION.md：Node 22、备份、测试与硬化说明

> 图标素材署名：ClashKing Assets（主要来源）；Blizzard Axe 图标来自 Goblins Farm COC Wiki。
