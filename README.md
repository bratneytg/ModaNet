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

### Si algo no funciona: `deploy/doctor.sh`

```bash
cd ~/ModaNet && git pull && bash deploy/doctor.sh
```

Revisa y arregla, en orden: Docker, el código (lo deja igual que GitHub), el `.env` (genera lo que falte), los puertos (si el 3000 está ocupado por otra app usa otro), compila y arranca, corrige la contraseña de la base de datos **sin borrar datos** si no coincide, publica la app en internet con Tailscale Funnel (`https://<tu-servidor>.ts.net:10000`, la dirección que usan las apps del móvil) y activa la actualización automática. Al final te dice las direcciones. Si algo no lo puede arreglar, te enseña el error.

### Trabajo en segundo plano

Los análisis de prendas y la creación de outfits se hacen en el servidor, en una cola guardada en la base de datos (`apps/api/src/services/jobs/queue.ts`):

- Puedes cerrar la app nada más subir fotos o pedir outfits: el servidor sigue trabajando. Al volver, los resultados están ahí (la app avisa si terminan mientras estás en otra pantalla).
- Si el servidor se reinicia (por ejemplo al actualizarse), lo pendiente se retoma solo.
- Al subir una prenda, otro trabajo le quita el fondo y deja solo la prenda (la primera vez descarga un modelo de ~44 MB y las prendas que ya había se procesan solas al arrancar). Se puede apagar con `CUTOUT_ENABLED=false`.
- Probador virtual (opcional): si configuras un modelo de imágenes (Gemini u OpenAI, en el panel o con `TRYON_*` en `.env`) y el usuario tiene una foto suya, cada outfit nuevo se genera también con esa persona vestida con él. Cuesta unos céntimos por imagen y la foto se envía a ese servicio; sin configurar, no se usa.
- Consejos de imagen (pestaña «Consejos»): con tus fotos y tus datos (estatura, peso, edad, objetivos) la IA da consejos de ropa, colores, pelo y estética. Las fotos se analizan una sola vez por cuenta y ese resumen se reutiliza al crear outfits y al probártelos, lo que ahorra imágenes enviadas (y coste). En Perfil → «Sobre ti» puedes dejar el probador en manual para que solo genere imagen cuando lo pidas.
- Riesgo en los outfits («¿Cuánto riesgo?» al crear): un slider de «Cero dramas» a «Foco de la sala» que convierte el riesgo en tensión de diseño controlada (choque de color, pieza que rompe el rollo o volúmenes contrastados), siempre sobre una prenda ancla básica. Cada look con riesgo trae «Por qué funciona», un nivel de miradas de 1 a 100 (calculado con rasgos medibles de las prendas) y el botón «Bajar un tono», que cambia la pieza más llamativa por una neutra de tu armario. Necesita la IA activada; con vibración en el móvil al mover el control.
- Los fallos temporales (la IA no responde) se reintentan con espera creciente; los definitivos se muestran al usuario.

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

## App iPhone (iOS)

Dos formas, según lo que prefieras:

- **Sin instalar nada (recomendada):** abre `https://<tu-servidor>.ts.net:10000` en **Safari** → botón Compartir → **Añadir a pantalla de inicio**. Se abre a pantalla completa con su icono, como una app.
- **App nativa (con Face ID):** cada cambio compila la app con GitHub Actions y publica un `.ipa` sin firmar en Releases (`ios-v…`). Apple no deja instalar apps fuera de la App Store sin firmarlas: con [Sideloadly](https://sideloadly.io) (Windows o Mac) la firmas con tu Apple ID gratuito y la instalas por cable. Con cuenta gratuita caduca a los 7 días y hay que volver a instalarla; con la cuenta de desarrollador de Apple (99 €/año) dura un año y se puede publicar en TestFlight.

El proyecto está en `apps/web/ios` (Capacitor). Con un Mac: `npm run ios:sync -w @modanet/web && npm run ios:open -w @modanet/web`.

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
