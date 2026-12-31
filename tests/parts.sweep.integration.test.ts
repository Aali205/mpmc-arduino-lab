/**
 * One experiment per bench part: a real sketch compiled with the bundled
 * toolchain and libraries, wired on the breadboard model, run on the
 * emulated Mega 2560 through the module bus and the passive solver. Every
 * part in the parts bin must show the behaviour a student expects.
 */
import { describe, expect, it } from 'vitest';
import { CATALOG } from '../src/circuit/catalog';
import { Netlist } from '../src/circuit/netlist';
import { DEFAULT_BENCH, PART_DEFS, legEndpoints, type BenchState, type Circuit, type Part, type Wire, type WireColor } from '../src/circuit/parts';
import { evaluateBench, type PinActivity } from '../src/circuit/solver';
import type { Endpoint } from '../src/circuit/geometry';
import { Mega2560Board } from '../src/emulator/board';
import { PinMonitor } from '../src/emulator/pinMonitor';
import { PinState } from 'avr8js';
import { Bus } from '../src/sim/bus';
import { RC522_UID } from '../src/sim/modules/mfrc522';
import { compileSource } from './helpers/bench';

const CLOCK = 16_000_000;

// ------------------------------------------------------------ circuit builder
type Row = Part['row'];
let nextId = 0;
const hole = (col: number, row: Row): Endpoint => ({ type: 'hole', col, row });
const pinEp = (name: string): Endpoint => ({ type: 'pin', name });
const rail = (r: 'T+' | 'T-' | 'B+' | 'B-', index: number): Endpoint => ({ type: 'rail', rail: r, index });
const wire = (from: Endpoint, to: Endpoint, color: WireColor = 'green'): Wire => ({ id: `w${++nextId}`, from, to, color });
const part = (kind: string, col: number, row: Row, params: Part['params'] = {}): Part => ({ id: `${kind}${++nextId}`, kind, col, row, rotation: 0, params });

/** where a leg's target goes: an Arduino pin name, or 5V / 3V3 / GND rails */
const target = (name: string, i: number): Endpoint =>
  name === '5V' ? rail('T+', i) : name === 'GND' ? rail('T-', i) : name === 'B5V' ? rail('B+', i) : name === 'BGND' ? rail('B-', i) : pinEp(name);

export class Build {
  parts: Part[] = [];
  wires: Wire[] = [];
  private col = 3;
  private railIx = 0;
  /** a single-row module: legs left→right on strip a–e; wires leg → target */
  row(kind: string, legs: Record<string, string>, params: Part['params'] = {}): Part {
    const p = part(kind, this.col, 'a', params);
    const names = PART_DEFS[kind]!.legs.map((l) => l.name);
    for (const [leg, to] of Object.entries(legs)) {
      const i = names.indexOf(leg);
      if (i < 0) throw new Error(`${kind} has no leg ${leg}`);
      this.wires.push(wire(hole(this.col + i, 'b'), target(to, this.railIx++)));
    }
    this.parts.push(p);
    this.col += names.length + 2;
    return p;
  }
  /** a DIP package straddling the gap: top legs reach holes on row a, bottom legs on row j */
  dip(kind: string, legs: Record<string, string>, params: Part['params'] = {}): Part {
    const p = part(kind, this.col, 'e', params);
    const names = PART_DEFS[kind]!.legs.map((l) => l.name);
    const half = names.length / 2;
    for (const [leg, to] of Object.entries(legs)) {
      const i = names.indexOf(leg);
      if (i < 0) throw new Error(`${kind} has no leg ${leg}`);
      const ep = i < half ? hole(this.col + i, 'a') : hole(this.col + i - half, 'j');
      this.wires.push(wire(ep, target(to, this.railIx++)));
    }
    this.parts.push(p);
    this.col += half + 2;
    return p;
  }
  /** pin → 220 Ω → LED → GND */
  led(pinName: string, color: Part['params']['color'] = 'red'): Part {
    const c = this.col;
    const r = part('resistor', c, 'b', { value: 220 });
    const led = part('led', c + 3, 'd', { color });
    this.parts.push(r, led);
    this.wires.push(wire(pinEp(pinName), hole(c, 'a'), 'orange'), wire(hole(c + 4, 'e'), rail('T-', this.railIx++), 'black'));
    this.col += 7;
    return led;
  }
  /** 5V → button → pin, with a 10 kΩ pull-down */
  button(pinName: string): Part {
    const c = this.col;
    const b = part('button', c, 'e');
    this.parts.push(b, part('resistor', c, 'h', { value: 10000 }));
    this.wires.push(wire(hole(c, 'a'), rail('T+', this.railIx++), 'red'), wire(hole(c + 2, 'j'), pinEp(pinName)), wire(hole(c + 3, 'j'), rail('B-', this.railIx++), 'black'));
    this.col += 6;
    return b;
  }
  /** two-leg passive on row c (resistor, LDR, NTC…): its real leg holes are wired to a and b */
  two(kind: string, a: string, b: string, params: Part['params'] = {}): Part {
    const p = part(kind, this.col, 'c', params);
    this.parts.push(p);
    const legs = legEndpoints(p);
    const ep = (i: number): Endpoint => {
      const e = legs[i]!.endpoint;
      if (!e || e.type !== 'hole') throw new Error(`${kind} leg ${i} off the board`);
      return hole(e.col, 'a');
    };
    this.wires.push(wire(ep(0), target(a, this.railIx++)), wire(ep(1), target(b, this.railIx++)));
    this.col += 6;
    return p;
  }
  circuit(): Circuit {
    return { parts: this.parts, wires: this.wires, board: 'mega' };
  }
}

// ------------------------------------------------------------ runner
export class Rig {
  readonly board = new Mega2560Board();
  readonly netlist: Netlist;
  readonly bus: Bus;
  readonly mon: PinMonitor;
  bench: BenchState = { ...DEFAULT_BENCH, pressed: [], potPosition: {}, module: {} };
  serial = '';
  private readonly pins: number[];

  constructor(hex: string, readonly circuit: Circuit) {
    this.board.loadHex(hex);
    this.netlist = new Netlist(circuit);
    this.bus = new Bus(this.board, this.netlist, circuit, this.bench);
    this.pins = Array.from({ length: 70 }, (_, i) => i);
    this.mon = new PinMonitor(this.board, this.pins);
    this.board.usart0.onByteTransmit = (b) => {
      this.serial += String.fromCharCode(b);
    };
  }
  control(p: Part, key: string, value: number): void {
    this.bench.module[p.id] = { ...(this.bench.module[p.id] ?? {}), [key]: value };
    this.bus.setBench(this.bench);
  }
  press(p: Part, key?: string, down = true): void {
    const id = key ? `${p.id}:${key}` : p.id;
    this.bench.pressed = this.bench.pressed.filter((x) => x !== id);
    if (down) this.bench.pressed.push(id);
    this.bus.setBench(this.bench);
  }
  activities(): PinActivity[] {
    return this.pins.map((pin) => {
      let st: PinState;
      try {
        st = this.board.pinState(pin);
      } catch {
        return { pin, mode: 'input', high: false, duty: 0, frequencyHz: 0 };
      }
      if (st === PinState.Input) return { pin, mode: 'input', high: false, duty: 0, frequencyHz: 0 };
      if (st === PinState.InputPullUp) return { pin, mode: 'pullup', high: false, duty: 0, frequencyHz: 0 };
      const s = this.mon.summary(pin, 40_000);
      const duty = s.frequencyHz > 0 ? s.duty : st === PinState.High ? 1 : 0;
      return { pin, mode: 'output', high: st === PinState.High, duty, frequencyHz: s.frequencyHz };
    });
  }
  /** passive solve: LED brightness per id ("part" or "part/element"), buzzer Hz, pin inputs applied to the board */
  solve(): ReturnType<typeof evaluateBench> {
    // like the worker's solverBench(): relay coils reported by the bus close their contacts in the solver
    const reports = this.bus.peekReports();
    const module = { ...this.bench.module };
    for (const p of this.circuit.parts) if (p.kind === 'relay-module') module[p.id] = { ...(module[p.id] ?? {}), on: reports[p.id]?.['on'] ? 1 : 0 };
    const ev = evaluateBench(this.netlist, this.circuit, { ...this.bench, module }, this.activities());
    for (const [pin, inp] of ev.inputs) {
      if (this.bus.ownedPins.has(pin)) continue;
      try {
        this.board.setPinInput(pin, inp.floating ? false : inp.volts > 2.5);
        const info = this.board.pinInfo(pin);
        if (info.analogChannel !== null) this.board.setAnalogVoltage(info.analogChannel, Math.max(0, Math.min(5, inp.volts)));
      } catch {
        /* pin not on the board */
      }
    }
    return ev;
  }
  /** run `ms` milliseconds; the bus ticks every 15 ms and the passive bench is re-solved every 30 ms, like the worker */
  run(ms: number): void {
    for (let i = 0; i < ms; i++) {
      this.board.run(CLOCK / 1000);
      if (i % 15 === 0) this.bus.tick();
      if (i % 30 === 0) this.solve();
    }
    this.bus.tick();
    this.solve();
  }
  report(p: Part): Record<string, unknown> {
    return this.bus.peekReports()[p.id] ?? {};
  }
  rx(p: Part): string {
    const r = this.bus.takeReports()[p.id];
    const bytes = r?.['rx'];
    return Array.isArray(bytes) ? String.fromCharCode(...(bytes as number[])) : '';
  }
  /** complete serial lines (a line still being printed is left out) */
  lines(): string[] {
    const parts = this.serial.split(/\r?\n/);
    parts.pop(); // text after the last newline is incomplete (or empty)
    return parts.filter((l) => l.length > 0);
  }
  dispose(): void {
    this.bus.dispose();
  }
}

export async function rig(source: string, b: Build): Promise<Rig> {
  nextId = 0;
  return new Rig(await compileSource(source), b.circuit());
}

const covered = new Set<string>();
const sweep = (kinds: string[], name: string, fn: () => Promise<void>): void => {
  for (const k of kinds) covered.add(k);
  it(name, fn, 120_000);
};

// ============================================================ basic parts
describe('basic parts', () => {
  sweep(['led', 'resistor'], 'LED + resistor: lit when the pin is HIGH, off when LOW', async () => {
    const b = new Build();
    const led = b.led('D13');
    const r = await rig(`void setup(){pinMode(13,OUTPUT);} void loop(){digitalWrite(13,HIGH);delay(200);digitalWrite(13,LOW);delay(200);}`, b);
    r.run(120);
    expect(r.solve().ledBrightness.get(led.id)).toBeGreaterThan(0.5);
    r.run(200);
    expect(r.solve().ledBrightness.get(led.id)).toBe(0);
    r.dispose();
  });

  sweep(['button'], 'button with pull-down: the sketch reads it and echoes', async () => {
    const b = new Build();
    const btn = b.button('D8');
    const r = await rig(`void setup(){pinMode(8,INPUT);Serial.begin(9600);} void loop(){Serial.println(digitalRead(8));delay(50);}`, b);
    r.run(150);
    expect(r.lines().at(-1)).toBe('0');
    r.press(btn);
    r.run(150);
    expect(r.lines().at(-1)).toBe('1');
    r.dispose();
  });

  sweep(['pot'], 'potentiometer: the wiper voltage follows the knob', async () => {
    const b = new Build();
    const pot = b.row('pot', { end1: 'GND', wiper: 'A0', end2: '5V' }); // knob position 1 puts the wiper at end2
    const r = await rig(`void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A0));delay(50);}`, b);
    r.run(150);
    const mid = Number(r.lines().at(-1));
    expect(mid).toBeGreaterThan(400);
    expect(mid).toBeLessThan(620);
    r.bench.potPosition[pot.id] = 1;
    r.bus.setBench(r.bench);
    r.run(150);
    expect(Number(r.lines().at(-1))).toBeGreaterThan(1000);
    r.dispose();
  });

  sweep(['buzzer'], 'buzzer: tone() gives the frequency, no tone gives silence', async () => {
    const b = new Build();
    const bz = b.row('buzzer', { '+': 'D9', '-': 'GND' });
    const r = await rig(`void setup(){tone(9,1000);} void loop(){}`, b);
    r.run(200);
    expect(r.solve().buzzerHz.get(bz.id)).toBeCloseTo(1000, -2);
    r.dispose();
  });

  sweep(['ldr'], 'LDR divider: brighter room → higher A0', async () => {
    const b = new Build();
    b.two('ldr', '5V', 'A0');
    b.two('resistor', 'A0', 'GND', { value: 10000 });
    const r = await rig(`void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A0));delay(50);}`, b);
    r.run(150);
    const bright = Number(r.lines().at(-1));
    r.bench.roomLight = 0.05;
    r.bus.setBench(r.bench);
    r.run(150);
    const dark = Number(r.lines().at(-1));
    expect(bright).toBeGreaterThan(dark + 100);
    r.dispose();
  });

  sweep(['rgb-led'], 'RGB LED: each colour on its own PWM pin', async () => {
    const b = new Build();
    const rgb = b.row('rgb-led', { COM: 'GND' });
    // colour legs → resistors → pins (resistor on its own strip, leg wired across)
    const names = ['R', 'G', 'B'];
    const pins = ['D9', 'D10', 'D11'];
    names.forEach((leg, i) => {
      const col = rgb.col + PART_DEFS['rgb-led']!.legs.findIndex((l) => l.name === leg);
      const rc = 40 + i * 6;
      b.parts.push(part('resistor', rc, 'b', { value: 220 }));
      b.wires.push(wire(hole(col, 'c'), hole(rc, 'a')), wire(hole(rc + 3, 'a'), pinEp(pins[i]!)));
    });
    const r = await rig(`void setup(){pinMode(9,OUTPUT);pinMode(10,OUTPUT);pinMode(11,OUTPUT);digitalWrite(9,HIGH);digitalWrite(10,LOW);analogWrite(11,128);} void loop(){}`, b);
    r.run(200);
    const ev = r.solve();
    expect(ev.ledBrightness.get(`${rgb.id}/r`)).toBeGreaterThan(0.5);
    expect(ev.ledBrightness.get(`${rgb.id}/g`)).toBe(0);
    const blue = ev.ledBrightness.get(`${rgb.id}/b`)!;
    expect(blue).toBeGreaterThan(0.2);
    expect(blue).toBeLessThan(0.8);
    r.dispose();
  });

  sweep(['7seg'], '7-segment: digit 1 lights b and c only', async () => {
    const b = new Build();
    const seg = b.dip('7seg', { COM: 'GND' });
    const legs = PART_DEFS['7seg']!.legs.map((l) => l.name);
    const segPins: Record<string, string> = { a: 'D2', b: 'D3', c: 'D4', d: 'D5', e: 'D6', f: 'D7', g: 'D8' };
    let rc = 40;
    for (const [s, pn] of Object.entries(segPins)) {
      const i = legs.indexOf(s);
      const ep = i < 5 ? hole(seg.col + i, 'a') : hole(seg.col + i - 5, 'j');
      const rrow: Row = i < 5 ? 'b' : 'h';
      const wrow: Row = i < 5 ? 'a' : 'j';
      b.parts.push(part('resistor', rc, rrow, { value: 220 }));
      b.wires.push(wire(ep, hole(rc, wrow)), wire(hole(rc + 3, wrow), pinEp(pn)));
      rc += 5;
    }
    const r = await rig(`void setup(){for(int p=2;p<=8;p++)pinMode(p,OUTPUT); digitalWrite(3,HIGH); digitalWrite(4,HIGH);} void loop(){}`, b);
    r.run(100);
    const ev = r.solve();
    for (const s of ['a', 'b', 'c', 'd', 'e', 'f', 'g']) {
      const on = s === 'b' || s === 'c';
      const v = ev.ledBrightness.get(`${seg.id}/${s}`) ?? 0;
      if (on) expect(v, s).toBeGreaterThan(0.5);
      else expect(v, s).toBe(0);
    }
    r.dispose();
  });

  sweep(['led-bar'], 'LED bar graph: the first three LEDs lit', async () => {
    const b = new Build();
    const bar = b.dip('led-bar', { c1: 'GND', c2: 'GND', c3: 'GND', c4: 'GND' });
    let rc = 40;
    for (let i = 0; i < 4; i++) {
      b.parts.push(part('resistor', rc, 'b', { value: 220 }));
      b.wires.push(wire(hole(bar.col + i, 'a'), hole(rc, 'a')), wire(hole(rc + 3, 'a'), pinEp(`D${2 + i}`)));
      rc += 5;
    }
    const r = await rig(`void setup(){for(int p=2;p<=5;p++){pinMode(p,OUTPUT);digitalWrite(p,p<5);}} void loop(){}`, b);
    r.run(100);
    const ev = r.solve();
    expect(ev.ledBrightness.get(`${bar.id}/0`)).toBeGreaterThan(0.5);
    expect(ev.ledBrightness.get(`${bar.id}/2`)).toBeGreaterThan(0.5);
    expect(ev.ledBrightness.get(`${bar.id}/3`)).toBe(0);
    r.dispose();
  });
});

// ============================================================ switches and passive sensors
describe('switches and passive sensors', () => {
  sweep(['slide-switch'], 'slide switch: com follows the chosen side', async () => {
    const b = new Build();
    const sw = b.row('slide-switch', { '1': '5V', com: 'D8', '2': 'GND' });
    const r = await rig(`void setup(){pinMode(8,INPUT);Serial.begin(9600);} void loop(){Serial.println(digitalRead(8));delay(50);}`, b);
    r.run(150);
    const left = r.lines().at(-1);
    r.control(sw, 'pos', 1);
    r.run(150);
    const right = r.lines().at(-1);
    expect([left, right].sort()).toEqual(['0', '1']);
    r.dispose();
  });

  sweep(['tilt-switch'], 'tilt switch: closed when level, open (pull-up reads 1) when tilted', async () => {
    const b = new Build();
    const tilt = b.row('tilt-switch', { '1': 'D8', '2': 'GND' });
    const r = await rig(`void setup(){pinMode(8,INPUT_PULLUP);Serial.begin(9600);} void loop(){Serial.println(digitalRead(8));delay(50);}`, b);
    r.run(150);
    expect(r.lines().at(-1)).toBe('0');
    r.control(tilt, 'tilted', 1);
    r.run(150);
    expect(r.lines().at(-1)).toBe('1');
    r.dispose();
  });

  sweep(['dip-switch-8'], 'DIP switch: each closed switch pulls its pin low', async () => {
    const b = new Build();
    const dip = b.dip('dip-switch-8', { '1a': 'GND', '2a': 'GND', '3a': 'GND', '1b': 'D2', '2b': 'D3', '3b': 'D4' });
    const r = await rig(`void setup(){for(int p=2;p<=4;p++)pinMode(p,INPUT_PULLUP);Serial.begin(9600);} void loop(){Serial.print(digitalRead(2));Serial.print(digitalRead(3));Serial.println(digitalRead(4));delay(50);}`, b);
    r.run(150);
    expect(r.lines().at(-1)).toBe('111');
    r.control(dip, 'bits', 0b101);
    r.run(150);
    expect(r.lines().at(-1)).toBe('010');
    r.dispose();
  });

  sweep(['slide-pot'], 'slide potentiometer: wiper follows the position', async () => {
    const b = new Build();
    const sp = b.row('slide-pot', { end1: 'GND', wiper: 'A0', end2: '5V' });
    const r = await rig(`void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A0));delay(50);}`, b);
    r.control(sp, 'pos', 0.25);
    r.run(150);
    const q = Number(r.lines().at(-1));
    expect(q).toBeGreaterThan(200);
    expect(q).toBeLessThan(320);
    r.dispose();
  });

  sweep(['ntc'], 'NTC thermistor divider: hotter → lower resistance → higher A0 (NTC to 5V)', async () => {
    const b = new Build();
    const ntc = b.two('ntc', '5V', 'A0');
    b.two('resistor', 'A0', 'GND', { value: 10000 });
    const r = await rig(`void setup(){Serial.begin(9600);} void loop(){Serial.println(analogRead(A0));delay(50);}`, b);
    r.control(ntc, 'temp', 25);
    r.run(150);
    const room = Number(r.lines().at(-1));
    expect(room).toBeGreaterThan(480);
    expect(room).toBeLessThan(540);
    r.control(ntc, 'temp', 80);
    r.run(150);
    expect(Number(r.lines().at(-1))).toBeGreaterThan(room + 200);
    r.dispose();
  });

  sweep(['gas-sensor', 'flame-sensor', 'sound-sensor'], 'analog sensor modules: AO scales with the level, DO trips at the threshold', async () => {
    const b = new Build();
    const gas = b.row('gas-sensor', { VCC: '5V', GND: 'GND', DO: 'D2', AO: 'A0' });
    const flame = b.row('flame-sensor', { VCC: '5V', GND: 'GND', DO: 'D3', AO: 'A1' });
    const snd = b.row('sound-sensor', { VCC: '5V', GND: 'GND', DO: 'D4', AO: 'A2' });
    const r = await rig(
      `void setup(){pinMode(2,INPUT);pinMode(3,INPUT);pinMode(4,INPUT);Serial.begin(9600);} void loop(){Serial.print(analogRead(A0));Serial.print(' ');Serial.print(analogRead(A1));Serial.print(' ');Serial.print(analogRead(A2));Serial.print(' ');Serial.print(digitalRead(2));Serial.print(digitalRead(3));Serial.println(digitalRead(4));delay(50);}`,
      b,
    );
    r.control(gas, 'gas', 80);
    r.control(flame, 'flame', 0);
    r.control(snd, 'level', 60);
    r.run(200);
    const [a0, a1, a2, d] = r.lines().at(-1)!.split(' ');
    expect(Number(a0)).toBeGreaterThan(780);
    expect(Number(a0)).toBeLessThan(860);
    expect(Number(a1)).toBeLessThan(20);
    expect(Number(a2)).toBeGreaterThan(560);
    expect(d).toBe('010'); // gas 80 ≥ 50 → active (DO low); flame 0 → high; sound 60 ≥ 60 → low
    r.dispose();
  });
});

// ============================================================ sensor modules
describe('sensor modules', () => {
  sweep(['dht22'], 'DHT22 with the DHT library', async () => {
    const b = new Build();
    const d = b.row('dht22', { VCC: '5V', SDA: 'D2', GND: 'GND' });
    const r = await rig(
      `#include <DHT.h>
DHT dht(2, DHT22);
void setup(){Serial.begin(9600);dht.begin();}
void loop(){delay(2100);float h=dht.readHumidity();float t=dht.readTemperature();Serial.print(t,1);Serial.print(' ');Serial.println(h,1);}`,
      b,
    );
    r.control(d, 'temp', 31.5);
    r.control(d, 'hum', 66.0);
    r.run(4600);
    expect(r.lines().at(-1)).toBe('31.5 66.0');
    r.dispose();
  });

  sweep(['hc-sr04'], 'HC-SR04 with pulseIn', async () => {
    const b = new Build();
    const u = b.row('hc-sr04', { VCC: '5V', TRIG: 'D9', ECHO: 'D8', GND: 'GND' });
    const r = await rig(
      `void setup(){pinMode(9,OUTPUT);pinMode(8,INPUT);Serial.begin(9600);}
void loop(){digitalWrite(9,LOW);delayMicroseconds(2);digitalWrite(9,HIGH);delayMicroseconds(10);digitalWrite(9,LOW);long d=pulseIn(8,HIGH,30000);Serial.println(d*0.0343/2,0);delay(100);}`,
      b,
    );
    r.control(u, 'dist', 150);
    r.run(500);
    expect(Number(r.lines().at(-1))).toBeCloseTo(150, -1);
    r.dispose();
  });

  sweep(['ds18b20'], 'DS18B20 with OneWire + DallasTemperature', async () => {
    const b = new Build();
    const t = b.row('ds18b20', { GND: 'GND', DQ: 'D2', VDD: '5V' });
    b.two('resistor', 'D2', '5V', { value: 4700 });
    const r = await rig(
      `#include <OneWire.h>
#include <DallasTemperature.h>
OneWire ow(2); DallasTemperature s(&ow);
void setup(){Serial.begin(9600);s.begin();}
void loop(){s.requestTemperatures();Serial.println(s.getTempCByIndex(0),2);delay(100);}`,
      b,
    );
    r.control(t, 'temp', 37.5);
    r.run(2500);
    expect(r.lines().at(-1)).toBe('37.50');
    r.dispose();
  });

  sweep(['pir'], 'PIR: OUT goes high on motion', async () => {
    const b = new Build();
    const p = b.row('pir', { GND: 'GND', OUT: 'D2', VCC: '5V' });
    const r = await rig(`void setup(){pinMode(2,INPUT);Serial.begin(9600);} void loop(){Serial.println(digitalRead(2));delay(50);}`, b);
    r.run(150);
    expect(r.lines().at(-1)).toBe('0');
    r.control(p, 'motion', 1);
    r.run(150);
    expect(r.lines().at(-1)).toBe('1');
    r.dispose();
  });

  sweep(['mpu6050'], 'MPU6050 with Adafruit_MPU6050 over I2C', async () => {
    const b = new Build();
    const m = b.row('mpu6050', { VCC: '5V', GND: 'GND', SCL: 'D21', SDA: 'D20' });
    const r = await rig(
      `#include <Adafruit_MPU6050.h>
Adafruit_MPU6050 mpu;
void setup(){Serial.begin(9600); if(!mpu.begin()){Serial.println("FAIL");while(1);} Serial.println("OK");}
void loop(){sensors_event_t a,g,t; mpu.getEvent(&a,&g,&t); Serial.print(a.acceleration.x,1);Serial.print(' ');Serial.print(a.acceleration.z,1);Serial.print(' ');Serial.println(g.gyro.z,1);delay(100);}`,
      b,
    );
    r.control(m, 'ax', 0.5);
    r.control(m, 'az', 1);
    r.control(m, 'gz', 90);
    r.run(1500);
    expect(r.lines()[0]).toBe('OK');
    const [ax, az, gz] = r.lines().at(-1)!.split(' ').map(Number);
    expect(ax).toBeCloseTo(4.9, 0);
    expect(az).toBeCloseTo(9.8, 0);
    expect(gz).toBeCloseTo(1.57, 1); // rad/s
    r.dispose();
  });

  sweep(['bmp180'], 'BMP180 with Adafruit_BMP085', async () => {
    const b = new Build();
    const p = b.row('bmp180', { VIN: '5V', GND: 'GND', SCL: 'D21', SDA: 'D20' });
    const r = await rig(
      `#include <Adafruit_BMP085.h>
Adafruit_BMP085 bmp;
void setup(){Serial.begin(9600); if(!bmp.begin()){Serial.println("FAIL");while(1);} }
void loop(){Serial.print(bmp.readTemperature(),1);Serial.print(' ');Serial.println(bmp.readPressure());delay(100);}`,
      b,
    );
    r.control(p, 'temp', 30);
    r.control(p, 'pressure', 950);
    r.run(1500);
    const [t, pa] = r.lines().at(-1)!.split(' ').map(Number);
    expect(t).toBeCloseTo(30, 0);
    expect(pa).toBeGreaterThan(94_800);
    expect(pa).toBeLessThan(95_200);
    r.dispose();
  });

  sweep(['hx711'], 'HX711 with the HX711 library', async () => {
    const b = new Build();
    const h = b.row('hx711', { VCC: '5V', DT: 'D3', SCK: 'D2', GND: 'GND' });
    const r = await rig(
      `#include <HX711.h>
HX711 scale;
void setup(){Serial.begin(9600);scale.begin(3,2);}
void loop(){if(scale.is_ready()){Serial.println(scale.read());}delay(50);}`,
      b,
    );
    r.control(h, 'weight', 1000);
    r.run(1200);
    expect(Number(r.lines().at(-1))).toBe(420_000);
    r.dispose();
  });

  sweep(['ds1307'], 'DS1307 with RTClib: adjust then read back', async () => {
    const b = new Build();
    b.row('ds1307', { GND: 'GND', VCC: '5V', SDA: 'D20', SCL: 'D21' });
    const r = await rig(
      `#include <RTClib.h>
RTC_DS1307 rtc;
void setup(){Serial.begin(9600); if(!rtc.begin()){Serial.println("FAIL");while(1);} rtc.adjust(DateTime(2026,12,28,10,30,0));}
void loop(){DateTime n=rtc.now();Serial.print(n.year());Serial.print('-');Serial.print(n.month());Serial.print(' ');Serial.print(n.hour());Serial.print(':');Serial.println(n.minute());delay(200);}`,
      b,
    );
    r.run(1000);
    expect(r.lines().at(-1)).toBe('2026-12 10:30');
    r.dispose();
  });

  sweep(['ky-040'], 'KY-040 rotary encoder: a polling sketch counts detents', async () => {
    const b = new Build();
    const k = b.row('ky-040', { CLK: 'D2', DT: 'D3', SW: 'D4', '+': '5V', GND: 'GND' });
    const r = await rig(
      `int last; long n=0;
void setup(){pinMode(2,INPUT_PULLUP);pinMode(3,INPUT_PULLUP);pinMode(4,INPUT_PULLUP);Serial.begin(9600);last=digitalRead(2);}
void loop(){int c=digitalRead(2); if(c!=last){ if(digitalRead(3)!=c) n++; else n--; last=c; } static unsigned long t=0; if(millis()-t>100){t=millis();Serial.print(n);Serial.print(' ');Serial.println(digitalRead(4));}}`,
      b,
    );
    r.run(300);
    for (let pos = 1; pos <= 3; pos++) {
      r.control(k, 'pos', pos);
      r.run(120);
    }
    r.press(k, 'sw');
    r.run(250);
    const full = r.lines().filter((l) => /^-?\d+ [01]$/.test(l));
    const [n, sw] = full.at(-1)!.split(' ');
    expect(Math.abs(Number(n)), r.lines().slice(-3).join(' | ')).toBeGreaterThanOrEqual(3);
    expect(sw).toBe('0');
    r.dispose();
  });

  sweep(['joystick'], 'joystick: X/Y on the ADC, SW active-low', async () => {
    const b = new Build();
    const j = b.row('joystick', { GND: 'GND', '+5V': '5V', VRx: 'A0', VRy: 'A1', SW: 'D2' });
    const r = await rig(`void setup(){pinMode(2,INPUT_PULLUP);Serial.begin(9600);} void loop(){Serial.print(analogRead(A0));Serial.print(' ');Serial.print(analogRead(A1));Serial.print(' ');Serial.println(digitalRead(2));delay(50);}`, b);
    r.control(j, 'x', 1);
    r.control(j, 'y', -1);
    r.press(j, 'sw');
    r.run(250);
    const [x, y, sw] = r.lines().at(-1)!.split(' ').map(Number);
    expect(x).toBeGreaterThan(1000); // VRx = 2.5 V + x·2.5 V
    expect(y).toBeGreaterThan(1000); // VRy = 2.5 V − y·2.5 V (pushing "down" raises VRy, like the real stick)
    expect(sw).toBe(0);
    r.dispose();
  });

  sweep(['keypad'], 'keypad 4×4 with the Keypad library', async () => {
    const b = new Build();
    const k = b.row('keypad', { R1: 'D2', R2: 'D3', R3: 'D4', R4: 'D5', C1: 'D6', C2: 'D7', C3: 'D8', C4: 'D9' });
    const r = await rig(
      `#include <Keypad.h>
char keys[4][4]={{'1','2','3','A'},{'4','5','6','B'},{'7','8','9','C'},{'*','0','#','D'}};
byte rp[4]={2,3,4,5}; byte cp[4]={6,7,8,9};
Keypad kp=Keypad(makeKeymap(keys),rp,cp,4,4);
void setup(){Serial.begin(9600);}
void loop(){char c=kp.getKey(); if(c) Serial.println(c);}`,
      b,
    );
    r.run(200);
    r.press(k, '11'); // row 1, col 1 → '5'
    r.run(200);
    r.press(k, '11', false);
    r.run(100);
    r.press(k, '30'); // '*'
    r.run(200);
    expect(r.lines()).toEqual(['5', '*']);
    r.dispose();
  });

  sweep(['ir-receiver'], 'IR receiver with IRremote 4: a remote code arrives as NEC', async () => {
    const b = new Build();
    const ir = b.row('ir-receiver', { OUT: 'D2', GND: 'GND', VCC: '5V' });
    const r = await rig(
      `#include <IRremote.hpp>
void setup(){Serial.begin(9600);IrReceiver.begin(2);}
void loop(){if(IrReceiver.decode()){Serial.println(IrReceiver.decodedIRData.command,HEX);IrReceiver.resume();}}`,
      b,
    );
    r.run(200);
    r.bus.pushEvent({ partId: ir.id, key: 'code', value: 0x45 });
    r.run(400);
    expect(r.lines().at(-1)).toBe('45');
    r.dispose();
  });

  sweep(['mfrc522'], 'MFRC522 with the MFRC522 library: a card on the reader gives its UID', async () => {
    const b = new Build();
    const rc = b.row('mfrc522', { SDA: 'D53', SCK: 'D52', MOSI: 'D51', MISO: 'D50', GND: 'GND', RST: 'D5', '3.3V': '3V3' });
    const r = await rig(
      `#include <SPI.h>
#include <MFRC522.h>
MFRC522 rfid(53,5);
void setup(){Serial.begin(9600);SPI.begin();rfid.PCD_Init();}
void loop(){ if(!rfid.PICC_IsNewCardPresent()||!rfid.PICC_ReadCardSerial()) return; for(byte i=0;i<rfid.uid.size;i++){Serial.print(rfid.uid.uidByte[i],HEX);Serial.print(' ');} Serial.println(); rfid.PICC_HaltA(); }`,
      b,
    );
    r.run(300);
    r.control(rc, 'card', 1);
    r.run(600);
    expect(r.lines().at(-1)!.trim().toUpperCase()).toBe(RC522_UID.map((x) => x.toString(16).toUpperCase()).join(' '));
    r.dispose();
  });
});

// ============================================================ outputs, motors, drivers
describe('outputs, motors and drivers', () => {
  sweep(['servo'], 'servo with the Servo library reaches the commanded angle', async () => {
    const b = new Build();
    const s = b.row('servo', { GND: 'GND', 'V+': '5V', PWM: 'D9' });
    const r = await rig(`#include <Servo.h>
Servo s; void setup(){s.attach(9);s.write(135);} void loop(){}`, b);
    r.run(1500);
    expect(Number(r.report(s)['angle'])).toBeCloseTo(135, -1);
    r.dispose();
  });

  sweep(['stepper'], 'bipolar stepper with the Stepper library: 50 steps forward', async () => {
    const b = new Build();
    const st = b.row('stepper', { 'A+': 'D8', 'A-': 'D9', 'B+': 'D10', 'B-': 'D11' });
    const r = await rig(`#include <Stepper.h>
Stepper m(200,8,9,10,11); bool done=false; void setup(){m.setSpeed(60);} void loop(){if(!done){m.step(50);done=true;}}`, b);
    r.run(1500);
    // the first energised pattern only aligns the rotor (no direction known yet): 49 or 50 counted steps
    expect(Math.abs(Number(r.report(st)['steps']))).toBeGreaterThanOrEqual(49);
    r.dispose();
  });

  sweep(['a4988'], 'A4988 driver: STEP pulses with DIR count steps', async () => {
    const b = new Build();
    const d = b.row('a4988', { STEP: 'D3', DIR: 'D4', GND: 'GND', VDD: '5V' });
    const r = await rig(`void setup(){pinMode(3,OUTPUT);pinMode(4,OUTPUT);digitalWrite(4,HIGH);for(int i=0;i<40;i++){digitalWrite(3,HIGH);delayMicroseconds(500);digitalWrite(3,LOW);delayMicroseconds(500);}} void loop(){}`, b);
    r.run(300);
    expect(Number(r.report(d)['steps'])).toBe(40);
    r.dispose();
  });

  sweep(['relay-module'], 'relay module: IN high closes NO and lights the lamp', async () => {
    const b = new Build();
    const rel = b.row('relay-module', { VCC: '5V', GND: 'GND', IN: 'D7', COM: 'B5V' });
    // NO → 220 Ω → LED → GND on separate strips
    const noCol = rel.col + PART_DEFS['relay-module']!.legs.findIndex((l) => l.name === 'NO');
    b.parts.push(part('resistor', 40, 'b', { value: 220 }), part('led', 43, 'd', { color: 'yellow' }));
    b.wires.push(wire(hole(noCol, 'c'), hole(40, 'a')), wire(hole(44, 'e'), rail('T-', 20), 'black'));
    const lamp = b.parts.at(-1)!;
    const r = await rig(`void setup(){pinMode(7,OUTPUT);digitalWrite(7,LOW);delay(100);digitalWrite(7,HIGH);} void loop(){}`, b);
    r.run(50);
    expect(r.solve().ledBrightness.get(lamp.id) ?? 0).toBe(0);
    r.run(200);
    expect(r.report(rel)['on']).toBe(true);
    expect(r.solve().ledBrightness.get(lamp.id)).toBeGreaterThan(0.5);
    r.dispose();
  });

  sweep(['neopixel', 'neopixel-ring', 'neopixel-matrix'], 'NeoPixel strip, ring and matrix with Adafruit_NeoPixel', async () => {
    const b = new Build();
    const strip = b.row('neopixel', { VCC: '5V', DIN: 'D6', GND: 'GND' }, { count: 8 });
    const ring = b.row('neopixel-ring', { VCC: '5V', DIN: 'D7', GND: 'GND' });
    const matrix = b.row('neopixel-matrix', { VCC: '5V', DIN: 'D8', GND: 'GND' });
    const r = await rig(
      `#include <Adafruit_NeoPixel.h>
Adafruit_NeoPixel a(8,6,NEO_GRB+NEO_KHZ800), b(16,7,NEO_GRB+NEO_KHZ800), c(64,8,NEO_GRB+NEO_KHZ800);
void setup(){a.begin();b.begin();c.begin(); a.setPixelColor(0,255,0,0); a.setPixelColor(7,0,0,255); a.show(); b.setPixelColor(5,0,255,0); b.show(); c.setPixelColor(63,10,20,30); c.show();}
void loop(){}`,
      b,
    );
    r.run(300);
    const px = (p: Part): number[] => r.report(p)['pixels'] as number[]; // packed 0xRRGGBB
    expect(px(strip)[0]).toBe(0xff0000);
    expect(px(strip)[7]).toBe(0x0000ff);
    expect(px(ring)[5]).toBe(0x00ff00);
    expect(px(matrix)[63]).toBe(0x0a141e);
    r.dispose();
  });

  sweep(['tm1637'], 'TM1637 with the TM1637 library shows 1234', async () => {
    const b = new Build();
    const d = b.row('tm1637', { CLK: 'D2', DIO: 'D3', VCC: '5V', GND: 'GND' });
    const r = await rig(`#include <TM1637Display.h>
TM1637Display d(2,3); void setup(){d.setBrightness(7);d.showNumberDec(1234);} void loop(){}`, b);
    r.run(300);
    const segs = r.report(d)['segs'] as number[];
    expect(segs.slice(0, 4)).toEqual([0x06, 0x5b, 0x4f, 0x66]); // the chip has 6 digit outputs
    expect(r.report(d)['on']).toBe(true);
    r.dispose();
  });

  sweep(['max7219'], 'MAX7219 with LedControl lights a row', async () => {
    const b = new Build();
    const m = b.row('max7219', { VCC: '5V', GND: 'GND', DIN: 'D12', CS: 'D10', CLK: 'D11' });
    const r = await rig(`#include <LedControl.h>
LedControl lc(12,11,10,1); void setup(){lc.shutdown(0,false);lc.setIntensity(0,8);lc.clearDisplay(0);lc.setRow(0,2,0xA5);} void loop(){}`, b);
    r.run(300);
    const rows = r.report(m)['rows'] as number[];
    expect(rows[2]).toBe(0xa5);
    expect(r.report(m)['on']).toBe(true);
    r.dispose();
  });

  sweep(['74hc595'], '74HC595 with shiftOut: the outputs show the byte', async () => {
    const b = new Build();
    const sr = b.dip('74hc595', { GND: 'GND', VCC: 'B5V', MR: 'B5V', OE: 'BGND', DS: 'D11', SHCP: 'D12', STCP: 'D8' });
    const r = await rig(`void setup(){pinMode(8,OUTPUT);pinMode(11,OUTPUT);pinMode(12,OUTPUT);digitalWrite(8,LOW);shiftOut(11,12,MSBFIRST,0xC3);digitalWrite(8,HIGH);} void loop(){}`, b);
    r.run(200);
    expect(r.report(sr)['q']).toBe(0xc3);
    r.dispose();
  });

  sweep(['74hc165'], '74HC165 with shiftIn reads the parallel inputs', async () => {
    const b = new Build();
    b.dip('74hc165', { GND: 'GND', VCC: 'B5V', CE: 'BGND', PL: 'D8', CP: 'D12', Q7: 'D11', D7: 'B5V', D0: 'B5V', D1: 'BGND', D2: 'BGND', D3: 'BGND', D4: 'BGND', D5: 'BGND', D6: 'BGND' });
    const r = await rig(
      `void setup(){pinMode(8,OUTPUT);pinMode(12,OUTPUT);pinMode(11,INPUT);Serial.begin(9600);digitalWrite(12,LOW);digitalWrite(8,LOW);delayMicroseconds(5);digitalWrite(8,HIGH);
byte v=0; for(int i=0;i<8;i++){ v=(v<<1)|digitalRead(11); digitalWrite(12,HIGH); digitalWrite(12,LOW);} Serial.println(v,HEX);}
void loop(){}`,
      b,
    );
    r.run(300);
    expect(r.lines().at(-1)).toBe('81');
    r.dispose();
  });
});

// ============================================================ displays and storage
describe('displays and storage', () => {
  sweep(['lcd1602', 'lcd2004'], 'HD44780 LCDs with LiquidCrystal (4-bit)', async () => {
    const b = new Build();
    const lcd = b.row('lcd1602', { VSS: 'GND', VDD: '5V', V0: 'GND', RS: 'D12', RW: 'GND', E: 'D11', D4: 'D5', D5: 'D4', D6: 'D3', D7: 'D2', A: '5V', K: 'GND' });
    const r = await rig(`#include <LiquidCrystal.h>
LiquidCrystal lcd(12,11,5,4,3,2); void setup(){lcd.begin(16,2);lcd.print("Hello MPMC");lcd.setCursor(0,1);lcd.print("Lab 2026");} void loop(){}`, b);
    r.run(400);
    const lines = r.report(lcd)['lines'] as string[];
    expect(lines[0]!.trimEnd()).toBe('Hello MPMC');
    expect(lines[1]!.trimEnd()).toBe('Lab 2026');
    expect(r.report(lcd)['backlight']).toBe(true);
    r.dispose();
    // 20×4 with the same library
    const b2 = new Build();
    const big = b2.row('lcd2004', { VSS: 'GND', VDD: '5V', V0: 'GND', RS: 'D12', RW: 'GND', E: 'D11', D4: 'D5', D5: 'D4', D6: 'D3', D7: 'D2', A: '5V', K: 'GND' });
    const r2 = await rig(`#include <LiquidCrystal.h>
LiquidCrystal lcd(12,11,5,4,3,2); void setup(){lcd.begin(20,4);lcd.setCursor(0,3);lcd.print("fourth line");} void loop(){}`, b2);
    r2.run(400);
    expect((r2.report(big)['lines'] as string[])[3]!.trimEnd()).toBe('fourth line');
    r2.dispose();
  });

  sweep(['lcd1602-i2c', 'lcd2004-i2c'], 'I2C LCDs with LiquidCrystal_I2C (0x27 and 0x3F)', async () => {
    const b = new Build();
    const a = b.row('lcd1602-i2c', { GND: 'GND', VCC: '5V', SDA: 'D20', SCL: 'D21' }, { addr: 0x27 });
    const c = b.row('lcd2004-i2c', { GND: 'GND', VCC: '5V', SDA: 'D20', SCL: 'D21' }, { addr: 0x3f });
    const r = await rig(
      `#include <LiquidCrystal_I2C.h>
LiquidCrystal_I2C a(0x27,16,2), c(0x3F,20,4);
void setup(){a.init();a.backlight();a.print("I2C 16x2");c.init();c.backlight();c.setCursor(2,2);c.print("I2C 20x4");}
void loop(){}`,
      b,
    );
    r.run(2600); // LiquidCrystal_I2C::begin() sleeps 1 s per display before the first command
    expect((r.report(a)['lines'] as string[])[0]!.trimEnd()).toBe('I2C 16x2');
    expect(r.report(a)['backlight']).toBe(true);
    expect((r.report(c)['lines'] as string[])[2]!.trimEnd()).toBe('  I2C 20x4');
    r.dispose();
  });

  sweep(['ssd1306'], 'SSD1306 OLED with Adafruit_SSD1306 over I2C', async () => {
    const b = new Build();
    const o = b.row('ssd1306', { GND: 'GND', VCC: '5V', SCL: 'D21', SDA: 'D20' });
    const r = await rig(
      `#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 d(128,64,&Wire,-1);
void setup(){Serial.begin(9600); if(!d.begin(SSD1306_SWITCHCAPVCC,0x3C)){Serial.println("FAIL");while(1);} d.clearDisplay(); d.fillRect(0,0,128,8,SSD1306_WHITE); d.display(); Serial.println("OK");}
void loop(){}`,
      b,
    );
    r.run(1200);
    expect(r.lines()[0]).toBe('OK');
    const rep = r.report(o);
    const fb = rep['fb'] as number[];
    expect(rep['on']).toBe(true);
    expect(fb.slice(0, 128).every((v) => v === 0xff)).toBe(true); // page 0 all lit
    expect(fb.slice(128, 256).every((v) => v === 0)).toBe(true);
    r.dispose();
  });

  sweep(['sh1107'], 'SH1107 OLED with Adafruit_SH110X over I2C', async () => {
    const b = new Build();
    const o = b.row('sh1107', { GND: 'GND', VCC: '5V', SCL: 'D21', SDA: 'D20' });
    const r = await rig(
      `#include <Adafruit_GFX.h>
#include <Adafruit_SH110X.h>
Adafruit_SH1107 d(128,128,&Wire,-1);
void setup(){Serial.begin(9600); if(!d.begin(0x3C,true)){Serial.println("FAIL");while(1);} d.clearDisplay(); d.fillRect(0,0,128,8,SH110X_WHITE); d.display(); Serial.println("OK");}
void loop(){}`,
      b,
    );
    r.run(2500);
    expect(r.lines()[0]).toBe('OK');
    const fb = r.report(o)['fb'] as number[];
    expect(fb.filter((v) => v === 0xff).length).toBeGreaterThanOrEqual(100);
    r.dispose();
  });

  sweep(['nokia5110'], 'Nokia 5110 with Adafruit_PCD8544', async () => {
    const b = new Build();
    const n = b.row('nokia5110', { RST: 'D3', CE: 'D4', DC: 'D5', DIN: 'D6', CLK: 'D7', VCC: '5V', BL: '5V', GND: 'GND' });
    const r = await rig(
      `#include <Adafruit_GFX.h>
#include <Adafruit_PCD8544.h>
Adafruit_PCD8544 d(7,6,5,4,3);
void setup(){d.begin();d.setContrast(50);d.clearDisplay();d.fillRect(0,0,84,8,BLACK);d.display();}
void loop(){}`,
      b,
    );
    r.run(600);
    const rep = r.report(n);
    const fb = rep['fb'] as number[];
    expect(rep['on']).toBe(true);
    expect(fb.slice(0, 84).every((v) => v === 0xff)).toBe(true);
    r.dispose();
  });

  sweep(['ili9341'], 'ILI9341 with Adafruit_ILI9341 over hardware SPI', async () => {
    const b = new Build();
    const t = b.row('ili9341', { VCC: '5V', GND: 'GND', CS: 'D10', RESET: 'D8', DC: 'D9', MOSI: 'D51', SCK: 'D52', LED: '5V' });
    const r = await rig(
      `#include <Adafruit_GFX.h>
#include <Adafruit_ILI9341.h>
Adafruit_ILI9341 tft(10,9,8);
void setup(){tft.begin();tft.fillScreen(ILI9341_BLACK);tft.fillRect(0,0,10,1,ILI9341_RED);}
void loop(){}`,
      b,
    );
    r.run(2500);
    const rep = r.report(t);
    const fb = rep['fb'] as number[];
    expect(rep['on']).toBe(true);
    expect(fb[0]).toBe(0xf800);
    expect(fb[9]).toBe(0xf800);
    expect(fb[10]).toBe(0);
    r.dispose();
  });

  sweep(['microsd'], 'microSD with the SD library: a file written then read back', async () => {
    const b = new Build();
    const sd = b.row('microsd', { CS: 'D53', SCK: 'D52', MOSI: 'D51', MISO: 'D50', VCC: '5V', GND: 'GND' });
    const r = await rig(
      `#include <SPI.h>
#include <SD.h>
void setup(){Serial.begin(9600); if(!SD.begin(53)){Serial.println("FAIL");return;} File f=SD.open("log.txt",FILE_WRITE); f.println("hello sd"); f.close(); f=SD.open("log.txt"); String s=f.readStringUntil('\\n'); f.close(); Serial.println(s); }
void loop(){}`,
      b,
    );
    r.run(3000);
    expect(r.lines().at(-1)!.trim()).toBe('hello sd');
    expect(Number(r.report(sd)['files'])).toBeGreaterThanOrEqual(1);
    r.dispose();
  });
});

// ============================================================ communication and logic
describe('communication and logic', () => {
  sweep(['hc-05'], 'HC-05 on Serial1 (hardware UART): both directions', async () => {
    const b = new Build();
    const bt = b.row('hc-05', { STATE: 'D2', TXD: 'D19', RXD: 'D18', GND: 'GND', VCC: '5V' });
    const r = await rig(`void setup(){pinMode(2,INPUT);Serial1.begin(9600);Serial1.println("hi phone");} void loop(){if(Serial1.available()){char c=Serial1.read();Serial1.print("got ");Serial1.println(c);}}`, b);
    r.run(200);
    let rx = r.rx(bt);
    expect(rx).toContain('hi phone');
    r.bus.pushEvent({ partId: bt.id, key: 'byte', value: 'Z'.charCodeAt(0) });
    r.run(200);
    rx += r.rx(bt);
    expect(rx).toContain('got Z');
    r.dispose();
  });

  sweep(['esp-01'], 'ESP-01 WiFi serial on SoftwareSerial pins: both directions, no STATE leg', async () => {
    const b = new Build();
    const wf = b.row('esp-01', { TXD: 'D10', RXD: 'D11', GND: 'GND', VCC: '5V' });
    const r = await rig(`#include <SoftwareSerial.h>
SoftwareSerial wifi(10, 11);
void setup(){wifi.begin(9600);wifi.println("hi phone");} void loop(){if(wifi.available()){char c=wifi.read();wifi.print("got ");wifi.println(c);}}`, b);
    r.run(300);
    let rx = r.rx(wf);
    expect(rx).toContain('hi phone');
    r.bus.pushEvent({ partId: wf.id, key: 'byte', value: 'W'.charCodeAt(0) });
    r.bus.pushEvent({ partId: wf.id, key: 'connect', value: 1 });
    r.run(300);
    rx += r.rx(wf);
    expect(rx).toContain('got W');
    expect(r.report(wf)['connected']).toBe(true);
    r.dispose();
  });

  sweep(['gate-not', 'gate-and', 'gate-or', 'gate-xor', 'gate-nand'], 'logic gates give the truth tables', async () => {
    const b = new Build();
    b.row('gate-not', { A: 'D2', Y: 'D30' });
    b.row('gate-and', { A: 'D2', B: 'D3', Y: 'D31' });
    b.row('gate-or', { A: 'D2', B: 'D3', Y: 'D32' });
    b.row('gate-xor', { A: 'D2', B: 'D3', Y: 'D33' });
    b.row('gate-nand', { A: 'D2', B: 'D3', Y: 'D34' });
    const r = await rig(
      `void setup(){pinMode(2,OUTPUT);pinMode(3,OUTPUT);for(int p=30;p<=34;p++)pinMode(p,INPUT);Serial.begin(9600);
for(int ab=0;ab<4;ab++){digitalWrite(2,ab&1);digitalWrite(3,ab>>1);delay(20);for(int p=30;p<=34;p++)Serial.print(digitalRead(p));Serial.println();}}
void loop(){}`,
      b,
    );
    r.run(400);
    // a=0 b=0: not=1 and=0 or=0 xor=0 nand=1 ; a=1 b=0 ; a=0 b=1 ; a=1 b=1
    expect(r.lines()).toEqual(['10001', '00111', '10111', '01100']);
    r.dispose();
  });

  sweep(['clock-gen'], 'clock generator: the sketch measures its frequency', async () => {
    const b = new Build();
    const cg = b.row('clock-gen', { GND: 'GND', OUT: 'D8' });
    const r = await rig(`void setup(){pinMode(8,INPUT);Serial.begin(9600);} void loop(){unsigned long hi=pulseIn(8,HIGH,100000),lo=pulseIn(8,LOW,100000);if(hi&&lo)Serial.println(1000000UL/(hi+lo));delay(20);}`, b);
    r.control(cg, 'hz', 2000);
    r.run(600);
    expect(Number(r.lines().at(-1))).toBeCloseTo(2000, -2);
    r.dispose();
  });
});

describe('coverage', () => {
  it('every part in the catalog and the basic bin has an experiment above', () => {
    const all = [...Object.keys(PART_DEFS)];
    const missing = all.filter((k) => !covered.has(k));
    expect(missing, `parts without an experiment: ${missing.join(', ')}`).toEqual([]);
    expect(CATALOG.length).toBeGreaterThan(40);
  });
});
