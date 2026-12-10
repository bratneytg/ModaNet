#!/usr/bin/env node
// Comprueba que package-lock.json solo instala librerías del registro oficial de npm y con huella de
// integridad sha512. Así una actualización no puede colar un paquete desde una URL cualquiera, desde git
// o sin comprobación de contenido. Uso:  node deploy/verify-lockfile.mjs [package-lock.json]
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_REGISTRIES = ['https://registry.npmjs.org/'];

/** Devuelve la lista de problemas encontrados (vacía = todo en orden). */
export function verifyLockfile(lock, opts = {}) {
  const registries = opts.registries ?? DEFAULT_REGISTRIES;
  const problems = [];
  if (!lock || typeof lock !== 'object' || !lock.packages || typeof lock.packages !== 'object') {
    return ['El lockfile no tiene el formato esperado (hace falta lockfileVersion 2 o 3).'];
  }
  for (const [path, pkg] of Object.entries(lock.packages)) {
    if (path === '') continue; // el propio proyecto
    // Paquetes del propio monorepo (workspaces): enlaces, no descargas.
    if (pkg.link || !path.includes('node_modules/')) continue;
    // Incluidos dentro de otro paquete: se verifican con el paquete que los contiene.
    if (pkg.inBundle) continue;
    const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length);
    if (typeof pkg.resolved !== 'string' || !pkg.resolved) {
      problems.push(`${name}: no indica de dónde se descarga`);
      continue;
    }
    if (!registries.some((r) => pkg.resolved.startsWith(r))) {
      problems.push(`${name}: se descarga de un origen no permitido (${pkg.resolved})`);
    }
    if (typeof pkg.integrity !== 'string' || !pkg.integrity.startsWith('sha512-')) {
      problems.push(`${name}: sin huella de integridad sha512`);
    }
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const file = process.argv[2] ?? 'package-lock.json';
  let lock;
  try {
    lock = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    console.error(`No puedo leer ${file}: ${err.message}`);
    process.exit(1);
  }
  const extra = process.env.ALLOWED_REGISTRIES?.split(',').map((s) => s.trim()).filter(Boolean);
  const problems = verifyLockfile(lock, extra?.length ? { registries: extra } : {});
  if (problems.length) {
    console.error(`✗ ${file}: ${problems.length} problema(s) con las librerías`);
    for (const p of problems.slice(0, 30)) console.error(`  - ${p}`);
    process.exit(1);
  }
  console.log(`✓ ${file}: ${Object.keys(lock.packages).length - 1} paquetes, todos del registro oficial y con integridad sha512`);
}
