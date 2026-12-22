/**
 * DS1307 real-time clock over I2C (0x68). 64 bytes: registers 0x00..0x06
 * hold the time in BCD (seconds with the CH halt bit, minutes, hours in
 * 24 h mode, day-of-week 1-7, date, month, year 00-99), 0x07 is the control
 * register and 0x08..0x3F is battery-backed RAM. The clock follows the PC
 * time plus the `offset` control until the sketch writes the time registers
 * (RTC.adjust); from then on it runs from the written time.
 * Reports `{ time: 'HH:MM:SS' }` for the drawing.
 */
import type { I2cSlave, ModuleBehaviour, ModuleContext } from '../types';

const bcd = (n: number): number => (Math.floor(n / 10) << 4) | n % 10;
const unbcd = (b: number): number => (b >> 4) * 10 + (b & 0x0f);
const pad = (n: number): string => n.toString().padStart(2, '0');

export function ds1307(ctx: ModuleContext): ModuleBehaviour {
  const ram = new Uint8Array(64);
  let ptr = 0;
  let first = true;
  let timeWritten = false;
  /** when the sketch set the time: the set time (ms) and the wall-clock moment it was set */
  let setMs: number | null = null;
  let setAtWall = 0;
  let halted = false;
  let lastShown = '';

  const nowMs = (): number => {
    if (setMs !== null) return halted ? setMs : setMs + (Date.now() - setAtWall);
    return Date.now() + ctx.control('offset') * 1000;
  };

  /** write the current time into the time registers (keeping the CH bit) */
  const refresh = (): void => {
    const d = new Date(nowMs());
    ram[0] = (halted ? 0x80 : 0) | bcd(d.getSeconds());
    ram[1] = bcd(d.getMinutes());
    ram[2] = bcd(d.getHours()); // bit 6 clear: 24 h mode
    ram[3] = d.getDay() + 1;
    ram[4] = bcd(d.getDate());
    ram[5] = bcd(d.getMonth() + 1);
    ram[6] = bcd(d.getFullYear() % 100);
  };

  /** the sketch wrote the time registers: run from that time */
  const adopt = (): void => {
    halted = (ram[0]! & 0x80) !== 0;
    const sec = unbcd(ram[0]! & 0x7f);
    const min = unbcd(ram[1]! & 0x7f);
    const hReg = ram[2]!;
    let hour: number;
    if (hReg & 0x40) {
      hour = unbcd(hReg & 0x1f) % 12; // 12 h mode
      if (hReg & 0x20) hour += 12;
    } else hour = unbcd(hReg & 0x3f);
    const date = unbcd(ram[4]! & 0x3f);
    const month = unbcd(ram[5]! & 0x1f);
    const year = 2000 + unbcd(ram[6]!);
    setMs = new Date(year, Math.max(0, month - 1), Math.max(1, date), hour, min, sec).getTime();
    setAtWall = Date.now();
  };

  const i2c: I2cSlave = {
    sdaLeg: 'SDA',
    sclLeg: 'SCL',
    address: () => 0x68,
    start(write) {
      if (write) first = true;
      else refresh();
      return true;
    },
    write(byte) {
      if (first) {
        ptr = byte & 0x3f;
        first = false;
        return true;
      }
      ram[ptr] = byte & 0xff;
      if (ptr <= 6) timeWritten = true;
      ptr = (ptr + 1) & 0x3f;
      return true;
    },
    read() {
      const v = ram[ptr]!;
      ptr = (ptr + 1) & 0x3f;
      return v;
    },
    stop() {
      first = true;
      if (timeWritten) {
        timeWritten = false;
        adopt();
      }
    },
  };

  return {
    i2c,
    tick() {
      const d = new Date(nowMs());
      const shown = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      if (shown === lastShown) return;
      lastShown = shown;
      ctx.report({ time: shown, halted, powered: ctx.powered() });
    },
  };
}
