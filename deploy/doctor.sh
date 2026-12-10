#!/usr/bin/env bash
# Revisa ModaNet en el servidor y arregla lo que encuentre, paso a paso:
# Docker, código, archivo .env, puertos, contenedores, base de datos, acceso desde
# internet (Tailscale Funnel) y actualización automática.
#
# Uso, desde la carpeta de ModaNet:   bash deploy/doctor.sh
# No borra datos: si la contraseña de la base de datos no coincide, la corrige dentro de Postgres.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

FUNNEL_PORT="${FUNNEL_PORT:-10000}"

ok() { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
bad() { printf '  \033[31m✘\033[0m %s\n' "$*"; }
step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() {
  bad "$*"
  printf '\nCopia todo lo que ha salido en pantalla y pégaselo a Claude.\n'
  exit 1
}

SUDO=""
[ "$(id -u)" -ne 0 ] && SUDO="sudo"

# ---------------------------------------------------------------------------
step "1. Docker"
if ! command -v docker >/dev/null 2>&1; then
  die "Docker no está instalado. Instálalo con: curl -fsSL https://get.docker.com | sudo sh"
fi
if ! docker info >/dev/null 2>&1 && ! $SUDO docker info >/dev/null 2>&1; then
  warn "Docker está parado; lo arranco"
  $SUDO systemctl enable --now docker >/dev/null 2>&1 || true
  sleep 3
fi
if docker info >/dev/null 2>&1; then
  D="docker"
elif $SUDO docker info >/dev/null 2>&1; then
  D="$SUDO docker"
  if [ -n "$SUDO" ] && ! id -nG "${USER:-$(id -un)}" | grep -qw docker; then
    $SUDO usermod -aG docker "${USER:-$(id -un)}" && warn "Te he añadido al grupo docker (tendrá efecto al volver a entrar por SSH)"
  fi
else
  die "Docker no responde. Prueba: sudo systemctl status docker"
fi
$D compose version >/dev/null 2>&1 || die "Falta el plugin 'docker compose'. Instálalo con: sudo apt install docker-compose-plugin"
ok "Docker funcionando"
DC() { $D compose "$@"; }

# ---------------------------------------------------------------------------
step "2. Código"
if git rev-parse --git-dir >/dev/null 2>&1; then
  git fetch --quiet origin 2>/dev/null || warn "No pude conectar con GitHub; sigo con el código que hay"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git stash push --quiet -m "doctor $(date -Is)" && warn "Había cambios locales en archivos del repositorio; los he guardado con 'git stash'"
  fi
  if git merge --ff-only --quiet '@{u}' 2>/dev/null; then
    ok "Código al día ($(git log -1 --format='%h %s' | cut -c1-70))"
  else
    git reset --quiet --hard '@{u}' 2>/dev/null && ok "Código puesto igual que GitHub" || warn "No pude actualizar el código"
  fi
else
  warn "Esta carpeta no es un repositorio git; no puedo actualizar el código"
fi

# ---------------------------------------------------------------------------
step "3. Configuración (.env)"
[ -f .env ] || { cp .env.example .env && warn "No había .env: creado a partir de .env.example"; }
getenv() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | tr -d '"'"'"'\r'; }
setenv() {
  if grep -qE "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else printf '%s=%s\n' "$1" "$2" >>.env; fi
}
secret() { openssl rand -base64 "$1" 2>/dev/null | tr -dc 'A-Za-z0-9' | head -c "$2" || head -c 200 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c "$2"; }

if [ "$(getenv JWT_SECRET | wc -c)" -lt 33 ]; then
  setenv JWT_SECRET "$(secret 64 64)"
  warn "JWT_SECRET faltaba o era corto: generado uno nuevo (tendrás que volver a iniciar sesión)"
else
  ok "JWT_SECRET correcto"
fi
if [ -z "$(getenv PANEL_PASSWORD)" ]; then
  PANEL_PW="$(secret 24 16)"
  setenv PANEL_PASSWORD "$PANEL_PW"
  warn "El panel no tenía contraseña. Nueva contraseña del panel: $PANEL_PW"
else
  ok "Contraseña del panel definida"
fi
if [ -z "$(getenv POSTGRES_PASSWORD)" ]; then
  setenv POSTGRES_PASSWORD "$(secret 32 24)"
  warn "POSTGRES_PASSWORD estaba vacía: generada"
fi
if [ -z "$(getenv ANTHROPIC_API_KEY)" ] && [ -z "$(getenv OPENAI_API_KEY)" ]; then
  warn "No hay clave de IA en .env (puedes ponerla desde el panel). Sin ella se usan reglas básicas."
fi

# ---------------------------------------------------------------------------
step "4. Puertos"
DC stop modanet >/dev/null 2>&1 || true
port_busy() { ss -ltnH 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"; }
pick_port() {
  local p="$1"
  while port_busy "$p"; do p=$((p + 1)); done
  echo "$p"
}
APP_PORT="$(getenv MODANET_PORT)"
APP_PORT="${APP_PORT:-3000}"
OLD_APP_PORT="$APP_PORT"
if port_busy "$APP_PORT"; then
  NEW="$(pick_port 3100)"
  warn "El puerto $APP_PORT lo usa otro programa ($(ss -ltnpH "sport = :$APP_PORT" 2>/dev/null | grep -o 'users:(("[^"]*' | cut -d'"' -f2 | head -1)); ModaNet usará el $NEW"
  APP_PORT="$NEW"
fi
setenv MODANET_PORT "$APP_PORT"
PANEL_HOST_PORT="$(getenv PANEL_PORT)"
PANEL_HOST_PORT="${PANEL_HOST_PORT:-3001}"
if port_busy "$PANEL_HOST_PORT" || [ "$PANEL_HOST_PORT" = "$APP_PORT" ]; then
  NEW="$(pick_port $((APP_PORT + 1)))"
  warn "El puerto del panel $PANEL_HOST_PORT está ocupado; el panel usará el $NEW"
  PANEL_HOST_PORT="$NEW"
fi
setenv PANEL_PORT "$PANEL_HOST_PORT"
ok "App en el puerto $APP_PORT y panel en el $PANEL_HOST_PORT"

# ---------------------------------------------------------------------------
step "5. Compilar y arrancar (puede tardar unos minutos la primera vez)"
export GIT_SHA BUILD_TIME
GIT_SHA="$(git rev-parse --short HEAD 2>/dev/null || echo local)"
BUILD_TIME="$(date -Is)"
if ! DC up -d --build >/tmp/modanet-build.log 2>&1; then
  tail -n 40 /tmp/modanet-build.log
  die "Falló la compilación o el arranque (log completo en /tmp/modanet-build.log)"
fi
ok "Contenedores arrancados"

healthy() { curl -fsS -m 5 "http://127.0.0.1:$APP_PORT/api/health" >/dev/null 2>&1; }
wait_healthy() {
  for _ in $(seq 1 45); do
    healthy && return 0
    sleep 2
  done
  return 1
}

if ! wait_healthy; then
  LOGS="$(DC logs --tail 120 modanet 2>&1)"
  if grep -qiE 'password authentication failed|autenticaci.n password fall' <<<"$LOGS"; then
    warn "La contraseña de la base de datos no coincide con la de .env; la corrijo sin borrar nada"
    PGPW="$(getenv POSTGRES_PASSWORD)"
    DC exec -T db psql -U modanet -d postgres -v ON_ERROR_STOP=1 \
      -c "ALTER USER modanet WITH PASSWORD '${PGPW//\'/\'\'}';" >/dev/null ||
      die "No pude cambiar la contraseña dentro de Postgres"
    DC restart modanet >/dev/null 2>&1
    wait_healthy || { DC logs --tail 60 modanet; die "ModaNet sigue sin arrancar"; }
  elif grep -qiE 'database "modanet" does not exist|role "modanet" does not exist' <<<"$LOGS"; then
    warn "La base de datos está incompleta; la creo"
    DC exec -T db sh -c 'createuser -U postgres modanet 2>/dev/null; createdb -U postgres -O modanet modanet 2>/dev/null; true'
    DC restart modanet >/dev/null 2>&1
    wait_healthy || { DC logs --tail 60 modanet; die "ModaNet sigue sin arrancar"; }
  else
    printf '%s\n' "$LOGS" | tail -n 50
    die "ModaNet no arranca"
  fi
fi
ok "ModaNet responde en http://127.0.0.1:$APP_PORT"
LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"

# ---------------------------------------------------------------------------
step "6. Acceso desde internet (Tailscale Funnel, puerto $FUNNEL_PORT)"
PUBLIC_URL=""
if ! command -v tailscale >/dev/null 2>&1; then
  warn "Tailscale no está instalado: la app sólo funcionará dentro de tu red (http://$LAN_IP:$APP_PORT)"
else
  HOST="$(tailscale status --json 2>/dev/null | python3 -c 'import json,sys; print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))' 2>/dev/null)"
  if [ -z "$HOST" ]; then
    warn "Tailscale no está conectado. Ejecuta: sudo tailscale up"
  else
    STATUS="$($SUDO tailscale funnel status 2>&1)"
    TARGET="http://127.0.0.1:$APP_PORT"
    # Qué hay ahora publicado en ese puerto (puede ser otra app tuya, p. ej. Chivo).
    CURRENT="$(grep -A3 "$HOST:$FUNNEL_PORT" <<<"$STATUS" | grep -oE 'http://[^ ]+' | head -1)"
    if [ "$CURRENT" = "$TARGET" ]; then
      ok "Funnel ya publicado: https://$HOST:$FUNNEL_PORT → $TARGET"
      PUBLIC_URL="https://$HOST:$FUNNEL_PORT"
    elif [ -n "$CURRENT" ] && [ "$CURRENT" != "http://127.0.0.1:$OLD_APP_PORT" ] && [ "${FORCE_FUNNEL:-0}" != 1 ]; then
      warn "El puerto $FUNNEL_PORT de Funnel lo usa otra app ($CURRENT). No lo toco para no dejarla sin acceso."
      warn "Funnel sólo admite los puertos 443, 8443 y 10000. Mueve esa app a otro de ellos o, para dárselo a ModaNet:"
      warn "  FORCE_FUNNEL=1 bash deploy/doctor.sh"
    else
      $SUDO tailscale funnel --https="$FUNNEL_PORT" off >/dev/null 2>&1 || true
      if OUT="$($SUDO tailscale funnel --bg --https="$FUNNEL_PORT" "$TARGET" 2>&1)"; then
        ok "Funnel publicado: https://$HOST:$FUNNEL_PORT → $TARGET"
        PUBLIC_URL="https://$HOST:$FUNNEL_PORT"
      else
        printf '%s\n' "$OUT"
        warn "No pude activar Funnel. Si arriba sale un enlace, ábrelo para permitir Funnel en tu tailnet y vuelve a ejecutar este script."
      fi
    fi
    if [ -n "$PUBLIC_URL" ] && curl -fsS -m 15 "$PUBLIC_URL/api/health" >/dev/null 2>&1; then
      ok "Accesible desde internet: $PUBLIC_URL"
    elif [ -n "$PUBLIC_URL" ]; then
      warn "Desde el propio servidor no puedo comprobar $PUBLIC_URL (es normal a veces). Ábrelo en el móvil con datos móviles."
    fi
  fi
fi

# ---------------------------------------------------------------------------
step "7. Actualización automática desde GitHub"
if systemctl is-active --quiet modanet-update.timer 2>/dev/null; then
  ok "Activa (cada 10 minutos)"
else
  if $SUDO bash deploy/install-autoupdate.sh >/dev/null 2>&1; then
    ok "Instalada (cada 10 minutos)"
  else
    warn "No pude instalarla. Prueba: sudo bash deploy/install-autoupdate.sh"
  fi
fi
if [ -r /etc/modanet/update.conf ]; then
  SIG="$(sed -n 's/^SIGNATURES=//p' /etc/modanet/update.conf | tail -n1)"
  ok "Protección de actualizaciones: firmas=${SIG:-warn}, pruebas de GitHub y comprobación de librerías (sudo ./deploy/trust.sh status)"
  [ "${SIG:-warn}" = enforce ] || warn "Las firmas solo avisan. Para exigirlas: sudo ./deploy/trust.sh add-ssh ~/.ssh/id_ed25519.pub tu@correo && sudo ./deploy/trust.sh mode enforce"
else
  warn "Falta la configuración de seguridad de las actualizaciones. Ejecuta: sudo bash deploy/install-autoupdate.sh"
fi
BADC="${XDG_STATE_HOME:-$HOME/.local/state}/modanet/bad-commits"
[ -s "$BADC" ] && warn "Hay actualizaciones rechazadas (último motivo: $(tail -n1 "$BADC" | cut -d' ' -f3-)). Detalle: tail -n 40 ${BADC%/bad-commits}/update.log"

# ---------------------------------------------------------------------------
step "Todo listo"
[ -n "$PUBLIC_URL" ] && echo "  App (móvil y fuera de casa): $PUBLIC_URL"
echo "  App en tu red:                http://$LAN_IP:$APP_PORT"
echo "  Panel de control (tu red):    http://$LAN_IP:$PANEL_HOST_PORT"
echo "  Versión:                      $GIT_SHA"
