/**
 * The module bus against the real emulator and real compiled sketches:
 * HC-05 over SoftwareSerial (both directions), HC-SR04 with pulseIn, both together (experiment 20).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import '../src/circuit/catalog';
import { Netlist } from '../src/circuit/netlist';
import { DEFAULT_BENCH } from '../src/circuit/parts';
import { Mega2560Board } from '../src/emulator/board';
import { idealWiring } from '../src/experiments/wiring';
import { Bus } from '../src/sim/bus';
import { compileSource } from './helpers/bench';

const CLOCK = 16_000_000;
const runMs = (b: Mega2560Board, bus: Bus, ms: number): void => {
  // run in 1 ms slices and tick the bus like the worker does every ~15 ms
  for (let i = 0; i < ms; i++) {
    b.run(CLOCK / 1000);
    if (i % 15 === 0) bus.tick();
  }
};

describe('HC-05 over SoftwareSerial (experiment 19 wiring)', () => {
  it('bytes printed at boot reach the phone, and a phone byte reaches the sketch', async () => {
    const hex = await compileSource(`
#include <SoftwareSerial.h>
SoftwareSerial bt(10, 11);
void setup() { pinMode(13, OUTPUT); bt.begin(9600); bt.println("Hello from Arduino"); }
void loop() { if (bt.available()) { char c = bt.read(); if (c == '1') { digitalWrite(13, HIGH); bt.println("LED ON"); } } }
`);
    const board = new Mega2560Board();
    board.loadHex(hex);
    const c = idealWiring(19);
    const bus = new Bus(board, new Netlist(c), c, DEFAULT_BENCH);
    const hcId = c.parts.find((p) => p.kind === 'hc-05')!.id;
    runMs(board, bus, 120);
    let rx = '';
    const take = (): void => {
      const r = bus.takeReports()[hcId];
      const bytes = r?.['rx'];
      if (Array.isArray(bytes)) rx += String.fromCharCode(...(bytes as number[]));
    };
    take();
    expect(rx).toContain('Hello from Arduino');
    bus.pushEvent({ partId: hcId, key: 'byte', value: '1'.charCodeAt(0) });
    runMs(board, bus, 150);
    take();
    expect(rx).toContain('LED ON');
    expect(board.pinState(13)).toBe(1 /* PinState.High */);
    bus.dispose();
  });
});

describe('HC-SR04 with pulseIn (experiment 11 wiring)', () => {
  it('reads the distance set in the inspector', async () => {
    const hex = await compileSource(`
void setup() { pinMode(9, OUTPUT); pinMode(8, INPUT); Serial.begin(9600); }
void loop() { digitalWrite(9, LOW); delayMicroseconds(2); digitalWrite(9, HIGH); delayMicroseconds(10); digitalWrite(9, LOW);
  long d = pulseIn(8, HIGH, 30000); Serial.println(d * 0.0343 / 2); delay(100); }
`);
    const board = new Mega2560Board();
    board.loadHex(hex);
    let serial = '';
    board.usart0.onByteTransmit = (b) => {
      serial += String.fromCharCode(b);
    };
    const c = idealWiring(11);
    const sensorId = c.parts.find((p) => p.kind === 'hc-sr04')!.id;
    const bench = { ...DEFAULT_BENCH, module: { [sensorId]: { dist: 75 } } };
    const bus = new Bus(board, new Netlist(c), c, bench);
    runMs(board, bus, 400);
    const values = serial.split(/\r?\n/).filter(Boolean).map(Number);
    expect(values.length).toBeGreaterThan(1);
    expect(values.at(-1)).toBeGreaterThan(73);
    expect(values.at(-1)).toBeLessThan(77);
    bus.dispose();
  });
});

describe('HC-SR04 + HC-05 + I2C LCD (experiment 20 wiring): the distance reaches the phone and the screen', () => {
  it('the bench distance is printed on the HC-05 TXD line, on the LCD and on Serial', async () => {
    const hex = await compileSource(readFileSync('sketches/solutions/20-bluetooth-distance.ino', 'utf8'));
    const board = new Mega2560Board();
    board.loadHex(hex);
    let serial = '';
    board.usart0.onByteTransmit = (b) => {
      serial += String.fromCharCode(b);
    };
    const c = idealWiring(20);
    const sensorId = c.parts.find((p) => p.kind === 'hc-sr04')!.id;
    const hcId = c.parts.find((p) => p.kind === 'hc-05')!.id;
    const lcdId = c.parts.find((p) => p.kind === 'lcd1602-i2c')!.id;
    const bench = { ...DEFAULT_BENCH, module: { [sensorId]: { dist: 150 } } };
    const bus = new Bus(board, new Netlist(c), c, bench);
    // the LDR divider is solved by the circuit solver in the app; here the ADC sees its voltage directly
    board.setAnalogVoltage(0, 1.0); // dark room (≈ 204 of 1023)
    let toPhone = '';
    let lcdLines: string[] = [];
    // LiquidCrystal_I2C::init() sleeps about a second before the first command; the loop runs every 500 ms
    for (let i = 0; i < 20; i++) {
      runMs(board, bus, 150);
      const reports = bus.takeReports();
      const bytes = reports[hcId]?.['rx'];
      if (Array.isArray(bytes)) toPhone += String.fromCharCode(...(bytes as number[]));
      const lines = reports[lcdId]?.['lines'];
      if (Array.isArray(lines)) lcdLines = lines as string[];
    }
    expect(toPhone).toContain('Distance meter ready');
    expect(lcdLines[0]?.trimEnd()).toBe('Phone distance');
    expect(lcdLines[1]).toMatch(/^(149|150)\.\d cm/);
    expect(board.pinState(13), 'night light on in the dark').toBe(1 /* PinState.High */);
    board.setAnalogVoltage(0, 4.0); // daylight (≈ 818)
    runMs(board, bus, 1200);
    expect(board.pinState(13), 'night light off in daylight').toBe(0 /* PinState.Low */);
    const sent = [...toPhone.matchAll(/Distance: ([\d.]+) cm/g)].map((m) => Number(m[1]));
    expect(sent.length).toBeGreaterThan(0);
    expect(sent.at(-1)).toBeGreaterThan(147);
    expect(sent.at(-1)).toBeLessThan(153);
    const shown = [...serial.matchAll(/Distance: ([\d.]+) cm, light \d+/g)].map((m) => Number(m[1]));
    expect(shown.at(-1)).toBeGreaterThan(147);
    expect(shown.at(-1)).toBeLessThan(153);
    // the phone's "LED ON" quick button overrides the night light; "A" hands it back
    const type = (line: string): void => {
      for (const ch of line + '\n') bus.pushEvent({ partId: hcId, key: 'byte', value: ch.charCodeAt(0) });
    };
    const collect = (ms: number): string => {
      let out = '';
      for (let t = 0; t < ms; t += 100) {
        runMs(board, bus, 100);
        const bytes = bus.takeReports()[hcId]?.['rx'];
        if (Array.isArray(bytes)) out += String.fromCharCode(...(bytes as number[]));
      }
      return out;
    };
    type('LED ON');
    const ack = collect(1200);
    expect(ack).toContain('LED mode: on');
    expect(board.pinState(13), 'LED forced on in daylight').toBe(1 /* PinState.High */);
    type('A');
    expect(collect(1200)).toContain('LED mode: auto');
    expect(board.pinState(13), 'night light again').toBe(0 /* PinState.Low */);
    bus.dispose();
  });
});

// ---------------------------------------------------------------- library sketches on the bus
import type { Circuit, Part, Wire } from '../src/circuit/parts';
type Endpoint = Wire['from'];
const hole = (col: number, row: Part['row']): Endpoint => ({ type: 'hole', col, row });
const pin = (name: string): Endpoint => ({ type: 'pin', name });
const rail = (r: 'T+' | 'T-', index: number): Endpoint => ({ type: 'rail', rail: r, index });
let n = 0;
const wire = (from: Endpoint, to: Endpoint): Wire => ({ id: `w${n++}`, from, to, color: 'green' });
const part = (kind: string, col: number, row: Part['row']): Part => ({ id: `${kind}-${n++}`, kind, col, row, rotation: 0, params: {} });

describe('Servo library drives the servo module', () => {
  it('reports the angle the sketch writes', async () => {
    const hex = await compileSource(`
#include <Servo.h>
Servo s;
void setup() { s.attach(9); s.write(135); }
void loop() {}
`);
    const board = new Mega2560Board();
    board.loadHex(hex);
    // servo on row a cols 20-22: GND V+ PWM
    const c: Circuit = {
      parts: [part('servo', 20, 'a')],
      wires: [wire(hole(20, 'b'), rail('T-', 10)), wire(hole(21, 'b'), rail('T+', 10)), wire(hole(22, 'c'), pin('D9'))],
    };
    const bus = new Bus(board, new Netlist(c), c, DEFAULT_BENCH);
    runMs(board, bus, 1500);
    const r = bus.takeReports()[c.parts[0]!.id]!;
    expect(r['live']).toBe(true);
    expect(r['target']).toBe(135);
    expect(Math.abs((r['angle'] as number) - 135)).toBeLessThan(3);
    bus.dispose();
  });
});

describe('LiquidCrystal library drives the LCD 16x2 module', () => {
  it('shows the printed text on line 1', async () => {
    const hex = await compileSource(`
#include <LiquidCrystal.h>
LiquidCrystal lcd(12, 11, 5, 4, 3, 2);
void setup() { lcd.begin(16, 2); lcd.print("MPMC Lab"); lcd.setCursor(0, 1); lcd.print("ok"); }
void loop() {}
`);
    const board = new Mega2560Board();
    board.loadHex(hex);
    // LCD on row a, cols 20..35: VSS VDD V0 RS RW E D0..D7 A K
    const c: Circuit = {
      parts: [part('lcd1602', 20, 'a')],
      wires: [
        wire(hole(20, 'b'), rail('T-', 10)), // VSS
        wire(hole(21, 'b'), rail('T+', 10)), // VDD
        wire(hole(22, 'b'), rail('T-', 11)), // V0
        wire(hole(23, 'c'), pin('D12')), // RS
        wire(hole(24, 'b'), rail('T-', 12)), // RW
        wire(hole(25, 'c'), pin('D11')), // E
        wire(hole(30, 'c'), pin('D5')), // D4
        wire(hole(31, 'c'), pin('D4')), // D5
        wire(hole(32, 'c'), pin('D3')), // D6
        wire(hole(33, 'c'), pin('D2')), // D7
        wire(hole(34, 'b'), rail('T+', 11)), // A
        wire(hole(35, 'b'), rail('T-', 13)), // K
      ],
    };
    const bus = new Bus(board, new Netlist(c), c, DEFAULT_BENCH);
    runMs(board, bus, 300);
    const r = bus.takeReports()[c.parts[0]!.id]!;
    const lines = r['lines'] as string[];
    expect(lines[0]?.trimEnd()).toBe('MPMC Lab');
    expect(lines[1]?.trimEnd()).toBe('ok');
    expect(r['display']).toBe(true);
    bus.dispose();
  });
});
