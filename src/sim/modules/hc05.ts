/**
 * HC-05 Bluetooth module and ESP-01 WiFi module: a transparent 9600-baud
 * serial link to a "phone". Bytes the sketch sends (Serial1 on a Mega, or
 * SoftwareSerial on any pins) appear in the phone terminal; what the user
 * types in the terminal (or the phone app sends over Bluetooth / WiFi)
 * arrives at the sketch. When the module's RXD is on the hardware TX1 pin the
 * bus routes bytes through the emulated USART1; otherwise the module decodes
 * the UART waveform on RXD and bit-bangs TXD itself. The HC-05 also drives its
 * STATE leg high while a phone is connected; the ESP-01 has no such leg.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

const BAUD = 9600;

export function hc05(ctx: ModuleContext): ModuleBehaviour {
  return serialBridge(ctx, 'STATE');
}

export function esp01(ctx: ModuleContext): ModuleBehaviour {
  return serialBridge(ctx, null);
}

function serialBridge(ctx: ModuleContext, stateLeg: string | null): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  const bitCycles = (1e6 / BAUD) * us;
  let toPhone: number[] = [];
  const fromPhone: number[] = [];
  let txBusy = false;
  let connected = false;
  // software RX decoder on the RXD leg
  let rxStart = -1;
  let lastRx: boolean | null = null;
  let rxCancel: (() => void) | null = null;
  const sampleFrame = (): void => {
    // sample 8 data bits at the middle of each bit period after the start bit
    let value = 0;
    let i = 0;
    const sample = (): void => {
      value |= (ctx.level('RXD') ? 1 : 0) << i;
      i++;
      if (i < 8) rxCancel = ctx.after(bitCycles, sample);
      else {
        rxCancel = null;
        rxStart = -1;
        toPhone.push(value);
      }
    };
    rxCancel = ctx.after(bitCycles * 1.5, sample);
  };
  const sendBit = (bits: number[], i: number): void => {
    if (i >= bits.length) {
      txBusy = false;
      pump();
      return;
    }
    ctx.drive('TXD', bits[i] ? 'high' : 'low');
    ctx.after(bitCycles, () => sendBit(bits, i + 1));
  };
  const pump = (): void => {
    if (txBusy || fromPhone.length === 0) return;
    const b = fromPhone.shift()!;
    if (hw) {
      ctx.uartSend(b);
      pump();
      return;
    }
    txBusy = true;
    const bits = [0, ...Array.from({ length: 8 }, (_, k) => (b >> k) & 1), 1];
    sendBit(bits, 0);
  };
  let hw = false;
  ctx.drive('TXD', 'high'); // idle
  return {
    uart: {
      rxLeg: 'RXD',
      txLeg: 'TXD',
      baud: BAUD,
      onByte(byte) {
        hw = true;
        toPhone.push(byte);
      },
    },
    onLevel(leg, high, cycles) {
      if (leg !== 'RXD' || hw) return;
      // a start bit is a real falling edge from the idle (high) line, not the first level report at power-up
      const falling = lastRx === true && !high;
      lastRx = high;
      if (!ctx.powered()) return;
      if (falling && rxStart < 0) {
        rxStart = cycles;
        sampleFrame();
      }
    },
    tick() {
      for (let ev = ctx.takeEvent(); ev; ev = ctx.takeEvent()) {
        if (ev.key === 'byte') fromPhone.push(ev.value & 0xff);
        else if (ev.key === 'connect') connected = ev.value >= 0.5;
      }
      if (stateLeg) ctx.drive(stateLeg, connected ? 'high' : 'low');
      pump();
      if (toPhone.length) {
        ctx.sendToUi('rx', toPhone);
        toPhone = [];
      }
      ctx.report({ connected, powered: ctx.powered() });
    },
    dispose() {
      rxCancel?.();
    },
  };
}
