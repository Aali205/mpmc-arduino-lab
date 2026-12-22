/**
 * microSD card module: an SD card in SPI mode, good enough for the Arduino
 * SD library (SdFat-based: SD.begin / open / read / write / exists / mkdir).
 *
 * The card is a standard-capacity (byte-addressed) card whose image is a
 * freshly formatted FAT16 volume behind an MBR (one partition, type 0x06,
 * starting at LBA 1). The SD library refuses volumes with fewer than 4085
 * clusters (it treats them as FAT12), so the smallest valid card is 4 MB
 * with 1 sector per cluster; `formatFat16` picks the largest cluster size
 * that keeps the volume FAT16. The image lives for the part instance only.
 *
 * SPI commands: CMD0, CMD1, CMD8, CMD9, CMD10, CMD12, CMD13, CMD16, CMD17,
 * CMD24, CMD55 + ACMD41, CMD58. Anything else answers "illegal command".
 */
import type { ModuleBehaviour, ModuleContext, SpiSlave } from '../types';

export const SD_CARD_BYTES = 4 * 1024 * 1024;
const BLOCK = 512;

export interface Fat16Layout {
  totalSectors: number;
  partitionStart: number;
  partitionSectors: number;
  sectorsPerCluster: number;
  reservedSectors: number;
  fatCount: number;
  sectorsPerFat: number;
  rootEntries: number;
  /** LBA of the first root-directory sector */
  rootDirSector: number;
  rootDirSectors: number;
  /** LBA of the first data sector (cluster 2) */
  dataStartSector: number;
  clusterCount: number;
}

/** CRC-7 (x^7 + x^3 + 1) over `bytes`, as used by SD CSD/CID and commands */
export function crc7(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i] ?? 0;
    for (let bit = 7; bit >= 0; bit--) {
      const inBit = (b >> bit) & 1;
      const top = (crc >> 6) & 1;
      crc = (crc << 1) & 0x7f;
      if (inBit ^ top) crc ^= 0x09;
    }
  }
  return crc;
}

/**
 * Zero `image` and write an MBR + FAT16 boot sector + empty FATs/root dir
 * into it. Returns the computed layout.
 */
export function formatFat16(image: Uint8Array, partitionStart = 1): Fat16Layout {
  if (image.length % BLOCK !== 0 || image.length < 64 * BLOCK) throw new Error('SD image must be a multiple of 512 bytes');
  const totalSectors = image.length / BLOCK;
  const partitionSectors = totalSectors - partitionStart;
  const reservedSectors = 1;
  const fatCount = 2;
  const rootEntries = 512;
  const rootDirSectors = Math.ceil((rootEntries * 32) / BLOCK);
  const dataArea = partitionSectors - reservedSectors - rootDirSectors;
  // the largest power-of-two cluster that still gives ≥ 4085 clusters (FAT16 range)
  let sectorsPerCluster = 64;
  let sectorsPerFat = 0;
  let clusterCount = 0;
  for (;;) {
    sectorsPerFat = Math.ceil(((Math.floor(dataArea / sectorsPerCluster) + 2) * 2) / BLOCK);
    clusterCount = Math.floor((dataArea - fatCount * sectorsPerFat) / sectorsPerCluster);
    if (clusterCount >= 4085 || sectorsPerCluster === 1) break;
    sectorsPerCluster >>= 1;
  }
  if (clusterCount < 4085 || clusterCount >= 65525) throw new Error(`an image of ${image.length} bytes cannot hold a FAT16 volume`);
  const rootDirSector = partitionStart + reservedSectors + fatCount * sectorsPerFat;
  const dataStartSector = rootDirSector + rootDirSectors;

  image.fill(0);
  const le16 = (at: number, v: number): void => {
    image[at] = v & 0xff;
    image[at + 1] = (v >> 8) & 0xff;
  };
  const le32 = (at: number, v: number): void => {
    le16(at, v & 0xffff);
    le16(at + 2, (v >>> 16) & 0xffff);
  };
  const ascii = (at: number, s: string): void => {
    for (let i = 0; i < s.length; i++) image[at + i] = s.charCodeAt(i) & 0x7f;
  };

  // ---- MBR (LBA 0): one primary partition
  const pe = 446;
  image[pe] = 0x00; // not bootable
  image[pe + 1] = 0x00; // CHS start: head 0, sector 2, cylinder 0 (= LBA 1)
  image[pe + 2] = 0x02;
  image[pe + 3] = 0x00;
  image[pe + 4] = 0x06; // FAT16
  image[pe + 5] = 0xfe; // CHS end (don't care)
  image[pe + 6] = 0xff;
  image[pe + 7] = 0xff;
  le32(pe + 8, partitionStart);
  le32(pe + 12, partitionSectors);
  image[510] = 0x55;
  image[511] = 0xaa;

  // ---- FAT16 boot sector (BPB)
  const bs = partitionStart * BLOCK;
  image[bs] = 0xeb;
  image[bs + 1] = 0x3c;
  image[bs + 2] = 0x90;
  ascii(bs + 3, 'MSWIN4.1');
  le16(bs + 11, BLOCK);
  image[bs + 13] = sectorsPerCluster;
  le16(bs + 14, reservedSectors);
  image[bs + 16] = fatCount;
  le16(bs + 17, rootEntries);
  le16(bs + 19, partitionSectors < 0x10000 ? partitionSectors : 0);
  image[bs + 21] = 0xf8; // media: fixed disk
  le16(bs + 22, sectorsPerFat);
  le16(bs + 24, 32); // sectors per track
  le16(bs + 26, 2); // heads
  le32(bs + 28, partitionStart); // hidden sectors
  le32(bs + 32, partitionSectors < 0x10000 ? 0 : partitionSectors);
  image[bs + 36] = 0x80; // drive number
  image[bs + 38] = 0x29; // extended boot signature
  le32(bs + 39, 0x4d504d43); // volume id
  ascii(bs + 43, 'MPMC LAB   ');
  ascii(bs + 54, 'FAT16   ');
  image[bs + 510] = 0x55;
  image[bs + 511] = 0xaa;

  // ---- FATs: media descriptor + end-of-chain for the two reserved clusters
  for (let f = 0; f < fatCount; f++) {
    const o = (partitionStart + reservedSectors + f * sectorsPerFat) * BLOCK;
    image[o] = 0xf8;
    image[o + 1] = 0xff;
    image[o + 2] = 0xff;
    image[o + 3] = 0xff;
  }
  return { totalSectors, partitionStart, partitionSectors, sectorsPerCluster, reservedSectors, fatCount, sectorsPerFat, rootEntries, rootDirSector, rootDirSectors, dataStartSector, clusterCount };
}

/** count the root-directory entries that are real files/folders */
export function countRootEntries(image: Uint8Array, layout: Fat16Layout): number {
  let n = 0;
  const start = layout.rootDirSector * BLOCK;
  for (let i = 0; i < layout.rootEntries; i++) {
    const o = start + i * 32;
    const first = image[o] ?? 0;
    if (first === 0x00) break; // no more entries
    if (first === 0xe5) continue; // deleted
    const attr = image[o + 11] ?? 0;
    if ((attr & 0x0f) === 0x0f) continue; // long file name piece
    if ((attr & 0x08) !== 0) continue; // volume label
    n++;
  }
  return n;
}

/** CSD v1.0 for a byte-addressed card of `blocks` × 512 bytes (READ_BL_LEN 9, C_SIZE_MULT 2) */
function makeCsd(blocks: number): number[] {
  const cSize = Math.max(0, Math.min(4095, blocks / 16 - 1));
  const csd = [
    0x00, // CSD_STRUCTURE 1.0
    0x26, // TAAC
    0x00, // NSAC
    0x32, // TRAN_SPEED 25 MHz
    0x5b, // CCC[11:4]
    0x59, // CCC[3:0], READ_BL_LEN = 9
    0x80 | ((cSize >> 10) & 0x03), // READ_BL_PARTIAL, C_SIZE[11:10]
    (cSize >> 2) & 0xff, // C_SIZE[9:2]
    ((cSize & 0x03) << 6) | 0x1b, // C_SIZE[1:0], VDD_R_CURR_MIN/MAX
    0x6d, // VDD_W_CURR_MIN/MAX, C_SIZE_MULT[2:1] = 01
    0x7f, // C_SIZE_MULT[0] = 0, ERASE_BLK_EN, SECTOR_SIZE[6:1]
    0x80, // SECTOR_SIZE[0], WP_GRP_SIZE
    0x0a, // R2W_FACTOR = 2, WRITE_BL_LEN[3:2] = 10
    0x40, // WRITE_BL_LEN[1:0] = 01 (→ 9), WRITE_BL_PARTIAL = 0
    0x00, // FILE_FORMAT etc.
  ];
  csd.push((crc7(csd) << 1) | 1);
  return csd;
}

function makeCid(): number[] {
  const cid = [0x03, 0x53, 0x44, 0x4d, 0x50, 0x4d, 0x43, 0x35, 0x10, 0x00, 0x00, 0xbe, 0xef, 0x01, 0x8c]; // MID, OID "SD", PNM "MPMC5", PRV 1.0, PSN, MDT 2024-12
  cid.push((crc7(cid) << 1) | 1);
  return cid;
}

export function microsd(ctx: ModuleContext): ModuleBehaviour {
  const image = new Uint8Array(SD_CARD_BYTES);
  const layout = formatFat16(image);
  const blocks = image.length / BLOCK;
  const csd = makeCsd(blocks);
  const cid = makeCid();

  // ---- card state
  let idle = true; // R1 bit 0 until ACMD41 says ready
  let appCmd = false; // CMD55 seen
  let state: 'idle' | 'cmd' | 'wtoken' | 'wblock' = 'idle';
  const cmdBuf = new Uint8Array(6);
  let n = 0;
  let resp: Uint8Array = new Uint8Array(0);
  let rp = 0;
  let pendingWrite = -1; // block number awaiting its data token
  const wbuf = new Uint8Array(BLOCK + 2);
  let files = -1;
  let dirDirty = true;
  let lastPowered: boolean | null = null;

  const setResp = (bytes: ArrayLike<number>): void => {
    resp = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes);
    rp = 0;
  };
  const r1 = (): number => (idle ? 0x01 : 0x00);
  const dataBlock = (lba: number, prefix: number[]): void => {
    const out = new Uint8Array(prefix.length + 1 + BLOCK + 2);
    out.set(prefix, 0);
    out[prefix.length] = 0xfe; // data start token
    out.set(image.subarray(lba * BLOCK, (lba + 1) * BLOCK), prefix.length + 1);
    out[out.length - 2] = 0xff; // CRC16 (not checked by the library)
    out[out.length - 1] = 0xff;
    setResp(out);
  };

  const exec = (): void => {
    const cmd = (cmdBuf[0] ?? 0) & 0x3f;
    const arg = (((cmdBuf[1] ?? 0) << 24) | ((cmdBuf[2] ?? 0) << 16) | ((cmdBuf[3] ?? 0) << 8) | (cmdBuf[4] ?? 0)) >>> 0;
    const wasApp = appCmd;
    appCmd = false;
    if (wasApp && cmd === 41) {
      // ACMD41 SD_SEND_OP_COND: initialisation is instantaneous
      idle = false;
      setResp([0xff, 0x00]);
      return;
    }
    switch (cmd) {
      case 0: // GO_IDLE_STATE
        idle = true;
        setResp([0xff, 0x01]);
        break;
      case 1: // SEND_OP_COND (MMC style init)
        idle = false;
        setResp([0xff, 0x00]);
        break;
      case 8: // SEND_IF_COND → R7: R1, then 00 00 01 AA (voltage accepted, check pattern echoed)
        setResp([0xff, r1(), 0x00, 0x00, 0x01, arg & 0xff]);
        break;
      case 9: // SEND_CSD
        setResp([0xff, r1(), 0xfe, ...csd, 0xff, 0xff]);
        break;
      case 10: // SEND_CID
        setResp([0xff, r1(), 0xfe, ...cid, 0xff, 0xff]);
        break;
      case 12: // STOP_TRANSMISSION → R1b
        setResp([0xff, 0xff, r1(), 0x00, 0xff]);
        break;
      case 13: // SEND_STATUS → R2
        setResp([0xff, r1(), 0x00]);
        break;
      case 16: // SET_BLOCKLEN (only 512 is supported)
        setResp([0xff, arg === BLOCK ? r1() : r1() | 0x40]);
        break;
      case 17: {
        // READ_SINGLE_BLOCK (byte address)
        const lba = Math.floor(arg / BLOCK);
        if (idle) setResp([0xff, 0x05]);
        else if (lba >= blocks || arg % BLOCK !== 0) setResp([0xff, 0x40]); // parameter error
        else dataBlock(lba, [0xff, 0x00]);
        break;
      }
      case 24: {
        // WRITE_BLOCK
        const lba = Math.floor(arg / BLOCK);
        if (idle) setResp([0xff, 0x05]);
        else if (lba >= blocks || arg % BLOCK !== 0) setResp([0xff, 0x40]);
        else {
          pendingWrite = lba;
          setResp([0xff, 0x00]);
        }
        break;
      }
      case 55: // APP_CMD
        appCmd = true;
        setResp([0xff, r1()]);
        break;
      case 58: // READ_OCR → R3: power-up done, CCS = 0 (byte addressing), 2.7–3.6 V
        setResp([0xff, r1(), 0x80, 0xff, 0x80, 0x00]);
        break;
      default:
        setResp([0xff, r1() | 0x04]); // illegal command
        break;
    }
  };

  const commitWrite = (): void => {
    if (pendingWrite >= 0) {
      image.set(wbuf.subarray(0, BLOCK), pendingWrite * BLOCK);
      if (pendingWrite >= layout.rootDirSector && pendingWrite < layout.rootDirSector + layout.rootDirSectors) dirDirty = true;
    }
    pendingWrite = -1;
    // data response "accepted", a short busy period, then idle
    setResp([0x05, 0x00, 0x00, 0xff]);
  };

  const spi: SpiSlave = {
    csLeg: 'CS',
    sckLeg: 'SCK',
    mosiLeg: 'MOSI',
    misoLeg: 'MISO',
    transfer(mosi) {
      const b = mosi & 0xff;
      if (state === 'wtoken') {
        if (b === 0xfe) {
          state = 'wblock';
          n = 0;
        } else if (b !== 0xff) {
          // anything else aborts the write
          state = 'idle';
          pendingWrite = -1;
        }
        return 0xff;
      }
      if (state === 'wblock') {
        wbuf[n++] = b;
        if (n >= BLOCK + 2) {
          state = 'idle';
          commitWrite();
        }
        return 0xff;
      }
      if (state === 'cmd') {
        cmdBuf[n++] = b;
        if (n >= 6) {
          state = 'idle';
          exec();
        }
        return 0xff;
      }
      // idle: first drain the pending response, then watch for a command byte
      if (rp < resp.length) {
        const out = resp[rp++] ?? 0xff;
        if (rp >= resp.length && pendingWrite >= 0) state = 'wtoken';
        return out;
      }
      if ((b & 0xc0) === 0x40) {
        state = 'cmd';
        cmdBuf[0] = b;
        n = 1;
      }
      return 0xff;
    },
    deselect() {
      state = 'idle';
      n = 0;
      pendingWrite = -1;
      appCmd = false;
      resp = new Uint8Array(0);
      rp = 0;
    },
  };

  return {
    spi,
    tick() {
      const powered = ctx.powered();
      if (dirDirty) {
        dirDirty = false;
        const f = countRootEntries(image, layout);
        if (f !== files) {
          files = f;
          lastPowered = null; // force a report
        }
      }
      if (powered === lastPowered) return;
      lastPowered = powered;
      ctx.report({ files: Math.max(0, files), capacity: image.length, powered });
    },
  };
}
