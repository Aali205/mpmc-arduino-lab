/**
 * What the worker, the pin monitor and the module behaviours need from an
 * emulated Arduino, whichever chip is underneath.
 */
import type { AVRSPI, AVRTWI, AVRUSART, CPU, PinState } from 'avr8js';
import type { BoardKind } from '../circuit/boards';

export type PinListener = (pin: number, state: PinState, cycles: number) => void;

export interface SimPinInfo {
  pin: number;
  port: string;
  bit: number;
  analogChannel: number | null;
}

export interface SimBoard {
  readonly kind: BoardKind;
  readonly cpu: CPU;
  readonly clockHz: number;
  /** Arduino "Serial" */
  readonly usart0: AVRUSART;
  /** Arduino "Serial1" where the board has one (Mega) */
  readonly usart1?: AVRUSART;
  readonly twi: AVRTWI;
  readonly spi: AVRSPI;
  loadHex(hex: string): void;
  loadProgram(bytes: Uint8Array): void;
  /** Execute instructions until at least `cycles` more CPU cycles have elapsed. */
  run(cycles: number): void;
  /** Simulated time in microseconds since reset. */
  readonly timeMicros: number;
  pinInfo(pin: number): SimPinInfo;
  pinState(pin: number): PinState;
  setPinInput(pin: number, high: boolean): void;
  setAnalogVoltage(channel: number, volts: number): void;
  onPinChange(pin: number, listener: PinListener): () => void;
}
