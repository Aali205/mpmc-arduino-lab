// Draws the app icon (resources/icon.png, 256×256) with no dependencies:
// a navy rounded square, a teal "chip" with header pins — the same logo as the
// renderer's top bar. electron-builder converts the PNG to .ico at build time.
//   node scripts/gen-icon.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';

const N = 256;
const px = new Uint8Array(N * N * 4);

const fill = (x, y, [r, g, b, a = 255]) => {
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  const i = (y * N + x) * 4;
  const k = a / 255;
  px[i] = Math.round(px[i] * (1 - k) + r * k);
  px[i + 1] = Math.round(px[i + 1] * (1 - k) + g * k);
  px[i + 2] = Math.round(px[i + 2] * (1 - k) + b * k);
  px[i + 3] = Math.min(255, px[i + 3] + a);
};

/** rounded rectangle with 4× supersampled edges */
function roundRect(x0, y0, x1, y1, r, color) {
  for (let y = Math.floor(y0); y < Math.ceil(y1); y++) {
    for (let x = Math.floor(x0); x < Math.ceil(x1); x++) {
      let inside = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const cx = x + (sx + 0.5) / 4;
          const cy = y + (sy + 0.5) / 4;
          if (cx < x0 || cx > x1 || cy < y0 || cy > y1) continue;
          const dx = Math.max(x0 + r - cx, 0, cx - (x1 - r));
          const dy = Math.max(y0 + r - cy, 0, cy - (y1 - r));
          if (dx * dx + dy * dy <= r * r) inside++;
        }
      }
      if (inside) fill(x, y, [...color.slice(0, 3), Math.round(((color[3] ?? 255) * inside) / 16)]);
    }
  }
}

const NAVY = [11, 18, 32];
const TEAL_DARK = [15, 118, 110];
const TEAL = [20, 184, 166];
const MINT = [153, 246, 228];

roundRect(0, 0, N, N, 48, NAVY);
roundRect(40, 40, 216, 216, 28, TEAL_DARK);
roundRect(76, 76, 180, 180, 16, TEAL);
// header pins on all four sides
for (const t of [84, 116, 148]) {
  roundRect(14, t, 40, t + 12, 4, MINT); // left
  roundRect(216, t, 242, t + 12, 4, MINT); // right
  roundRect(t, 14, t + 12, 40, 4, MINT); // top
  roundRect(t, 216, t + 12, 242, 4, MINT); // bottom
}
// pin-1 dot on the chip
roundRect(90, 90, 106, 106, 8, MINT);

// --- PNG encoding ---
const raw = Buffer.alloc((N * 4 + 1) * N);
for (let y = 0; y < N; y++) {
  raw[y * (N * 4 + 1)] = 0; // filter: none
  Buffer.from(px.buffer, y * N * 4, N * 4).copy(raw, y * (N * 4 + 1) + 1);
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(N, 0);
ihdr.writeUInt32BE(N, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 6; // RGBA
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
mkdirSync('resources', { recursive: true });
writeFileSync('resources/icon.png', png);
console.log(`resources/icon.png written (${png.length} bytes)`);
