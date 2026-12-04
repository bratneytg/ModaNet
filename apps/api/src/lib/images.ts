import sharp, { type Metadata } from 'sharp';
import { AppError } from './errors';

export interface ProcessedImage {
  main: Buffer;
  thumb: Buffer;
  width: number;
  height: number;
  /** Color dominante (lo usa el analizador sin IA). */
  dominant: { r: number; g: number; b: number };
}

const MAIN_SIZE = 1600;
const THUMB_SIZE = 480;

/**
 * Normaliza una foto subida: corrige la orientación, reduce tamaño, convierte a WebP
 * y elimina los metadatos EXIF (incluida la ubicación GPS del móvil).
 */
export async function processUpload(input: Buffer): Promise<ProcessedImage> {
  let meta: Metadata;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new AppError(415, 'unsupported_image', 'Formato de imagen no soportado. Usa JPG, PNG o WebP.');
  }
  if (!meta.width || !meta.height) {
    throw new AppError(415, 'unsupported_image', 'No se pudo leer la imagen');
  }

  const base = sharp(input, { failOn: 'none' }).rotate();
  const main = await base
    .clone()
    .resize({ width: MAIN_SIZE, height: MAIN_SIZE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const thumb = await base
    .clone()
    .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer();
  const stats = await sharp(thumb).stats();

  return { main: main.data, thumb, width: main.info.width, height: main.info.height, dominant: stats.dominant };
}

/** Versión ligera en JPEG para enviar a la IA (menos tokens, formato universal). */
export async function toAiImage(input: Buffer, maxSize = 1024): Promise<Buffer> {
  return sharp(input)
    .flatten({ background: '#ffffff' })
    .resize({ width: maxSize, height: maxSize, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
}

export async function dominantColor(input: Buffer) {
  const { dominant } = await sharp(input).flatten({ background: '#ffffff' }).resize(64, 64, { fit: 'inside' }).stats();
  return dominant;
}
