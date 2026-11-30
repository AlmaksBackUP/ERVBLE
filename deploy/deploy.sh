#!/usr/bin/env bash
# Ažuriranje ERVBLE na serveru:  bash deploy/deploy.sh   (ili --bez-pull za trenutno izabranu verziju)
set -euo pipefail
cd "$(dirname "$0")/.."

# poseban Node 22 samo za ERVBLE (ne dira nvm/Node ostalih aplikacija)
ORIG_PATH=$PATH   # pm2 se poziva sa starim PATH-om, isto kao za ostale aplikacije
if [[ -x /opt/ervbl-node/current/bin/node ]]; then export PATH=/opt/ervbl-node/current/bin:$PATH; fi
echo "== node $(node -v)"

if [[ "${1:-}" != "--bez-pull" ]]; then
  echo "== git pull"
  git pull --ff-only
fi

echo "== server: zavisnosti"
(cd server && npm ci --omit=dev)

echo "== klijent: zavisnosti i build"
(cd client && npm ci && npm run build)

echo "== baza: nove tabele/kolone (podaci ostaju)"
(cd server && npm run db:init)

echo "== pm2: restart"
# samo aplikacija iz ecosystem fajla (ervbl); ostale pm2 aplikacije se ne diraju
PATH="$ORIG_PATH" pm2 startOrReload deploy/ecosystem.config.cjs

sleep 3
PORT=$(grep -E '^PORT=' server/.env | cut -d= -f2 | tr -d "'\"" || true); PORT=${PORT:-3001}
SEMA=http; grep -qE '^HTTPS_CERT=.+' server/.env && SEMA=https
if curl -kfsS "$SEMA://localhost:$PORT/api/auth/config" > /dev/null; then
  echo "OK: ERVBLE radi ($(git log -1 --format='%h %s'))"
else
  echo "GREŠKA: server ne odgovara - pogledaj: pm2 logs ervbl --lines 50"
  exit 1
fi
