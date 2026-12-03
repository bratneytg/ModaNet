#!/usr/bin/env bash
# Actualiza ModaNet si hay cambios nuevos en GitHub. Lo ejecuta el temporizador
# modanet-update.timer cada 10 minutos (ver deploy/install-autoupdate.sh).
# También se puede lanzar a mano: ./deploy/auto-update.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# Evita dos actualizaciones a la vez.
exec 9>/tmp/modanet-update.lock
flock -n 9 || { echo "Ya hay una actualización en marcha"; exit 0; }

git fetch --quiet origin
LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse '@{u}')"

if [ "$LOCAL" = "$REMOTE" ] && [ "${1:-}" != "--force" ]; then
  exit 0   # nada nuevo
fi

echo "$(date -Is) Actualizando ${LOCAL:0:7} -> ${REMOTE:0:7}"
git merge --ff-only '@{u}'
git log --oneline "${LOCAL}..HEAD" | head -20

export GIT_SHA="$(git rev-parse --short HEAD)"
export BUILD_TIME="$(date -Is)"
docker compose up -d --build modanet
docker image prune -f >/dev/null 2>&1 || true
echo "$(date -Is) ModaNet actualizado a $GIT_SHA"
