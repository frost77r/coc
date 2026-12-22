'use strict';
const http = require('http');
const config = require('./config');
const { route } = require('./router');
const { initDatabase } = require('./db');

initDatabase();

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
