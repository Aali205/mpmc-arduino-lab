/**
 * DS18B20 on a 1-Wire bus (DQ with an external 4.7 kΩ pull-up). Implements
 * reset/presence, SKIP ROM (0xCC), READ ROM (0x33), MATCH ROM (0x55),
 * CONVERT T (0x44) and READ SCRATCHPAD (0xBE) — what the DallasTemperature
 * library uses for a single sensor. Timing is decoded from the DQ edges.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

const ROM = [0x28, 0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc, 0x00];

function crc8(bytes: number[]): number {
  let crc = 0;
  for (const b of bytes) {
    let x = b;
    for (let i = 0; i < 8; i++) {
      const mix = (crc ^ x) & 1;
      crc >>= 1;
      if (mix) crc ^= 0x8c;
      x >>= 1;
    }
  }
  return crc;
}
ROM[7] = crc8(ROM.slice(0, 7));

export function ds18b20(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  let lowSince = -1;
  let state: 'idle' | 'rom' | 'func' | 'tx' = 'idle';
  let bits = 0;
  let byte = 0;
  let txBytes: number[] = [];
  let txBit = 0;
  const cancels: (() => void)[] = [];
  const at = (delayUs: number, cb: () => void): void => {
    cancels.push(ctx.after(delayUs * us, cb));
  };
  const scratchpad = (): number[] => {
    const t = Math.round(ctx.control('temp') * 16); // 1/16 °C
    const raw = t & 0xffff;
    const b = [raw & 0xff, (raw >> 8) & 0xff, 0x4b, 0x46, 0x7f, 0xff, 0x0c, 0x10];
    b.push(crc8(b));
    return b;
  };
  const presence = (): void => {
    at(30, () => {
      ctx.drive('DQ', 'low');
      at(120, () => ctx.drive('DQ', 'z'));
    });
    state = 'rom';
    bits = 0;
    byte = 0;
  };
  const startTx = (bytesOut: number[]): void => {
    txBytes = bytesOut;
    txBit = 0;
    state = 'tx';
  };
  const handleByte = (): void => {
    const b = byte;
    byte = 0;
    bits = 0;
    if (state === 'rom') {
      if (b === 0xcc) state = 'func';
      else if (b === 0x33) startTx([...ROM]);
      else if (b === 0x55) {
        state = 'rom';
        // the next 8 bytes are the ROM to match; we accept any and move on
        matchLeft = 8;
      } else state = 'idle';
    } else if (state === 'func') {
      if (b === 0x44) {
        state = 'idle'; // conversion: data ready immediately
      } else if (b === 0xbe) startTx(scratchpad());
      else state = 'idle';
    }
  };
  let matchLeft = 0;
  return {
    onLevel(leg, high, cycles) {
      if (leg !== 'DQ' || !ctx.powered()) return;
      if (!high) {
        lowSince = cycles;
        // read slot: master pulls low briefly; we answer with the bit for ~45 µs when it is 0
        if (state === 'tx') {
          const bit = (txBytes[txBit >> 3]! >> (txBit & 7)) & 1;
          txBit++;
          if (!bit) {
            ctx.drive('DQ', 'low');
            at(30, () => ctx.drive('DQ', 'z'));
          }
          if (txBit >= txBytes.length * 8) state = 'idle';
        }
        return;
      }
      if (lowSince < 0) return;
      const lowUs = (cycles - lowSince) / us;
      lowSince = -1;
      if (lowUs >= 400) {
        presence();
        return;
      }
      if (state === 'rom' || state === 'func') {
        // write slot: short low (< 15 µs) = 1, long low (60 µs) = 0
        const bit = lowUs < 20 ? 1 : 0;
        byte |= bit << bits;
        if (++bits === 8) {
          if (matchLeft > 0) {
            matchLeft--;
            byte = 0;
            bits = 0;
            if (matchLeft === 0) state = 'func';
          } else handleByte();
        }
      }
    },
    tick() {
      ctx.report({ temp: ctx.control('temp'), powered: ctx.powered() });
    },
    dispose() {
      for (const c of cancels) c();
    },
  };
}
