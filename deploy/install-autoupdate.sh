#!/usr/bin/env bash
# Instala la actualización automática de ModaNet (cada 10 minutos) como servicio de systemd.
# Uso, desde la carpeta de ModaNet:  sudo ./deploy/install-autoupdate.sh
set -euo pipefail
if [ "$(id -u)" -ne 0 ]; then echo "Ejecútalo con sudo: sudo $0" >&2; exit 1; fi

REPO="$(cd "$(dirname "$0")/.." && pwd)"
RUN_AS="${SUDO_USER:-$(stat -c %U "$REPO")}"
if ! id -nG "$RUN_AS" | grep -qw docker; then
  echo "El usuario $RUN_AS no está en el grupo docker. Ejecuta: sudo usermod -aG docker $RUN_AS" >&2
  exit 1
fi
chmod +x "$REPO/deploy/auto-update.sh" "$REPO/deploy/trust.sh"

# Configuración de seguridad del actualizador: en /etc (de root), fuera del repositorio, para que un
# commit no pueda rebajarla. No se sobrescribe si ya existe.
mkdir -p /etc/modanet
chmod 755 /etc/modanet
URL="$(git -C "$REPO" remote get-url origin)"
BRANCH="$(git -C "$REPO" rev-parse --abbrev-ref HEAD)"
SLUG="$(printf '%s' "$URL" | sed -nE 's#^.*github\.com[:/]([^/]+/[^/]+)$#\1#p' | sed -E 's#\.git$##')"
if [ -n "$SLUG" ]; then
  PIN="github\\.com[:/]$(printf '%s' "$SLUG" | sed 's#[.]#\\.#g')(\\.git)?\$"
else
  PIN="^$(printf '%s' "$URL" | sed 's#[][\\.*^$/]#\\&#g')\$"
fi
if [ ! -e /etc/modanet/update.conf ]; then
  cat > /etc/modanet/update.conf <<CONF
# Seguridad de la actualización automática de ModaNet (la lee deploy/auto-update.sh).
# Cámbiala con:  sudo ./deploy/trust.sh ...   o editando este archivo.

# Solo se actualiza desde este origen y esta rama.
BRANCH=$BRANCH
REMOTE_PIN='$PIN'

# Firmas de commits: off | warn | enforce (enforce = rechaza commits sin firma de confianza).
# Primero añade tu clave:  sudo ./deploy/trust.sh add-ssh ~/.ssh/id_ed25519.pub tu@correo
SIGNATURES=warn

# Pruebas de GitHub: auto (exige que pasen si puede comprobarlas) | require | off.
# Si el repositorio es privado, GITHUB_TOKEN debe ser un token de solo lectura.
CI_GATE=auto
#GITHUB_TOKEN=

# Librerías al construir: strict (integridad + firmas de npm) | warn | off.
DEPS_CHECK=strict
# Bloquear si hay vulnerabilidades conocidas de esta gravedad en las librerías de producción:
# none | low | moderate | high | critical
AUDIT_BLOCK=none
CONF
  chmod 644 /etc/modanet/update.conf
  echo "Creada la configuración de seguridad: /etc/modanet/update.conf"
fi
[ -e /etc/modanet/allowed_signers ] || { : > /etc/modanet/allowed_signers; chmod 644 /etc/modanet/allowed_signers; }

cat > /etc/systemd/system/modanet-update.service <<UNIT
[Unit]
Description=Actualizar ModaNet desde GitHub
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
User=$RUN_AS
WorkingDirectory=$REPO
ExecStart=$REPO/deploy/auto-update.sh
TimeoutStartSec=30min
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
UNIT

cat > /etc/systemd/system/modanet-update.timer <<UNIT
[Unit]
Description=Buscar actualizaciones de ModaNet cada 10 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
RandomizedDelaySec=60
Persistent=true

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now modanet-update.timer
echo "Actualización automática activada (cada 10 minutos, como $RUN_AS)."
echo "  Ver cuándo toca:    systemctl list-timers modanet-update.timer"
echo "  Ver el historial:   journalctl -u modanet-update -n 50"
echo "  Firmas y seguridad: sudo ./deploy/trust.sh status"
echo "  Desactivarla:       sudo systemctl disable --now modanet-update.timer"
