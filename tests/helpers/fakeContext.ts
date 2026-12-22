/**
 * A ModuleContext for unit-testing behaviours without the emulator: legs
 * have levels you set, drives are recorded, `after` callbacks run when you
 * advance the fake clock, reports are kept.
 */
import type { Part } from '../../src/circuit/parts';
import type { Drive, ModuleContext } from '../../src/sim/types';

export interface FakeContext extends ModuleContext {
  /** set the level of a leg (as if the MCU drove it) */
  set(leg: string, high: boolean): void;
  /** advance the clock by `cycles`, firing due callbacks in order */
  advance(cycles: number): void;
  drives: Map<string, Drive>;
  analog: Map<string, number>;
  reports: Record<string, unknown>[];
  controls: Record<string, number>;
  pressedKeys: Set<string>;
  events: { key: string; value: number }[];
  uartOut: number[];
  /** the behaviour under test, so `set` can notify it */
  attach(onLevel: ((leg: string, high: boolean, cycles: number) => void) | undefined): void;
  /** every drive change in order: [cycles, leg, drive] */
  trace: [number, string, Drive][];
}

export function fakeContext(kind: string, opts: { controls?: Record<string, number>; params?: Record<string, string | number>; powered?: boolean; pins?: Record<string, number> } = {}): FakeContext {
  const part: Part = { id: `${kind}1`, kind, col: 10, row: 'c', rotation: 0, params: opts.params ?? {} };
  let cycles = 0;
  const levels = new Map<string, boolean>();
  const timers: { at: number; cb: () => void; id: number }[] = [];
  let nextTimer = 1;
  let onLevel: ((leg: string, high: boolean, cycles: number) => void) | undefined;
  const ctx: FakeContext = {
    part,
    cyclesPerUs: 16,
    now: () => cycles,
    mcuPin: (leg) => opts.pins?.[leg] ?? null,
    powered: () => opts.powered ?? true,
    level: (leg) => levels.get(leg) ?? ctx.drives.get(leg) === 'high',
    floating: (leg) => !levels.has(leg) && !ctx.drives.has(leg),
    drive: (leg, d) => {
      const prev = ctx.drives.get(leg) ?? 'z';
      if (prev === d) return;
      if (d === 'z') ctx.drives.delete(leg);
      else ctx.drives.set(leg, d);
      ctx.trace.push([cycles, leg, d]);
    },
    analogOut: (leg, volts) => {
      ctx.analog.set(leg, volts);
    },
    after: (delay, cb) => {
      const id = nextTimer++;
      timers.push({ at: cycles + Math.max(1, Math.round(delay)), cb, id });
      return () => {
        const i = timers.findIndex((t) => t.id === id);
        if (i >= 0) timers.splice(i, 1);
      };
    },
    control: (key) => ctx.controls[key] ?? 0,
    option: <T extends string | number>(key: string, fallback: T): T => (part.params[key] as T | undefined) ?? fallback,
    pressed: (key) => ctx.pressedKeys.has(key),
    report: (data) => {
      ctx.reports.push(data);
    },
    uartSend: (b) => {
      ctx.uartOut.push(b);
    },
    sendToUi: (key, values) => {
      ctx.reports.push({ [key]: values });
    },
    takeEvent: () => ctx.events.shift() ?? null,
    set(leg, high) {
      if (levels.get(leg) === high) return;
      levels.set(leg, high);
      onLevel?.(leg, high, cycles);
    },
    advance(n) {
      const end = cycles + n;
      for (;;) {
        timers.sort((a, b) => a.at - b.at || a.id - b.id);
        const t = timers[0];
        if (!t || t.at > end) break;
        timers.shift();
        cycles = t.at;
        t.cb();
      }
      cycles = end;
    },
    drives: new Map(),
    analog: new Map(),
    reports: [],
    controls: opts.controls ?? {},
    pressedKeys: new Set(),
    events: [],
    uartOut: [],
    attach(fn) {
      onLevel = fn;
    },
    trace: [],
  };
  return ctx;
}

/** the level of a leg as seen on the net: a module 'low' drive wins, then 'high', else the MCU level */
export function netLevel(ctx: FakeContext, leg: string): boolean {
  const d = ctx.drives.get(leg);
  if (d === 'low') return false;
  if (d === 'high') return true;
  return ctx.level(leg);
}
