import { describe, expect, it } from 'vitest';
import { serialLabel } from '../src/circuit/boards';
import { checkWiring } from '../src/circuit/checker';
import { Netlist } from '../src/circuit/netlist';
import { DEFAULT_BENCH, type BenchState, type Circuit, type Part, type Wire } from '../src/circuit/parts';
import { evaluateBench, solve, type PinActivity, type PinDrive } from '../src/circuit/solver';
import { EXPECTED, idealWiring } from '../src/experiments/wiring';

const bench = (over: Partial<BenchState> = {}): BenchState => ({ ...DEFAULT_BENCH, potPosition: {}, pressed: [], ...over });
const out = (pin: number, high: boolean): PinDrive => ({ pin, mode: 'output', high });
const inp = (pin: number): PinDrive => ({ pin, mode: 'input', high: false });
const act = (pin: number, duty: number, frequencyHz = 0): PinActivity => ({ pin, mode: 'output', high: duty > 0, duty, frequencyHz });
const find = (c: Circuit, kind: Part['kind'], i = 0): Part => c.parts.filter((p) => p.kind === kind)[i]!;

describe('netlist', () => {
  it('joins strips, rails and pins', () => {
    const c = idealWiring(1);
    const nl = new Netlist(c);
    expect(nl.is5V(nl.netOf('rail:T+'))).toBe(true);
    expect(nl.isGround(nl.netOf('rail:B-'))).toBe(true);
    const r = find(c, 'resistor');
    const led = find(c, 'led');
    expect(nl.netOfLeg(r.id, '1')).toBe(nl.netOfPin('D13'));
    expect(nl.netOfLeg(r.id, '2')).toBe(nl.netOfLeg(led.id, 'anode'));
    expect(nl.isGround(nl.netOfLeg(led.id, 'cathode'))).toBe(true);
    expect(nl.arduinoPinsOn(nl.netOfPin('D13'))).toEqual([13]);
  });
  it('top and bottom strips of a column are separate; button legs are shorted in pairs', () => {
    const c = idealWiring(2);
    const nl = new Netlist(c);
    const btn = find(c, 'button');
    expect(nl.netOfLeg(btn.id, '1a')).toBe(nl.netOfLeg(btn.id, '1b'));
    expect(nl.netOfLeg(btn.id, '2a')).toBe(nl.netOfLeg(btn.id, '2b'));
    expect(nl.netOfLeg(btn.id, '1a')).not.toBe(nl.netOfLeg(btn.id, '2a'));
    expect(nl.is5V(nl.netOfLeg(btn.id, '1a'))).toBe(true);
    expect(nl.netOfLeg(btn.id, '2a')).toBe(nl.netOfPin('D8'));
  });
  it('GND header aliases are one node', () => {
    const w: Wire = { id: 'w', from: { type: 'pin', name: 'GND1' }, to: { type: 'hole', col: 5, row: 'a' }, color: 'black' };
    const nl = new Netlist({ parts: [], wires: [w] });
    expect(nl.isGround(nl.netOf('bb:T5'))).toBe(true);
  });
});

describe('solver', () => {
  it('LED with 220Ω on a HIGH pin draws ~12 mA; LOW pin → 0', () => {
    const c = idealWiring(1);
    const nl = new Netlist(c);
    const led = find(c, 'led');
    const on = solve(nl, c, bench(), [out(13, true)]);
    const I = on.ledCurrent.get(led.id)!;
    expect(I).toBeGreaterThan(0.008);
    expect(I).toBeLessThan(0.016);
    expect(on.warnings).toEqual([]);
    const off = solve(nl, c, bench(), [out(13, false)]);
    expect(off.ledCurrent.get(led.id)).toBe(0);
  });
  it('LED without resistor burns', () => {
    const c = idealWiring(1);
    // replace the resistor by a wire
    const r = find(c, 'resistor');
    c.parts = c.parts.filter((p) => p !== r);
    c.wires.push({ id: 'short', from: { type: 'hole', col: r.col, row: 'c' }, to: { type: 'hole', col: r.col + 3, row: 'c' }, color: 'red' });
    const nl = new Netlist(c);
    const ev = evaluateBench(nl, c, bench(), [act(13, 1)]);
    expect(ev.burnedNow).toEqual([find(c, 'led').id]);
    expect(ev.warnings.some((w) => w.kind === 'led-overcurrent')).toBe(true);
  });
  it('button with pull-down: released → 0 V not floating, pressed → ~5 V', () => {
    const c = idealWiring(2);
    const nl = new Netlist(c);
    const btn = find(c, 'button');
    const rel = solve(nl, c, bench(), [inp(8), out(13, false)]);
    expect(rel.inputs.get(8)!.volts).toBeLessThan(0.1);
    expect(rel.inputs.get(8)!.floating).toBe(false);
    const pr = solve(nl, c, bench({ pressed: [btn.id] }), [inp(8), out(13, false)]);
    expect(pr.inputs.get(8)!.volts).toBeGreaterThan(4.9);
  });
  it('button without pull-down floats when released', () => {
    const c = idealWiring(2);
    const r = c.parts.find((p) => p.kind === 'resistor' && p.params.value === 10000)!;
    c.parts = c.parts.filter((p) => p !== r);
    const nl = new Netlist(c);
    const rel = solve(nl, c, bench(), [inp(8), out(13, false)]);
    expect(rel.inputs.get(8)!.floating).toBe(true);
    const pr = solve(nl, c, bench({ pressed: [find(c, 'button').id] }), [inp(8), out(13, false)]);
    expect(pr.inputs.get(8)!.floating).toBe(false);
    expect(pr.inputs.get(8)!.volts).toBeGreaterThan(4.9);
  });
  it('pot divider → A0 follows the wiper', () => {
    const c = idealWiring(5);
    const nl = new Netlist(c);
    const pot = find(c, 'pot');
    for (const [k, v] of [
      [0.5, 2.5],
      [0.25, 1.25],
      [1, 5],
    ] as const) {
      const r = solve(nl, c, bench({ potPosition: { [pot.id]: k } }), [inp(54), out(13, false)]);
      // end1 (5V) → wiper is k·R, so wiper = 5·(1−k) … or k depending on which end is 5V
      const vv = r.inputs.get(54)!.volts;
      expect(Math.min(Math.abs(vv - v), Math.abs(vv - (5 - v)))).toBeLessThan(0.05);
    }
  });
  it('LDR divider: bright → high A0, dark → low A0', () => {
    const c = idealWiring(10);
    const nl = new Netlist(c);
    const bright = solve(nl, c, bench({ roomLight: 1 }), [inp(54), out(13, false)]).inputs.get(54)!.volts;
    const dark = solve(nl, c, bench({ roomLight: 0 }), [inp(54), out(13, false)]).inputs.get(54)!.volts;
    expect(bright).toBeGreaterThan(4);
    expect(dark).toBeLessThan(0.5);
  });
  it('buzzer sounds at the pin toggle frequency, PWM dims the LED', () => {
    const c = idealWiring(7);
    const nl = new Netlist(c);
    const buz = find(c, 'buzzer');
    const ev = evaluateBench(nl, c, bench(), [act(9, 0.5, 1000), { pin: 8, mode: 'input', high: false, duty: 0, frequencyHz: 0 }]);
    expect(ev.buzzerHz.get(buz.id)).toBe(1000);
    const silent = evaluateBench(nl, c, bench(), [act(9, 0, 0)]);
    expect(silent.buzzerHz.get(buz.id)).toBe(0);

    const c3 = idealWiring(3);
    const nl3 = new Netlist(c3);
    const half = evaluateBench(nl3, c3, bench(), [act(13, 0.5, 976)]);
    expect(half.ledBrightness.get(find(c3, 'led').id)).toBeCloseTo(0.5, 1);
    const full = evaluateBench(nl3, c3, bench(), [act(13, 1)]);
    expect(full.ledBrightness.get(find(c3, 'led').id)).toBe(1);
  });
  it('5V shorted to GND is reported', () => {
    const c: Circuit = { parts: [], wires: [{ id: 'w', from: { type: 'rail', rail: 'T+', index: 0 }, to: { type: 'rail', rail: 'T-', index: 0 }, color: 'red' }] };
    const r = solve(new Netlist(c), c, bench(), []);
    expect(r.warnings.some((w) => w.kind === 'short-5v-gnd')).toBe(true);
  });
});

describe('wiring checker', () => {
  it('accepts the ideal wiring of all 10 experiments', () => {
    for (let id = 1; id <= 10; id++) {
      const rep = checkWiring(idealWiring(id), EXPECTED[id]!);
      expect(rep.issues.map((i) => i.msg.en), `experiment ${id}`).toEqual([]);
      expect(rep.ok).toBe(true);
    }
  });
  it('accepts the same circuit placed elsewhere / with parts swapped in the chain', () => {
    const c = idealWiring(1);
    // move everything 15 columns right
    for (const p of c.parts) p.col += 15;
    for (const w of c.wires) for (const e of [w.from, w.to]) if (e.type === 'hole') e.col += 15;
    expect(checkWiring(c, EXPECTED[1]!).ok).toBe(true);
    // LED first, then resistor to GND
    const c2: Circuit = {
      parts: [
        { id: 'l', kind: 'led', col: 5, row: 'c', rotation: 0, params: { color: 'green' } },
        { id: 'r', kind: 'resistor', col: 6, row: 'd', rotation: 0, params: { value: 330 } },
      ],
      wires: [
        { id: 'a', from: { type: 'pin', name: 'D13' }, to: { type: 'hole', col: 5, row: 'a' }, color: 'red' },
        { id: 'b', from: { type: 'hole', col: 9, row: 'a' }, to: { type: 'pin', name: 'GND' }, color: 'black' },
      ],
    };
    expect(checkWiring(c2, EXPECTED[1]!).ok).toBe(true);
  });
  it('reports a reversed LED', () => {
    const c = idealWiring(1);
    const led = find(c, 'led');
    led.rotation = 180;
    led.col += 1; // anode now at col+1-? keep legs on the same two strips, swapped
    const rep = checkWiring(c, EXPECTED[1]!);
    expect(rep.ok).toBe(false);
    expect(rep.issues.map((i) => i.code)).toEqual(['reversed']);
    expect(rep.issues[0]!.msg.ar).toContain('مقلوبة');
  });
  it('reports a missing resistor / LED straight to the pin', () => {
    const c = idealWiring(1);
    const r = find(c, 'resistor');
    c.parts = c.parts.filter((p) => p !== r);
    c.wires.push({ id: 'short', from: { type: 'hole', col: r.col, row: 'c' }, to: { type: 'hole', col: r.col + 3, row: 'c' }, color: 'red' });
    const rep = checkWiring(c, EXPECTED[1]!);
    expect(rep.issues.map((i) => i.code)).toEqual(['no-resistor']);
    expect(rep.issues[0]!.msg.en).toMatch(/No resistor in series with red LED/);
  });
  it('reports a resistor that is not in the chain', () => {
    const c = idealWiring(1);
    const r = find(c, 'resistor');
    r.row = 'g'; // moved to the bottom strips, chain now open
    c.wires.push({ id: 'short', from: { type: 'hole', col: r.col, row: 'c' }, to: { type: 'hole', col: r.col + 3, row: 'c' }, color: 'red' });
    const rep = checkWiring(c, EXPECTED[1]!);
    expect(rep.issues.map((i) => i.code)).toEqual(['no-resistor']);
    expect(rep.issues[0]!.msg.en).toContain('will burn');
  });
  it('reports wrong resistor values and colours', () => {
    const c = idealWiring(9);
    find(c, 'resistor', 0).params.value = 10000;
    find(c, 'led', 1).params.color = 'blue';
    const codes = checkWiring(c, EXPECTED[9]!).issues.map((i) => i.code).sort();
    expect(codes).toEqual(['wrong-color', 'wrong-value']);
  });
  it('reports a button placed on one strip (shorted) and a pot wired from an end leg', () => {
    const c = idealWiring(2);
    const btn = find(c, 'button');
    btn.row = 'b'; // both leg rows now on the top strips → shorted
    const rep = checkWiring(c, EXPECTED[2]!);
    expect(rep.issues.map((i) => i.code)).toContain('switch-shorted');

    const c5 = idealWiring(5);
    // swap the A0 and GND wires: wiper → GND, end2 → A0
    const a0 = c5.wires.find((w) => w.to.type === 'pin' && w.to.name === 'A0')!;
    const gnd = c5.wires.find((w) => w.to.type === 'rail' && w.to.rail === 'T-' && w.from.type === 'hole' && w.from.col === 16)!;
    [a0.from, gnd.from] = [gnd.from, a0.from];
    const rep5 = checkWiring(c5, EXPECTED[5]!);
    expect(rep5.issues.map((i) => i.code)).toEqual(['pot-wiper-on-end']);
  });
  it('reports a missing pull-down and an extra part', () => {
    const c = idealWiring(2);
    c.parts = c.parts.filter((p) => !(p.kind === 'resistor' && p.params.value === 10000));
    c.parts.push({ id: 'x', kind: 'buzzer', col: 25, row: 'c', rotation: 0, params: {} });
    const codes = checkWiring(c, EXPECTED[2]!).issues.map((i) => i.code).sort();
    expect(codes).toEqual(['extra', 'missing']);
  });
});

describe('hardware serial pins carry their silkscreen RX/TX label', () => {
  it('Mega: Serial on 0/1, Serial1..3 on 14..19, SDA/SCL stay plain', () => {
    expect(serialLabel('D0', 'mega')).toBe('RX0');
    expect(serialLabel('D1', 'mega')).toBe('TX0');
    expect(serialLabel('D18', 'mega')).toBe('TX1');
    expect(serialLabel('D19', 'mega')).toBe('RX1');
    expect(serialLabel('D17', 'mega')).toBe('RX2');
    expect(serialLabel('D14', 'mega')).toBe('TX3');
    expect(serialLabel('SDA', 'mega')).toBeNull();
    expect(serialLabel('D2', 'mega')).toBeNull();
  });
  it('Uno / Nano / Pro Mini: only pins 0 and 1', () => {
    for (const b of ['uno', 'nano', 'promini'] as const) {
      expect(serialLabel('D0', b)).toBe('RX');
      expect(serialLabel('D1', b)).toBe('TX');
      expect(serialLabel('D13', b)).toBeNull();
    }
  });
});
