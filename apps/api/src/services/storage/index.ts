import path from 'node:path';
import type { AppConfig } from '../../config/env';
import { LocalStorage } from './local';
import { S3Storage } from './s3';
import type { StorageDriver } from './types';

export * from './types';
export { LocalStorage, S3Storage };

export function createStorage(config: AppConfig): StorageDriver {
  if (config.STORAGE_DRIVER === 's3') {
    return new S3Storage({
      bucket: config.S3_BUCKET!,
      region: config.S3_REGION,
      endpoint: config.S3_ENDPOINT,
      accessKeyId: config.S3_ACCESS_KEY_ID,
      secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
    });
  }
  return new LocalStorage(path.join(config.dataDir, 'uploads'), `media:${config.JWT_SECRET}`);
}

/** Claves de almacenamiento: todo lo de un usuario cuelga de users/<id>/ */
export const storageKeys = {
  userPrefix: (userId: string) => `users/${userId}/`,
  garment: (userId: string, garmentId: string) => ({
    main: `users/${userId}/garments/${garmentId}/main.webp`,
    thumb: `users/${userId}/garments/${garmentId}/thumb.webp`,
    original: `users/${userId}/garments/${garmentId}/original.webp`,
  }),
  outfit: (userId: string, outfitId: string) => ({
    tryOn: `users/${userId}/outfits/${outfitId}/try-on.webp`,
  }),
  photo: (userId: string, photoId: string) => ({
    main: `users/${userId}/photos/${photoId}/main.webp`,
    thumb: `users/${userId}/photos/${photoId}/thumb.webp`,
  }),
};
