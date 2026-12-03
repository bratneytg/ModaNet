/**
 * Servidor al que se conecta la app Android si no se ha configurado otro.
 * Es el servidor de casa publicado en internet con Tailscale Funnel (puerto 10000).
 * Se puede cambiar desde la pantalla de acceso de la app, o al compilar con VITE_API_URL.
 */
export const DEFAULT_NATIVE_SERVER = 'https://hub.fable-denebola.ts.net:10000';
