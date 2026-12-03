import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

let cached: string | null = null;

/**
 * Carpeta raíz del paquete de la API (donde está su package.json).
 * Funciona igual ejecutando el código fuente (src/…) que el bundle (dist/server.js).
 */
export function packageRoot(): string {
  if (cached) return cached;
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    const pkg = path.join(dir, 'package.json');
    if (existsSync(pkg)) {
      try {
        const name = (JSON.parse(readFileSync(pkg, 'utf8')) as { name?: string }).name;
        if (name === '@modanet/api') return (cached = dir);
      } catch {
        // sigue subiendo
      }
    }
    dir = path.dirname(dir);
  }
  return (cached = process.cwd());
}
