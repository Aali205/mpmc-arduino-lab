/**
 * The PC's own scanner for the phone app's Bluetooth LE beacon ("Advertise for
 * distance"). It runs tools/ble-scan/ble-scan.exe (Windows, WinRT advertisement
 * watcher) and turns its lines into {@link PhoneRssi} events. Unlike Web
 * Bluetooth it needs no click and no device chooser: the lab starts it by
 * itself when an experiment asks for the phone's distance.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import type { PhoneRssi, PhoneScanState } from '../shared/ipc';

/** the 128-bit service UUID the phone app advertises */
export const PHONE_SERVICE_UUID = '4d504d43-4c61-4b00-8000-000000000001';

export interface BleScanEvents {
  onRssi(r: PhoneRssi): void;
  /** the scanner stopped on its own (not by stop()) */
  onEnd(state: PhoneScanState): void;
}

/** `-61\tC0FFEE123456\tGalaxy S24` → a reading; status/error lines and noise → null. */
export function parseScanLine(line: string): PhoneRssi | null {
  const m = /^(-?\d{1,3})\t([0-9A-Fa-f]{6,12})(?:\t(.*))?$/.exec(line.replace(/\r$/, '')); // the name may be empty
  if (!m) return null;
  const rssi = Number(m[1]);
  if (!Number.isFinite(rssi) || rssi > 20 || rssi < -127) return null;
  return { rssi, address: m[2]!.toUpperCase(), name: (m[3] ?? '').trim() };
}

/** `#error …` → the message; anything else → null */
export function parseScanError(line: string): string | null {
  const m = /^#error\s+(.*)$/.exec(line.trim());
  return m ? m[1]!.trim() : null;
}

export class BleScanner {
  private child: ChildProcess | null = null;

  constructor(private readonly exe: string | null) {}

  get running(): boolean {
    return this.child !== null;
  }

  /** the scanner exists on this platform (Windows build with the tool in place) */
  get available(): boolean {
    return this.exe !== null && process.platform === 'win32' && existsSync(this.exe);
  }

  start(events: BleScanEvents): PhoneScanState {
    if (this.child) return { running: true, error: null };
    if (!this.available) return { running: false, error: 'unavailable' };
    let child: ChildProcess;
    try {
      child = spawn(this.exe!, [PHONE_SERVICE_UUID], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (e) {
      return { running: false, error: (e as Error).message };
    }
    this.child = child;
    let buf = '';
    let error: string | null = null;
    child.stdout!.setEncoding('utf8');
    child.stdout!.on('data', (chunk: string) => {
      buf += chunk;
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const r = parseScanLine(line);
        if (r) {
          events.onRssi(r);
          continue;
        }
        const err = parseScanError(line);
        if (err) error = err;
      }
    });
    child.stderr!.on('data', () => undefined);
    child.on('error', (e) => {
      error = e.message;
    });
    child.on('exit', (code) => {
      if (this.child !== child) return; // stopped by stop(): no event
      this.child = null;
      events.onEnd({ running: false, error: error ?? (code === 0 ? null : `scanner exited (${code})`) });
    });
    return { running: true, error: null };
  }

  stop(): void {
    const child = this.child;
    if (!child) return;
    this.child = null;
    try {
      child.stdin!.end(); // the tool exits when stdin closes
    } catch {
      /* already gone */
    }
    const killer = setTimeout(() => child.kill(), 1500);
    child.once('exit', () => clearTimeout(killer));
  }
}
