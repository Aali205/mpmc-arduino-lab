/** Messages between the UI thread and the emulator Web Worker. */
import type { BenchState, Circuit } from '../circuit/parts';
import type { Warning } from '../circuit/solver';
import type { PinSummary } from '../emulator/pinMonitor';

export type ToWorker =
  | { type: 'load'; hex: string }
  | { type: 'start' }
  | { type: 'stop' }
  | { type: 'reset' }
  /** the student's circuit changed (parts / wires) */
  | { type: 'setCircuit'; circuit: Circuit }
  /** live bench inputs changed (button held, pot turned, room light) */
  | { type: 'setBench'; bench: BenchState }
  /** a one-shot UI event for a module (remote button, phone terminal byte) */
  | { type: 'event'; partId: string; key: string; value: number };

export interface BenchReport {
  /** LED id → brightness 0..1 */
  leds: Record<string, number>;
  /** buzzer id → tone frequency in Hz (0 = silent) */
  buzzers: Record<string, number>;
  /** what each Arduino input pin on the circuit sees */
  inputs: { pin: number; volts: number; floating: boolean }[];
  warnings: Warning[];
  /** LED ids that exceeded the safe current in this evaluation */
  burnedNow: string[];
  /** module parts whose power legs are not on 5V/GND */
  unpowered: string[];
}

export type FromWorker =
  | { type: 'loaded' }
  | {
      type: 'pinstats';
      /** simulated time in microseconds */
      tUs: number;
      pins: PinSummary[];
    }
  | { type: 'bench'; report: BenchReport }
  /** what each module part shows (LCD text, servo angle …) */
  | { type: 'modules'; reports: Record<string, Record<string, unknown>> }
  | { type: 'serial'; text: string }
  | {
      type: 'stats';
      /** simulated seconds since reset */
      simTime: number;
      /** wall-clock seconds since start */
      wallTime: number;
      /** simTime / wallTime over the last window (1.0 = real time) */
      speed: number;
      running: boolean;
    }
  | { type: 'error'; message: string };
