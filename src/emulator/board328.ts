/**
 * An emulated Arduino Uno / Nano: ATmega328P CPU plus ports B-D, timers 0-2,
 * USART0, ADC, TWI (Wire), SPI, EEPROM and the clock prescaler.
 */
import {
  AVRADC,
  AVRClock,
  AVREEPROM,
  AVRIOPort,
  AVRSPI,
  AVRTWI,
  AVRTimer,
  AVRUSART,
  CPU,
  EEPROMMemoryBackend,
  PinState,
  adcConfig,
  avrInstruction,
  clockConfig,
  eepromConfig,
  portBConfig,
  portCConfig,
  portDConfig,
  spiConfig,
  timer0Config,
  timer1Config,
  timer2Config,
  twiConfig,
  usart0Config,
} from 'avr8js';
import type { BoardKind } from '../circuit/boards';
import { ATMEGA328P, NANO_PINS, UNO_PINS, type Pin328, type Port328 } from './atmega328p';
import { parseIntelHex } from './intelHex';
import type { PinListener, SimBoard, SimPinInfo } from './simBoard';

export class Uno328Board implements SimBoard {
  readonly cpu: CPU;
  readonly ports: Record<Port328, AVRIOPort>;
  readonly timers: readonly AVRTimer[];
  readonly usart0: AVRUSART;
  readonly adc: AVRADC;
  readonly twi: AVRTWI;
  readonly spi: AVRSPI;
  readonly eeprom: AVREEPROM;
  readonly clock: AVRClock;
  readonly clockHz = ATMEGA328P.clockHz;
  private readonly pins: readonly Pin328[];
  private pinListeners = new Map<number, Set<PinListener>>();
  private lastReported = new Map<number, PinState>();

  constructor(readonly kind: BoardKind = 'uno') {
    this.pins = kind === 'nano' || kind === 'promini' ? NANO_PINS : UNO_PINS;
    this.cpu = new CPU(new Uint16Array(ATMEGA328P.flashBytes / 2), ATMEGA328P.sramBytes);
    this.ports = {
      B: new AVRIOPort(this.cpu, portBConfig),
      C: new AVRIOPort(this.cpu, portCConfig),
      D: new AVRIOPort(this.cpu, portDConfig),
    };
    this.timers = [new AVRTimer(this.cpu, timer0Config), new AVRTimer(this.cpu, timer1Config), new AVRTimer(this.cpu, timer2Config)];
    this.usart0 = new AVRUSART(this.cpu, usart0Config, this.clockHz);
    this.adc = new AVRADC(this.cpu, adcConfig);
    this.twi = new AVRTWI(this.cpu, twiConfig, this.clockHz);
    this.spi = new AVRSPI(this.cpu, spiConfig, this.clockHz);
    this.eeprom = new AVREEPROM(this.cpu, new EEPROMMemoryBackend(1024), eepromConfig);
    this.clock = new AVRClock(this.cpu, this.clockHz, clockConfig);
    for (const letter of ['B', 'C', 'D'] as const) {
      this.ports[letter].addListener(() => {
        for (const [pin, listeners] of this.pinListeners) {
          const info = this.pinInfo(pin);
          if (info.port !== letter) continue;
          const state = this.ports[letter].pinState(info.bit);
          if (state === this.lastReported.get(pin)) continue;
          this.lastReported.set(pin, state);
          for (const l of listeners) l(pin, state, this.cpu.cycles);
        }
      });
    }
  }

  loadHex(hex: string): void {
    this.loadProgram(parseIntelHex(hex, ATMEGA328P.flashBytes));
  }

  loadProgram(bytes: Uint8Array): void {
    this.cpu.progBytes.fill(0xff);
    this.cpu.progBytes.set(bytes.subarray(0, ATMEGA328P.flashBytes));
    this.cpu.reset();
  }

  run(cycles: number): void {
    const { cpu } = this;
    const target = cpu.cycles + cycles;
    while (cpu.cycles < target) {
      avrInstruction(cpu);
      cpu.tick();
    }
  }

  get timeMicros(): number {
    return (this.cpu.cycles / this.clockHz) * 1e6;
  }

  pinInfo(pin: number): SimPinInfo {
    const p = this.pins[pin];
    if (!p) throw new Error(`Bad pin ${pin} for ${this.kind}`);
    return p;
  }

  pinState(pin: number): PinState {
    const info = this.pinInfo(pin);
    return this.ports[info.port as Port328].pinState(info.bit);
  }

  setPinInput(pin: number, high: boolean): void {
    const info = this.pinInfo(pin);
    this.ports[info.port as Port328].setPin(info.bit, high);
  }

  setAnalogVoltage(channel: number, volts: number): void {
    if (channel < 0 || channel > 7) throw new Error(`Bad ADC channel ${channel}`);
    this.adc.channelValues[channel] = volts;
  }

  onPinChange(pin: number, listener: PinListener): () => void {
    this.pinInfo(pin);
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
