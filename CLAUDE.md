# ModaNet

Monorepo npm workspaces: `apps/api` (Fastify + Drizzle + Postgres/PGlite + Claude), `apps/web` (React 19 + Vite + Tailwind 4 + Capacitor 8 para Android), `packages/shared` (catálogos, zod, tipos). Interfaz y textos en español (tuteo), también disponible en inglés e italiano (Ajustes → Idioma). Los textos de ayuda son coloquiales y no mencionan la IA ni detalles técnicos.

## Comandos
- `npm run dev` — API (:3000) + web (:5173, proxy a /api y /media)
- `npm test` — vitest de la API (Postgres embebido en memoria; `TEST_DATABASE_URL` para Postgres real)
- `npm run typecheck` / `npm run build`
- `npm run db:generate` — tras cambiar `apps/api/src/db/schema.ts`

## Convenciones
- Funcionalidad nueva = módulo en `apps/api/src/modules/<nombre>` registrado en `modules/index.ts` + carpeta en `apps/web/src/features/<nombre>` + ruta lazy en `app/App.tsx`. Ver `docs/ARQUITECTURA.md`.
- Validación y tipos compartidos siempre en `packages/shared`; enums con clave en inglés y etiqueta en `labels.es.ts` (más `labels.en.ts` y `labels.it.ts`; `labelsFor(lang)`).
- Idiomas: textos de la web en `apps/web/src/i18n` (`es.ts` es el original; `en.ts` e `it.ts` deben tener las mismas claves o TypeScript falla). En los componentes `const { t, labels } = useI18n()`, nunca texto suelto. La web envía `Accept-Language` y `lang` al crear outfits para que el servidor escriba en ese idioma; los errores se traducen por su `code` (`err.<code>`).
- Toda consulta filtra por `userId`. Errores con `AppError(status, code, mensaje en español)`.
- IA detrás de `AIProvider` (Claude, compatible-OpenAI, reglas); se lee siempre `ctx.ai` al usarla porque el panel la cambia en caliente. La salida del modelo se sanea siempre (`normalize.ts`, `sanitize.ts`).
- Panel de control en `apps/api/src/panel` (puerto `PANEL_PORT`, contraseña `PANEL_PASSWORD`). Ajustes en `services/settings.ts`.
- Despliegue: Docker Compose en el servidor Ubuntu del usuario; `deploy/auto-update.sh` actualiza desde GitHub cada 10 min; `deploy/doctor.sh` revisa y repara (puertos, .env, contraseña de Postgres sin borrar datos, Funnel :10000).
- Trabajo en segundo plano: cola en la base de datos (`services/jobs/queue.ts`, tabla `jobs`). Registra el handler en el `setup` del módulo; lo que el usuario espera (outfits) se consulta por id del trabajo. Errores que no deben reintentarse: `PermanentJobError`.
- Recorte de fondo: al subir una prenda, el trabajo `garment.cutout` (`modules/garments/service.ts`, motor en `services/imaging/cutout.ts`, modelo U²-Net vía onnxruntime-node que se descarga solo a `DATA_DIR/models`) deja solo la prenda con fondo transparente y guarda el original (`originalKey`). `resumePending` también recorta las prendas ya existentes. `CUTOUT_ENABLED=false` lo desactiva. `.npmrc` (`onnxruntime-node-install-cuda=skip`) es necesario para `npm ci` y el Dockerfile lo copia.
- Probador virtual: `services/imaging/tryon.ts` (`TryOnProvider`: Gemini (por defecto `gemini-3-pro-image`) o OpenAI; el prompt exige conservar la identidad, manda fotos de referencia extra, detalles de cada prenda y la proporción de la foto; `ctx.tryOn`, se lee siempre en el momento de usarlo; ajustes `TRYON_*` + panel). Al crear outfits con foto personal, el trabajo `outfit.tryon` (`modules/outfits/service.ts`) guarda la imagen en `outfits.tryOnKey`; `POST /api/outfits/:id/try-on` la repite. Sin proveedor configurado no hace nada. La web lo muestra en `TryOnView.tsx`.
- Modelo de apariencia y consejos: módulo `modules/advisor` (`AdvisorService`). Al cambiar las fotos personales se analiza UNA vez (`advisor.appearance`, visión barata) y se guarda en `appearance_profiles` (`AppearanceProfile` en `packages/shared/src/advisor.ts`); el estilista y el probador usan ese texto (y la mejor foto, `bestPhotoId`) en vez de reenviar imágenes. `advisor.advice` crea los consejos (ropa, colores, pelo, estética) con estatura/peso/edad/género/objetivos del perfil (`UserProfile`) y un resumen del armario; se guardan en `advice` con una huella para avisar si quedan desfasados. Sin IA real devuelve `ai_required`. Perfil `autoTryOn:false` = probador solo a petición. Web: `features/advisor`, ruta `/advice`.
- Apps: Android (`apps/web/android`) e iOS (`apps/web/ios`) con Capacitor; iconos con `npm run assets -w @modanet/web`. CI publica APK e IPA sin firmar en Releases.
- Diseño: boutique de barrio. Tokens (nombres heredados): denim = verde botella `#1e2b27`, tape = latón `#c9a24e`, chalk = yeso `#eee7dc`, selvedge = rojo `#b8333a`; Bricolage Grotesque + Instrument Sans, letrero en Bodoni Moda. El acceso es la fachada con la puerta que se abre (`AuthPage.tsx`); el interior de la tienda es `ShopWindow.tsx`, cabecera del armario. El outfit se muestra como flat-lay (`FlatLay.tsx`).
