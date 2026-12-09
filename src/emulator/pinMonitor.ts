/**
 * Records level changes on selected Arduino pins and derives what the
 * experiments care about: logic level, PWM duty cycle, toggle frequency and
 * the intervals between edges. Used by the headless tests and by the UI worker.
 */
import { PinState } from 'avr8js';
import type { Mega2560Board } from './board';

export interface Edge {
  /** simulated time in microseconds */
  tUs: number;
  high: boolean;
}

export interface PinSummary {
  pin: number;
  /** 'high' | 'low' | 'input' (not driven by the MCU) */
  level: 'high' | 'low' | 'input';
  /** fraction of the window the pin was HIGH (0..1) */
  duty: number;
  /** rising edges per second over the window */
  frequencyHz: number;
  /** microseconds between the last two edges, or null */
  lastIntervalUs: number | null;
}

const MAX_EDGES_PER_PIN = 200_000;

export class PinMonitor {
  private readonly edges = new Map<number, Edge[]>();
  private readonly levels = new Map<number, PinState>();
  private readonly unsubscribe: (() => void)[] = [];

  constructor(
    private readonly board: Mega2560Board,
    pins: readonly number[],
  ) {
    for (const pin of pins) {
      this.edges.set(pin, []);
      this.levels.set(pin, board.pinState(pin));
      this.unsubscribe.push(
        board.onPinChange(pin, (p, state, cycles) => {
          const prev = this.levels.get(p);
          this.levels.set(p, state);
          const wasHigh = prev === PinState.High;
          const isHigh = state === PinState.High;
          if (wasHigh === isHigh) return; // e.g. input → low: not an edge
          const list = this.edges.get(p)!;
          list.push({ tUs: cycles / (board.clockHz / 1e6), high: isHigh });
          if (list.length > MAX_EDGES_PER_PIN) list.splice(0, list.length - MAX_EDGES_PER_PIN / 2);
        }),
      );
    }
  }

  dispose(): void {
    for (const u of this.unsubscribe) u();
  }

  get nowUs(): number {
    return this.board.timeMicros;
  }

  pins(): number[] {
    return [...this.edges.keys()];
  }

  edgesOf(pin: number): readonly Edge[] {
    const e = this.edges.get(pin);
    if (!e) throw new Error(`pin ${pin} is not monitored`);
    return e;
  }

  level(pin: number): 'high' | 'low' | 'input' {
    const s = this.levels.get(pin);
    if (s === undefined) throw new Error(`pin ${pin} is not monitored`);
    return s === PinState.High ? 'high' : s === PinState.Low ? 'low' : 'input';
  }

  /** Level (as HIGH = true) at a given simulated time. */
  levelAt(pin: number, tUs: number): boolean {
    let high = false;
    for (const e of this.edgesOf(pin)) {
      if (e.tUs > tUs) break;
      high = e.high;
    }
    return high;
  }

  /** Fraction of [fromUs, toUs] during which the pin was HIGH. */
  duty(pin: number, fromUs: number, toUs: number): number {
    if (toUs <= fromUs) return 0;
    let highTime = 0;
    let t = fromUs;
    let level = this.levelAt(pin, fromUs);
    for (const e of this.edgesOf(pin)) {
      if (e.tUs <= fromUs) continue;
      if (e.tUs > toUs) break;
      if (level) highTime += e.tUs - t;
      t = e.tUs;
      level = e.high;
    }
    if (level) highTime += toUs - t;
    return highTime / (toUs - fromUs);
  }

  /** Number of edges (both directions) inside the window. */
  edgeCount(pin: number, fromUs: number, toUs: number): number {
    let n = 0;
    for (const e of this.edgesOf(pin)) if (e.tUs > fromUs && e.tUs <= toUs) n++;
    return n;
  }

  /**
   * Frequency inside the window. With two or more rising edges it is measured
   * from the edge timestamps (exact for a periodic signal, no window
   * quantisation); with one it falls back to edges per window.
   */
  frequencyHz(pin: number, fromUs: number, toUs: number): number {
    if (toUs <= fromUs) return 0;
    let rises = 0;
    let first = -1;
    let last = -1;
    for (const e of this.edgesOf(pin)) {
      if (!e.high || e.tUs <= fromUs || e.tUs > toUs) continue;
      if (first < 0) first = e.tUs;
      last = e.tUs;
      rises++;
    }
    if (rises >= 2 && last > first) return ((rises - 1) / (last - first)) * 1e6;
    return rises / ((toUs - fromUs) / 1e6);
  }

  /** Intervals (µs) between consecutive edges inside the window. */
  intervalsUs(pin: number, fromUs = 0, toUs = Number.POSITIVE_INFINITY): number[] {
    const out: number[] = [];
    let prev: Edge | null = null;
    for (const e of this.edgesOf(pin)) {
      if (e.tUs < fromUs || e.tUs > toUs) continue;
      if (prev) out.push(e.tUs - prev.tUs);
      prev = e;
    }
    return out;
  }

  /** Summary over the trailing window, as the UI shows it. */
  summary(pin: number, windowUs: number): PinSummary {
    const to = this.nowUs;
    const from = Math.max(0, to - windowUs);
    const edges = this.edgesOf(pin);
    const n = edges.length;
    return {
      pin,
      level: this.level(pin),
      duty: this.duty(pin, from, to),
      frequencyHz: this.frequencyHz(pin, from, to),
      lastIntervalUs: n >= 2 ? edges[n - 1]!.tUs - edges[n - 2]!.tUs : null,
    };
  }
}
