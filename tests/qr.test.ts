import { describe, expect, it } from 'vitest';
import { qrEncode, qrSvg } from '../src/shared/qr';

/** An independent reader: format info → mask → zigzag read → RS check → payload. */
function readQr(size: number, m: boolean[][]): { version: number; mask: number; text: string } {
  const version = (size - 17) / 4;
  // ---- function-module map from geometry alone
  const fn: boolean[][] = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));
  const mark = (x0: number, y0: number, w: number, h: number): void => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if (x >= 0 && y >= 0 && x < size && y < size) fn[y]![x] = true;
  };
  mark(0, 0, 9, 9); // finder + separator + format
  mark(size - 8, 0, 8, 9);
  mark(0, size - 8, 9, 8);
  for (let i = 0; i < size; i++) { fn[6]![i] = true; fn[i]![6] = true; }
  const ALIGN: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
  const pos = ALIGN[version - 1]!;
  for (let i = 0; i < pos.length; i++) for (let j = 0; j < pos.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
    mark(pos[i]! - 2, pos[j]! - 2, 5, 5);
  }
  if (version >= 7) { mark(size - 11, 0, 3, 6); mark(0, size - 11, 6, 3); }

  // ---- format info (first copy), BCH check, mask
  const fbits: boolean[] = [];
  for (let i = 0; i <= 5; i++) fbits[i] = m[i]![8]!;
  fbits[6] = m[7]![8]!; fbits[7] = m[8]![8]!; fbits[8] = m[8]![7]!;
  for (let i = 9; i < 15; i++) fbits[i] = m[8]![14 - i]!;
  let f = 0;
  for (let i = 14; i >= 0; i--) f = (f << 1) | (fbits[i] ? 1 : 0);
  f ^= 0x5412;
  let rem = f;
  for (let i = 0; i < 15; i++) rem = (rem & 0x4000) ? (rem << 1) ^ (0x537 << 5) ^ 0 : rem << 1; // not used
  // simpler BCH check: recompute from the 5 data bits
  const data5 = f >>> 10;
  let r = data5;
  for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  expect(((data5 << 10) | r) & 0x7fff).toBe(f);
  expect(data5 >>> 3).toBe(0b00); // level M
  const mask = data5 & 7;
  const maskBit = (x: number, y: number): boolean => [
    (x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0,
    (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, ((x * y) % 2) + ((x * y) % 3) === 0,
    (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mask]!;

  // ---- zigzag read
  const bits: number[] = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j;
      const upward = ((right + 1) & 2) === 0;
      const y = upward ? size - 1 - vert : vert;
      if (!fn[y]![x]) bits.push((m[y]![x]! !== maskBit(x, y)) ? 1 : 0);
    }
  }
  const EC_M: Array<[number, Array<[number, number]>]> = [
    [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
    [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
  ];
  const [ecLen, groups] = EC_M[version - 1]!;
  const lens: number[] = [];
  for (const [count, words] of groups) for (let i = 0; i < count; i++) lens.push(words);
  const total = lens.reduce((a, b) => a + b, 0) + ecLen * lens.length;
  const cw: number[] = [];
  for (let i = 0; i + 8 <= bits.length && cw.length < total; i += 8) cw.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  expect(cw.length).toBe(total);
  // de-interleave
  const blocks: number[][] = lens.map(() => []);
  let p = 0;
  const maxLen = Math.max(...lens);
  for (let i = 0; i < maxLen; i++) for (let b = 0; b < lens.length; b++) if (i < lens[b]!) blocks[b]!.push(cw[p++]!);
  const ecs: number[][] = lens.map(() => []);
  for (let i = 0; i < ecLen; i++) for (let b = 0; b < lens.length; b++) ecs[b]!.push(cw[p++]!);
  // ---- RS: every block's codeword polynomial must be divisible by the generator (syndromes zero)
  const EXP = new Uint8Array(512); const LOG = new Uint8Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!;
  const mul = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);
  for (let b = 0; b < lens.length; b++) {
    const poly = [...blocks[b]!, ...ecs[b]!];
    for (let s = 0; s < ecLen; s++) {
      // evaluate at alpha^s
      let v = 0;
      for (const c of poly) v = mul(v, EXP[s]!) ^ c;
      expect(v).toBe(0);
    }
  }
  // ---- payload
  const dataBits: number[] = [];
  for (const blk of blocks) for (const c of blk) for (let i = 7; i >= 0; i--) dataBits.push((c >>> i) & 1);
  const take = (n: number): number => { let v = 0; for (let i = 0; i < n; i++) v = (v << 1) | dataBits.shift()!; return v; };
  expect(take(4)).toBe(0b0100);
  const len = take(version < 10 ? 8 : 16);
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = take(8);
  return { version, mask, text: new TextDecoder().decode(bytes) };
}

describe('QR encoder', () => {
  it('round-trips short, medium and long texts through an independent reader', () => {
    for (const text of ['HELLO', 'https://github.com/Aali205/mpmc-arduino-lab/releases/latest/download/MPMC-Lab-Phone.apk', 'x'.repeat(200), 'مختبر MPMC – عربي']) {
      const qr = qrEncode(text);
      const back = readQr(qr.size, qr.modules);
      expect(back.text).toBe(text);
      expect(qr.size).toBe(back.version * 4 + 17);
    }
  });

  it('picks versions by capacity and refuses more than 213 bytes', () => {
    expect(qrEncode('a').size).toBe(21);
    expect(qrEncode('x'.repeat(14)).size).toBe(21);
    expect(qrEncode('x'.repeat(15)).size).toBe(25);
    expect(qrEncode('x'.repeat(213)).size).toBe(57);
    expect(() => qrEncode('x'.repeat(214))).toThrow();
  });

  it('draws finder patterns, the dark module and a quiet zone in the SVG', () => {
    const qr = qrEncode('test');
    const m = qr.modules;
    const n = qr.size;
    for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) {
      expect(m[cy]![cx]).toBe(true);
      expect(m[cy - 1]![cx]).toBe(true);
      expect(m[cy - 2]![cx]).toBe(false);
      expect(m[cy - 3]![cx]).toBe(true);
    }
    expect(m[n - 8]![8]).toBe(true);
    const svg = qrSvg(qr);
    expect(svg).toContain(`viewBox="0 0 ${n + 8} ${n + 8}"`);
    expect(svg).toContain('<path d="M');
  });
});
