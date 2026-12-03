// Genera el icono y la pantalla de arranque de la app Android a partir del diseño de ModaNet.
// Uso: node scripts/android-assets.mjs   (desde apps/web, después de `npx cap add android`)
import { readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const RES = path.resolve('android/app/src/main/res');
const DENIM = '#24305e';

// Percha + cinta métrica, sin fondo (para el icono adaptativo y la pantalla de arranque).
const glyph = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  <path d="M256 120c-22 0-40 18-40 40" fill="none" stroke="#f6f6f2" stroke-width="22" stroke-linecap="round"/>
  <path d="M256 160v26L104 300c-16 12-8 36 12 36h280c20 0 28-24 12-36L256 186" fill="none" stroke="#f6f6f2" stroke-width="22" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="96" y="368" width="320" height="22" rx="4" fill="#f4c430"/>
  <rect x="96" y="368" width="320" height="6" fill="#c8323c"/>
</svg>`;

const full = (size, round) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  ${round ? `<circle cx="256" cy="256" r="256" fill="${DENIM}"/>` : `<rect width="512" height="512" rx="112" fill="${DENIM}"/>`}
  ${glyph(512).replace(/<\/?svg[^>]*>/g, '')}
</svg>`;

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

for (const [d, k] of Object.entries(DENSITIES)) {
  const dir = path.join(RES, `mipmap-${d}`);
  await sharp(Buffer.from(full(48 * k, false))).png().toFile(path.join(dir, 'ic_launcher.png'));
  await sharp(Buffer.from(full(48 * k, true))).png().toFile(path.join(dir, 'ic_launcher_round.png'));
  // Icono adaptativo: lienzo de 108dp con el dibujo dentro de la zona segura (~66%).
  const canvas = Math.round(108 * k);
  const inner = Math.round(canvas * 0.62);
  await sharp({ create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: Buffer.from(glyph(inner)), gravity: 'center' }])
    .png()
    .toFile(path.join(dir, 'ic_launcher_foreground.png'));
}

// Pantallas de arranque: mismas medidas que las plantillas de Capacitor, fondo denim y el logo centrado.
for (const folder of readdirSync(RES).filter((f) => f.startsWith('drawable'))) {
  const file = path.join(RES, folder, 'splash.png');
  let meta;
  try {
    meta = await sharp(file).metadata();
  } catch {
    continue;
  }
  const { width, height } = meta;
  const logo = Math.round(Math.min(width, height) * 0.36);
  const out = await sharp({ create: { width, height, channels: 3, background: DENIM } })
    .composite([{ input: Buffer.from(glyph(logo)), gravity: 'center' }])
    .png()
    .toBuffer();
  await sharp(out).toFile(file);
}

console.log('Iconos y pantallas de arranque generados en', RES);
