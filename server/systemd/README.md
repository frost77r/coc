# Scheduled maintenance deployment

These units call `server/scripts/scheduled-maintenance.js` directly. They do not start an HTTP listener or expose a port. Deploy the script with the server code at `/opt/coc-api/scripts/scheduled-maintenance.js` and install the four unit files below into `/etc/systemd/system/`.

The current deployment units run as `root:root` because this host has no `coc-api` OS account; they still only invoke the local script and do not expose a listener. On a host with a dedicated service account, change `User` and `Group` to that account and ensure it can read the application and `.env`, and write `/opt/coc-api/data`. The app loads its configuration from `/opt/coc-api/.env` via `EnvironmentFile`.

```sh
sudo cp /opt/coc-api/systemd/coc-maintenance-{warm,close-expired}.{service,timer} /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now coc-maintenance-warm.timer coc-maintenance-close-expired.timer
systemctl list-timers 'coc-maintenance-*'
```

`coc-maintenance-warm.timer` runs at minute 00 and 30 each hour. `coc-maintenance-close-expired.timer` runs daily at 00:05 in `Asia/Shanghai` (CST), regardless of the host's local timezone. `Persistent=true` lets systemd run a missed occurrence after downtime. Check execution with `journalctl -u coc-maintenance-warm.service` and `journalctl -u coc-maintenance-close-expired.service`.
