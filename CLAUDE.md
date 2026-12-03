# ModaNet

Monorepo npm workspaces: `apps/api` (Fastify + Drizzle + Postgres/PGlite + Claude), `apps/web` (React 19 + Vite + Tailwind 4 + Capacitor 8 para Android), `packages/shared` (catálogos, zod, tipos). Interfaz y textos en español (tuteo).

## Comandos
- `npm run dev` — API (:3000) + web (:5173, proxy a /api y /media)
- `npm test` — vitest de la API (Postgres embebido en memoria; `TEST_DATABASE_URL` para Postgres real)
- `npm run typecheck` / `npm run build`
- `npm run db:generate` — tras cambiar `apps/api/src/db/schema.ts`

## Convenciones
- Funcionalidad nueva = módulo en `apps/api/src/modules/<nombre>` registrado en `modules/index.ts` + carpeta en `apps/web/src/features/<nombre>` + ruta lazy en `app/App.tsx`. Ver `docs/ARQUITECTURA.md`.
- Validación y tipos compartidos siempre en `packages/shared`; enums con clave en inglés y etiqueta en `labels.es.ts`.
- Toda consulta filtra por `userId`. Errores con `AppError(status, code, mensaje en español)`.
- IA detrás de `AIProvider` (Claude, compatible-OpenAI, reglas); se lee siempre `ctx.ai` al usarla porque el panel la cambia en caliente. La salida del modelo se sanea siempre (`normalize.ts`, `sanitize.ts`).
- Panel de control en `apps/api/src/panel` (puerto `PANEL_PORT`, contraseña `PANEL_PASSWORD`). Ajustes en `services/settings.ts`.
- Despliegue: Docker Compose en el servidor Ubuntu del usuario; `deploy/auto-update.sh` actualiza desde GitHub cada 10 min.
- Diseño: denim `#24305e`, cinta métrica `#f4c430`, tiza `#f2f3f7`, orillo `#c8323c`; Bricolage Grotesque + Instrument Sans. El outfit se muestra como flat-lay (`FlatLay.tsx`).
