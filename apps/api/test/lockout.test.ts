import { describe, expect, it } from 'vitest';
import { Lockout } from '../src/lib/lockout';

describe('Bloqueo por intentos fallidos', () => {
  it('bloquea tras N fallos y caduca', () => {
    const l = new Lockout(3, 1000);
    l.fail('a@test.dev', 0);
    l.fail('a@test.dev', 0);
    expect(l.remaining('a@test.dev', 0)).toBe(0);
    l.fail('a@test.dev', 0);
    expect(l.remaining('a@test.dev', 10)).toBeGreaterThan(0);
    expect(l.remaining('otro@test.dev', 10)).toBe(0);
    expect(l.remaining('a@test.dev', 2000)).toBe(0);
  });

  it('un acierto reinicia el contador', () => {
    const l = new Lockout(2, 1000);
    l.fail('k', 0);
    l.success('k');
    l.fail('k', 0);
    expect(l.remaining('k', 1)).toBe(0);
  });
});
