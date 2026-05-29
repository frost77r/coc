#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const envFile = '/opt/coc-proxy/.env';
if (!fs.existsSync(envFile)) { console.error('ERROR: .env not found'); process.exit(1); }

let cocKey = '';
for (const line of fs.readFileSync(envFile, 'utf8').split('\n')) {
  const idx = line.indexOf('=');
  if (idx > 0 && line.substring(0, idx) === 'COC_API_KEY') {
    cocKey = line.substring(idx + 1).trim();
    break;
  }
}

if (!cocKey || cocKey.length < 10) { console.error('ERROR: COC_API_KEY missing'); process.exit(1); }

process.env.PORT = '3001';
fs.writeFileSync(path.join(__dirname, '.apikey'), cocKey);
console.log('Key length:', cocKey.length, '| PORT: 3001');
require('./server.js');
