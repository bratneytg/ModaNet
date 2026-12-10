#!/usr/bin/env bash
# Prueba de extremo a extremo del actualizador (deploy/auto-update.sh) con un "docker" de mentira y
# repositorios git temporales. Ejecutar:  bash deploy/tests/update.test.sh
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
ROOT="$(mktemp -d)"
trap 'rm -rf "$ROOT"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=Test GIT_AUTHOR_EMAIL=t@t.dev GIT_COMMITTER_NAME=Test GIT_COMMITTER_EMAIL=t@t.dev
export MODANET_POLL=0

PASS=0; FAIL=0
check() { # check "descripción" comando...
  local d="$1"; shift
  if "$@" >/dev/null 2>&1; then PASS=$((PASS+1)); echo "  ✓ $d"; else FAIL=$((FAIL+1)); echo "  ✗ $d"; fi
}
no() { ! "$@"; }

# --- docker de mentira ------------------------------------------------------
make_fake_docker() {
cat > "$T/bin/docker" <<FAKE
#!/usr/bin/env bash
F="$T/fake"; echo "\$*" >> "$T/docker.log"
case "\$1 \$2" in
  "compose config") exit 0 ;;
  "compose build") [ -e "\$F/build_fail" ] && { echo "build roto" >&2; exit 1; }; exit 0 ;;
  "compose up") if [[ " \$* " == *" --build "* ]] && [ -e "\$F/build_fail" ]; then exit 1; fi; echo "\${GIT_SHA:-}" > "\$F/deployed"; exit 0 ;;
  "compose ps") [[ " \$* " == *" db "* ]] && echo dbid || echo appid; exit 0 ;;
  "compose exec") echo "-- volcado"; exit 0 ;;
  "compose logs") echo "log de la app"; exit 0 ;;
  "image prune") exit 0 ;;
esac
if [ "\$1" = inspect ]; then
  if [[ "\$*" == *Config.Env* ]]; then [ -s "\$F/deployed" ] && echo "GIT_SHA=\$(cat "\$F/deployed")"; exit 0; fi
  cat "\$F/health"; exit 0
fi
exit 0
FAKE
chmod +x "$T/bin/docker"
}

# --- entorno nuevo: origin, copia de trabajo y "servidor" --------------------
new_env() {
  T="$ROOT/$1"; mkdir -p "$T/bin" "$T/fake" "$T/api"
  echo healthy > "$T/fake/health"
  make_fake_docker
  git init -q --bare -b main "$T/origin.git"
  git init -q -b main "$T/work"
  mkdir -p "$T/work/deploy" "$T/work/apps/api/drizzle"
  cp "$REPO/deploy/auto-update.sh" "$T/work/deploy/"
  echo v1 > "$T/work/app.txt"
  (cd "$T/work" && git add -A && git commit -qm "v1" && git remote add origin "$T/origin.git" && git push -q origin main)
  git clone -q "$T/origin.git" "$T/srv"
  echo "$(cd "$T/srv" && git rev-parse --short HEAD)" > "$T/fake/deployed"
  conf
}
conf() { # conf CLAVE=valor ...   (reescribe la configuración de la prueba)
  cat > "$T/update.conf" <<CONF
DOCKER=$T/bin/docker
SIGNATURES=off
CI_GATE=off
MIN_FREE_MB=1
HEALTH_TIMEOUT=2
ALLOWED_SIGNERS=$T/allowed_signers
CONF
  for kv in "$@"; do echo "$kv" >> "$T/update.conf"; done
  chmod 644 "$T/update.conf"
}
push_commit() { # push_commit "mensaje" [archivo]
  (cd "$T/work" && echo "$1 $RANDOM" >> "${2:-app.txt}" && git add -A && git commit -qm "$1" && git push -q origin main)
}
run() { MODANET_CONF="$T/update.conf" MODANET_STATE="$T/state" bash "$T/srv/deploy/auto-update.sh" "$@" > "$T/out.log" 2>&1; }
srv_head() { (cd "$T/srv" && git rev-parse HEAD); }
origin_head() { (cd "$T/origin.git" && git rev-parse main); }
built() { grep -q "compose build" "$T/docker.log" 2>/dev/null; }
said() { grep -q -- "$1" "$T/out.log"; }

echo "1. Sin novedades"
new_env t1; : > "$T/docker.log"
check "sale sin hacer nada" run
check "no construye" no built

echo "2. Actualización normal (SIGNATURES=warn avisa pero sigue)"
new_env t2; conf SIGNATURES=warn; push_commit "nuevo"
check "actualiza" run
check "el servidor está en el commit nuevo" test "$(srv_head)" = "$(origin_head)"
check "avisa de la firma" said "sin firma de confianza"
check "recuerda la última versión buena" test "$(cat "$T/state/last-good")" = "$(origin_head)"

echo "3. enforce: commit sin firmar se rechaza"
new_env t3; conf SIGNATURES=enforce; BEFORE="$(cd "$T/srv" && git rev-parse HEAD)"; push_commit "sin firma"
check "falla" no run
check "no mueve el código" test "$(srv_head)" = "$BEFORE"
check "no construye" no built
check "lo marca como malo" grep -q "^$(origin_head) " "$T/state/bad-commits"
check "la siguiente vuelta lo salta sin error" run
check "y sigue sin construir" no built

echo "4. enforce: firma de confianza / de otra clave (GPG; con SSH la comprobación es la misma de git)"
gen_key() { mkdir -p -m 700 "$1"; GNUPGHOME="$1" gpg --batch --quiet --passphrase '' --quick-gen-key "$2 <$2@t.dev>" ed25519 sign never >/dev/null 2>&1; GNUPGHOME="$1" gpg --list-keys --with-colons "$2" 2>/dev/null | awk -F: '$1=="fpr"{print $10; exit}'; }
sign_commit() { (cd "$T/work" && echo "$RANDOM" >> app.txt && git add -A && GNUPGHOME="$1" git -c user.signingkey="$2" commit -q -S -m "firmado" && git push -q origin main); }
new_env t4; FOK="$(gen_key "$T/g_ok" ok)"; FBAD="$(gen_key "$T/g_bad" bad)"
conf SIGNATURES=enforce "GNUPGHOME_DIR=$T/g_ok"; BEFORE="$(srv_head)"
sign_commit "$T/g_bad" "$FBAD"
check "el commit firmado con otra clave llegó a GitHub" test "$(origin_head)" != "$BEFORE"
check "firma de una clave desconocida: rechaza" no run
check "no mueve el código" test "$(srv_head)" = "$BEFORE"
new_env t4b; FOK="$(gen_key "$T/g_ok" ok)"; conf SIGNATURES=enforce "GNUPGHOME_DIR=$T/g_ok"; BEFORE="$(srv_head)"
sign_commit "$T/g_ok" "$FOK"
check "el commit firmado llegó a GitHub" test "$(origin_head)" != "$BEFORE"
check "firma de confianza: actualiza" run
check "el servidor está en el commit nuevo" test "$(srv_head)" = "$(origin_head)"
check "dice quién firmó" said "firmado por ok"

echo "5. Historia reescrita en GitHub"
new_env t5; push_commit "uno"; run; push_commit "dos"; run
(cd "$T/work" && git reset -q --hard HEAD~1 && echo otro >> app.txt && git commit -qam "reescrito" && git push -qf origin main)
BEFORE="$(srv_head)"
check "falla" no run
check "no mueve el código" test "$(srv_head)" = "$BEFORE"
check "lo explica" said "reescrita"

echo "6. La construcción falla (p. ej. firmas de npm no válidas)"
new_env t6; push_commit "roto"; touch "$T/fake/build_fail"; BEFORE="$(srv_head)"
check "falla" no run
check "vuelve al código anterior" test "$(srv_head)" = "$BEFORE"
check "no reemplaza el contenedor" no grep -q "compose up -d modanet" "$T/docker.log"
check "lo marca como malo" grep -q "construcción" "$T/state/bad-commits"

echo "7. La nueva versión no arranca sana: vuelta atrás"
new_env t7; push_commit "arranque roto"; echo unhealthy > "$T/fake/health"; BEFORE="$(srv_head)"
check "falla" no run
check "vuelve al código anterior" test "$(srv_head)" = "$BEFORE"
check "reconstruye la versión anterior" grep -q "compose up -d --build modanet" "$T/docker.log"
check "lo marca como malo" grep -q "no arrancó sana" "$T/state/bad-commits"

echo "8. Código modificado a mano en el servidor"
new_env t8; push_commit "novedad"; echo hack >> "$T/srv/app.txt"
check "falla" no run
check "no construye" no built

echo "9. Origen distinto del esperado"
new_env t9; conf "REMOTE_PIN='github\\.com[:/]alguien/modanet\$'"; push_commit "novedad"
check "falla" no run
check "no construye" no built

echo "10. Pruebas de GitHub (CI)"
CIJSON() { mkdir -p "$T/api/repos/o/r/commits/$(origin_head)"; echo "$1" > "$T/api/repos/o/r/commits/$(origin_head)/check-runs"; }
new_env t10a; conf CI_GATE=auto CI_REPO=o/r "CI_API_BASE=file://$T/api" "CI_CHECKS='Tipos, tests y build'"; push_commit "x"
CIJSON '{"check_runs":[{"name":"Tipos, tests y build","status":"completed","conclusion":"failure"}]}'
check "CI en rojo: rechaza" no run
check "no construye" no built
new_env t10b; conf CI_GATE=auto CI_REPO=o/r "CI_API_BASE=file://$T/api" "CI_CHECKS='Tipos, tests y build'"; push_commit "x"
CIJSON '{"check_runs":[{"name":"Tipos, tests y build","status":"in_progress","conclusion":null}]}'
check "CI en marcha: espera sin error" run
check "no construye" no built
new_env t10c; conf CI_GATE=auto CI_REPO=o/r "CI_API_BASE=file://$T/api" "CI_CHECKS='Tipos, tests y build'"; push_commit "x"
CIJSON '{"check_runs":[{"name":"Tipos, tests y build","status":"completed","conclusion":"success"},{"name":"otro","status":"completed","conclusion":"failure"}]}'
check "CI en verde: actualiza (ignora otras comprobaciones)" run
check "construye" built
new_env t10d; conf CI_GATE=auto CI_REPO=o/r "CI_API_BASE=file://$T/api" "CI_CHECKS='Tipos, tests y build'"; push_commit "x"
CIJSON '{"check_runs":[]}'
check "commit recién subido sin CI todavía: espera" run
check "no construye" no built
new_env t10e; conf CI_GATE=require CI_REPO=o/r "CI_API_BASE=file://$T/api/inexistente"; push_commit "x"
check "require sin poder comprobar: no actualiza" no run
check "no construye" no built

echo "11. Migraciones: copia de seguridad de la base de datos"
new_env t11; push_commit "migración" apps/api/drizzle/0007_x.sql
check "actualiza" run
check "guarda una copia" test -n "$(ls "$T"/state/backups/*.sql.gz 2>/dev/null)"

echo "12. Código nuevo pero contenedor antiguo (arranque fallido anterior)"
new_env t12; echo "abc1234" > "$T/fake/deployed"
check "despliega el código actual" run
check "construye" built

echo "13. Configuración no fiable"
new_env t13; chmod 666 "$T/update.conf"; push_commit "x"
check "conf escribible por todos: rechaza" no run
new_env t13b; echo "SIGNATURES=loquesea" >> "$T/update.conf"; push_commit "x"
check "valor no válido: rechaza" no run
check "no construye" no built

echo "14. deploy/trust.sh"
E="$ROOT/etc"; mkdir -p "$E"; echo "SIGNATURES=warn" > "$E/update.conf"
trust() { MODANET_ETC="$E" bash "$REPO/deploy/trust.sh" "$@"; }
KEY='ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SWMsmthhvlnlVhxe3iuNOVfLxIDMsHHb comentario'
check "enforce sin claves de confianza: se niega" no trust mode enforce
check "rechaza algo que no es una clave SSH" no trust add-ssh "hola que tal"
check "añade una clave" trust add-ssh "$KEY" yo@t.dev
check "la guarda para el espacio de nombres git" grep -q 'yo@t.dev namespaces="git" ssh-ed25519 AAAAC3' "$E/allowed_signers"
check "no la duplica" trust add-ssh "$KEY" yo@t.dev
check "una sola línea" test "$(grep -c ssh-ed25519 "$E/allowed_signers")" = 1
check "enforce con clave: lo activa" trust mode enforce
check "queda en la configuración" grep -q '^SIGNATURES=enforce$' "$E/update.conf"
check "rechaza valores raros" no trust mode nunca

echo
echo "Resultado: $PASS correctas, $FAIL fallidas"
[ "$FAIL" -eq 0 ]
