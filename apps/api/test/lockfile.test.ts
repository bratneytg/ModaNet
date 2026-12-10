import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { verifyLockfile } from '../../../deploy/verify-lockfile.mjs';

const pkg = (over: Record<string, unknown> = {}) => ({
  version: '1.0.0',
  resolved: 'https://registry.npmjs.org/x/-/x-1.0.0.tgz',
  integrity: 'sha512-abc',
  ...over,
});
const lock = (packages: Record<string, unknown>) => ({ lockfileVersion: 3, packages: { '': { name: 'app' }, ...packages } });

describe('verificación del lockfile (librerías)', () => {
  it('el lockfile real del proyecto cumple las reglas', () => {
    const real = JSON.parse(readFileSync(resolve(__dirname, '../../../package-lock.json'), 'utf8'));
    expect(verifyLockfile(real)).toEqual([]);
  });

  it('acepta paquetes del registro oficial con sha512, workspaces y paquetes incluidos en otro', () => {
    const ok = lock({
      'node_modules/x': pkg(),
      'node_modules/@scope/y': pkg({ resolved: 'https://registry.npmjs.org/@scope/y/-/y-1.0.0.tgz' }),
      'node_modules/@modanet/shared': { resolved: 'packages/shared', link: true },
      'packages/shared': { name: '@modanet/shared', version: '0.1.0' },
      'node_modules/a/node_modules/bundled': { version: '1.0.0', inBundle: true },
    });
    expect(verifyLockfile(ok)).toEqual([]);
  });

  it('rechaza paquetes que se descargan de git, de http o de otro servidor', () => {
    const bad = lock({
      'node_modules/git': pkg({ resolved: 'git+ssh://git@github.com/evil/pkg.git#abc' }),
      'node_modules/http': pkg({ resolved: 'http://registry.npmjs.org/x/-/x-1.0.0.tgz' }),
      'node_modules/otro': pkg({ resolved: 'https://registry.npmjs.org.evil.dev/x.tgz' }),
      'node_modules/tarball': pkg({ resolved: 'https://evil.dev/x.tgz' }),
    });
    const problems = verifyLockfile(bad);
    expect(problems).toHaveLength(4);
    expect(problems.join('\n')).toContain('origen no permitido');
  });

  it('rechaza paquetes sin integridad, con sha1 o sin origen', () => {
    const bad = lock({
      'node_modules/sin': pkg({ integrity: undefined }),
      'node_modules/sha1': pkg({ integrity: 'sha1-abc' }),
      'node_modules/nada': { version: '1.0.0' },
    });
    const problems = verifyLockfile(bad);
    expect(problems.join('\n')).toContain('sin: sin huella');
    expect(problems.join('\n')).toContain('sha1: sin huella');
    expect(problems.join('\n')).toContain('nada: no indica de dónde');
  });

  it('permite registros extra solo si se piden expresamente', () => {
    const l = lock({ 'node_modules/p': pkg({ resolved: 'https://npm.interno.example/p/-/p-1.0.0.tgz' }) });
    expect(verifyLockfile(l)).toHaveLength(1);
    expect(verifyLockfile(l, { registries: ['https://npm.interno.example/'] })).toEqual([]);
  });

  it('un lockfile sin el formato esperado no pasa', () => {
    expect(verifyLockfile({})).toHaveLength(1);
    expect(verifyLockfile(null)).toHaveLength(1);
  });
});
