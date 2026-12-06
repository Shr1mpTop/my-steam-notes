#!/bin/bash
# install-round2.sh — deploy STEAM·SKETCH (single-entry build) on the M11P
# Lives in the repo at web/scripts/install-round2.sh; push to phone /tmp:
#   python mssh.py --put web/scripts/install-round2.sh /tmp/install-round2.sh
# Then: proot-distro login debian --shared-tmp -- bash /tmp/install-round2.sh
set -e

echo "[1/5] extract tars"
rm -rf /tmp/dist-phone /tmp/dist-app
tar -xzf /tmp/steam-app-dist.tgz -C /tmp
tar -xzf /tmp/steam-showcase.tgz -C /tmp

echo "[2/5] refresh web root (/ = STEAM·SKETCH)"
mkdir -p /root/steam-notes/www-app
cd /root/steam-notes/www-app
# keep data/ (dashboard.json static copy the sketch app polls)
rm -rf assets favicon.svg fonts icons.svg index.html app.html sketch.html app
cp -r /tmp/dist-phone/* .

echo "[3/5] refresh /app/ copy"
mkdir -p /root/steam-notes/www-app/app
rm -rf /root/steam-notes/www-app/app/assets /root/steam-notes/www-app/app/fonts
cp /tmp/dist-app/index.html /root/steam-notes/www-app/app/index.html
cp -r /tmp/dist-app/assets /root/steam-notes/www-app/app/assets
cp -r /tmp/dist-app/fonts /root/steam-notes/www-app/app/fonts 2>/dev/null || true
cp /tmp/dist-app/favicon.svg /root/steam-notes/www-app/app/favicon.svg 2>/dev/null || true

echo "[4/5] restart services"
supervisorctl restart steam-api steam-collector >/dev/null 2>&1 || true
sleep 3

echo "[5/5] status"
supervisorctl status 2>/dev/null | grep -E "steam-api|steam-collector" || true
echo "PY_OK"
