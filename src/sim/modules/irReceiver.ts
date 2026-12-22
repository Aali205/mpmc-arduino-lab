/**
 * 38 kHz IR receiver module (VS1838B / TSOP) plus the remote the student
 * clicks in the UI. OUT is active-low: idle high (the module pulls it up),
 * low while the carrier is present. A click on a remote button arrives as a
 * UI event `{ key, value: code }` and is sent as one NEC frame:
 *   9 ms mark, 4.5 ms space, 32 bits LSB first (address 0x00, ~address
 *   0xFF, command, ~command), each bit = 562.5 µs mark + 562.5 µs space (0)
 *   or 1687.5 µs space (1), then a final 562.5 µs mark.
 * Events that arrive while a frame is being sent are queued and sent after
 * a 40 ms gap, so the IRremote library sees them as separate presses.
 */
import type { Drive, ModuleBehaviour, ModuleContext } from '../types';

export const NEC_ADDRESS = 0x00;
const HEADER_MARK_US = 9000;
const HEADER_SPACE_US = 4500;
const BIT_MARK_US = 562.5;
const ZERO_SPACE_US = 562.5;
const ONE_SPACE_US = 1687.5;
const GAP_US = 40_000;

/** the NEC 32-bit payload for `command`, LSB first per byte, as the receiver outputs it */
export function necFrameBytes(command: number): number[] {
  const c = command & 0xff;
  return [NEC_ADDRESS, ~NEC_ADDRESS & 0xff, c, ~c & 0xff];
}

export function irReceiver(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  const queue: number[] = [];
  let current = -1; // code being sent, -1 when idle
  let cancel: (() => void) | null = null;
  let lastReport = '';

  const sendNext = (): void => {
    const code = queue.shift();
    if (code === undefined) {
      current = -1;
      return;
    }
    current = code;
    const segs: [Drive, number][] = [
      ['low', HEADER_MARK_US],
      ['high', HEADER_SPACE_US],
    ];
    for (const byte of necFrameBytes(code)) {
      for (let i = 0; i < 8; i++) {
        const bit = (byte >> i) & 1;
        segs.push(['low', BIT_MARK_US], ['high', bit ? ONE_SPACE_US : ZERO_SPACE_US]);
      }
    }
    segs.push(['low', BIT_MARK_US]);
    let i = 0;
    const step = (): void => {
      cancel = null;
      const seg = segs[i++];
      if (!seg) {
        ctx.drive('OUT', 'z'); // back to the pull-up
        if (queue.length) {
          current = -1;
          cancel = ctx.after(GAP_US * us, sendNext);
        } else current = -1;
        return;
      }
      ctx.drive('OUT', seg[0]);
      cancel = ctx.after(seg[1] * us, step);
    };
    step();
  };

  return {
    tick() {
      const powered = ctx.powered();
      for (let ev = ctx.takeEvent(); ev; ev = ctx.takeEvent()) {
        if (!powered) continue; // a dead module does not see the remote
        queue.push(ev.value & 0xff);
      }
      if (powered && current < 0 && cancel === null && queue.length) sendNext();
      const burst = current >= 0;
      const key = `${burst}:${current}:${powered}`;
      if (key === lastReport) return;
      lastReport = key;
      ctx.report(burst ? { burst: true, code: current, powered } : { burst: false, powered });
    },
    dispose() {
      cancel?.();
      cancel = null;
    },
  };
}
