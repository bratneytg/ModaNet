import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { hmac, safeEqual } from '../../lib/crypto';
import { assertSafeKey, type StorageDriver, type StoredObject } from './types';

const CONTENT_TYPES: Record<string, string> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

/** Las URLs firmadas caducan en ventanas de 12 h para que el navegador pueda cachearlas. */
const WINDOW_SEC = 12 * 3600;

export class LocalStorage implements StorageDriver {
  readonly kind = 'local' as const;

  constructor(
    private readonly root: string,
    private readonly secret: string,
  ) {}

  private file(key: string) {
    assertSafeKey(key);
    return path.join(this.root, key);
  }

  async put(key: string, body: Buffer) {
    const file = this.file(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const body = await readFile(this.file(key));
      return { body, contentType: CONTENT_TYPES[path.extname(key)] ?? 'application/octet-stream' };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw err;
    }
  }

  async delete(key: string) {
    await rm(this.file(key), { force: true });
  }

  async deletePrefix(prefix: string) {
    await rm(this.file(prefix.replace(/\/$/, '')), { recursive: true, force: true });
  }

  async signedUrl(key: string) {
    assertSafeKey(key);
    const now = Math.floor(Date.now() / 1000);
    const exp = (Math.floor(now / WINDOW_SEC) + 2) * WINDOW_SEC;
    return `/media/${key}?e=${exp}&s=${hmac(this.secret, `${key}:${exp}`)}`;
  }

  /** Comprueba la firma de una URL de /media. */
  verify(key: string, exp: number, signature: string): boolean {
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    return safeEqual(hmac(this.secret, `${key}:${exp}`), signature);
  }
}
