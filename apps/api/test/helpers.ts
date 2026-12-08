import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { GarmentCategory } from '@modanet/shared';
import sharp from 'sharp';
import { buildApp } from '../src/app';
import { loadConfig } from '../src/config/env';
import { createContext, type AppContext } from '../src/context';
import { buildRuleOutfits, type AIProvider, type GarmentAnalysis } from '../src/services/ai';
import { nearestColorName } from '../src/services/ai/colors';
import { NoCutout, type CutoutProvider } from '../src/services/imaging/cutout';
import type { TryOnProvider } from '../src/services/imaging/tryon';

/** Colores de prueba → categoría que "detecta" la IA falsa. */
export const TEST_GARMENTS: { color: { r: number; g: number; b: number }; category: GarmentCategory; name: string }[] = [
  { color: { r: 207, g: 58, b: 53 }, category: 'top', name: 'Jersey rojo' },
  { color: { r: 31, g: 47, b: 86 }, category: 'bottom', name: 'Pantalón azul marino' },
  { color: { r: 17, g: 17, b: 17 }, category: 'footwear', name: 'Botines negros' },
  { color: { r: 217, g: 199, b: 167 }, category: 'outerwear', name: 'Abrigo beige' },
];

/** IA de mentira: determinista y sin red, para probar todo el flujo. */
export class FakeAI implements AIProvider {
  readonly name = 'fake';
  readonly usesRealAi = true;
  analyzeCalls = 0;
  appearanceCalls = 0;
  adviceCalls = 0;
  lastAdviceRequest: Parameters<AIProvider['advise']>[0] | null = null;
  lastOutfitRequest: Parameters<AIProvider['generateOutfits']>[0] | null = null;

  async analyzeGarment(input: { image: Buffer; dominant?: { r: number; g: number; b: number } }): Promise<GarmentAnalysis> {
    this.analyzeCalls++;
    const color = nearestColorName(input.dominant!);
    const match = TEST_GARMENTS.find((g) => nearestColorName(g.color) === color);
    return {
      name: match?.name ?? 'Algo',
      category: match?.category ?? 'other',
      subcategory: null,
      colors: [color],
      pattern: 'solid',
      material: null,
      seasons: ['autumn', 'winter'],
      styles: ['classic'],
      occasions: ['work', 'casual'],
      formality: 3,
      warmth: match?.category === 'outerwear' ? 5 : 4,
      description: `${match?.name ?? 'Algo'} de prueba`,
    };
  }

  async analyzeAppearance(input: Parameters<AIProvider['analyzeAppearance']>[0]) {
    this.appearanceCalls++;
    return {
      skinTone: 'medium' as const,
      undertone: 'warm' as const,
      hairColor: 'dark brown',
      hairType: 'wavy' as const,
      hairLength: 'short' as const,
      eyeColor: 'brown',
      faceShape: 'oval' as const,
      build: 'average' as const,
      facialHair: 'none' as const,
      glasses: false,
      summary: 'A person with short dark brown wavy hair and medium warm skin.',
      bestPhotoId: input.images[input.images.length - 1]?.id ?? null,
    };
  }

  async advise(req: Parameters<AIProvider['advise']>[0]) {
    this.adviceCalls++;
    this.lastAdviceRequest = req;
    const item = (t: string) => ({ title: t, tip: `Consejo: ${t}`, why: 'Porque te favorece' });
    return {
      intro: 'Tienes una paleta cálida.',
      colors: { best: ['olive' as const, 'beige' as const, 'navy' as const], avoid: ['pink' as const], note: 'Subtono cálido: oro.' },
      clothing: [item('Cuellos en V')],
      hair: [item('Corte con capas')],
      grooming: [item('Gafas de pasta')],
      wardrobe: [item('Una chaqueta bomber')],
    };
  }

  async generateOutfits(req: Parameters<AIProvider['generateOutfits']>[0]) {
    this.lastOutfitRequest = req;
    const result = buildRuleOutfits(req, 42);
    // Con riesgo pedido, la IA de mentira devuelve también la ficha de tensión.
    if ((req.context.risk ?? 0) >= 15) {
      const byId = new Map(req.wardrobe.map((g) => [g.id, g]));
      for (const o of result.outfits) {
        const pieces = o.items.map((it) => byId.get(it.garmentId)!);
        const loud = [...pieces].sort((a, b) => Number(b.colors[0] === 'red') - Number(a.colors[0] === 'red'))[0]!;
        o.tension = {
          mode: req.context.clash && req.context.clash !== 'auto' ? req.context.clash : 'context',
          why: 'Rompe la regla de los tres colores y la sostiene un básico.',
          anchorId: pieces.find((g) => g.id !== loud.id && g.category === 'bottom')?.id ?? pieces.find((g) => g.id !== loud.id)?.id ?? null,
          statementId: loud.id,
        };
      }
    }
    return { ...result, source: 'ai' as const, generator: 'fake' };
  }
}

export async function solidImage(color: { r: number; g: number; b: number }, size = 320) {
  return sharp({ create: { width: size, height: size, channels: 3, background: color } })
    .jpeg()
    .toBuffer();
}

/** Construye un cuerpo multipart/form-data para app.inject. */
export function multipart(files: { field?: string; filename: string; type: string; data: Buffer }[]) {
  const boundary = `----modanet${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const f of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${f.field ?? 'files'}"; filename="${f.filename}"\r\nContent-Type: ${f.type}\r\n\r\n`,
      ),
      f.data,
      Buffer.from('\r\n'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return { payload: Buffer.concat(chunks), headers: { 'content-type': `multipart/form-data; boundary=${boundary}` } };
}

export async function createTestApp(
  ai: AIProvider = new FakeAI(),
  extraEnv: Record<string, string> = {},
  cutout: CutoutProvider = new NoCutout(),
  tryOn?: TryOnProvider,
) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'modanet-test-'));
  const config = loadConfig({
    __skipDotEnv: '1',
    NODE_ENV: 'test',
    DATA_DIR: dir,
    // Por defecto Postgres embebido en memoria; con TEST_DATABASE_URL se prueba contra un Postgres real.
    DATABASE_URL: process.env.TEST_DATABASE_URL,
    AI_PROVIDER: 'rules',
    ANTHROPIC_API_KEY: undefined,
    STORAGE_DRIVER: 'local',
    WEB_DIST_DIR: path.join(dir, 'no-web'),
    ...extraEnv,
  });
  const ctx: AppContext = await createContext(config, { inMemoryDb: !config.DATABASE_URL, ai, cutout, tryOn });
  const app = await buildApp(ctx);
  return {
    app,
    ctx,
    async close() {
      await app.close();
      await ctx.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
