/// <reference lib="webworker" />
/**
 * Emulator worker: runs the chosen Arduino (Mega 2560, Uno or Nano) off the
 * UI thread, paces it to wall-clock time (1 simulated second ≈ 1 real second)
 * and couples it to the student's circuit two ways:
 *   - the resistive solver (LEDs, resistors, buttons, pots …) every few ms;
 *   - the module bus (sensors, displays, drivers) cycle by cycle.
 */
import '../circuit/catalog';
import { analogChannelOf, pinNameOf, type BoardKind } from '../circuit/boards';
import { Netlist } from '../circuit/netlist';
import { DEFAULT_BENCH, PART_DEFS, legEndpoints, type BenchState, type Circuit } from '../circuit/parts';
import { nodeIdOf } from '../circuit/geometry';
import { MODULES } from '../sim/registry';
import { PASSIVE_KINDS } from '../sim/modules/passive';
import { evaluateBench, type PinActivity } from '../circuit/solver';
import { createBoard } from '../emulator/board';
import { PinMonitor } from '../emulator/pinMonitor';
import type { SimBoard } from '../emulator/simBoard';
import type { BenchReport, FromWorker, ToWorker } from '../shared/simProtocol';
import { Bus } from '../sim/bus';
import { PinState } from 'avr8js';

const CLOCK_HZ = 16_000_000;
/** How much CPU work (ms) one scheduler tick may do before yielding to message handling. */
const TICK_BUDGET_MS = 12;
/** Instructions are executed in slices of this many cycles (1.25 ms of simulated time). */
const SLICE_CYCLES = 20_000;
/** If the emulator falls further behind than this, we drop time instead of racing to catch up. */
const MAX_LAG_CYCLES = 0.25 * CLOCK_HZ;
const STATS_INTERVAL_MS = 250;
const PIN_STATS_INTERVAL_MS = 100;
/** window over which duty cycle / frequency are reported to the UI */
const PIN_WINDOW_US = 40_000;
/** how often the circuit is re-solved and the inputs re-applied (wall ms) */
const BENCH_INTERVAL_MS = 15;
/** how often the bench report is posted (wall ms) */
const BENCH_REPORT_INTERVAL_MS = 50;
/** pins the UI always shows */
const ALWAYS_WATCH = [8, 9, 10, 11, 12, 13];
const DIGITAL_THRESHOLD_V = 2.5;

let board: SimBoard | null = null;
let monitor: PinMonitor | null = null;
let bus: Bus | null = null;
let running = false;

let circuit: Circuit = { parts: [], wires: [] };
let bench: BenchState = { ...DEFAULT_BENCH };
let netlist = new Netlist(circuit);
let circuitPins: number[] = [];
/** pins on nets that belong to module legs (digital lines the bus will own once a program runs) */
let modulePins = new Set<number>();
/** pseudo-random level of floating inputs (changes every so often, like a real floating pin) */
const floatLevel = new Map<number, boolean>();

let serialBuf = '';

let wallStart = 0; // performance.now() when the current pacing window started
let cyclesStart = 0; // cpu.cycles at wallStart
let lastStatsAt = 0;
let lastStatsCycles = 0;
let lastPinStatsAt = 0;
let lastBenchAt = 0;
let lastBenchReportAt = 0;
let runWallStart = 0;

const post = (m: FromWorker): void => {
  (self as unknown as Worker).postMessage(m);
};

const boardKind = (): BoardKind => circuit.board ?? 'mega';

function flushSerial(): void {
  if (serialBuf.length) {
    post({ type: 'serial', text: serialBuf });
    serialBuf = '';
  }
}

function watchPins(): number[] {
  return [...new Set([...ALWAYS_WATCH, ...circuitPins])].sort((a, b) => a - b);
}

function sendPinStats(): void {
  if (!board || !monitor) return;
  post({
    type: 'pinstats',
    tUs: board.timeMicros,
    pins: monitor.pins().map((p) => monitor!.summary(p, PIN_WINDOW_US)),
  });
}

function sendStats(now: number): void {
  if (!board) return;
  const dtWall = (now - lastStatsAt) / 1000;
  const dtSim = (board.cpu.cycles - lastStatsCycles) / CLOCK_HZ;
  post({
    type: 'stats',
    simTime: board.cpu.cycles / CLOCK_HZ,
    wallTime: running ? (now - runWallStart) / 1000 : 0,
    speed: dtWall > 0 ? dtSim / dtWall : 0,
    running,
  });
  lastStatsAt = now;
  lastStatsCycles = board.cpu.cycles;
}

// ---------------------------------------------------------------- circuit coupling
function rebuildBus(): void {
  bus?.dispose();
  bus = board ? new Bus(board, netlist, circuit, bench) : null;
}

function setCircuit(c: Circuit): void {
  const boardChanged = (c.board ?? 'mega') !== boardKind();
  circuit = c;
  netlist = new Netlist(circuit);
  circuitPins = [...new Set(netlist.nets.flatMap((n) => netlist.arduinoPinsOn(n.id)))];
  modulePins = new Set();
  for (const p of circuit.parts) {
    if (!MODULES[p.kind] || PASSIVE_KINDS.has(p.kind)) continue;
    const passive = PART_DEFS[p.kind]?.module?.passiveLegs ?? [];
    for (const l of legEndpoints(p)) {
      if (!l.endpoint || passive.includes(l.name)) continue;
      for (const pin of netlist.arduinoPinsOn(netlist.netOf(nodeIdOf(l.endpoint, netlist.board)))) modulePins.add(pin);
    }
  }
  if (boardChanged && board) {
    // a different chip: the program must be uploaded again
    running = false;
    monitor?.dispose();
    bus?.dispose();
    board = null;
    monitor = null;
    bus = null;
  }
  if (board) {
    monitor?.dispose();
    monitor = new PinMonitor(board, watchPins());
    rebuildBus();
  }
  evaluate(true);
}

/** What the MCU does with each pin on the circuit right now. */
function pinActivities(): PinActivity[] {
  if (!board || !monitor) {
    // no program: every pin is a high-impedance input
    return circuitPins.map((pin) => ({ pin, mode: 'input', high: false, duty: 0, frequencyHz: 0 }));
  }
  return circuitPins.map((pin) => {
    let st: PinState;
    try {
      st = board!.pinState(pin);
    } catch {
      return { pin, mode: 'input', high: false, duty: 0, frequencyHz: 0 };
    }
    if (st === PinState.Input) return { pin, mode: 'input', high: false, duty: 0, frequencyHz: 0 };
    if (st === PinState.InputPullUp) return { pin, mode: 'pullup', high: false, duty: 0, frequencyHz: 0 };
    const s = monitor!.summary(pin, PIN_WINDOW_US);
    // a pin that has not toggled in the window has duty 0/1 from its level
    const duty = s.frequencyHz > 0 ? s.duty : st === PinState.High ? 1 : 0;
    return { pin, mode: 'output', high: st === PinState.High, duty, frequencyHz: s.frequencyHz };
  });
}

/** bench state as the solver sees it: UI controls plus module-driven switch states (relay coils) */
function solverBench(): BenchState {
  if (!bus) return bench;
  const reports = bus.peekReports();
  const module = { ...bench.module };
  for (const p of circuit.parts) {
    if (p.kind === 'relay-module') module[p.id] = { ...(module[p.id] ?? {}), on: reports[p.id]?.['on'] ? 1 : 0 };
  }
  return { ...bench, module };
}

/** Solve the circuit, apply the inputs to the emulator, optionally report to the UI. */
function evaluate(report: boolean): void {
  bus?.tick();
  const ev = evaluateBench(netlist, circuit, solverBench(), pinActivities());
  const kind = boardKind();
  if (board) {
    for (const [pin, inp] of ev.inputs) {
      if (bus?.ownedPins.has(pin)) continue; // the bus drives these cycle by cycle
      let high: boolean;
      let volts = inp.volts;
      if (inp.floating) {
        // A floating pin picks up noise: wander between levels every ~0.1–0.4 s.
        let lvl = floatLevel.get(pin) ?? Math.random() < 0.5;
        if (Math.random() < BENCH_INTERVAL_MS / 250) lvl = !lvl;
        floatLevel.set(pin, lvl);
        high = lvl;
        volts = lvl ? 3.5 + Math.random() : 0.5 + Math.random();
      } else {
        high = volts > DIGITAL_THRESHOLD_V;
      }
      try {
        board.setPinInput(pin, high);
        const ch = analogChannelOf(pin, kind);
        if (ch !== null) board.setAnalogVoltage(ch, Math.max(0, Math.min(5, volts)));
      } catch {
        /* pin not on this board */
      }
    }
  }
  if (report) {
    const inputs = [...ev.inputs].map(([pin, v]) => {
      const owned = bus?.inputOf(pin);
      if (owned) return { pin, volts: owned.volts, floating: owned.floating };
      // a module line without a running program: not floating, just idle
      return { pin, volts: v.volts, floating: modulePins.has(pin) ? false : v.floating };
    });
    const r: BenchReport = {
      leds: Object.fromEntries(ev.ledBrightness),
      buzzers: Object.fromEntries(ev.buzzerHz),
      inputs,
      warnings: ev.warnings,
      burnedNow: ev.burnedNow,
      unpowered: bus?.unpowered() ?? [],
    };
    post({ type: 'bench', report: r });
    if (bus) post({ type: 'modules', reports: bus.takeReports() });
  }
}

// ---------------------------------------------------------------- run control
function load(hex: string): void {
  running = false;
  monitor?.dispose();
  bus?.dispose();
  board = createBoard(boardKind());
  board.loadHex(hex);
  monitor = new PinMonitor(board, watchPins());
  board.usart0.onByteTransmit = (b) => {
    serialBuf += String.fromCharCode(b);
  };
  rebuildBus();
  evaluate(true);
  sendPinStats();
  post({ type: 'loaded' });
}

function start(): void {
  if (!board || running) return;
  running = true;
  const now = performance.now();
  wallStart = now;
  runWallStart = now;
  cyclesStart = board.cpu.cycles;
  lastStatsAt = now;
  lastPinStatsAt = now;
  lastBenchAt = now;
  lastBenchReportAt = now;
  lastStatsCycles = board.cpu.cycles;
  setTimeout(loop, 0);
}

function stop(): void {
  running = false;
  flushSerial();
  sendPinStats();
  sendStats(performance.now());
  evaluate(true);
}

function loop(): void {
  if (!running || !board) return;
  try {
    const now = performance.now();
    const targetCycles = cyclesStart + ((now - wallStart) / 1000) * CLOCK_HZ;
    const budgetEnd = now + TICK_BUDGET_MS;
    while (board.cpu.cycles < targetCycles && performance.now() < budgetEnd) {
      board.run(SLICE_CYCLES);
    }
    if (targetCycles - board.cpu.cycles > MAX_LAG_CYCLES) {
      // Too slow to keep up: restart the pacing window from here so the
      // simulation stays smooth (speed stat will show < 1.0).
      wallStart = performance.now();
      cyclesStart = board.cpu.cycles;
    }
    flushSerial();
    if (now - lastBenchAt >= BENCH_INTERVAL_MS) {
      const report = now - lastBenchReportAt >= BENCH_REPORT_INTERVAL_MS;
      evaluate(report);
      lastBenchAt = now;
      if (report) lastBenchReportAt = now;
    }
    if (now - lastPinStatsAt >= PIN_STATS_INTERVAL_MS) {
      sendPinStats();
      lastPinStatsAt = now;
    }
    if (now - lastStatsAt >= STATS_INTERVAL_MS) sendStats(now);
  } catch (err) {
    running = false;
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    return;
  }
  setTimeout(loop, 0);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'load':
        load(msg.hex);
        break;
      case 'start':
        start();
        break;
      case 'stop':
        stop();
        break;
      case 'reset':
        if (board) {
          running = false;
          board.cpu.reset();
          flushSerial();
          sendStats(performance.now());
        }
        break;
      case 'setCircuit':
        setCircuit(msg.circuit);
        break;
      case 'setBench':
        bench = msg.bench;
        bus?.setBench(bench);
        evaluate(true);
        break;
      case 'event':
        bus?.pushEvent({ partId: msg.partId, key: msg.key, value: msg.value });
        evaluate(false);
        break;
    }
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};

export { pinNameOf };
