#!/bin/bash
cd /home/ubuntu/coc/coc-proxy-api
set -a
source /home/ubuntu/.hermes/.env
set +a
export PORT=3001
export ADMIN_KEY="${ADMIN_KEY:-coc_admin_2026}"
exec node server.js
