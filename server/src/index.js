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

server.listen(config.port, config.host, () => {
  console.log(`coc-server listening on http://${config.host}:${config.port}`);
});
