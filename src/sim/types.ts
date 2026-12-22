/**
 * Contract between the simulation bus (src/sim/bus.ts) and the module
 * behaviours (src/sim/modules/*). A behaviour never touches the emulator
 * directly: it reads leg levels, drives legs, schedules callbacks in CPU
 * cycles and reports what the student should see.
 */
import type { Part } from '../circuit/parts';

/** what a module does with one of its legs */
export type Drive = 'high' | 'low' | 'z';

export interface ModuleContext {
  readonly part: Part;
  /** CPU clock in cycles per microsecond (16) */
  readonly cyclesPerUs: number;
  /** current CPU cycle count */
  now(): number;
  /** Arduino pin wired (directly) to a leg, or null */
  mcuPin(leg: string): number | null;
  /** are VCC/GND legs on the right nets */
  powered(): boolean;
  /** resolved logic level of the net a leg sits on (false when floating / unknown) */
  level(leg: string): boolean;
  /** true when the leg's net has nobody driving it and no pull resistor */
  floating(leg: string): boolean;
  /** drive a leg (push-pull high/low or release) */
  drive(leg: string, d: Drive): void;
  /** an analog voltage on an output leg (reaches the ADC when wired to an analog pin) */
  analogOut(leg: string, volts: number): void;
  /** run `cb` after `cycles` CPU cycles; returns a cancel function */
  after(cycles: number, cb: () => void): () => void;
  /** a control value from the inspector panel (slider / toggle) */
  control(key: string): number;
  /** a part option (strip length, I2C address …) */
  option<T extends string | number>(key: string, fallback: T): T;
  /** "<partId>:<key>" currently pressed in the UI */
  pressed(key: string): boolean;
  /** replace what the UI shows for this part (merged into the module report) */
  report(data: Record<string, unknown>): void;
  /** send a byte out of the module's UART (see ModuleBehaviour.uart) */
  uartSend(byte: number): void;
  /** queue values for the UI (e.g. bytes for the phone terminal); delivered with the next posted report and never lost between ticks */
  sendToUi(key: string, values: number[]): void;
  /** an event the UI sent to this part (remote button, card tap …); null when none pending */
  takeEvent(): { key: string; value: number } | null;
}

export interface I2cSlave {
  sdaLeg: string;
  sclLeg: string;
  address(): number;
  /** START addressed to this slave; `write` = master will write */
  start(write: boolean): boolean;
  /** master wrote a byte; return ACK */
  write(byte: number): boolean;
  /** master reads a byte */
  read(): number;
  stop(): void;
}

export interface SpiSlave {
  csLeg: string;
  sckLeg: string;
  mosiLeg: string;
  misoLeg: string;
  /** a byte arrived on MOSI while selected; return the MISO byte */
  transfer(mosi: number): number;
  select?(): void;
  deselect?(): void;
}

export interface UartDevice {
  /** leg the MCU's TX reaches (module RX) and the leg the module transmits on */
  rxLeg: string;
  txLeg: string;
  baud: number;
  /** a byte from the MCU */
  onByte(byte: number): void;
}

export interface ModuleBehaviour {
  /** the level of a leg's net changed */
  onLevel?(leg: string, high: boolean, cycles: number): void;
  /** every bench interval (~15 ms) and whenever bench inputs change */
  tick?(): void;
  i2c?: I2cSlave;
  spi?: SpiSlave;
  uart?: UartDevice;
  dispose?(): void;
}

export type ModuleFactory = (ctx: ModuleContext) => ModuleBehaviour;
