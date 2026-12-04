// Genera iconos y pantallas de arranque de ModaNet para Android, iOS y la web (PWA en iPhone).
// Uso: node scripts/app-assets.mjs   (desde apps/web)
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const GREEN = '#1e2b27';
const BRASS = '#c9a24e';
const LIGHT = '#f3dda0';

// Percha de latón sobre la barra de la tienda, sin fondo.
const glyph = (size) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  <path d="M256 120c-22 0-40 18-40 40" fill="none" stroke="${LIGHT}" stroke-width="22" stroke-linecap="round"/>
  <path d="M256 160v26L104 300c-16 12-8 36 12 36h280c20 0 28-24 12-36L256 186" fill="none" stroke="${LIGHT}" stroke-width="22" stroke-linejoin="round" stroke-linecap="round"/>
  <rect x="96" y="368" width="320" height="22" rx="4" fill="${BRASS}"/>
</svg>`;

const full = (size, shape) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="${size}" height="${size}">
  ${shape === 'round' ? `<circle cx="256" cy="256" r="256" fill="${GREEN}"/>` : shape === 'square' ? `<rect width="512" height="512" fill="${GREEN}"/>` : `<rect width="512" height="512" rx="112" fill="${GREEN}"/>`}
  ${glyph(512).replace(/<\/?svg[^>]*>/g, '')}
</svg>`;

const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(file);

async function splash(file, width, height) {
  const logo = Math.round(Math.min(width, height) * 0.3);
  const out = await sharp({ create: { width, height, channels: 3, background: GREEN } })
    .composite([{ input: Buffer.from(glyph(logo)), gravity: 'center' }])
    .png()
    .toBuffer();
  await sharp(out).toFile(file);
}

// --- Web: iconos para "Añadir a pantalla de inicio" (iPhone) y el manifest ---
const PUB = path.resolve('public/icons');
for (const [name, size, shape] of [
  ['apple-touch-icon.png', 180, 'square'],
  ['icon-192.png', 192, 'rounded'],
  ['icon-512.png', 512, 'rounded'],
  ['icon-maskable-512.png', 512, 'square'],
]) {
  await png(full(size, shape), path.join(PUB, name));
}

// --- Android ---
const RES = path.resolve('android/app/src/main/res');
if (existsSync(RES)) {
  const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(DENSITIES)) {
    const dir = path.join(RES, `mipmap-${d}`);
    await png(full(48 * k, 'rounded'), path.join(dir, 'ic_launcher.png'));
    await png(full(48 * k, 'round'), path.join(dir, 'ic_launcher_round.png'));
    const canvas = Math.round(108 * k);
    const inner = Math.round(canvas * 0.62);
    await sharp({ create: { width: canvas, height: canvas, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: Buffer.from(glyph(inner)), gravity: 'center' }])
      .png()
      .toFile(path.join(dir, 'ic_launcher_foreground.png'));
  }
  for (const folder of readdirSync(RES).filter((f) => f.startsWith('drawable'))) {
    const file = path.join(RES, folder, 'splash.png');
    const meta = await sharp(file).metadata().catch(() => null);
    if (meta?.width && meta.height) await splash(file, meta.width, meta.height);
  }
}

// --- iOS ---
const XC = path.resolve('ios/App/App/Assets.xcassets');
if (existsSync(XC)) {
  // El icono de iOS no puede tener transparencia ni esquinas: iOS las redondea.
  await sharp(Buffer.from(full(1024, 'square'))).flatten({ background: GREEN }).png().toFile(path.join(XC, 'AppIcon.appiconset/AppIcon-512@2x.png'));
  for (const f of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
    await splash(path.join(XC, 'Splash.imageset', f), 2732, 2732);
  }
}

console.log('Iconos y pantallas de arranque generados (web, Android, iOS).');
