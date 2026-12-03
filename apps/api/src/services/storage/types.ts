export interface StoredObject {
  body: Buffer;
  contentType: string;
}

/**
 * Almacenamiento de archivos (fotos). Implementaciones: disco local y S3-compatible
 * (AWS S3, Cloudflare R2, MinIO, Backblaze…). Para añadir otra, implementa esta interfaz
 * y regístrala en ./index.ts.
 */
export interface StorageDriver {
  readonly kind: 'local' | 's3';
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<StoredObject | null>;
  delete(key: string): Promise<void>;
  /** Borra todo lo que cuelga de un prefijo (p. ej. al eliminar una cuenta). */
  deletePrefix(prefix: string): Promise<void>;
  /** URL de lectura temporal y firmada: las fotos nunca son públicas. */
  signedUrl(key: string): Promise<string>;
}

/** Las claves sólo pueden contener caracteres seguros y nunca subir de carpeta. */
export function assertSafeKey(key: string) {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes('..') || key.startsWith('/')) {
    throw new Error(`Clave de almacenamiento no válida: ${key}`);
  }
}
