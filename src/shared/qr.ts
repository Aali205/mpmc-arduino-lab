/**
 * Small QR Code encoder (ISO/IEC 18004), written for the lab so the app
 * stays offline and dependency-free. Byte mode, error-correction level M,
 * versions 1–10 (up to 213 bytes), mask chosen by the standard penalty
 * score. Output: a square boolean matrix (true = dark module).
 */

export interface QrCode {
  size: number;
  /** modules[y][x] */
  modules: boolean[][];
}

/** Error-correction level M block structure per version: [ecPerBlock, [count, dataWords][]] */
const EC_M: Array<[number, Array<[number, number]>]> = [
  [10, [[1, 16]]], // v1
  [16, [[1, 28]]], // v2
  [26, [[1, 44]]], // v3
  [18, [[2, 32]]], // v4
  [24, [[2, 43]]], // v5
  [16, [[4, 27]]], // v6
  [18, [[4, 31]]], // v7
  [22, [[2, 38], [2, 39]]], // v8
  [22, [[3, 36], [2, 37]]], // v9
  [26, [[4, 43], [1, 44]]], // v10
];

const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

const EC_LEVEL_M_BITS = 0b00;

function dataCapacity(version: number): number {
  const [, blocks] = EC_M[version - 1]!;
  return blocks.reduce((n, [count, words]) => n + count * words, 0);
}

// ---- GF(256) Reed–Solomon (polynomial 0x11D) ----

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a]! + LOG[b]!]!;
}

function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j]! ^= poly[j]!;
      next[j + 1]! ^= gfMul(poly[j]!, EXP[i]!);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data: number[], gen: number[]): number[] {
  const rem = new Array<number>(gen.length - 1).fill(0);
  for (const b of data) {
    const factor = b ^ rem.shift()!;
    rem.push(0);
    for (let j = 0; j < rem.length; j++) rem[j]! ^= gfMul(gen[j + 1]!, factor);
  }
  return rem;
}

// ---- bit stream ----

class Bits {
  bits: number[] = [];
  push(value: number, count: number): void {
    for (let i = count - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  }
}

function encodeData(bytes: Uint8Array): { version: number; codewords: number[] } {
  let version = 1;
  while (version <= 10 && dataCapacity(version) * 8 < 4 + (version < 10 ? 8 : 16) + bytes.length * 8) version++;
  if (version > 10) throw new Error('QR: text too long (max 213 bytes)');
  const cap = dataCapacity(version) * 8;
  const b = new Bits();
  b.push(0b0100, 4);
  b.push(bytes.length, version < 10 ? 8 : 16);
  for (const x of bytes) b.push(x, 8);
  b.push(0, Math.min(4, cap - b.bits.length));
  while (b.bits.length % 8) b.bits.push(0);
  for (let pad = 0xec; b.bits.length < cap; pad ^= 0xec ^ 0x11) b.push(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < b.bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | b.bits[i + j]!;
    data.push(v);
  }

  // split into blocks, compute EC, interleave
  const [ecLen, groups] = EC_M[version - 1]!;
  const gen = rsGenerator(ecLen);
  const blocks: number[][] = [];
  const ecs: number[][] = [];
  let pos = 0;
  for (const [count, words] of groups) {
    for (let i = 0; i < count; i++) {
      const block = data.slice(pos, pos + words);
      pos += words;
      blocks.push(block);
      ecs.push(rsRemainder(block, gen));
    }
  }
  const out: number[] = [];
  const maxWords = Math.max(...blocks.map((x) => x.length));
  for (let i = 0; i < maxWords; i++) for (const blk of blocks) if (i < blk.length) out.push(blk[i]!);
  for (let i = 0; i < ecLen; i++) for (const ec of ecs) out.push(ec[i]!);
  return { version, codewords: out };
}

// ---- matrix ----

function bchFormat(data5: number): number {
  let rem = data5;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data5 << 10) | rem) ^ 0x5412;
}

function bchVersion(version: number): number {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function maskBit(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0: return (x + y) % 2 === 0;
    case 1: return y % 2 === 0;
    case 2: return x % 3 === 0;
    case 3: return (x + y) % 3 === 0;
    case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function penalty(m: boolean[][]): number {
  const n = m.length;
  let score = 0;
  // runs of 5+ same colour, and finder-like 1:1:3:1:1 patterns, rows and columns
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < n; i++) {
      const line = (j: number): boolean => (pass === 0 ? m[i]![j]! : m[j]![i]!);
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && line(j) === line(j - 1)) {
          run++;
        } else {
          if (run >= 5) score += run - 2;
          run = 1;
        }
      }
      for (let j = 0; j + 7 <= n; j++) {
        const p = [line(j), line(j + 1), line(j + 2), line(j + 3), line(j + 4), line(j + 5), line(j + 6)];
        const isFinder = p[0] && !p[1] && p[2] && p[3] && p[4] && !p[5] && p[6];
        if (!isFinder) continue;
        const lightBefore = j >= 4 && !line(j - 1) && !line(j - 2) && !line(j - 3) && !line(j - 4);
        const lightAfter = j + 10 < n + 0 && !line(j + 7) && !line(j + 8) && !line(j + 9) && !line(j + 10);
        if (lightBefore || lightAfter) score += 40;
      }
    }
  }
  // 2x2 blocks
  for (let y = 0; y + 1 < n; y++)
    for (let x = 0; x + 1 < n; x++) {
      const c = m[y]![x]!;
      if (c === m[y]![x + 1] && c === m[y + 1]![x] && c === m[y + 1]![x + 1]) score += 3;
    }
  // dark proportion
  let dark = 0;
  for (const row of m) for (const c of row) if (c) dark++;
  const k = Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n));
  score += k * 10;
  return score;
}

/** Encode text (UTF-8) as a QR Code, error-correction level M. */
export function qrEncode(text: string): QrCode {
  const { version, codewords } = encodeData(new TextEncoder().encode(text));
  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const set = (x: number, y: number, dark: boolean): void => {
    modules[y]![x] = dark;
    isFunction[y]![x] = true;
  };

  // finders + separators
  const finder = (cx: number, cy: number): void => {
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  // timing
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  // alignment
  const pos = ALIGN[version - 1]!;
  for (let i = 0; i < pos.length; i++)
    for (let j = 0; j < pos.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
      const cx = pos[i]!;
      const cy = pos[j]!;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  // reserve format info (filled per mask below) and the dark module
  const drawFormat = (mask: number): void => {
    const bits = bchFormat((EC_LEVEL_M_BITS << 3) | mask);
    const bit = (i: number): boolean => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);
  // version info (v7+)
  if (version >= 7) {
    const bits = bchVersion(version);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, bit);
      set(b, a, bit);
    }
  }

  // data placement: zigzag from bottom-right, column pairs, skipping the timing column
  let i = 0;
  const total = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y]![x] && i < total) {
          modules[y]![x] = ((codewords[i >>> 3]! >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
  }

  // choose the mask with the lowest penalty
  const apply = (mask: number): void => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isFunction[y]![x] && maskBit(mask, x, y)) modules[y]![x] = !modules[y]![x];
  };
  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    apply(mask);
    drawFormat(mask);
    const s = penalty(modules);
    if (s < bestScore) {
      bestScore = s;
      best = mask;
    }
    apply(mask); // undo
  }
  apply(best);
  drawFormat(best);
  return { size, modules };
}

/** SVG markup for a QR Code: dark modules on a white background with a 4-module quiet zone. */
export function qrSvg(qr: QrCode, dark = '#000', light = '#fff'): string {
  const q = 4;
  const n = qr.size + q * 2;
  let d = '';
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y]![x]) d += `M${x + q} ${y + q}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="${light}"/><path d="${d}" fill="${dark}"/></svg>`;
}
