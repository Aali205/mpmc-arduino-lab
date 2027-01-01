import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BleScanner, PHONE_SERVICE_UUID, parseScanError, parseScanLine } from '../src/main/bleScan';

const exe = join(process.cwd(), 'tools', 'ble-scan', 'ble-scan.exe');
const onWindows = process.platform === 'win32' && existsSync(exe);

describe('ble-scan lines', () => {
  it('parses an advertisement line', () => {
    expect(parseScanLine('-61\tC0FFEE123456\tGalaxy S24 Ultra')).toEqual({ rssi: -61, address: 'C0FFEE123456', name: 'Galaxy S24 Ultra' });
    expect(parseScanLine('-88\tc0ffee123456\t')).toEqual({ rssi: -88, address: 'C0FFEE123456', name: '' });
  });
  it('ignores status, error and garbage lines', () => {
    expect(parseScanLine('#status Started')).toBeNull();
    expect(parseScanLine('#error Bluetooth is off')).toBeNull();
    expect(parseScanLine('')).toBeNull();
    expect(parseScanLine('-300\tC0FFEE123456\tx')).toBeNull();
    expect(parseScanError('#error Bluetooth is off or not available')).toBe('Bluetooth is off or not available');
    expect(parseScanError('-61\tC0FFEE123456\t')).toBeNull();
  });
  it('is unavailable without the tool', () => {
    const s = new BleScanner(null);
    expect(s.available).toBe(false);
    expect(s.start({ onRssi: () => undefined, onEnd: () => undefined })).toEqual({ running: false, error: 'unavailable' });
  });
});

describe.runIf(onWindows)('ble-scan.exe', () => {
  it('starts, reports its status and exits when stdin closes', async () => {
    const child = spawn(exe, [PHONE_SERVICE_UUID], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => (out += d));
    await new Promise((r) => setTimeout(r, 1500));
    child.stdin.end();
    const code = await new Promise<number | null>((r) => child.on('exit', r));
    // 0: stopped by us; 2: no Bluetooth adapter (CI runners) — both are the tool working
    expect([0, 2]).toContain(code);
    expect(out).toMatch(/^#status (Started|Created|Aborted)/m);
    for (const line of out.split(/\r?\n/)) if (line && !line.startsWith('#')) expect(parseScanLine(line)).not.toBeNull();
  }, 15000);

  it('BleScanner wraps the tool: start, stop, no end event on stop()', async () => {
    const s = new BleScanner(exe);
    expect(s.available).toBe(true);
    let ended = false;
    const st = s.start({ onRssi: () => undefined, onEnd: () => (ended = true) });
    expect(st.running).toBe(true);
    await new Promise((r) => setTimeout(r, 800));
    s.stop();
    await new Promise((r) => setTimeout(r, 800));
    expect(s.running).toBe(false);
    expect(ended).toBe(false);
  }, 15000);
});
