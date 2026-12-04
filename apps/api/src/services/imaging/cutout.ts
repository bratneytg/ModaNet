import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

/**
 * Quita el fondo de la foto de una prenda y deja sólo la prenda, con fondo transparente.
 * Usa un modelo de segmentación pequeño (U²-Net «silueta», ~43 MB) que se descarga la primera vez
 * y se guarda en DATA_DIR/models. Todo corre en el propio servidor, sin servicios de pago.
 */

export interface CutoutResult {
  /** WebP con transparencia, recortado al contorno de la prenda. */
  main: Buffer;
  /** Versión pequeña y cuadrada (la prenda centrada sobre fondo transparente). */
  thumb: Buffer;
  /** Parte de la foto que ocupa la prenda (0-1). */
  coverage: number;
}

export interface CutoutProvider {
  readonly name: string;
  /** null si no se pudo separar la prenda del fondo (la foto se queda como estaba). */
  remove(image: Buffer): Promise<CutoutResult | null>;
}

const MODEL_URL = 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/silueta.onnx';
const MODEL_FILE = 'silueta.onnx';
const SIZE = 320;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const MAIN_SIZE = 1600;
const THUMB_SIZE = 480;

/** Fotos donde la prenda ocupa casi nada o casi todo: el modelo no ha separado nada útil. */
const MIN_COVERAGE = 0.03;
const MAX_COVERAGE = 0.985;

// Tipos mínimos de onnxruntime-node (se carga bajo demanda: no pesa al arrancar ni en los tests).
interface OrtTensor {
  data: Float32Array;
  dims: readonly number[];
}
interface OrtSession {
  inputNames: readonly string[];
  outputNames: readonly string[];
  run(feeds: Record<string, unknown>): Promise<Record<string, OrtTensor>>;
}
interface OrtModule {
  InferenceSession: { create(path: string, opts?: Record<string, unknown>): Promise<OrtSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
}

export class SilhouetteCutout implements CutoutProvider {
  readonly name = 'silueta';
  private session: Promise<{ ort: OrtModule; session: OrtSession }> | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly modelsDir: string,
    private readonly modelUrl = MODEL_URL,
  ) {}

  private async ensureModel(): Promise<string> {
    const file = path.join(this.modelsDir, MODEL_FILE);
    if (existsSync(file)) return file;
    mkdirSync(this.modelsDir, { recursive: true });
    const res = await fetch(this.modelUrl, { signal: AbortSignal.timeout(180_000) });
    if (!res.ok) throw new Error(`No se pudo descargar el modelo de recorte (${res.status})`);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.length < 1_000_000) throw new Error('El modelo de recorte descargado no es válido');
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, data);
    renameSync(tmp, file);
    return file;
  }

  private load() {
    this.session ??= (async () => {
      const [file, ort] = await Promise.all([
        this.ensureModel(),
        import('onnxruntime-node') as unknown as Promise<OrtModule>,
      ]);
      const session = await ort.InferenceSession.create(file, { graphOptimizationLevel: 'all' });
      return { ort, session };
    })().catch((err) => {
      this.session = null; // reintenta en la próxima foto
      throw err;
    });
    return this.session;
  }

  /** Una foto cada vez: el modelo usa bastante memoria y ya reparte los hilos él solo. */
  remove(image: Buffer): Promise<CutoutResult | null> {
    const run = this.chain.then(() => this.process(image));
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async process(image: Buffer): Promise<CutoutResult | null> {
    const { ort, session } = await this.load();
    const base = sharp(image, { failOn: 'none' }).rotate().flatten({ background: '#ffffff' });
    const { data: rgb, info } = await base.clone().removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width, height } = info;

    // Entrada del modelo: 320×320, normalizada con la media y desviación de ImageNet.
    const small = await sharp(rgb, { raw: { width, height, channels: 3 } })
      .resize(SIZE, SIZE, { fit: 'fill', kernel: 'lanczos3' })
      .raw()
      .toBuffer();
    let max = 1e-6;
    for (let i = 0; i < small.length; i++) if (small[i]! > max) max = small[i]!;
    const plane = SIZE * SIZE;
    const input = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i++) {
      for (let c = 0; c < 3; c++) input[c * plane + i] = (small[i * 3 + c]! / max - MEAN[c]!) / STD[c]!;
    }

    const out = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, SIZE, SIZE]) });
    const pred = out[session.outputNames[0]!]!.data;

    // La salida se estira a 0-1 y se pasa a una máscara de 8 bits.
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < plane; i++) {
      const v = pred[i]!;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    const range = hi - lo || 1;
    const mask8 = Buffer.alloc(plane);
    for (let i = 0; i < plane; i++) mask8[i] = Math.round(((pred[i]! - lo) / range) * 255);

    // Máscara al tamaño de la foto, con bordes más nítidos (contraste entre 40 y 215).
    const loCut = 40;
    const hiCut = 215;
    const gain = 255 / (hiCut - loCut);
    const mask = await sharp(mask8, { raw: { width: SIZE, height: SIZE, channels: 1 } })
      .resize(width, height, { fit: 'fill', kernel: 'lanczos3' })
      .linear(gain, -loCut * gain)
      .extractChannel(0) // sharp devuelve el gris en 3 canales: nos quedamos con uno
      .raw()
      .toBuffer();

    // Contorno de la prenda y cuánto ocupa.
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    let on = 0;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (mask[y * width + x]! > 24) {
          on++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    const coverage = on / (width * height);
    if (maxX < 0 || coverage < MIN_COVERAGE || coverage > MAX_COVERAGE) return null;

    const pad = Math.round(Math.max(maxX - minX, maxY - minY) * 0.04);
    const left = Math.max(0, minX - pad);
    const top = Math.max(0, minY - pad);
    const box = {
      left,
      top,
      width: Math.min(width, maxX + pad + 1) - left,
      height: Math.min(height, maxY + pad + 1) - top,
    };

    // Se recorta cada capa por separado y después se unen (extract no afecta a la máscara que se une).
    const cw = box.width;
    const ch = box.height;
    const rgbCrop = await sharp(rgb, { raw: { width, height, channels: 3 } }).extract(box).raw().toBuffer();
    const maskCrop = await sharp(mask, { raw: { width, height, channels: 1 } })
      .extract(box)
      .extractChannel(0)
      .raw()
      .toBuffer();
    const png = await sharp(rgbCrop, { raw: { width: cw, height: ch, channels: 3 } })
      .joinChannel(maskCrop, { raw: { width: cw, height: ch, channels: 1 } })
      .png() // paso intermedio sin pérdidas
      .toBuffer();
    const main = await sharp(png)
      .resize({ width: MAIN_SIZE, height: MAIN_SIZE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 86, alphaQuality: 92 })
      .toBuffer();
    const thumb = await sharp(png)
      .resize({ width: THUMB_SIZE, height: THUMB_SIZE, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .webp({ quality: 80, alphaQuality: 90 })
      .toBuffer();
    return { main, thumb, coverage };
  }
}

/** Sin recorte (CUTOUT_ENABLED=false): las fotos se quedan como se subieron. */
export class NoCutout implements CutoutProvider {
  readonly name = 'none';
  async remove(): Promise<CutoutResult | null> {
    return null;
  }
}
