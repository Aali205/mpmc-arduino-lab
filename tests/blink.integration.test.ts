/**
 * End-to-end engine proof: compile Blink with the bundled arduino-cli for
 * arduino:avr:mega, run the .hex on the emulated ATmega2560, and check that
 * pin 13 toggles once per second and Serial prints what the sketch says.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { PinState } from 'avr8js';
import { compileSketch } from '../src/compiler/arduinoCli';
import { Mega2560Board } from '../src/emulator/board';

const ROOT = resolve(__dirname, '..');
const CLOCK = 16_000_000;

describe('Blink on the emulated Mega 2560', () => {
  let hex = '';

  beforeAll(async () => {
    const source = readFileSync(resolve(ROOT, 'sketches/blink/blink.ino'), 'utf8');
    const r = await compileSketch(source, { vendorDir: resolve(ROOT, 'vendor') });
    expect(r.output).not.toMatch(/error/i);
    expect(r.ok).toBe(true);
    expect(r.hex).toBeTruthy();
    expect(r.sizeReport).toMatch(/Maximum is 253952 bytes/); // Mega 2560 flash minus bootloader
    hex = r.hex!;
  });

  it('toggles pin 13 every 1000 ms (simulated) and prints on Serial', () => {
    const board = new Mega2560Board();
    board.loadHex(hex);

    const edges: { high: boolean; tMs: number }[] = [];
    let prevHigh = false;
    board.onPinChange(13, (_pin, state, cycles) => {
      // pinMode(13, OUTPUT) reports input → LOW first; only count level changes
      const high = state === PinState.High;
      if (high === prevHigh) return;
      prevHigh = high;
      edges.push({ high, tMs: (cycles / CLOCK) * 1000 });
    });
    let serialText = '';
    board.usart0.onByteTransmit = (b) => {
      serialText += String.fromCharCode(b);
    };

    board.run(CLOCK * 3.5); // 3.5 simulated seconds

    // pin 13 became an output and went HIGH almost immediately
    expect(edges.length).toBeGreaterThanOrEqual(4);
    expect(edges[0]!.high).toBe(true);
    expect(edges[0]!.tMs).toBeLessThan(5);

    // alternating levels, each 1000 ms apart (delay() uses Timer0 millis)
    for (let i = 1; i < edges.length; i++) {
      expect(edges[i]!.high).toBe(!edges[i - 1]!.high);
      const dt = edges[i]!.tMs - edges[i - 1]!.tMs;
      expect(dt).toBeGreaterThan(999);
      expect(dt).toBeLessThan(1002);
    }

    const lines = serialText.split('\r\n').filter(Boolean);
    expect(lines[0]).toBe('Blink started');
    expect(lines.slice(1, 5)).toEqual(['LED ON', 'LED OFF', 'LED ON', 'LED OFF']);
    // UBRR0 = 103 at 16 MHz gives 9615 baud, the same 0.16 % error as real hardware
    expect(board.usart0.baudRate).toBeCloseTo(9600, -2);
  });

  it('reports real compiler errors with line numbers', async () => {
    const r = await compileSketch('void setup() { pinMode(13, OUTPUT) }\nvoid loop() { digitalWrite(13, HIGHH); }\n', {
      vendorDir: resolve(ROOT, 'vendor'),
    });
    expect(r.ok).toBe(false);
    const errors = r.diagnostics.filter((d) => d.severity === 'error');
    expect(errors.map((d) => d.line)).toEqual([1, 2]);
    expect(errors[1]!.message).toMatch(/'HIGHH' was not declared/);
  });
});
