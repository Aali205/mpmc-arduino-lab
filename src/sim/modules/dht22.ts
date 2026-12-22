/**
 * DHT22 (AM2302) single-wire protocol. The MCU pulls SDA low for ≥1 ms, then
 * releases; the sensor answers 80 µs low + 80 µs high, then 40 bits, each a
 * 50 µs low followed by 26 µs (0) or 70 µs (1) high: humidity ×10 (16 bit),
 * temperature ×10 (16 bit, sign in bit 15), checksum.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function dht22(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  let lowSince = -1;
  let sending = false;
  let lastRead = -1e12;
  const cancels: (() => void)[] = [];
  const at = (delayUs: number, cb: () => void): void => {
    cancels.push(ctx.after(delayUs * us, cb));
  };
  const frame = (): number[] => {
    const hum = Math.round(ctx.control('hum') * 10);
    const t = ctx.control('temp');
    let temp = Math.round(Math.abs(t) * 10);
    if (t < 0) temp |= 0x8000;
    const bytes = [(hum >> 8) & 0xff, hum & 0xff, (temp >> 8) & 0xff, temp & 0xff];
    bytes.push(bytes.reduce((a, b) => a + b, 0) & 0xff);
    return bytes;
  };
  const send = (): void => {
    sending = true;
    let tUs = 0;
    ctx.drive('SDA', 'low');
    tUs += 80;
    at(tUs, () => ctx.drive('SDA', 'z'));
    tUs += 80;
    for (const byte of frame()) {
      for (let i = 7; i >= 0; i--) {
        const bit = (byte >> i) & 1;
        at(tUs, () => ctx.drive('SDA', 'low'));
        tUs += 50;
        at(tUs, () => ctx.drive('SDA', 'z'));
        tUs += bit ? 70 : 26;
      }
    }
    at(tUs, () => ctx.drive('SDA', 'low'));
    tUs += 50;
    at(tUs, () => {
      ctx.drive('SDA', 'z');
      sending = false;
    });
  };
  return {
    onLevel(leg, high, cycles) {
      if (leg !== 'SDA' || sending || !ctx.powered()) return;
      if (!high) {
        lowSince = cycles;
        return;
      }
      if (lowSince < 0) return;
      const lowUs = (cycles - lowSince) / us;
      lowSince = -1;
      // host start signal: ≥ 800 µs low (the library uses 1–20 ms); ignore reads closer than 2 s like the real part? no — keep it responsive
      if (lowUs < 500 || cycles - lastRead < 1000 * us) return;
      lastRead = cycles;
      at(30, send);
    },
    tick() {
      ctx.report({ temp: ctx.control('temp'), hum: ctx.control('hum'), powered: ctx.powered() });
    },
    dispose() {
      for (const c of cancels) c();
    },
  };
}
