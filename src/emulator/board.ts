/**
 * An emulated Arduino Mega 2560: ATmega2560 CPU plus the peripherals a sketch
 * from the Arduino core expects (ports A-L, timers 0-5, USART0, ADC, clock
 * prescaler). Runs anywhere avr8js runs: Node (tests) and a Web Worker (app).
 */
import {
  AVRADC,
  AVRClock,
  AVRIOPort,
  AVRSPI,
  AVRTWI,
  AVRTimer,
  AVRUSART,
  CPU,
  PinState,
  avrInstruction,
} from 'avr8js';
import type { BoardKind } from '../circuit/boards';
import {
  ATMEGA2560,
  PORT_LETTERS,
  adcConfig,
  clockConfig,
  portConfigs,
  spiConfig2560,
  timerConfigs,
  twiConfig2560,
  usart0Config,
  usart1Config,
  type PortLetter,
} from './atmega2560';
import { parseIntelHex } from './intelHex';
import { pinInfo } from './pinmap.generated';
import type { PinListener, SimBoard, SimPinInfo } from './simBoard';
import { Uno328Board } from './board328';

export type { PinListener } from './simBoard';

/** The emulated board for a bench board kind. */
export function createBoard(kind: BoardKind): SimBoard {
  return kind === 'mega' ? new Mega2560Board() : new Uno328Board(kind);
}

export class Mega2560Board implements SimBoard {
  readonly kind: BoardKind = 'mega';
  readonly cpu: CPU;
  readonly ports: Record<PortLetter, AVRIOPort>;
  readonly timers: readonly AVRTimer[];
  readonly usart0: AVRUSART;
  readonly usart1: AVRUSART;
  readonly adc: AVRADC;
  readonly twi: AVRTWI;
  readonly spi: AVRSPI;
  readonly clock: AVRClock;
  readonly clockHz = ATMEGA2560.clockHz;

  private pinListeners = new Map<number, Set<PinListener>>();
  private lastReported = new Map<number, PinState>();

  constructor() {
    const progMem = new Uint16Array(ATMEGA2560.flashBytes / 2);
    // avr8js reserves 0x100 bytes for registers + I/O before SRAM (ATmega328P
    // layout). The ATmega2560 has extended I/O up to 0x1FF and its SRAM spans
    // 0x200..0x21FF, so we hand avr8js an extra 0x100 bytes to make the data
    // space 0x2200 bytes long. Otherwise RAMEND lies outside the array and the
    // stack silently vanishes.
    this.cpu = new CPU(progMem, ATMEGA2560.sramBytes + ATMEGA2560.extendedIoBytes);
    if (!this.cpu.pc22Bits) {
      throw new Error('avr8js did not enable the 22-bit program counter for 256 KB flash');
    }

    const ports = {} as Record<PortLetter, AVRIOPort>;
    for (const letter of PORT_LETTERS) {
      ports[letter] = new AVRIOPort(this.cpu, portConfigs[letter]);
    }
    this.ports = ports;

    this.timers = timerConfigs.map((cfg) => new AVRTimer(this.cpu, cfg));
    this.usart0 = new AVRUSART(this.cpu, usart0Config, ATMEGA2560.clockHz);
    this.usart1 = new AVRUSART(this.cpu, usart1Config, ATMEGA2560.clockHz);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.twi = new AVRTWI(this.cpu, twiConfig2560, ATMEGA2560.clockHz);
    this.spi = new AVRSPI(this.cpu, spiConfig2560, ATMEGA2560.clockHz);
    this.clock = new AVRClock(this.cpu, ATMEGA2560.clockHz, clockConfig);

    // Fan port-level changes out to per-pin listeners. avr8js calls the port
    // listener on PORT *and* DDR writes, so we compare each watched pin's
    // full PinState (input / pull-up / low / high) with what we last reported.
    for (const letter of PORT_LETTERS) {
      ports[letter].addListener(() => {
        for (const [pin, listeners] of this.pinListeners) {
          const info = pinInfo(pin);
          if (info.port !== letter) continue;
          const state = ports[letter].pinState(info.bit);
          if (state === this.lastReported.get(pin)) continue;
          this.lastReported.set(pin, state);
          for (const l of listeners) l(pin, state, this.cpu.cycles);
        }
      });
    }
  }

  /** Load a program from Intel HEX text. Resets the CPU. */
  loadHex(hex: string): void {
    const bytes = parseIntelHex(hex, ATMEGA2560.flashBytes);
    this.loadProgram(bytes);
  }

  loadProgram(bytes: Uint8Array): void {
    this.cpu.progBytes.fill(0xff);
    this.cpu.progBytes.set(bytes.subarray(0, ATMEGA2560.flashBytes));
    this.cpu.reset();
  }

  /** Execute instructions until at least `cycles` more CPU cycles have elapsed. */
  run(cycles: number): void {
    const { cpu } = this;
    const target = cpu.cycles + cycles;
    while (cpu.cycles < target) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  /** Simulated time in microseconds since reset. */
  get timeMicros(): number {
    return (this.cpu.cycles / this.clockHz) * 1e6;
  }

  pinInfo(pin: number): SimPinInfo {
    return pinInfo(pin);
  }

  /** Current state of an Arduino digital pin (0..69). */
  pinState(pin: number): PinState {
    const info = pinInfo(pin);
    return this.ports[info.port].pinState(info.bit);
  }

  /** Drive an input pin from the outside world (button, etc.). */
  setPinInput(pin: number, high: boolean): void {
    const info = pinInfo(pin);
    this.ports[info.port].setPin(info.bit, high);
  }

  /** Set the voltage seen on analog input A0..A15 (0..5 V). */
  setAnalogVoltage(channel: number, volts: number): void {
    if (channel < 0 || channel > 15) throw new Error(`Bad ADC channel ${channel}`);
    this.adc.channelValues[channel] = volts;
  }

  onPinChange(pin: number, listener: PinListener): () => void {
    pinInfo(pin); // validate
    let set = this.pinListeners.get(pin);
    if (!set) {
      set = new Set();
      this.pinListeners.set(pin, set);
      this.lastReported.set(pin, this.pinState(pin));
    }
    set.add(listener);
    return () => set!.delete(listener);
  }
}
