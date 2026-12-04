# Arquitectura de ModaNet

Pensada para crecer: cada funcionalidad es un módulo independiente, y las piezas externas (IA, almacenamiento, base de datos, cola de trabajos) están detrás de interfaces que se pueden cambiar sin tocar el resto.

## Vista general

```
 Navegador / APK Android (Capacitor)
            │  HTTPS + token Bearer
            ▼
 ┌──────────────── apps/api (Fastify) ────────────────┐
 │ módulos: auth · users · garments · photos · outfits │
 │                                                     │
 │ AppContext ── db (Drizzle → Postgres / PGlite)      │
 │            ├─ storage (disco local / S3)            │
 │            ├─ ai (Claude / reglas)                  │
 │            └─ jobs (cola en segundo plano)          │
 └─────────────────────────────────────────────────────┘
```

- **packages/shared**: catálogos (categorías, estaciones, climas, ocasiones, estilos, colores) con sus etiquetas en español, esquemas `zod` de las peticiones y tipos de las respuestas. API y web importan lo mismo, así nunca se desincronizan.
- **apps/api**: una sola aplicación Node. En producción también sirve la web compilada, así que basta un servidor.
- **apps/web**: React. El mismo código se empaqueta como APK con Capacitor.

## Flujo de una prenda

1. La app reduce la foto en el móvil (≈400 KB) y la sube a `POST /api/garments`.
2. La API la normaliza con `sharp` (orientación, WebP, miniatura, sin EXIF) y la guarda en el almacenamiento.
3. Crea la prenda con `aiStatus = pending` y encola el trabajo `garment.analyze`.
4. El trabajo manda la foto a Claude (modelo de visión), que devuelve la ficha mediante una herramienta con esquema JSON. La salida se valida y se normaliza antes de guardarla.
5. La app consulta cada pocos segundos mientras haya prendas en análisis.

## Flujo de un outfit

1. `POST /api/outfits/generate` con contexto (estación, clima, ocasión, texto libre, cuántos, prendas obligatorias).
2. Se envía al estilista el armario **como texto** (id, categoría, colores, estaciones, formalidad, abrigo, descripción), no como imágenes: es barato y escala a cientos de prendas. Si el armario supera 150 prendas se prefiltran las más relevantes.
3. Si hay foto personal principal, se adjunta para adaptar colores y siluetas.
4. La respuesta se sanea (sólo ids existentes, sin repetir, rol según la categoría real) y se guarda en `outfits` + `outfit_items`.
5. Si la IA falla, se recurre automáticamente al generador por reglas y se avisa al usuario.

Los prompts están en `apps/api/src/services/ai/prompts.ts`, separados del código para iterarlos con facilidad.

## Añadir una funcionalidad

### En la API

1. Crea `apps/api/src/modules/<nombre>/index.ts` que exporte un `AppModule`:
   ```ts
   export const calendarModule: AppModule = {
     name: 'calendar',
     prefix: '/api/calendar',
     async routes(app) {
       app.addHook('onRequest', app.authenticate); // rutas privadas
       app.get('/', async (req) => { /* req.userId, app.ctx.db … */ });
     },
     async setup(ctx) { /* trabajos en segundo plano, opcional */ },
   };
   ```
2. Añádelo a la lista de `apps/api/src/modules/index.ts`.
3. Si necesita tablas, añádelas en `apps/api/src/db/schema.ts` y ejecuta `npm run db:generate`. La migración se aplica sola al arrancar.
4. Pon sus esquemas de validación y tipos en `packages/shared` para que la web los use.
5. Añade tests en `apps/api/test`.

### En la web

1. Crea `apps/web/src/features/<nombre>/` con su `api.ts` (hooks de React Query) y sus páginas.
2. Añade la ruta en `apps/web/src/app/App.tsx` (con `lazy` para que no pese al abrir la app).
3. Si va en el menú, añádela a `NAV` en `apps/web/src/app/Layout.tsx`.

## Piezas intercambiables

| Pieza | Interfaz | Implementaciones | Dónde se elige |
| --- | --- | --- | --- |
| IA | `AIProvider` | `AnthropicProvider`, `OpenAICompatibleProvider`, `RulesProvider` | `services/ai/index.ts` + panel |
| Fotos | `StorageDriver` | `LocalStorage`, `S3Storage` | `services/storage/index.ts` |
| Base de datos | Drizzle (Postgres) | Postgres real, PGlite embebido | `DATABASE_URL` |
| Trabajos | `JobQueue` | en memoria | `services/jobs/queue.ts` |

OpenAI, Gemini, OpenRouter y Ollama ya funcionan con `OpenAICompatibleProvider` (todas hablan el mismo formato). Para otra API distinta, extiende `ToolCallingProvider` (`services/ai/structured.ts`) implementando sólo `callTool`: los prompts, la validación y el saneado se comparten.

## Ajustes y panel de control

- `services/settings.ts`: los ajustes parten del `.env` y el panel los sobrescribe; se guardan en la tabla `settings` (claves de API cifradas con AES-GCM a partir de `JWT_SECRET`).
- `src/panel/`: segundo servidor Fastify en `PANEL_PORT`, mismo proceso y misma base de datos. Sesión por cookie firmada (12 h) tras introducir `PANEL_PASSWORD`. Al cambiar la IA se llama a `ctx.reloadAi()`, por eso el código lee siempre `ctx.ai` en el momento de usarlo.
- `deploy/auto-update.sh` + `install-autoupdate.sh`: temporizador de systemd en el servidor que hace `git pull` y `docker compose up -d --build` si hay cambios. Cuando haya varios servidores, cambia `JobQueue` por BullMQ o pg-boss manteniendo `register`/`enqueue`.

## Seguridad

- Token de acceso JWT de 15 min + token de refresco de 60 días guardado como hash y rotado en cada uso.
- Límite de intentos en login/registro y en la generación de outfits.
- Todas las consultas filtran por `userId`: nadie puede ver datos de otro usuario (hay tests que lo comprueban).
- Fotos servidas con URLs firmadas (HMAC) que caducan; con S3, URLs prefirmadas.

## Ideas que encajan en esta base

Calendario de outfits y «qué me pongo hoy» con el tiempo real de tu ciudad, maleta para viajes, estadísticas de uso (prendas que nunca te pones), lista de deseos y «qué me falta», quitar el fondo de las fotos, compartir looks, más idiomas (ya hay español, inglés e italiano: para añadir otro, crea `labels.xx.ts` en `packages/shared`, `xx.ts` en `apps/web/src/i18n` y añádelo a `LANGS`).
