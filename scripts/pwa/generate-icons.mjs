import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const root = new URL('../../', import.meta.url);
const source = new URL('public/brand/zawana-logo-transparent.png', root);
const output = new URL('public/pwa/', root);
await mkdir(output, { recursive: true });
for (const [name, size, inset] of [
  ['icon-192.png', 192, .08], ['icon-512.png', 512, .08],
  ['maskable-192.png', 192, .22], ['maskable-512.png', 512, .22],
  ['apple-touch-icon.png', 180, .10],
]) {
  const mark = await sharp(source.pathname).trim().resize(Math.round(size * (1 - 2 * inset)), Math.round(size * (1 - 2 * inset)), { fit: 'inside' }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#ffffff' } })
    .composite([{ input: mark, gravity: 'centre' }]).flatten({ background: '#ffffff' }).png().toFile(new URL(name, output).pathname);
}
console.log('Generated branded PWA icons (maskable artwork within the safe zone).');
