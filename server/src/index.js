'use strict';
const http = require('http');
const config = require('./config');
const { route } = require('./router');
const { initDatabase } = require('./db');
const { handlers } = require('./handlers');

initDatabase();

// 配置了微信订阅模板 ID 时，自动开启轻量定时巡检（每 2 分钟检查到期升级并合并推送）
let reminderTimer = null;
let reminderBusy = false;
if (config.wxSubscribeTemplateId && process.env.DISABLE_REMINDER_LOOP !== '1') {
  reminderTimer = setInterval(() => {
    if (reminderBusy || shuttingDown) return;
    reminderBusy = true;
    handlers.reminderService({ action: 'dispatchDueReminders', internal: true, data: {} })
      .then((res) => {
        if (res && res.sentCount > 0) {
          console.log(`[reminder-loop] dispatched=${res.sentCount} expired=${res.expiredCount || 0}`);
        }
      })
      .catch((err) => console.warn('[reminder-loop] error:', err.message))
      .finally(() => { reminderBusy = false; });
  }, config.reminderPollIntervalMs);
  if (typeof reminderTimer.unref === 'function') reminderTimer.unref();
}

const server = http.createServer((req, res) => {
  route(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) { res.writeHead(500); res.end('internal error'); }
  });
});

server.requestTimeout = 30_000;
server.headersTimeout = 10_000;
server.keepAliveTimeout = 5_000;

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  if (reminderTimer) { clearInterval(reminderTimer); reminderTimer = null; }
  console.log(`${signal}: draining HTTP server`);
  const forceExit = setTimeout(() => process.exit(1), 10_000);
  forceExit.unref();
  server.close((err) => {
    clearTimeout(forceExit);
    if (err) { console.error('HTTP server shutdown failed:', err); process.exitCode = 1; }
    else process.exitCode = 0;
  });
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

server.listen(config.port, config.host, () => {
  console.log(`coc-server listening on http://${config.host}:${config.port}`);
});
