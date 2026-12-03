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
chmod +x "$REPO/deploy/auto-update.sh"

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
UNIT

cat > /etc/systemd/system/modanet-update.timer <<UNIT
[Unit]
Description=Buscar actualizaciones de ModaNet cada 10 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=10min
Persistent=true

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now modanet-update.timer
echo "Actualización automática activada (cada 10 minutos, como $RUN_AS)."
echo "  Ver cuándo toca:    systemctl list-timers modanet-update.timer"
echo "  Ver el historial:   journalctl -u modanet-update -n 50"
echo "  Desactivarla:       sudo systemctl disable --now modanet-update.timer"
