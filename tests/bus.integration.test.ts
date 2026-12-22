/**
 * The module bus against the real emulator and real compiled sketches:
 * HC-05 over SoftwareSerial (both directions), HC-SR04 with pulseIn.
 */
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
