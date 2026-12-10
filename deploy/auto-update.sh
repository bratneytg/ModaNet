#!/usr/bin/env bash
# Actualiza ModaNet desde GitHub de forma segura. Lo ejecuta modanet-update.timer cada 10 minutos
# (ver deploy/install-autoupdate.sh). También se puede lanzar a mano: ./deploy/auto-update.sh [--force]
#
# Antes de tocar nada que esté funcionando comprueba, en este orden:
#   1. que el repositorio y la rama son los esperados y que nadie ha modificado el código en el servidor;
#   2. que la historia solo avanza (si alguien la reescribe en GitHub, no se actualiza);
#   3. las firmas de cada commit nuevo (SIGNATURES=off|warn|enforce);
#   4. que las pruebas del repositorio (CI de GitHub) han pasado para ese commit;
#   5. al construir la imagen: librerías del registro oficial con integridad y firmas de npm (Dockerfile);
#   6. copia de seguridad de la base de datos si el commit trae migraciones;
#   7. que la nueva versión arranca y está sana; si no, vuelve a la anterior y recuerda el commit como malo.
# La configuración vive FUERA del repositorio (/etc/modanet/update.conf) para que un commit no pueda
# rebajar estas protecciones.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."

FORCE=0
[ "${1:-}" = "--force" ] && FORCE=1

# --------------------------------------------------------------------------- configuración
CONF="${MODANET_CONF:-/etc/modanet/update.conf}"
BRANCH=main
REMOTE_PIN=""                                   # expresión regular que debe cumplir la URL de origin
SIGNATURES=warn                                 # off | warn | enforce
ALLOWED_SIGNERS=/etc/modanet/allowed_signers    # firmas SSH de confianza
GNUPGHOME_DIR=/etc/modanet/gnupg                # claves GPG de confianza (p. ej. la de GitHub para fusiones web)
CI_GATE=auto                                    # auto | require | off
CI_REPO=""                                      # dueño/repo en GitHub (se deduce de origin)
CI_CHECKS="Tipos, tests y build"                # nombres de comprobaciones que deben pasar, separados por |
CI_API_BASE=https://api.github.com
GITHUB_TOKEN=""                                 # solo hace falta si el repositorio es privado
DEPS_CHECK=strict                               # strict | warn | off  (librerías al construir la imagen)
AUDIT_BLOCK=none                                # none | low | moderate | high | critical
HEALTH_TIMEOUT=300
KEEP_BACKUPS=5
MIN_FREE_MB=2048
DOCKER=docker

die() { echo "$(date -Is) ✗ $*" >&2; exit 1; }
log() { echo "$(date -Is) $*"; }

if [ -e "$CONF" ]; then
  read -r conf_owner conf_mode < <(stat -c '%u %a' "$CONF")
  { [ "$conf_owner" = 0 ] || [ "$conf_owner" = "$(id -u)" ]; } || die "$CONF no es de root ni tuyo: no me fío de él."
  [ $((8#$conf_mode & 8#022)) -eq 0 ] || die "$CONF se puede modificar por otros usuarios (chmod 644): no me fío de él."
  # shellcheck disable=SC1090
  . "$CONF"
fi
enum() { case " $2 " in *" ${!1} "*) ;; *) die "Valor no válido en $CONF: $1=${!1} (permitidos: $2)";; esac; }
num()  { [[ "${!1}" =~ ^[0-9]+$ ]] || die "Valor no válido en $CONF: $1=${!1} (debe ser un número)"; }
enum SIGNATURES "off warn enforce"
enum CI_GATE "auto require off"
enum DEPS_CHECK "strict warn off"
enum AUDIT_BLOCK "none low moderate high critical"
num HEALTH_TIMEOUT; num KEEP_BACKUPS; num MIN_FREE_MB

dc() { "$DOCKER" compose "$@"; }

# --------------------------------------------------------------------------- estado (fuera del repositorio)
STATE="${MODANET_STATE:-${XDG_STATE_HOME:-$HOME/.local/state}/modanet}"
mkdir -p "$STATE/backups"
chmod 700 "$STATE"
exec 9>"$STATE/update.lock"
flock -n 9 || { echo "Ya hay una actualización en marcha"; exit 0; }
touch "$STATE/update.log"
tail -n 500 "$STATE/update.log" > "$STATE/update.log.tmp" && mv "$STATE/update.log.tmp" "$STATE/update.log"
exec > >(tee -a "$STATE/update.log") 2>&1

BAD="$STATE/bad-commits"
is_bad()   { [ -f "$BAD" ] && grep -q "^$1 " "$BAD"; }
mark_bad() { echo "$1 $(date -Is) $2" >> "$BAD"; }

# --------------------------------------------------------------------------- 1. antes de empezar
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || die "Esto no es un repositorio git."
URL="$(git remote get-url origin)"
if [ -n "$REMOTE_PIN" ]; then
  shopt -s nocasematch
  [[ "$URL" =~ $REMOTE_PIN ]] || die "El origen ($URL) no es el esperado: no actualizo."
  shopt -u nocasematch
fi
[ "$(git rev-parse --abbrev-ref HEAD)" = "$BRANCH" ] || die "El servidor no está en la rama $BRANCH: no actualizo."
git diff --quiet HEAD -- || die "Hay cambios locales sin confirmar en el código del servidor: no actualizo (¿alguien lo ha tocado?)."
avail="$(df -Pm . | awk 'NR==2{print $4}')"
[ "$avail" -ge "$MIN_FREE_MB" ] || die "Queda poco espacio en disco (${avail} MB): no actualizo."
dc config -q || die "docker-compose.yml o .env no son válidos: no actualizo."

# --------------------------------------------------------------------------- 2. qué hay de nuevo
if ! GIT_TERMINAL_PROMPT=0 git fetch --quiet --no-tags origin "+refs/heads/$BRANCH:refs/remotes/origin/$BRANCH"; then
  log "No puedo contactar con GitHub; lo intento en la próxima vuelta."
  exit 0
fi
LOCAL="$(git rev-parse HEAD)"
REMOTE="$(git rev-parse "refs/remotes/origin/$BRANCH")"

if [ "$FORCE" = 0 ] && is_bad "$REMOTE"; then
  log "${REMOTE:0:7} está marcado como malo en este servidor ($(grep "^$REMOTE " "$BAD" | head -n1 | cut -d' ' -f3-)): lo salto. Con ./deploy/auto-update.sh --force se reintenta."
  exit 0
fi

deployed_sha() {
  local cid; cid="$(dc ps -q modanet 2>/dev/null | head -n1)"
  [ -n "$cid" ] || return 0
  "$DOCKER" inspect --format '{{range .Config.Env}}{{println .}}{{end}}' "$cid" 2>/dev/null | sed -n 's/^GIT_SHA=//p' | head -n1
}

MERGE=1
if [ "$LOCAL" = "$REMOTE" ]; then
  MERGE=0
  DEPLOYED="$(deployed_sha || true)"
  # Mismo commit: solo hay que desplegar si el contenedor en marcha es de otra versión
  # (por ejemplo una actualización anterior cuyo arranque falló después de bajar el código).
  if [ "$FORCE" = 0 ] && { [ -z "$DEPLOYED" ] || [ "$DEPLOYED" = "$(git rev-parse --short HEAD)" ]; }; then
    exit 0
  fi
else
  if ! git merge-base --is-ancestor "$LOCAL" "$REMOTE"; then
    if git merge-base --is-ancestor "$REMOTE" "$LOCAL"; then
      log "GitHub va por detrás de este servidor (${REMOTE:0:7} < ${LOCAL:0:7}): no hago nada."
    else
      mark_bad "$REMOTE" "historia reescrita"
      log "✗ La historia de $BRANCH en GitHub ha sido reescrita (${LOCAL:0:7} y ${REMOTE:0:7} divergen): no actualizo."
      exit 1
    fi
    exit 0
  fi
fi

if [ "$MERGE" = 1 ]; then
  log "Hay novedades: ${LOCAL:0:7} -> ${REMOTE:0:7}"
  RANGE="${LOCAL}..${REMOTE}"
  CHANGED="$(git diff --name-only "$LOCAL" "$REMOTE")"
else
  log "El código ya es ${REMOTE:0:7} pero en marcha hay ${DEPLOYED:-nada}: despliego."
  RANGE="-1 $REMOTE"
  CHANGED=""
fi

# --------------------------------------------------------------------------- 3. firmas
if [ "$SIGNATURES" != off ]; then
  [ -d "$GNUPGHOME_DIR" ] && export GNUPGHOME="$GNUPGHOME_DIR"
  unsigned=0
  while read -r sha st who; do
    if [ "$st" = G ]; then
      log "  ✓ ${sha:0:7} firmado por ${who:-?}"
    else
      unsigned=1
      log "  ✗ ${sha:0:7} sin firma de confianza (estado: $st)"
    fi
  done < <(git -c "gpg.ssh.allowedSignersFile=$ALLOWED_SIGNERS" log --format='%H %G? %GS' $RANGE 2>/dev/null)
  if [ "$unsigned" = 1 ]; then
    if [ "$SIGNATURES" = enforce ]; then
      mark_bad "$REMOTE" "commits sin firma de confianza"
      die "Hay commits sin firma de confianza y SIGNATURES=enforce: no actualizo."
    fi
    log "  (aviso: SIGNATURES=warn, sigo adelante; con 'sudo ./deploy/trust.sh mode enforce' se exigirían)"
  fi
fi

# --------------------------------------------------------------------------- 4. pruebas de GitHub (CI)
ci_state() {   # success | pending | failure | norun | unknown
  local slug="$CI_REPO"
  if [ -z "$slug" ]; then
    slug="$(printf '%s' "$URL" | sed -nE 's#^.*github\.com[:/]([^/]+/[^/]+)$#\1#p' | sed -E 's#\.git$##')"
  fi
  [ -n "$slug" ] || { echo unknown; return; }
  command -v python3 >/dev/null 2>&1 || { echo unknown; return; }
  local hdr=(-H 'Accept: application/vnd.github+json')
  [ -n "$GITHUB_TOKEN" ] && hdr+=(-H "Authorization: Bearer $GITHUB_TOKEN")
  local body
  body="$(curl -fsS -m 20 "${hdr[@]}" "$CI_API_BASE/repos/$slug/commits/$REMOTE/check-runs" 2>/dev/null)" || { echo unknown; return; }
  printf '%s' "$body" | python3 -c '
import json, sys
names = [n.strip() for n in sys.argv[1].split("|") if n.strip()]
try:
    runs = [r for r in json.load(sys.stdin).get("check_runs", []) if r.get("name") in names]
except Exception:
    print("unknown"); sys.exit()
if not runs: print("norun")
elif any(r.get("status") != "completed" for r in runs): print("pending")
elif all(r.get("conclusion") in ("success", "skipped", "neutral") for r in runs): print("success")
else: print("failure")
' "$CI_CHECKS"
}

if [ "$CI_GATE" != off ]; then
  CI="$(ci_state)"
  age=$(( $(date +%s) - $(git log -1 --format=%ct "$REMOTE") ))
  case "$CI" in
    success) log "  ✓ Las pruebas de GitHub han pasado para ${REMOTE:0:7}" ;;
    failure)
      mark_bad "$REMOTE" "las pruebas de GitHub fallaron"
      die "Las pruebas de GitHub han fallado para ${REMOTE:0:7}: no actualizo." ;;
    pending) log "Las pruebas de GitHub para ${REMOTE:0:7} aún no han terminado: espero a la próxima vuelta."; exit 0 ;;
    *)
      if [ "$CI" = norun ] && [ "$age" -lt 900 ]; then
        log "Aún no hay pruebas de GitHub para ${REMOTE:0:7} (commit de hace ${age}s): espero a la próxima vuelta."; exit 0
      fi
      if [ "$CI_GATE" = require ]; then
        log "No he podido confirmar las pruebas de GitHub ($CI) y CI_GATE=require: no actualizo."; exit 1
      fi
      log "  (aviso: no he podido confirmar las pruebas de GitHub ($CI); sigo adelante)" ;;
  esac
fi

# --------------------------------------------------------------------------- 5. qué toca
echo "$CHANGED" | grep -qE '(^|/)package(-lock)?\.json$' && log "  · cambian las librerías: se verifican al construir (integridad y firmas de npm)"
echo "$CHANGED" | grep -qE '^(deploy/|\.github/|Dockerfile$|docker-compose\.yml$)' && log "  · cambia el propio despliegue (scripts, Docker o CI)"
MIGRATIONS=0
echo "$CHANGED" | grep -qE '^apps/api/drizzle/.*\.sql$' && MIGRATIONS=1

# --------------------------------------------------------------------------- 6. copia de seguridad
if [ "$MIGRATIONS" = 1 ]; then
  if [ -n "$(dc ps -q db 2>/dev/null | head -n1)" ]; then
    out="$STATE/backups/modanet-$(date +%Y%m%d-%H%M%S)-${LOCAL:0:7}.sql.gz"
    if dc exec -T db pg_dump -U modanet modanet | gzip > "$out"; then
      log "  · copia de la base de datos: $out"
      ls -1t "$STATE"/backups/*.sql.gz 2>/dev/null | tail -n +$((KEEP_BACKUPS + 1)) | xargs -r rm --
    else
      rm -f "$out"
      die "No he podido hacer la copia de la base de datos antes de la migración: no actualizo."
    fi
  else
    log "  (aviso: la base de datos no está en marcha; sin copia previa)"
  fi
fi

# --------------------------------------------------------------------------- 7. desplegar con vuelta atrás
PREV=""
if [ "$MERGE" = 1 ]; then
  PREV="$LOCAL"
else
  [ -f "$STATE/last-good" ] && PREV="$(cat "$STATE/last-good")"
  git cat-file -e "${PREV:-x}^{commit}" 2>/dev/null || PREV=""
fi

go_back() {
  [ -n "$PREV" ] || { log "No tengo una versión anterior buena a la que volver; el contenedor anterior sigue como estaba si no llegó a reemplazarse."; return 0; }
  log "Vuelvo a ${PREV:0:7}"
  git reset --hard --quiet "$PREV"
  GIT_SHA="$(git rev-parse --short HEAD)" BUILD_TIME="$(date -Is)" dc up -d --build modanet || log "✗ Tampoco he podido recuperar ${PREV:0:7}; revisa: bash deploy/doctor.sh"
}

wait_healthy() {
  local deadline=$((SECONDS + HEALTH_TIMEOUT)) cid st
  while [ "$SECONDS" -lt "$deadline" ]; do
    cid="$(dc ps -q modanet 2>/dev/null | head -n1)"
    st="$("$DOCKER" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$cid" 2>/dev/null || echo none)"
    case "$st" in
      healthy|running) return 0 ;;
      unhealthy) return 1 ;;
    esac
    sleep "${MODANET_POLL:-5}"
  done
  return 1
}

[ "$MERGE" = 1 ] && git merge --ff-only --quiet "$REMOTE"
export GIT_SHA="$(git rev-parse --short HEAD)"
export BUILD_TIME="$(date -Is)"
export DEPS_CHECK AUDIT_BLOCK

log "Construyendo ${GIT_SHA} (el contenedor actual sigue funcionando mientras tanto)..."
if ! dc build modanet; then
  mark_bad "$REMOTE" "falló la construcción (librerías, tipos o build)"
  [ "$MERGE" = 1 ] && git reset --hard --quiet "$LOCAL"
  die "La construcción de ${REMOTE:0:7} ha fallado (revisa el aviso de arriba): sigo con la versión anterior."
fi

dc up -d modanet
if wait_healthy; then
  echo "$REMOTE" > "$STATE/last-good"
  "$DOCKER" image prune -f >/dev/null 2>&1 || true
  log "✓ ModaNet actualizado a $GIT_SHA"
else
  mark_bad "$REMOTE" "la nueva versión no arrancó sana"
  log "✗ La versión ${GIT_SHA} no ha arrancado bien en ${HEALTH_TIMEOUT}s."
  dc logs --tail 30 modanet 2>&1 || true
  go_back
  exit 1
fi
