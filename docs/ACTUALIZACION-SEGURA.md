# Actualización segura

El servidor se actualiza solo desde GitHub cada 10 minutos (`deploy/auto-update.sh`). Para que una
actualización nunca pueda romper ni comprometer lo que ya funciona, el script comprueba esto **antes** de
reemplazar nada y deja el motivo en `journalctl -u modanet-update` y en `~/.local/state/modanet/update.log`:

| # | Comprobación | Qué evita |
|---|---|---|
| 1 | El origen coincide con `REMOTE_PIN`, rama esperada, sin cambios locales en el código, disco libre y `docker compose config` válido | Actualizar desde otro repositorio o encima de código manipulado |
| 2 | Solo avanza la historia (`--ff-only`); si GitHub la reescribe se rechaza y se recuerda | Que un force-push cambie el código bajo tus pies |
| 3 | **Firmas** de cada commit nuevo (`SIGNATURES=off\|warn\|enforce`, SSH o GPG) | Que un commit de otra persona acabe en tu servidor |
| 4 | **Pruebas de GitHub** (CI «Tipos, tests y build») en verde para ese commit | Desplegar código que no pasa tipos, tests o build |
| 5 | **Librerías** al construir (`Dockerfile`): `deploy/verify-lockfile.mjs` (solo `registry.npmjs.org` y huella sha512), `npm audit signatures` (firmas de npm) y, si lo pides, `npm audit` (`AUDIT_BLOCK`) | Paquetes sustituidos, desde git/URLs sueltas o con firma inválida |
| 6 | Copia de la base de datos si el commit trae migraciones (se guardan las últimas 5) | Perder datos con una migración defectuosa |
| 7 | La imagen nueva se construye **sin parar** la actual; después se espera a que esté `healthy`. Si no arranca, vuelve a la versión anterior y recuerda el commit como malo | Quedarte sin servicio |

La configuración está en `/etc/modanet/update.conf` (de root, fuera del repositorio): un commit no puede
rebajar estas protecciones. El script se niega a leerla si otros usuarios pueden modificarla.

## Puesta en marcha

```bash
sudo ./deploy/install-autoupdate.sh        # crea /etc/modanet/update.conf, activa el temporizador (endurecido)
sudo ./deploy/trust.sh status
```

### Firmas de commits

Por defecto `SIGNATURES=warn`: avisa de los commits sin firma pero actualiza. Para **exigirlas**:

```bash
# En tu equipo, una vez, para firmar con tu clave SSH:
git config --global gpg.format ssh
git config --global user.signingkey ~/.ssh/id_ed25519.pub
git config --global commit.gpgsign true

# En el servidor:
sudo ./deploy/trust.sh add-ssh ~/.ssh/id_ed25519.pub tu@correo
sudo ./deploy/trust.sh mode enforce
```

Con GPG (por ejemplo para fusiones hechas en la web de GitHub, que firma GitHub): `sudo ./deploy/trust.sh add-gpg clave.asc`.

> Con `enforce`, todo commit que llegue a `main` tiene que estar firmado por una clave de confianza. Los
> commits que se suben sin firma (por ejemplo desde una sesión de Claude Code que no tiene tu clave) se
> rechazan y habrá que firmarlos tú o fusionarlos desde GitHub.

### Otras opciones de `/etc/modanet/update.conf`

- `CI_GATE=auto|require|off` y `GITHUB_TOKEN` (de solo lectura, solo si el repositorio es privado).
- `DEPS_CHECK=strict|warn|off`: si `npm audit signatures` diera falsos positivos en tu red, `warn` solo avisa.
- `AUDIT_BLOCK=none|low|moderate|high|critical`: bloquea si hay vulnerabilidades conocidas de esa gravedad.

## Cuando se rechaza una actualización

`bash deploy/doctor.sh` lo muestra. El historial está en `~/.local/state/modanet/update.log` y los commits
rechazados en `bad-commits`. Con otro commit nuevo se reintenta solo; para forzar el mismo:
`./deploy/auto-update.sh --force`.

## Pruebas

`bash deploy/tests/update.test.sh` ejecuta todos estos casos (firma válida/ajena, historia reescrita, CI en
rojo o pendiente, build roto, arranque roto con vuelta atrás, migraciones, configuración insegura…) con un
`docker` de mentira; también corre en el CI de GitHub.
