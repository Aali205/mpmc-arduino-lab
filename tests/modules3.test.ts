import { describe, expect, it } from 'vitest';
import '../src/circuit/catalog';
import { nokia5110 } from '../src/sim/modules/nokia5110';
import { ili9341 } from '../src/sim/modules/ili9341';
import { SD_CARD_BYTES, countRootEntries, crc7, formatFat16, microsd } from '../src/sim/modules/microsd';
import { irReceiver } from '../src/sim/modules/irReceiver';
import { crcA, mfrc522 } from '../src/sim/modules/mfrc522';
import { fakeContext } from './helpers/fakeContext';

const US = 16;

describe('Nokia 5110 (PCD8544)', () => {
  it('decodes bit-banged commands and data into the page-packed frame buffer', () => {
    const ctx = fakeContext('nokia5110');
    const b = nokia5110(ctx);
    ctx.attach(b.onLevel);
    ctx.set('CE', false);
    ctx.set('CLK', false);
    const shiftOut = (byte: number): void => {
      for (let i = 7; i >= 0; i--) {
        ctx.set('DIN', ((byte >> i) & 1) === 1);
        ctx.set('CLK', true);
        ctx.set('CLK', false);
      }
    };
    ctx.set('DC', false);
    shiftOut(0x21); // extended instruction set
    shiftOut(0xbf); // Vop (ignored)
    shiftOut(0x20); // basic set, horizontal addressing
    shiftOut(0x0c); // display normal
    shiftOut(0x41); // Y = 1
    shiftOut(0x82); // X = 2
    ctx.set('DC', true);
    shiftOut(0xff);
    shiftOut(0x81);
    shiftOut(0x18);
    b.tick!();
    const r = ctx.reports.at(-1)!;
    const fb = r['fb'] as number[];
    expect(r['width']).toBe(84);
    expect(r['height']).toBe(48);
    expect(r['on']).toBe(true);
    expect(r['inverse']).toBe(false);
    expect(fb.length).toBe(84 * 6);
    expect(fb[84 * 1 + 2]).toBe(0xff);
    expect(fb[84 * 1 + 3]).toBe(0x81);
    expect(fb[84 * 1 + 4]).toBe(0x18);
    expect(fb[84 * 1 + 1]).toBe(0);
    // nothing else is reported until something changes
    ctx.reports.length = 0;
    b.tick!();
    expect(ctx.reports).toHaveLength(0);
  });

  it('ignores clocks while CE is high and clears on RST', () => {
    const ctx = fakeContext('nokia5110');
    const b = nokia5110(ctx);
    ctx.attach(b.onLevel);
    ctx.set('CE', false);
    ctx.set('DC', true);
    const shiftOut = (byte: number): void => {
      for (let i = 7; i >= 0; i--) {
        ctx.set('DIN', ((byte >> i) & 1) === 1);
        ctx.set('CLK', true);
        ctx.set('CLK', false);
      }
    };
    shiftOut(0x55);
    ctx.set('CE', true);
    shiftOut(0xaa);
    ctx.set('CE', false);
    b.tick!();
    let fb = (ctx.reports.at(-1)!['fb'] as number[]);
    expect(fb[0]).toBe(0x55);
    expect(fb[1]).toBe(0);
    ctx.set('RST', false);
    ctx.set('RST', true);
    b.tick!();
    fb = ctx.reports.at(-1)!['fb'] as number[];
    expect(fb[0]).toBe(0);
  });

  it('takes the same bytes over hardware SPI and supports vertical addressing', () => {
    const ctx = fakeContext('nokia5110');
    const b = nokia5110(ctx);
    ctx.attach(b.onLevel);
    const spi = b.spi!;
    expect(spi.csLeg).toBe('CE');
    ctx.set('DC', false);
    spi.transfer(0x22); // vertical addressing
    spi.transfer(0x0d); // inverse video
    spi.transfer(0x40);
    spi.transfer(0x80 | 5);
    ctx.set('DC', true);
    spi.transfer(0x01);
    spi.transfer(0x02);
    b.tick!();
    const r = ctx.reports.at(-1)!;
    const fb = r['fb'] as number[];
    expect(r['inverse']).toBe(true);
    expect(fb[0 * 84 + 5]).toBe(0x01);
    expect(fb[1 * 84 + 5]).toBe(0x02);
  });
});

describe('ILI9341', () => {
  const setup = () => {
    const ctx = fakeContext('ili9341');
    const b = ili9341(ctx);
    ctx.attach(b.onLevel);
    const spi = b.spi!;
    const cmd = (c: number, ...data: number[]): void => {
      ctx.set('DC', false);
      spi.transfer(c);
      ctx.set('DC', true);
      for (const d of data) spi.transfer(d);
    };
    const window = (x0: number, y0: number, x1: number, y1: number): void => {
      cmd(0x2a, x0 >> 8, x0 & 0xff, x1 >> 8, x1 & 0xff);
      cmd(0x2b, y0 >> 8, y0 & 0xff, y1 >> 8, y1 & 0xff);
      cmd(0x2c);
    };
    const pixels = (...colors: number[]): void => {
      for (const c of colors) {
        spi.transfer(c >> 8);
        spi.transfer(c & 0xff);
      }
    };
    return { ctx, b, cmd, window, pixels };
  };

  it('fills a 2×2 window left→right, top→bottom in rotation 0', () => {
    const { ctx, b, cmd, window, pixels } = setup();
    cmd(0x01); // SWRESET
    cmd(0x11); // SLPOUT
    cmd(0x36, 0x48); // MADCTL rotation 0
    cmd(0x3a, 0x55); // 16 bpp
    cmd(0x29); // DISPON
    window(10, 20, 11, 21);
    pixels(0xf800, 0x07e0, 0x001f, 0xffff);
    b.tick!();
    const r = ctx.reports.at(-1)!;
    const fb = r['fb'] as number[];
    expect(r['width']).toBe(240);
    expect(r['height']).toBe(320);
    expect(r['on']).toBe(true);
    expect(r['rotation']).toBe(0);
    expect(fb.length).toBe(240 * 320);
    expect(fb[20 * 240 + 10]).toBe(0xf800);
    expect(fb[20 * 240 + 11]).toBe(0x07e0);
    expect(fb[21 * 240 + 10]).toBe(0x001f);
    expect(fb[21 * 240 + 11]).toBe(0xffff);
    expect(fb[20 * 240 + 12]).toBe(0);
    ctx.reports.length = 0;
    b.tick!();
    expect(ctx.reports).toHaveLength(0); // clean: no report
  });

  it('maps rotation 1 (MV) the way Adafruit_GFX expects', () => {
    const { ctx, b, cmd, window, pixels } = setup();
    cmd(0x29);
    // landscape (0,0) lands top-right of the portrait panel, (319,0) bottom-right, (0,239) top-left
    cmd(0x36, 0x28);
    window(0, 0, 0, 0);
    pixels(0x1111);
    window(319, 0, 319, 0);
    pixels(0x2222);
    window(0, 239, 0, 239);
    pixels(0x5555);
    b.tick!();
    const r = ctx.reports.at(-1)!;
    const fb = r['fb'] as number[];
    expect(r['rotation']).toBe(1);
    expect(fb[0 * 240 + 239]).toBe(0x1111);
    expect(fb[319 * 240 + 239]).toBe(0x2222);
    expect(fb[0 * 240 + 0]).toBe(0x5555);
  });

  it('rotation 2 and 3 corners', () => {
    const { ctx, b, cmd, window, pixels } = setup();
    cmd(0x29);
    cmd(0x36, 0x88);
    window(0, 0, 0, 0);
    pixels(0x3333);
    cmd(0x36, 0xe8);
    window(0, 0, 0, 0);
    pixels(0x4444);
    b.tick!();
    const fb = ctx.reports.at(-1)!['fb'] as number[];
    expect(fb[319 * 240 + 239]).toBe(0x3333);
    expect(fb[319 * 240 + 0]).toBe(0x4444);
  });
});

describe('microSD card', () => {
  const setup = () => {
    const ctx = fakeContext('microsd');
    const b = microsd(ctx);
    const spi = b.spi!;
    spi.select?.();
    /** send a command, return R1 (first response byte with bit 7 clear) */
    const command = (cmd: number, arg: number, crc = 0xff): number => {
      spi.transfer(0x40 | cmd);
      spi.transfer((arg >>> 24) & 0xff);
      spi.transfer((arg >>> 16) & 0xff);
      spi.transfer((arg >>> 8) & 0xff);
      spi.transfer(arg & 0xff);
      spi.transfer(crc);
      for (let i = 0; i < 16; i++) {
        const r = spi.transfer(0xff);
        if ((r & 0x80) === 0) return r;
      }
      return -1;
    };
    const readBlock = (lba: number): number[] => {
      expect(command(17, lba * 512)).toBe(0x00);
      let token = 0xff;
      for (let i = 0; i < 100 && token === 0xff; i++) token = spi.transfer(0xff);
      expect(token).toBe(0xfe);
      const data: number[] = [];
      for (let i = 0; i < 512; i++) data.push(spi.transfer(0xff));
      spi.transfer(0xff);
      spi.transfer(0xff); // CRC
      return data;
    };
    const writeBlock = (lba: number, data: number[]): void => {
      expect(command(24, lba * 512)).toBe(0x00);
      spi.transfer(0xff);
      spi.transfer(0xfe);
      for (let i = 0; i < 512; i++) spi.transfer(data[i] ?? 0);
      spi.transfer(0xff);
      spi.transfer(0xff);
      expect(spi.transfer(0xff) & 0x1f).toBe(0x05); // data accepted
      let busy = 0;
      while (spi.transfer(0xff) !== 0xff && busy++ < 100) {
        /* wait not busy */
      }
      expect(busy).toBeLessThan(100);
    };
    const init = (): void => {
      expect(command(0, 0, 0x95)).toBe(0x01);
      expect(command(8, 0x1aa, 0x87)).toBe(0x01);
      const r7 = [spi.transfer(0xff), spi.transfer(0xff), spi.transfer(0xff), spi.transfer(0xff)];
      expect(r7).toEqual([0x00, 0x00, 0x01, 0xaa]);
      let r1 = 0x01;
      for (let i = 0; i < 10 && r1 !== 0; i++) {
        expect(command(55, 0)).toBeLessThan(0x02);
        r1 = command(41, 0x40000000);
      }
      expect(r1).toBe(0x00);
      expect(command(58, 0)).toBe(0x00);
      const ocr = [spi.transfer(0xff), spi.transfer(0xff), spi.transfer(0xff), spi.transfer(0xff)];
      expect(ocr[0]! & 0xc0).toBe(0x80); // powered up, not SDHC → byte addressing
      expect(command(16, 512)).toBe(0x00);
    };
    return { ctx, b, spi, command, readBlock, writeBlock, init };
  };

  it('CRC-7 matches the well-known CMD0 value', () => {
    expect(crc7([0x40, 0, 0, 0, 0])).toBe(0x4a);
    expect(crc7([0x48, 0, 0, 0x01, 0xaa])).toBe(0x43);
  });

  it('formats a FAT16 volume the SD library accepts', () => {
    const img = new Uint8Array(SD_CARD_BYTES);
    const l = formatFat16(img);
    expect(l.clusterCount).toBeGreaterThanOrEqual(4085);
    expect(l.clusterCount).toBeLessThan(65525);
    expect(Math.log2(l.sectorsPerCluster) % 1).toBe(0);
    expect(l.fatCount).toBe(2);
    expect(l.rootEntries).toBe(512);
    // the FAT must be able to hold every cluster
    expect(l.sectorsPerFat * 512).toBeGreaterThanOrEqual((l.clusterCount + 2) * 2);
    // partition table entry
    expect(img[446 + 4]).toBe(0x06);
    expect(img[446 + 8]).toBe(l.partitionStart);
    expect([img[510], img[511]]).toEqual([0x55, 0xaa]);
    const bs = l.partitionStart * 512;
    expect(img[bs + 11]! | (img[bs + 12]! << 8)).toBe(512);
    expect(img[bs + 13]).toBe(l.sectorsPerCluster);
    expect(String.fromCharCode(...img.subarray(bs + 54, bs + 59))).toBe('FAT16');
    // the same cluster count the SD library computes
    const totalBlocks = img[bs + 19]! | (img[bs + 20]! << 8) || (img[bs + 32]! | (img[bs + 33]! << 8) | (img[bs + 34]! << 16) | (img[bs + 35]! << 24));
    const fatStart = l.partitionStart + l.reservedSectors;
    const rootStart = fatStart + l.fatCount * l.sectorsPerFat;
    const dataStart = rootStart + Math.floor((32 * 512 + 511) / 512);
    expect(Math.floor((totalBlocks - (dataStart - l.partitionStart)) / l.sectorsPerCluster)).toBe(l.clusterCount);
    expect(countRootEntries(img, l)).toBe(0);
  });

  it('initialises (CMD0/CMD8/ACMD41/CMD58) and reads the MBR with CMD17', () => {
    const { command, readBlock, init } = setup();
    init();
    const mbr = readBlock(0);
    expect(mbr[510]).toBe(0x55);
    expect(mbr[511]).toBe(0xaa);
    expect(mbr[446 + 4]).toBe(0x06);
    const boot = readBlock(1);
    expect(boot[510]).toBe(0x55);
    expect(boot[511]).toBe(0xaa);
    expect(String.fromCharCode(...boot.slice(54, 59))).toBe('FAT16');
    expect(command(9, 0)).toBe(0x00);
  });

  it('answers the CSD, rejects unknown commands and keeps a written block', () => {
    const { ctx, b, spi, command, readBlock, writeBlock, init } = setup();
    init();
    expect(command(9, 0)).toBe(0x00);
    let token = 0xff;
    for (let i = 0; i < 10 && token === 0xff; i++) token = spi.transfer(0xff);
    expect(token).toBe(0xfe);
    const csd: number[] = [];
    for (let i = 0; i < 16; i++) csd.push(spi.transfer(0xff));
    spi.transfer(0xff);
    spi.transfer(0xff);
    const readBlLen = csd[5]! & 0x0f;
    const cSize = ((csd[6]! & 0x03) << 10) | (csd[7]! << 2) | (csd[8]! >> 6);
    const cSizeMult = ((csd[9]! & 0x03) << 1) | (csd[10]! >> 7);
    expect((cSize + 1) << (cSizeMult + readBlLen - 7)).toBe(SD_CARD_BYTES / 512);
    expect(crc7(csd.slice(0, 15))).toBe(csd[15]! >> 1);
    expect(command(18, 0) & 0x04).toBe(0x04); // multi-block read: illegal here
    // write a root-directory entry: a file "HELLO.TXT"
    b.tick!();
    expect(ctx.reports.at(-1)!['files']).toBe(0);
    const l = formatFat16(new Uint8Array(SD_CARD_BYTES));
    const entry = new Array<number>(512).fill(0);
    'HELLO   TXT'.split('').forEach((ch, i) => (entry[i] = ch.charCodeAt(0)));
    entry[11] = 0x20; // archive
    entry[26] = 2; // first cluster
    entry[28] = 5; // size
    writeBlock(l.rootDirSector, entry);
    const back = readBlock(l.rootDirSector);
    expect(back.slice(0, 11)).toEqual(entry.slice(0, 11));
    expect(back[28]).toBe(5);
    b.tick!();
    expect(ctx.reports.at(-1)!['files']).toBe(1);
    // CMD13 status: two zero bytes
    expect(command(13, 0)).toBe(0x00);
    expect(spi.transfer(0xff)).toBe(0x00);
  });
});

describe('IR receiver (NEC)', () => {
  it('emits a 9 ms header, 4.5 ms space and 32 LSB-first bits for a remote click', () => {
    const ctx = fakeContext('ir-receiver');
    const b = irReceiver(ctx);
    ctx.attach(b.onLevel);
    b.tick!();
    expect(ctx.reports.at(-1)!['burst']).toBe(false);
    ctx.events.push({ key: 'key', value: 0x45 });
    b.tick!();
    expect(ctx.reports.at(-1)).toMatchObject({ burst: true, code: 0x45 });
    ctx.advance(120_000 * US);
    const out = ctx.trace.filter(([, leg]) => leg === 'OUT');
    // low, high, then 33 marks (32 bits + stop) each followed by a space, the last one 'z'
    expect(out[0]![2]).toBe('low');
    expect(out[1]![2]).toBe('high');
    expect((out[1]![0] - out[0]![0]) / US).toBeCloseTo(9000, 0);
    expect((out[2]![0] - out[1]![0]) / US).toBeCloseTo(4500, 0);
    const bits: number[] = [];
    for (let k = 0; k < 32; k++) {
      const mark = out[2 + 2 * k]!;
      const space = out[3 + 2 * k]!;
      const next = out[4 + 2 * k]!;
      expect(mark[2]).toBe('low');
      expect(space[2]).toBe('high');
      expect((space[0] - mark[0]) / US).toBeCloseTo(562.5, 0);
      const spaceUs = (next[0] - space[0]) / US;
      bits.push(spaceUs > 1100 ? 1 : 0);
      expect(spaceUs).toBeCloseTo(bits[k] ? 1687.5 : 562.5, 0);
    }
    const bytes = [0, 1, 2, 3].map((i) => bits.slice(i * 8, i * 8 + 8).reduce((acc, bit, j) => acc | (bit << j), 0));
    expect(bytes).toEqual([0x00, 0xff, 0x45, 0xba]);
    // final stop mark, then released to the pull-up
    const stop = out[2 + 64]!;
    const release = out[3 + 64]!;
    expect(stop[2]).toBe('low');
    expect(release[2]).toBe('z');
    expect((release[0] - stop[0]) / US).toBeCloseTo(562.5, 0);
    expect(out.length).toBe(4 + 64);
    b.tick!();
    expect(ctx.reports.at(-1)!['burst']).toBe(false);
  });

  it('queues a second click until the first frame and a gap are done', () => {
    const ctx = fakeContext('ir-receiver');
    const b = irReceiver(ctx);
    ctx.events.push({ key: 'key', value: 0x01 }, { key: 'key', value: 0x02 });
    b.tick!();
    // a frame for 0x01 is 13.5 + 16×2.25 + 16×1.125 + 0.56 ≈ 67.6 ms; the next one starts 40 ms later
    ctx.advance(80_000 * US);
    const lows = ctx.trace.filter(([, leg, d]) => leg === 'OUT' && d === 'low').length;
    expect(lows).toBe(34); // one frame only so far
    ctx.advance(200_000 * US);
    expect(ctx.trace.filter(([, leg, d]) => leg === 'OUT' && d === 'low').length).toBe(68);
  });
});

describe('MFRC522', () => {
  const setup = (card: number) => {
    const ctx = fakeContext('mfrc522', { controls: { card } });
    const b = mfrc522(ctx);
    ctx.attach(b.onLevel);
    const spi = b.spi!;
    const wr = (reg: number, ...values: number[]): void => {
      spi.select!();
      spi.transfer((reg << 1) & 0x7e);
      for (const v of values) spi.transfer(v);
      spi.deselect!();
    };
    const rd = (reg: number): number => {
      spi.select!();
      spi.transfer(0x80 | ((reg << 1) & 0x7e));
      const v = spi.transfer(0x00);
      spi.deselect!();
      return v;
    };
    const rdMany = (reg: number, count: number): number[] => {
      const a = 0x80 | ((reg << 1) & 0x7e);
      spi.select!();
      spi.transfer(a);
      const out: number[] = [];
      for (let i = 0; i < count - 1; i++) out.push(spi.transfer(a));
      out.push(spi.transfer(0x00));
      spi.deselect!();
      return out;
    };
    /** PCD_CommunicateWithPICC(Transceive) as the library does it */
    const transceive = (data: number[], txLastBits: number): { irq: number; err: number; data: number[]; lastBits: number } => {
      wr(0x01, 0x00); // Idle
      wr(0x04, 0x7f); // clear irqs
      wr(0x0a, 0x80); // flush FIFO
      wr(0x09, ...data);
      wr(0x0d, txLastBits);
      wr(0x01, 0x0c); // Transceive
      wr(0x0d, rd(0x0d) | 0x80); // StartSend
      const irq = rd(0x04);
      const err = rd(0x06);
      const n = rd(0x0a);
      const out = n ? rdMany(0x09, n) : [];
      return { irq, err, data: out, lastBits: rd(0x0c) & 0x07 };
    };
    const calcCrc = (data: number[]): [number, number] => {
      wr(0x01, 0x00);
      wr(0x05, 0x04);
      wr(0x0a, 0x80);
      wr(0x09, ...data);
      wr(0x01, 0x03);
      expect(rd(0x05) & 0x04).toBe(0x04);
      wr(0x01, 0x00);
      return [rd(0x22), rd(0x21)];
    };
    b.tick!();
    return { ctx, b, wr, rd, transceive, calcCrc };
  };

  it('reads VersionReg = 0x92 and answers REQA with ATQA when a card is present', () => {
    const { rd, transceive } = setup(1);
    expect(rd(0x37)).toBe(0x92);
    const r = transceive([0x26], 7);
    expect(r.irq & 0x30).not.toBe(0);
    expect(r.irq & 0x01).toBe(0);
    expect(r.err & 0x13).toBe(0);
    expect(r.data).toEqual([0x04, 0x00]);
    expect(r.lastBits).toBe(0);
  });

  it('times out without a card', () => {
    const { transceive } = setup(0);
    const r = transceive([0x26], 7);
    expect(r.irq & 0x01).toBe(0x01);
    expect(r.data).toEqual([]);
  });

  it('runs anticollision + select, computes CRC_A and halts', () => {
    const { ctx, b, transceive, calcCrc, rd } = setup(1);
    expect(crcA([0x50, 0x00])).toBe(0xcd57); // HLTA CRC: 57 CD
    expect(calcCrc([0x50, 0x00])).toEqual([0x57, 0xcd]);
    transceive([0x26], 7);
    const anti = transceive([0x93, 0x20], 0);
    expect(anti.data).toEqual([0x4a, 0x1b, 0xc2, 0x7d, 0x4a ^ 0x1b ^ 0xc2 ^ 0x7d]);
    const sel = [0x93, 0x70, ...anti.data];
    const crc = calcCrc(sel);
    const r = transceive([...sel, ...crc], 0);
    expect(r.data.length).toBe(3);
    expect(r.data[0]).toBe(0x08);
    expect(calcCrc([0x08])).toEqual([r.data[1], r.data[2]]);
    // halt: no answer, then REQA stays silent until the card is lifted
    const hlt = [0x50, 0x00, ...calcCrc([0x50, 0x00])];
    expect(transceive(hlt, 0).irq & 0x01).toBe(0x01);
    expect(transceive([0x26], 7).irq & 0x01).toBe(0x01);
    expect(transceive([0x52], 7).data).toEqual([0x04, 0x00]); // WUPA wakes it
    transceive(hlt, 0);
    ctx.controls['card'] = 0;
    b.tick!();
    ctx.controls['card'] = 1;
    b.tick!();
    expect(transceive([0x26], 7).data).toEqual([0x04, 0x00]);
    expect(rd(0x06)).toBe(0);
  });

  it('authenticates and reads a block of the simulated MIFARE 1K card', () => {
    const { wr, rd, transceive, calcCrc } = setup(1);
    transceive([0x26], 7);
    transceive([0x93, 0x20], 0);
    // PCD_Authenticate: MFAuthent with [cmd, block, key×6, uid×4]
    wr(0x01, 0x00);
    wr(0x04, 0x7f);
    wr(0x0a, 0x80);
    wr(0x09, 0x60, 0x07, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x4a, 0x1b, 0xc2, 0x7d);
    wr(0x01, 0x0e);
    expect(rd(0x04) & 0x10).toBe(0x10);
    expect(rd(0x06) & 0x13).toBe(0);
    expect(rd(0x08) & 0x08).toBe(0x08);
    const r = transceive([0x30, 0x07, ...calcCrc([0x30, 0x07])], 0);
    expect(r.data.length).toBe(18);
    expect(r.data.slice(6, 10)).toEqual([0xff, 0x07, 0x80, 0x69]);
    expect(calcCrc(r.data.slice(0, 16))).toEqual([r.data[16], r.data[17]]);
  });
});
