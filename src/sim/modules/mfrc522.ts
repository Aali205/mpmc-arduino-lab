/**
 * RC522 RFID reader (MFRC522) over hardware SPI with one MIFARE Classic 1K
 * card the student places on it with the "card" toggle (UID 4A 1B C2 7D).
 *
 * SPI framing (MFRC522 datasheet §8.1.2): the first byte of a transaction
 * is the address, `(reg << 1) & 0x7E`, bit 7 set for a read. In a write
 * transaction every following byte is written to that register (the FIFO
 * takes many); in a read transaction every following MOSI byte is the next
 * address to read and MISO carries the value of the previous one.
 *
 * Emulated: VersionReg (0x92), CommandReg (Idle, CalcCRC, Transceive,
 * MFAuthent, SoftReset), ComIrqReg / DivIrqReg (Set1 semantics), ErrorReg,
 * the 64-byte FIFO (FIFODataReg / FIFOLevelReg with FlushBuffer),
 * ControlReg (RxLastBits), BitFramingReg (TxLastBits, StartSend),
 * CRCResultReg. All other registers are plain RAM. The card answers
 * REQA/WUPA, ANTICOLLISION CL1, SELECT CL1, HALT, and (after MFAuthent)
 * MIFARE READ / WRITE on a 1 KB memory image, so the library examples
 * (ReadNUID, DumpInfo, ReadAndWrite) work.
 */
import type { ModuleBehaviour, ModuleContext, SpiSlave } from '../types';

export const RC522_UID = [0x4a, 0x1b, 0xc2, 0x7d] as const;
export const RC522_SAK = 0x08;

// registers
const CommandReg = 0x01;
const ComIrqReg = 0x04;
const DivIrqReg = 0x05;
const ErrorReg = 0x06;
const Status1Reg = 0x07;
const Status2Reg = 0x08;
const FIFODataReg = 0x09;
const FIFOLevelReg = 0x0a;
const ControlReg = 0x0c;
const BitFramingReg = 0x0d;
const CollReg = 0x0e;
const ModeReg = 0x11;
const TxControlReg = 0x14;
const CRCResultRegH = 0x21;
const CRCResultRegL = 0x22;
const VersionReg = 0x37;
// commands
const PCD_Idle = 0x00;
const PCD_CalcCRC = 0x03;
const PCD_Transceive = 0x0c;
const PCD_MFAuthent = 0x0e;
const PCD_SoftReset = 0x0f;
// irq bits
const TimerIRq = 0x01;
const IdleIRq = 0x10;
const RxIRq = 0x20;
const CRCIRq = 0x04;

/** CRC_A of ISO 14443-3 (preset 0x6363, polynomial 0x8408, no final XOR) */
export function crcA(bytes: ArrayLike<number>): number {
  let crc = 0x6363;
  for (let i = 0; i < bytes.length; i++) {
    let ch = ((bytes[i] ?? 0) ^ (crc & 0xff)) & 0xff;
    ch = (ch ^ (ch << 4)) & 0xff;
    crc = ((crc >> 8) ^ (ch << 8) ^ (ch << 3) ^ (ch >> 4)) & 0xffff;
  }
  return crc;
}

function newCardMemory(): Uint8Array {
  const mem = new Uint8Array(64 * 16);
  const bcc = RC522_UID.reduce((a, b) => a ^ b, 0);
  mem.set([...RC522_UID, bcc, RC522_SAK, 0x04, 0x00, 0x62, 0x63, 0x64, 0x65, 0x66, 0x67, 0x68, 0x69], 0); // manufacturer block
  for (let s = 0; s < 16; s++) {
    // sector trailer: key A FF…, access bits FF 07 80 69, key B FF…
    mem.set([0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0x07, 0x80, 0x69, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff], (s * 4 + 3) * 16);
  }
  return mem;
}

export function mfrc522(ctx: ModuleContext): ModuleBehaviour {
  const regs = new Uint8Array(64);
  let fifo: number[] = [];
  let rxLastBits = 0;
  const card = newCardMemory();
  // card state
  let present = false;
  let halted = false;
  let authenticated = false;
  let writeBlock = -1; // MIFARE WRITE step 2 pending for this block
  // SPI transaction state
  let first = true;
  let reading = false;
  let addr = 0;
  let lastReport = '';

  const reset = (): void => {
    regs.fill(0);
    regs[CommandReg] = 0x20;
    regs[0x02] = 0x80; // ComIEnReg
    regs[0x03] = 0x80; // DivIEnReg
    regs[ComIrqReg] = 0x14;
    regs[Status1Reg] = 0x21;
    regs[ControlReg] = 0x10;
    regs[CollReg] = 0x80;
    regs[ModeReg] = 0x3f;
    regs[TxControlReg] = 0x80;
    regs[0x16] = 0x88; // TxSelReg
    regs[0x17] = 0x84; // RxSelReg
    regs[0x18] = 0x84; // RxThresholdReg
    regs[0x19] = 0x4d; // DemodReg
    regs[0x1c] = 0x62; // MfTxReg
    regs[0x24] = 0x26; // ModWidthReg
    regs[0x26] = 0x48; // RFCfgReg
    regs[0x27] = 0x88; // GsNReg
    regs[0x28] = 0x20; // CWGsPReg
    regs[0x29] = 0x20; // ModGsPReg
    regs[CRCResultRegH] = 0xff;
    regs[CRCResultRegL] = 0xff;
    fifo = [];
    rxLastBits = 0;
    authenticated = false;
    writeBlock = -1;
  };
  reset();

  const irq = (bits: number): void => {
    regs[ComIrqReg] = ((regs[ComIrqReg] ?? 0) | bits) & 0x7f;
  };
  /** the card answered `bytes` (+ CRC_A when `crc`), with `lastBits` valid bits in the last byte (0 = all) */
  const answer = (bytes: number[], crc: boolean, lastBits = 0): void => {
    fifo = bytes.slice(0, 64);
    if (crc) {
      const c = crcA(bytes);
      fifo.push(c & 0xff, (c >> 8) & 0xff);
    }
    rxLastBits = lastBits;
    regs[ErrorReg] = 0;
    irq(RxIRq | IdleIRq);
  };
  const noAnswer = (): void => {
    fifo = [];
    rxLastBits = 0;
    regs[ErrorReg] = 0;
    irq(TimerIRq | IdleIRq);
  };

  const transceive = (): void => {
    const req = fifo;
    fifo = [];
    const txLastBits = (regs[BitFramingReg] ?? 0) & 0x07;
    regs[BitFramingReg] = (regs[BitFramingReg] ?? 0) & 0x7f; // StartSend clears itself
    if (!present || req.length === 0) {
      noAnswer();
      return;
    }
    const c0 = req[0] ?? 0;
    const c1 = req[1] ?? 0;
    if (req.length === 1 && (c0 === 0x26 || c0 === 0x52) && (txLastBits === 7 || txLastBits === 0)) {
      // REQA / WUPA → ATQA (a halted card only wakes up for WUPA)
      if (c0 === 0x26 && halted) noAnswer();
      else {
        halted = false;
        answer([0x04, 0x00], false);
      }
      return;
    }
    if (c0 === 0x93 && c1 === 0x20 && req.length === 2) {
      // ANTICOLLISION CL1 → UID + BCC
      const bcc = RC522_UID.reduce((a, b) => a ^ b, 0);
      answer([...RC522_UID, bcc], false);
      return;
    }
    if (c0 === 0x93 && c1 === 0x70 && req.length === 9) {
      // SELECT CL1 → SAK + CRC_A (when the UID matches)
      const ok = RC522_UID.every((u, i) => req[2 + i] === u);
      if (ok) answer([RC522_SAK], true);
      else noAnswer();
      return;
    }
    if (c0 === 0x50 && c1 === 0x00) {
      // HALT: silence until the card is lifted or woken with WUPA
      halted = true;
      authenticated = false;
      noAnswer();
      return;
    }
    if (writeBlock >= 0 && req.length === 18) {
      // MIFARE WRITE step 2: 16 data bytes + CRC → ACK
      card.set(req.slice(0, 16), writeBlock * 16);
      writeBlock = -1;
      answer([0x0a], false, 4);
      return;
    }
    writeBlock = -1;
    if (c0 === 0x30 && req.length === 4 && authenticated) {
      // MIFARE READ block → 16 bytes + CRC_A
      const block = c1 & 0x3f;
      answer(Array.from(card.subarray(block * 16, block * 16 + 16)), true);
      return;
    }
    if (c0 === 0xa0 && req.length === 4 && authenticated) {
      // MIFARE WRITE step 1 → ACK (4 bits)
      writeBlock = c1 & 0x3f;
      answer([0x0a], false, 4);
      return;
    }
    noAnswer();
  };

  const command = (value: number): void => {
    regs[CommandReg] = value & 0x3f;
    switch (value & 0x0f) {
      case PCD_SoftReset:
        reset();
        break;
      case PCD_CalcCRC: {
        const c = crcA(fifo);
        fifo = [];
        regs[CRCResultRegL] = c & 0xff;
        regs[CRCResultRegH] = (c >> 8) & 0xff;
        regs[DivIrqReg] = ((regs[DivIrqReg] ?? 0) | CRCIRq) & 0x7f;
        regs[Status1Reg] = (regs[Status1Reg] ?? 0) | 0x20; // CRCReady
        break;
      }
      case PCD_Transceive:
        if (((regs[BitFramingReg] ?? 0) & 0x80) !== 0) transceive();
        break;
      case PCD_MFAuthent:
        // [0x60|0x61, block, key×6, uid×4]: any key opens the simulated card
        fifo = [];
        if (present && !halted) {
          authenticated = true;
          regs[Status2Reg] = (regs[Status2Reg] ?? 0) | 0x08; // MFCrypto1On
          regs[ErrorReg] = 0;
          irq(IdleIRq);
        } else {
          regs[ErrorReg] = 0;
          irq(TimerIRq | IdleIRq);
        }
        regs[CommandReg] = PCD_Idle;
        break;
      default:
        break;
    }
  };

  const write = (reg: number, value: number): void => {
    switch (reg) {
      case CommandReg:
        command(value);
        break;
      case ComIrqReg:
      case DivIrqReg: {
        const cur = regs[reg] ?? 0;
        regs[reg] = value & 0x80 ? (cur | (value & 0x7f)) & 0x7f : cur & ~value & 0x7f;
        break;
      }
      case FIFODataReg:
        if (fifo.length < 64) fifo.push(value);
        else regs[ErrorReg] = (regs[ErrorReg] ?? 0) | 0x10; // BufferOvfl
        break;
      case FIFOLevelReg:
        if (value & 0x80) fifo = [];
        break;
      case BitFramingReg:
        regs[reg] = value;
        if ((value & 0x80) !== 0 && ((regs[CommandReg] ?? 0) & 0x0f) === PCD_Transceive) transceive();
        break;
      case Status2Reg:
        regs[reg] = value;
        if ((value & 0x08) === 0) authenticated = false; // PCD_StopCrypto1
        break;
      case VersionReg:
      case ErrorReg:
      case Status1Reg:
      case CRCResultRegH:
      case CRCResultRegL:
        break; // read-only
      default:
        regs[reg] = value;
    }
  };

  const read = (reg: number): number => {
    switch (reg) {
      case VersionReg:
        return 0x92;
      case FIFODataReg:
        return fifo.shift() ?? 0;
      case FIFOLevelReg:
        return fifo.length;
      case ControlReg:
        return ((regs[reg] ?? 0) & 0xf8) | (rxLastBits & 0x07);
      default:
        return regs[reg] ?? 0;
    }
  };

  const spi: SpiSlave = {
    csLeg: 'SDA',
    sckLeg: 'SCK',
    mosiLeg: 'MOSI',
    misoLeg: 'MISO',
    transfer(mosi) {
      const b = mosi & 0xff;
      if (!ctx.powered()) return 0;
      if (first) {
        first = false;
        reading = (b & 0x80) !== 0;
        addr = (b >> 1) & 0x3f;
        return 0;
      }
      if (!reading) {
        write(addr, b);
        return 0;
      }
      const value = read(addr);
      addr = (b >> 1) & 0x3f; // next address (0x00 ends the read)
      return value;
    },
    select() {
      first = true;
    },
    deselect() {
      first = true;
    },
  };

  return {
    spi,
    onLevel(leg, high) {
      if (leg === 'RST' && !high) reset();
    },
    tick() {
      const now = ctx.control('card') >= 0.5;
      if (now !== present) {
        present = now;
        // lifting the card ends HALT / authentication; a new tap answers REQA again
        halted = false;
        authenticated = false;
        writeBlock = -1;
      }
      const powered = ctx.powered();
      const key = `${present}:${halted}:${powered}`;
      if (key === lastReport) return;
      lastReport = key;
      ctx.report({ card: present, halted, uid: RC522_UID.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(' '), powered });
    },
  };
}
