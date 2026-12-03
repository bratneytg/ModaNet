/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL de la API para la app Android (p. ej. https://modanet.midominio.com). En la web se deja vacía. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
