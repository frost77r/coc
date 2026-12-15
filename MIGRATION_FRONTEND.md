# 小程序前端自有后端迁移记录

## 迁移内容

- 新增 `utils/api.js`，统一通过 `wx.request` POST 到 `https://api.frost77r.cn/api/<函数名>`，自动读取 `authToken` 并发送 Bearer 请求头，返回 `{ result: res.data }` 兼容原调用方。
- `pages/` 下所有原 `wx.cloud.callFunction` 调用改为 `callApi`，保留原有请求体、`res.result` 读取方式、成功/失败/完成回调和页面业务逻辑。
- `utils/cloud.js` 保留 `callCloud(name, data)` 导出签名，内部改走 `callApi`。
- `utils/request.js` 保留 `callCloud`、`safeCall`、`batchCall` 导出和重试、超时、加载提示行为，底层改走 `callApi`。
- `utils/cocIconService.js`、`utils/warStatus.js` 的接口请求改走 `callApi`。
- `app.js` 删除云开发初始化；启动时调用 `wx.login` 和 `/api/auth/login`，成功后保存 `authToken` 与 `openid`。登录失败不阻塞启动，并静默重试一次。

## 替换统计

- 原前端 JS 共发现 **81 处** `wx.cloud.callFunction`。
- 已替换 **81 处**：页面和页面工具 78 处，`utils/cloud.js`、`utils/request.js`、`utils/cocIconService.js` 各 1 处；`utils/warStatus.js` 的封装调用也已迁移。
- 前端代码范围（`pages/`、`utils/`、`app.js` 等）已无 `wx.cloud` 残留；`cloudfunctions/` 未修改。

## 特殊处理与遗留问题

- `utils/request.js` 原有的 `config.timeout` 映射为 `callApi` 的第三个参数，未改变对外调用签名。
- `utils/cocIconService.js` 原来使用云函数的 success/fail 回调，改为 Promise 链并保留 manifest 校验、fallback 和错误处理。
- `app.js` 的登录接口使用独立的 `wx.request`，因为它是 `/api/auth/login`，不是函数名路由；失败按要求仅重试一次且静默处理。
- 未发现无法替换的前端调用形态，也未改动页面 UI、样式或业务处理逻辑。
- `README.md`、`prompt.md` 中仍有历史迁移说明中的 `wx.cloud` 文本；它们不属于本次允许修改的前端代码范围，未改动。

## 验证

- 所有前端 JavaScript 文件均通过 `node --check`。
- 通过静态搜索确认 `pages/`、`components/`、`utils/`、`custom-tab-bar/` 和 `app.js` 无 `wx.cloud` 调用。
