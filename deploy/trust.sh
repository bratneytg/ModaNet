#!/usr/bin/env bash
# Gestiona en quién confía el actualizador de ModaNet (firmas de commits) y con qué rigor.
# Se ejecuta con sudo porque la configuración está en /etc/modanet, fuera del repositorio.
#
#   sudo ./deploy/trust.sh status
#   sudo ./deploy/trust.sh add-ssh ~/.ssh/id_ed25519.pub tu@correo     # firma de commits con clave SSH
#   sudo ./deploy/trust.sh add-gpg clave-publica.asc                     # firma con GPG (p. ej. la de GitHub)
#   sudo ./deploy/trust.sh mode off|warn|enforce                         # enforce = exige firma en cada commit
#
# Para firmar tus commits con SSH:  git config gpg.format ssh && git config user.signingkey ~/.ssh/id_ed25519.pub
#                                   git config commit.gpgsign true
set -euo pipefail
ETC="${MODANET_ETC:-/etc/modanet}"
CONF="$ETC/update.conf"
SIGNERS="$ETC/allowed_signers"
GNUPG="$ETC/gnupg"
if [ "$(id -u)" -ne 0 ] && [ -z "${MODANET_ETC:-}" ]; then echo "Ejecútalo con sudo: sudo $0 $*" >&2; exit 1; fi
mkdir -p "$ETC"
[ -e "$CONF" ] || { echo "No existe $CONF: ejecuta antes sudo ./deploy/install-autoupdate.sh" >&2; exit 1; }

case "${1:-status}" in
  status)
    echo "Configuración: $CONF"
    grep -E '^(BRANCH|REMOTE_PIN|SIGNATURES|CI_GATE|DEPS_CHECK|AUDIT_BLOCK)=' "$CONF" || true
    echo "Firmas SSH de confianza: $( [ -f "$SIGNERS" ] && grep -cve '^\s*\(#\|$\)' "$SIGNERS" || echo 0 )"
    [ -d "$GNUPG" ] && echo "Claves GPG de confianza: $(gpg --homedir "$GNUPG" --list-keys --with-colons 2>/dev/null | grep -c '^pub' || true)"
    ;;
  add-ssh)
    key="${2:?Indica el archivo .pub o la clave pública}"; who="${3:-modanet}"
    [ -f "$key" ] && key="$(cat "$key")"
    [[ "$key" =~ ^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp[0-9]+|sk-ssh-ed25519@openssh.com)\ [A-Za-z0-9+/=@.-]+ ]] || { echo "Eso no parece una clave pública SSH." >&2; exit 1; }
    key="$(printf '%s' "$key" | awk '{print $1" "$2}')"
    touch "$SIGNERS"; chmod 644 "$SIGNERS"
    if grep -qF "$key" "$SIGNERS"; then echo "Esa clave ya estaba."; else echo "$who namespaces=\"git\" $key" >> "$SIGNERS"; echo "Clave añadida para $who."; fi
    ;;
  add-gpg)
    file="${2:?Indica el archivo .asc con la clave pública}"
    mkdir -p "$GNUPG"; chmod 755 "$GNUPG"
    fprs="$(gpg --homedir "$GNUPG" --batch --with-colons --import-options import-show --import "$file" 2>/dev/null | awk -F: '$1=="fpr"{print $10}')"
    [ -n "$fprs" ] || { echo "No he podido leer ninguna clave en $file" >&2; exit 1; }
    for f in $fprs; do echo "$f:6:" | gpg --homedir "$GNUPG" --batch --import-ownertrust 2>/dev/null; echo "Clave de confianza: $f"; done
    ;;
  mode)
    m="${2:?off, warn o enforce}"
    [[ "$m" =~ ^(off|warn|enforce)$ ]] || { echo "Valores válidos: off, warn, enforce" >&2; exit 1; }
    if [ "$m" = enforce ] && ! { [ -s "$SIGNERS" ] && grep -qve '^\s*\(#\|$\)' "$SIGNERS"; } && [ ! -d "$GNUPG" ]; then
      echo "Con enforce y sin ninguna clave de confianza no se actualizaría nunca. Añade una antes (add-ssh o add-gpg)." >&2; exit 1
    fi
    if grep -q '^SIGNATURES=' "$CONF"; then sed -i "s/^SIGNATURES=.*/SIGNATURES=$m/" "$CONF"; else echo "SIGNATURES=$m" >> "$CONF"; fi
    echo "SIGNATURES=$m"
    ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
