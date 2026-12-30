/**
 * The phone ↔ lab byte protocol, PC side (pure, testable). Lines that start
 * with '@' at the beginning of a line are control lines for the lab; every
 * other byte is forwarded unchanged to the simulated HC-05 as it arrives
 * (sketches may wait for single characters, so no line buffering there).
 *
 *   @hello <phone model words…> <app version>
 *   @hb
 *   @sens ax ay az gx gy gz lux db      (g, g, g, °/s ×3, lux, 0..100)
 *   @dist <metres>
 *
 * The one control line the lab sends to the phone (answering @hello, and
 * again whenever the student renames the module):
 *
 *   @name <HC-05 name>                  the phone shows it and lists the PC under it
 */

/** what a fresh HC-05 is called (the real module's factory name) */
export const HC05_DEFAULT_NAME = 'HC-05';
export const HC05_NAME_MAX = 24;

/** a student's HC-05 name as it may travel on the link: one line, printable, at most 24 characters */
export function cleanHc05Name(raw: unknown): string {
  const s = String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, HC05_NAME_MAX)
    .trim();
  return s || HC05_DEFAULT_NAME;
}

/** the control line that tells the phone the module's name */
export function nameLine(name: unknown): string {
  return `@name ${cleanHc05Name(name)}\n`;
}
export type PhoneControl =
  | { kind: 'hello'; name: string; version: string }
  | { kind: 'hb' }
  | { kind: 'sens'; ax: number; ay: number; az: number; gx: number; gy: number; gz: number; lux: number; db: number }
  | { kind: 'dist'; metres: number }
  | { kind: 'unknown'; line: string };

export function parseControl(line: string): PhoneControl {
  const [cmd = '', ...args] = line.trim().split(/\s+/);
  switch (cmd) {
    case '@hello':
      return args.length >= 2
        ? { kind: 'hello', name: args.slice(0, -1).join(' '), version: args[args.length - 1]! }
        : { kind: 'hello', name: args.join(' '), version: '' };
    case '@hb':
      return { kind: 'hb' };
    case '@sens': {
      const n = args.map(Number);
      if (n.length < 8 || n.some((x) => !Number.isFinite(x))) return { kind: 'unknown', line };
      const [ax, ay, az, gx, gy, gz, lux, db] = n as [number, number, number, number, number, number, number, number];
      return { kind: 'sens', ax, ay, az, gx, gy, gz, lux, db };
    }
    case '@dist': {
      const metres = Number(args[0]);
      return Number.isFinite(metres) ? { kind: 'dist', metres } : { kind: 'unknown', line };
    }
    default:
      return { kind: 'unknown', line };
  }
}

export interface PhoneSplitter {
  /** feed received bytes; forwards data bytes and calls back for each complete control line */
  push(bytes: ArrayLike<number>, forward: (data: number[]) => void, control: (c: PhoneControl) => void): void;
}

export function phoneSplitter(): PhoneSplitter {
  let ctrl = '';
  let atLineStart = true;
  return {
    push(bytes, forward, control) {
      const data: number[] = [];
      for (let i = 0; i < bytes.length; i++) {
        const b = bytes[i]! & 0xff;
        if (ctrl) {
          if (b === 10) {
            control(parseControl(ctrl));
            ctrl = '';
            atLineStart = true;
          } else if (ctrl.length < 512) ctrl += String.fromCharCode(b);
          continue;
        }
        if (atLineStart && b === 64 /* @ */) {
          ctrl = '@';
          continue;
        }
        atLineStart = b === 10;
        data.push(b);
      }
      if (data.length) forward(data);
    },
  };
}
