// Generates placeholder PNG/ICO icons without dependencies. Run: node scripts/gen-icons.mjs
// For release-quality icons run `pnpm tauri icon <source.png>` (https://v2.tauri.app/develop/icons/).
import { deflateSync } from 'node:zlib';
import { Buffer } from 'node:buffer';
import console from 'node:console';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src-tauri', 'icons');
mkdirSync(dir, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function png(size, [r, g, b]) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const c = (size - 1) / 2, rad = size * 0.46;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const inner = d < rad * 0.45;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      const a = d <= rad ? 255 : d <= rad + 1 ? Math.round(255 * (rad + 1 - d)) : 0;
      raw[o] = inner ? 255 : r; raw[o + 1] = inner ? 255 : g; raw[o + 2] = inner ? 255 : b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
function ico(pngBuf, size) {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h[6] = size >= 256 ? 0 : size; h[7] = size >= 256 ? 0 : size;
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(pngBuf.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, pngBuf]);
}
const TEAL = [20, 184, 166], AMBER = [245, 158, 11];
writeFileSync(join(dir, '32x32.png'), png(32, TEAL));
writeFileSync(join(dir, '128x128.png'), png(128, TEAL));
writeFileSync(join(dir, '128x128@2x.png'), png(256, TEAL));
writeFileSync(join(dir, 'icon.png'), png(512, TEAL));
writeFileSync(join(dir, 'icon.ico'), ico(png(256, TEAL), 256));
writeFileSync(join(dir, 'tray-normal.png'), png(32, TEAL));
writeFileSync(join(dir, 'tray-amber.png'), png(32, AMBER));
console.log('icons written to', dir);
