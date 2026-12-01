// One-off helper: renders public/icons/icon.svg into the PNG sizes the web-app manifest and iOS need.
// The PNGs are committed, so the normal build does not depend on this script (or on sharp).
// Run with:  node scripts/make-icons.mjs
import fs from 'node:fs/promises';
import path from 'node:path';

const { default: sharp } = await import('sharp');
const dir = path.join(process.cwd(), 'public', 'icons');
const svg = await fs.readFile(path.join(dir, 'icon.svg'));

const targets = [
  { file: 'icon-192.png', size: 192, radius: 0.22 },
  { file: 'icon-512.png', size: 512, radius: 0.22 },
  // Maskable + Apple icons are full-bleed squares: the platform applies its own mask.
  { file: 'icon-maskable-512.png', size: 512, radius: 0 },
  { file: 'apple-touch-icon.png', size: 180, radius: 0 },
];

for (const { file, size, radius } of targets) {
  let image = sharp(svg, { density: 300 }).resize(size, size);
  if (radius > 0) {
    const r = Math.round(size * radius);
    const mask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${r}" ry="${r}"/></svg>`
    );
    image = image.composite([{ input: mask, blend: 'dest-in' }]);
  }
  await image.png().toFile(path.join(dir, file));
  console.log('Wrote', file);
}
