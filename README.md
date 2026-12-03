# ModaNet

Tu armario digital con estilista de IA. Haz fotos a tu ropa y complementos, añade fotos tuyas y pide outfits para cada situación: estación, tiempo, ocasión o lo que le cuentes con tus palabras.

Funciona en el **navegador** y como **app Android (APK)**, con la misma base de código.

## Qué hace

- **Cuentas de usuario** con email y contraseña (sesiones seguras que se renuevan solas).
- **Armario**: subes fotos (cámara o galería, varias a la vez) y la IA cataloga cada prenda: nombre, categoría, colores, estampado, estaciones, estilo, formalidad y abrigo. Todo se puede editar.
- **Fotos personales**: la principal se usa para que los outfits encajen con tus colores y tu estilo. Son privadas.
- **Crear outfits**: eliges estación, tiempo y ocasión, y opcionalmente escribes algo como «boda en el campo, cómodo pero arreglado». La IA combina sólo ropa que tienes. Puedes fijar una prenda («crea un outfit con esta camisa»).
- **Looks**: guardas los que te gustan, los valoras y tienes el historial.
- **Perfil de estilo**: estilos favoritos y notas sobre cómo te gusta vestir, que el estilista tiene en cuenta.

Sin clave de IA la app funciona igualmente con un generador de reglas (útil para probar). Por defecto usa Claude Haiku, el modelo más barato de Claude; desde el panel puedes cambiar a otras APIs.

## Arrancar en tu PC (desarrollo)

Necesitas [Node.js 22](https://nodejs.org) o superior.

```powershell
git clone https://github.com/bratneytg/ModaNet.git
cd ModaNet
npm install
copy .env.example .env      # en Linux/Mac: cp .env.example .env
# Edita .env y pon tu ANTHROPIC_API_KEY (opcional)
npm run dev
```

Abre http://localhost:5173. La API corre en http://localhost:3000 y la base de datos es un Postgres embebido en `apps/api/data` (no hay que instalar nada).

| Comando | Qué hace |
| --- | --- |
| `npm run dev` | API + web con recarga automática |
| `npm test` | Tests de la API |
| `npm run typecheck` | Comprueba los tipos de todo el proyecto |
| `npm run build` | Compila web y API para producción |
| `npm start` | Arranca la API compilada (sirve también la web) |

## Ponerlo en tu servidor (Docker)

En el servidor (por ejemplo tu Ubuntu de casa), conectado por SSH:

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2 git
sudo usermod -aG docker $USER && newgrp docker
git clone https://github.com/bratneytg/ModaNet.git && cd ModaNet
cp .env.example .env
sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -base64 48)|" .env
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 16)|" .env
nano .env        # PANEL_PASSWORD (obligatoria para el panel) y ANTHROPIC_API_KEY
docker compose up -d --build
sudo ./deploy/install-autoupdate.sh   # actualización automática cada 10 minutos
```

- **App:** `http://IP-DEL-SERVIDOR:3000`
- **Panel de control:** `http://IP-DEL-SERVIDOR:3001`, con la contraseña de `PANEL_PASSWORD`.

### Panel de control

Un servicio aparte, en su propio puerto, para administrar la app sin tocar archivos:

- Estado: usuarios, prendas, outfits, análisis pendientes o con error, memoria, versión desplegada.
- **Inteligencia artificial:** cambiar de proveedor (Claude o cualquier API compatible con OpenAI: OpenAI, Gemini, OpenRouter, Ollama), poner o borrar claves y elegir modelos. Con «Probar conexión» lo compruebas antes de guardar, y al guardar se aplica al momento, sin reiniciar. Las claves se guardan cifradas.
- Abrir o cerrar el registro de cuentas nuevas.
- Reanalizar las prendas cuyo análisis falló (útil tras cambiar de API).
- Ver y borrar usuarios.

### Actualización automática

`deploy/install-autoupdate.sh` instala un temporizador de systemd que cada 10 minutos mira si hay cambios en GitHub; si los hay, los descarga y reconstruye la app (tarda un par de minutos, la base de datos y las fotos se conservan). Las sesiones de los usuarios siguen abiertas.

```bash
systemctl list-timers modanet-update.timer       # cuándo es la próxima comprobación
journalctl -u modanet-update -n 50               # qué ha actualizado
./deploy/auto-update.sh --force                  # actualizar ya
sudo systemctl disable --now modanet-update.timer   # desactivarla
```

Para usarla fuera de casa necesitas una dirección accesible desde internet, por ejemplo con [Tailscale](https://tailscale.com). No abras el puerto del panel a internet.

## App Android

Cada cambio en `main` compila el APK automáticamente con GitHub Actions y lo publica en **Releases**:

1. Desde el móvil abre `https://github.com/bratneytg/ModaNet/releases/latest` y descarga el `.apk`.
2. Instálalo (Android te pedirá permitir apps de origen desconocido).
3. Al abrirla, escribe la dirección de tu servidor (p. ej. `http://192.168.1.50:3000`) y entra.

Si creas la variable `MODANET_API_URL` en *Settings → Secrets and variables → Actions → Variables*, el APK vendrá ya configurado con tu servidor. Más detalles en [docs/ANDROID.md](docs/ANDROID.md).

## Estructura

```
apps/
  api/        API (Fastify + Drizzle + Postgres) y la IA
  web/        Interfaz (React + Vite + Tailwind) y proyecto Android (Capacitor)
packages/
  shared/     Catálogos, tipos y validaciones que usan API y web
docs/         Arquitectura y guías
```

Cómo está montado y cómo añadir funciones nuevas: [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md).

## Privacidad

- Las fotos nunca son públicas: se sirven con enlaces firmados que caducan.
- Al subir una foto se eliminan sus metadatos (incluida la ubicación GPS).
- Las contraseñas se guardan con hash `scrypt`; las sesiones se pueden cerrar y renovar.
- Desde el perfil puedes borrar tu cuenta y todas tus fotos de una vez.
- Las fotos se envían a la API de Anthropic sólo para analizarlas o crear outfits, si configuras la clave.
