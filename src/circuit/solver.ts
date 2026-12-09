/**
 * Simple resistive DC solver (nodal analysis with Norton sources and a
 * piecewise-linear LED). Good enough for an educational bench: it answers
 *   - how much current flows through each LED (brightness / burn-out),
 *   - what voltage each Arduino input pin sees (and whether it floats),
 *   - whether a buzzer is driven,
 *   - gross faults (5V shorted to GND, an output pin shorted).
 * No SPICE, no capacitors, no timing.
 */
import { pinNodeId } from './geometry';
import { Netlist } from './netlist';
import { ldrOhms, POT_OHMS, type BenchState, type Circuit, type LedColor, type Part } from './parts';

export type PinMode = 'output' | 'input' | 'pullup';

export interface PinDrive {
  /** Arduino pin number 0..69 */
  pin: number;
  mode: PinMode;
  /** level for outputs (PWM pins are evaluated as HIGH, see evaluateBench) */
  high: boolean;
}

export type Warning =
  | { kind: 'short-5v-gnd' }
  | { kind: 'pin-overcurrent'; pin: number; milliamps: number }
  | { kind: 'led-overcurrent'; partId: string; milliamps: number };

export interface SolveResult {
  /** volts per net id (ground net = 0) */
  voltages: number[];
  /** anode→cathode current in amperes per LED id (0 when off / burned) */
  ledCurrent: Map<string, number>;
  /** voltage across each buzzer (+ minus −) */
  buzzerVolts: Map<string, number>;
  /** what each input / pull-up pin sees */
  inputs: Map<number, { volts: number; floating: boolean }>;
  warnings: Warning[];
}

const R_SOURCE = 0.5; // 5V regulator output resistance
const R_PIN = 25; // AVR output driver
const R_PULLUP = 35_000;
const R_SWITCH = 0.05;
const R_BUZZER = 1_000;
const R_LED = 10;
const G_LEAK = 1e-9;
const LED_BURN_AMPS = 0.04;
const PIN_OVERCURRENT_AMPS = 0.06;

const LED_VF: Record<LedColor, number> = { red: 1.9, yellow: 2.0, green: 2.2, blue: 3.0 };

export function ledForwardVoltage(color: LedColor | undefined): number {
  return LED_VF[color ?? 'red'];
}

/** Gaussian elimination with partial pivoting. A is n×n row-major, b length n. */
function solveLinear(A: Float64Array, b: Float64Array, n: number): Float64Array {
  const M = new Float64Array(A);
  const x = new Float64Array(b);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r * n + c]!) > Math.abs(M[piv * n + c]!)) piv = r;
    if (piv !== c) {
      for (let k = 0; k < n; k++) {
        const t = M[c * n + k]!;
        M[c * n + k] = M[piv * n + k]!;
        M[piv * n + k] = t;
      }
      const t = x[c]!;
      x[c] = x[piv]!;
      x[piv] = t;
    }
    const d = M[c * n + c]!;
    if (Math.abs(d) < 1e-15) continue;
    for (let r = c + 1; r < n; r++) {
      const f = M[r * n + c]! / d;
      if (f === 0) continue;
      for (let k = c; k < n; k++) M[r * n + k] = M[r * n + k]! - f * M[c * n + k]!;
      x[r] = x[r]! - f * x[c]!;
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    let s = x[r]!;
    for (let k = r + 1; k < n; k++) s -= M[r * n + k]! * x[k]!;
    const d = M[r * n + r]!;
    x[r] = Math.abs(d) < 1e-15 ? 0 : s / d;
  }
  return x;
}

interface Stamp {
  /** conductance between two nets (ground = -1) */
  g(a: number, b: number, G: number): void;
  /** current source injecting `I` amps into net a (from ground) */
  inject(a: number, I: number): void;
}

const addAt = (arr: Float64Array, i: number, v: number): void => {
  arr[i] = (arr[i] ?? 0) + v;
};

/** stamp helpers for a matrix/vector pair */
function stamper(A: Float64Array, b: Float64Array, n: number, idx: Int32Array, gnd: number): Stamp {
  const ix = (net: number): number => (net === gnd || net < 0 ? -1 : (idx[net] ?? -1));
  return {
    g(a, bb, G) {
      const ia = ix(a);
      const ib = ix(bb);
      if (ia >= 0) addAt(A, ia * n + ia, G);
      if (ib >= 0) addAt(A, ib * n + ib, G);
      if (ia >= 0 && ib >= 0) {
        addAt(A, ia * n + ib, -G);
        addAt(A, ib * n + ia, -G);
      }
    },
    inject(a, I) {
      const ia = ix(a);
      if (ia >= 0) addAt(b, ia, I);
    },
  };
}

export function solve(netlist: Netlist, circuit: Circuit, bench: BenchState, drives: PinDrive[]): SolveResult {
  const nets = netlist.nets.length;
  const gnd = netlist.netOfPin('GND');
  const n5 = netlist.netOfPin('5V');
  // unknown index per net (ground excluded)
  const idx = new Int32Array(nets).fill(-1);
  let n = 0;
  for (let i = 0; i < nets; i++) if (i !== gnd) idx[i] = n++;

  const A = new Float64Array(n * n);
  const b = new Float64Array(n);
  const st = stamper(A, b, n, idx, gnd);

  // --- fixed elements ---------------------------------------------------
  for (let i = 0; i < nets; i++) st.g(i, gnd, G_LEAK);
  if (n5 >= 0) {
    st.g(n5, gnd, 1 / R_SOURCE);
    st.inject(n5, 5 / R_SOURCE);
  }
  const pinNet = (pin: number): number => {
    const name = pin >= 54 ? `A${pin - 54}` : `D${pin}`;
    return netlist.netOf(pinNodeId(name));
  };
  const drivesOnBoard = drives.filter((d) => pinNet(d.pin) >= 0);
  for (const d of drivesOnBoard) {
    const net = pinNet(d.pin);
    if (d.mode === 'output') {
      st.g(net, gnd, 1 / R_PIN);
      if (d.high) st.inject(net, 5 / R_PIN);
    } else if (d.mode === 'pullup' && n5 >= 0) {
      st.g(net, n5, 1 / R_PULLUP);
    }
  }
  const pressed = new Set(bench.pressed);
  const legNet = (p: Part, leg: string): number => netlist.netOfLeg(p.id, leg);
  for (const p of circuit.parts) {
    switch (p.kind) {
      case 'resistor':
        st.g(legNet(p, '1'), legNet(p, '2'), 1 / (p.params.value ?? 220));
        break;
      case 'pot': {
        const k = Math.max(0, Math.min(1, bench.potPosition[p.id] ?? 0.5));
        st.g(legNet(p, 'end1'), legNet(p, 'wiper'), 1 / Math.max(1, POT_OHMS * k));
        st.g(legNet(p, 'wiper'), legNet(p, 'end2'), 1 / Math.max(1, POT_OHMS * (1 - k)));
        break;
      }
      case 'ldr':
        st.g(legNet(p, '1'), legNet(p, '2'), 1 / ldrOhms(bench.roomLight));
        break;
      case 'buzzer':
        st.g(legNet(p, '+'), legNet(p, '-'), 1 / R_BUZZER);
        break;
      case 'button':
        if (pressed.has(p.id)) st.g(legNet(p, '1a'), legNet(p, '2a'), 1 / R_SWITCH);
        break;
      case 'led':
        break; // handled iteratively below
    }
  }

  // --- LEDs: piecewise linear iteration -----------------------------------
  const leds = circuit.parts.filter((p) => p.kind === 'led' && !p.burned);
  const conducting = new Map<string, boolean>(leds.map((l) => [l.id, true]));
  let voltages: Float64Array = new Float64Array(n);
  const vOf = (net: number): number => (net === gnd || net < 0 ? 0 : (voltages[idx[net] ?? -1] ?? 0));

  for (let iter = 0; iter < 12; iter++) {
    const A2 = new Float64Array(A);
    const b2 = new Float64Array(b);
    const st2 = stamper(A2, b2, n, idx, gnd);
    for (const l of leds) {
      if (!conducting.get(l.id)) continue;
      const an = legNet(l, 'anode');
      const ca = legNet(l, 'cathode');
      const G = 1 / R_LED;
      st2.g(an, ca, G);
      st2.inject(an, G * ledForwardVoltage(l.params.color));
      st2.inject(ca, -G * ledForwardVoltage(l.params.color));
    }
    voltages = solveLinear(A2, b2, n);
    let changed = false;
    for (const l of leds) {
      const v = vOf(legNet(l, 'anode')) - vOf(legNet(l, 'cathode'));
      const on = conducting.get(l.id)!;
      if (on && v < ledForwardVoltage(l.params.color) - 1e-6) {
        conducting.set(l.id, false);
        changed = true;
      } else if (!on && v > ledForwardVoltage(l.params.color) + 1e-6) {
        conducting.set(l.id, true);
        changed = true;
      }
    }
    if (!changed) break;
  }

  // --- results -------------------------------------------------------------
  const result: SolveResult = {
    voltages: Array.from({ length: nets }, (_, i) => vOf(i)),
    ledCurrent: new Map(),
    buzzerVolts: new Map(),
    inputs: new Map(),
    warnings: [],
  };
  for (const p of circuit.parts) {
    if (p.kind === 'led') {
      let I = 0;
      if (!p.burned && conducting.get(p.id)) {
        const v = vOf(legNet(p, 'anode')) - vOf(legNet(p, 'cathode'));
        I = Math.max(0, (v - ledForwardVoltage(p.params.color)) / R_LED);
      }
      result.ledCurrent.set(p.id, I);
      if (I > LED_BURN_AMPS) result.warnings.push({ kind: 'led-overcurrent', partId: p.id, milliamps: I * 1000 });
    } else if (p.kind === 'buzzer') {
      result.buzzerVolts.set(p.id, vOf(legNet(p, '+')) - vOf(legNet(p, '-')));
    }
  }
  if (n5 >= 0 && (5 - vOf(n5)) / R_SOURCE > 1) result.warnings.push({ kind: 'short-5v-gnd' });
  for (const d of drivesOnBoard) {
    if (d.mode !== 'output') continue;
    const I = ((d.high ? 5 : 0) - vOf(pinNet(d.pin))) / R_PIN;
    if (Math.abs(I) > PIN_OVERCURRENT_AMPS) {
      result.warnings.push({ kind: 'pin-overcurrent', pin: d.pin, milliamps: Math.abs(I) * 1000 });
    }
  }
  const sourceNets = new Set<number>([gnd, n5]);
  for (const d of drivesOnBoard) if (d.mode === 'output') sourceNets.add(pinNet(d.pin));
  for (const d of drivesOnBoard) {
    if (d.mode === 'output') continue;
    const net = pinNet(d.pin);
    const floating = d.mode === 'input' && !reachesSource(netlist, circuit, bench, net, sourceNets);
    result.inputs.set(d.pin, { volts: vOf(net), floating });
  }
  return result;
}

/** Is there a resistive path (parts, pressed buttons) from `start` to any source net? */
function reachesSource(
  netlist: Netlist,
  circuit: Circuit,
  bench: BenchState,
  start: number,
  sources: Set<number>,
): boolean {
  if (start < 0) return false;
  const pressed = new Set(bench.pressed);
  const adj = new Map<number, number[]>();
  const link = (a: number, b: number): void => {
    if (a < 0 || b < 0) return;
    adj.set(a, [...(adj.get(a) ?? []), b]);
    adj.set(b, [...(adj.get(b) ?? []), a]);
  };
  for (const p of circuit.parts) {
    const l = (leg: string): number => netlist.netOfLeg(p.id, leg);
    switch (p.kind) {
      case 'resistor':
      case 'ldr':
        link(l('1'), l('2'));
        break;
      case 'pot':
        link(l('end1'), l('wiper'));
        link(l('wiper'), l('end2'));
        break;
      case 'buzzer':
        link(l('+'), l('-'));
        break;
      case 'led':
        if (!p.burned) link(l('anode'), l('cathode'));
        break;
      case 'button':
        if (pressed.has(p.id)) link(l('1a'), l('2a'));
        break;
    }
  }
  const seen = new Set<number>([start]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    if (sources.has(cur)) return true;
    for (const nx of adj.get(cur) ?? []) {
      if (!seen.has(nx)) {
        seen.add(nx);
        queue.push(nx);
      }
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Visual evaluation: LED brightness with PWM, buzzer tone, burn-out.
// ---------------------------------------------------------------------------
export interface PinActivity extends PinDrive {
  /** fraction of time HIGH over the recent window (outputs only) */
  duty: number;
  /** toggle frequency in Hz (outputs only) */
  frequencyHz: number;
}

export interface BenchEvaluation {
  /** 0..1 per LED id */
  ledBrightness: Map<string, number>;
  /** LED ids that just exceeded the safe current */
  burnedNow: string[];
  /** buzzer id → tone frequency (0 = silent) */
  buzzerHz: Map<string, number>;
  inputs: SolveResult['inputs'];
  warnings: Warning[];
}

const FULL_BRIGHT_AMPS = 0.010;

/**
 * Evaluate what the student sees/hears. PWM pins are solved as HIGH ("on"
 * state), then each LED's brightness is scaled by the duty cycle of the pin
 * that actually drives it (found by re-solving with that pin LOW).
 */
export function evaluateBench(
  netlist: Netlist,
  circuit: Circuit,
  bench: BenchState,
  pins: PinActivity[],
): BenchEvaluation {
  const onState: PinDrive[] = pins.map((p) => ({
    pin: p.pin,
    mode: p.mode,
    high: p.mode === 'output' ? p.duty > 0 : false,
  }));
  const base = solve(netlist, circuit, bench, onState);
  const ledBrightness = new Map<string, number>();
  const buzzerHz = new Map<string, number>();
  const burnedNow: string[] = [];

  const pwmPins = pins.filter((p) => p.mode === 'output' && p.duty > 0 && p.duty < 1);
  const togglingPins = pins.filter((p) => p.mode === 'output' && p.frequencyHz > 0);
  const lowSolves = new Map<number, SolveResult>();
  const solveWithLow = (pin: number): SolveResult => {
    let r = lowSolves.get(pin);
    if (!r) {
      r = solve(
        netlist,
        circuit,
        bench,
        onState.map((d) => (d.pin === pin ? { ...d, high: false } : d)),
      );
      lowSolves.set(pin, r);
    }
    return r;
  };

  for (const p of circuit.parts) {
    if (p.kind === 'led') {
      const I = base.ledCurrent.get(p.id) ?? 0;
      if (I > LED_BURN_AMPS) burnedNow.push(p.id);
      let brightness = Math.min(1, I / FULL_BRIGHT_AMPS);
      if (brightness > 0) {
        for (const pwm of pwmPins) {
          const Ilow = solveWithLow(pwm.pin).ledCurrent.get(p.id) ?? 0;
          if (Ilow < 0.2 * I) brightness *= pwm.duty;
        }
      }
      ledBrightness.set(p.id, p.burned ? 0 : brightness);
    } else if (p.kind === 'buzzer') {
      const v = base.buzzerVolts.get(p.id) ?? 0;
      let hz = 0;
      if (v > 2) {
        for (const t of togglingPins) {
          const vLow = solveWithLow(t.pin).buzzerVolts.get(p.id) ?? 0;
          if (vLow < 0.5 * v) hz = Math.max(hz, t.frequencyHz);
        }
      }
      buzzerHz.set(p.id, hz);
    }
  }
  return { ledBrightness, burnedNow, buzzerHz, inputs: base.inputs, warnings: base.warnings };
}
