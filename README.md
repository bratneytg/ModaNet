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

Sin clave de IA la app funciona igualmente con un generador de reglas (útil para probar), pero la magia está con Claude.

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

En el servidor (por ejemplo tu Ubuntu de casa) con Docker instalado:

```bash
git clone https://github.com/bratneytg/ModaNet.git && cd ModaNet
cp .env.example .env
nano .env        # JWT_SECRET (openssl rand -base64 48), ANTHROPIC_API_KEY, POSTGRES_PASSWORD
docker compose up -d --build
```

La app queda en `http://IP-DEL-SERVIDOR:3000` con Postgres de verdad y las fotos en un volumen. Para actualizar: `git pull && docker compose up -d --build`.

Para usarla fuera de casa necesitas una dirección accesible desde internet, por ejemplo con [Tailscale](https://tailscale.com) o un túnel de Cloudflare. Con HTTPS, mejor.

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
