'use strict';
// PM2 配置：只绑 127.0.0.1:3100（.env 的 HOST/PORT），不对公网开放。
module.exports = {
  apps: [{
    name: 'coc-api',
    script: 'src/index.js',
    cwd: __dirname,
    interpreter: '/opt/node22/bin/node',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    max_memory_restart: '256M',
    node_args: '--max-old-space-size=256',
    env: { NODE_ENV: 'production' },
  }],
};
