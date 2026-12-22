/**
 * TM1637 4-digit 7-segment driver: a 2-wire protocol (CLK/DIO, I2C-like
 * without addresses). Commands 0x40 (auto-increment data) / 0x44 (fixed),
 * 0xC0+addr (set address, followed by segment bytes), 0x88+brightness
 * (display on), 0x80 (off). The library bit-bangs; we decode edges.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function tm1637(ctx: ModuleContext): ModuleBehaviour {
  const segs = [0, 0, 0, 0, 0, 0];
  let on = false;
  let brightness = 7;
  let clk = true;
  let dio = true;
  let inFrame = false;
  let bits = 0;
  let byte = 0;
  let ackPending = false;
  let addr = 0;
  let autoInc = true;
  let expectData = false;
  const byteDone = (): void => {
    if (byte === 0x40) {
      autoInc = true;
      expectData = false;
    } else if (byte === 0x44) {
      autoInc = false;
      expectData = false;
    } else if ((byte & 0xf0) === 0xc0) {
      addr = byte & 0x07;
      expectData = true;
    } else if ((byte & 0xf0) === 0x80) {
      on = (byte & 0x08) !== 0;
      brightness = byte & 0x07;
      expectData = false;
    } else if (expectData) {
      if (addr < 6) segs[addr] = byte;
      if (autoInc) addr = (addr + 1) % 6;
    }
    ctx.report({ segs: [...segs], on, brightness });
  };
  return {
    onLevel(leg, high) {
      if (!ctx.powered()) return;
      if (leg === 'DIO') {
        // START: DIO falls while CLK high; STOP: DIO rises while CLK high
        if (clk && dio && !high) {
          inFrame = true;
          bits = 0;
          byte = 0;
          ackPending = false;
        } else if (clk && !dio && high) {
          inFrame = false;
        }
        dio = high;
      } else if (leg === 'CLK') {
        if (high && !clk && inFrame) {
          if (ackPending) {
            ackPending = false;
          } else {
            byte = (byte >> 1) | (dio ? 0x80 : 0); // LSB first
            if (++bits === 8) {
              bits = 0;
              byteDone();
              ackPending = true;
              byte = 0;
            }
          }
        } else if (!high && clk && inFrame && ackPending) {
          // ACK: pull DIO low during the 9th clock
          ctx.drive('DIO', 'low');
          ctx.after(2 * ctx.cyclesPerUs, () => ctx.drive('DIO', 'z'));
        }
        clk = high;
      }
    },
    tick() {
      ctx.report({ segs: [...segs], on, brightness, powered: ctx.powered() });
    },
  };
}
