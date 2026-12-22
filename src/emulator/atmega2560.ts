/**
 * ATmega2560 peripheral configuration for avr8js.
 *
 * avr8js ships ready-made configs for the ATmega328P only. Everything below is
 * taken from the ATmega640/1280/2560 datasheet (Microchip DS40002211A):
 *   - register map: section 33 "Register Summary"
 *   - interrupt vectors: table 14-1 (vector n lives at word address n*2, because
 *     every vector slot is a 2-word JMP)
 *   - compare-output pins: section 3 "Pin Descriptions" / alternate functions
 *
 * The compare-output pin assignments agree with digital_pin_to_timer_PGM in
 * the bundled core's variants/mega/pins_arduino.h (see pinmap.generated.ts).
 */
import {
  ADCMuxInputType,
  ADCReference,
  portBConfig,
  portDConfig,
  portEConfig,
  portGConfig,
  portHConfig,
  portJConfig,
  portLConfig,
  type ADCConfig,
  type ADCMuxConfiguration,
  type AVRExternalInterrupt,
  type AVRPinChangeInterrupt,
  type AVRPortConfig,
  type AVRTimerConfig,
} from 'avr8js';
import type { SPIConfig, TWIConfig } from 'avr8js';
import type { USARTConfig } from 'avr8js/dist/esm/peripherals/usart';

export const ATMEGA2560 = {
  flashBytes: 256 * 1024,
  sramBytes: 8 * 1024,
  /** extended I/O space 0x100..0x1FF that sits between the 328P-style register file and SRAM */
  extendedIoBytes: 0x100,
  /** data space is 0x0000..0x21FF */
  dataSpaceBytes: 0x2200,
  clockHz: 16_000_000,
} as const;

// ---------------------------------------------------------------------------
// Interrupt vectors (word addresses = vector number * 2)
// ---------------------------------------------------------------------------
export const VECTORS = {
  INT0: 0x02,
  INT1: 0x04,
  INT2: 0x06,
  INT3: 0x08,
  INT4: 0x0a,
  INT5: 0x0c,
  INT6: 0x0e,
  INT7: 0x10,
  PCINT0: 0x12,
  PCINT1: 0x14,
  PCINT2: 0x16,
  WDT: 0x18,
  TIMER2_COMPA: 0x1a,
  TIMER2_COMPB: 0x1c,
  TIMER2_OVF: 0x1e,
  TIMER1_CAPT: 0x20,
  TIMER1_COMPA: 0x22,
  TIMER1_COMPB: 0x24,
  TIMER1_COMPC: 0x26,
  TIMER1_OVF: 0x28,
  TIMER0_COMPA: 0x2a,
  TIMER0_COMPB: 0x2c,
  TIMER0_OVF: 0x2e,
  SPI_STC: 0x30,
  USART0_RX: 0x32,
  USART0_UDRE: 0x34,
  USART0_TX: 0x36,
  ANALOG_COMP: 0x38,
  ADC: 0x3a,
  EE_READY: 0x3c,
  TIMER3_CAPT: 0x3e,
  TIMER3_COMPA: 0x40,
  TIMER3_COMPB: 0x42,
  TIMER3_COMPC: 0x44,
  TIMER3_OVF: 0x46,
  USART1_RX: 0x48,
  USART1_UDRE: 0x4a,
  USART1_TX: 0x4c,
  TWI: 0x4e,
  SPM_READY: 0x50,
  TIMER4_CAPT: 0x52,
  TIMER4_COMPA: 0x54,
  TIMER4_COMPB: 0x56,
  TIMER4_COMPC: 0x58,
  TIMER4_OVF: 0x5a,
  TIMER5_CAPT: 0x5c,
  TIMER5_COMPA: 0x5e,
  TIMER5_COMPB: 0x60,
  TIMER5_COMPC: 0x62,
  TIMER5_OVF: 0x64,
  USART2_RX: 0x66,
  USART2_UDRE: 0x68,
  USART2_TX: 0x6a,
  USART3_RX: 0x6c,
  USART3_UDRE: 0x6e,
  USART3_TX: 0x70,
} as const;

// ---------------------------------------------------------------------------
// External interrupts INT0..INT7 and pin-change interrupts
// ---------------------------------------------------------------------------
const EICRA = 0x69;
const EICRB = 0x6a;
const EIMSK = 0x3d;
const EIFR = 0x3c;

function extInt(index: number, EICR: number, iscOffset: number, interrupt: number): AVRExternalInterrupt {
  return { EICR, EIMSK, EIFR, index, iscOffset, interrupt };
}

/** INT0..INT3 on PD0..PD3 (EICRA), INT4..INT7 on PE4..PE7 (EICRB). */
export const INT = [
  extInt(0, EICRA, 0, VECTORS.INT0),
  extInt(1, EICRA, 2, VECTORS.INT1),
  extInt(2, EICRA, 4, VECTORS.INT2),
  extInt(3, EICRA, 6, VECTORS.INT3),
  extInt(4, EICRB, 0, VECTORS.INT4),
  extInt(5, EICRB, 2, VECTORS.INT5),
  extInt(6, EICRB, 4, VECTORS.INT6),
  extInt(7, EICRB, 6, VECTORS.INT7),
] as const;

const PCICR = 0x68;
const PCIFR = 0x3b;

/** PCINT0..7 = PB0..PB7 */
const PCINT_B: AVRPinChangeInterrupt = {
  PCIE: 0,
  PCICR,
  PCIFR,
  PCMSK: 0x6b,
  pinChangeInterrupt: VECTORS.PCINT0,
  mask: 0xff,
  offset: 0,
};
/** PCINT8 = PE0 (bit 0 of PCMSK1) */
const PCINT_E: AVRPinChangeInterrupt = {
  PCIE: 1,
  PCICR,
  PCIFR,
  PCMSK: 0x6c,
  pinChangeInterrupt: VECTORS.PCINT1,
  mask: 0x01,
  offset: 0,
};
/** PCINT9..15 = PJ0..PJ6 (bits 1..7 of PCMSK1) */
const PCINT_J: AVRPinChangeInterrupt = {
  PCIE: 1,
  PCICR,
  PCIFR,
  PCMSK: 0x6c,
  pinChangeInterrupt: VECTORS.PCINT1,
  mask: 0x7f,
  offset: 1,
};
/** PCINT16..23 = PK0..PK7 */
const PCINT_K: AVRPinChangeInterrupt = {
  PCIE: 2,
  PCICR,
  PCIFR,
  PCMSK: 0x6d,
  pinChangeInterrupt: VECTORS.PCINT2,
  mask: 0xff,
  offset: 0,
};

// ---------------------------------------------------------------------------
// GPIO ports A..L (no port I on AVR). Register addresses come from avr8js,
// which already knows the extended-I/O addresses of ports H..L; we only add
// the 2560-specific interrupt wiring.
// ---------------------------------------------------------------------------
export type PortLetter = 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G' | 'H' | 'J' | 'K' | 'L';

export const PORT_LETTERS: readonly PortLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'L'];

export const portConfigs: Record<PortLetter, AVRPortConfig> = {
  A: { PIN: 0x20, DDR: 0x21, PORT: 0x22, externalInterrupts: [] },
  B: { PIN: 0x23, DDR: 0x24, PORT: 0x25, pinChange: PCINT_B, externalInterrupts: [] },
  C: { PIN: 0x26, DDR: 0x27, PORT: 0x28, externalInterrupts: [] },
  D: {
    PIN: 0x29,
    DDR: 0x2a,
    PORT: 0x2b,
    externalInterrupts: [INT[0], INT[1], INT[2], INT[3], null, null, null, null],
  },
  E: {
    PIN: 0x2c,
    DDR: 0x2d,
    PORT: 0x2e,
    pinChange: PCINT_E,
    externalInterrupts: [null, null, null, null, INT[4], INT[5], INT[6], INT[7]],
  },
  F: { PIN: 0x2f, DDR: 0x30, PORT: 0x31, externalInterrupts: [] },
  G: { PIN: 0x32, DDR: 0x33, PORT: 0x34, externalInterrupts: [] },
  H: { PIN: 0x100, DDR: 0x101, PORT: 0x102, externalInterrupts: [] },
  J: { PIN: 0x103, DDR: 0x104, PORT: 0x105, pinChange: PCINT_J, externalInterrupts: [] },
  K: { PIN: 0x106, DDR: 0x107, PORT: 0x108, pinChange: PCINT_K, externalInterrupts: [] },
  L: { PIN: 0x109, DDR: 0x10a, PORT: 0x10b, externalInterrupts: [] },
};

// Sanity: the base addresses must agree with avr8js' own tables.
if (
  portConfigs.B.PORT !== portBConfig.PORT ||
  portConfigs.D.PORT !== portDConfig.PORT ||
  portConfigs.E.PORT !== portEConfig.PORT ||
  portConfigs.G.PORT !== portGConfig.PORT ||
  portConfigs.H.PORT !== portHConfig.PORT ||
  portConfigs.J.PORT !== portJConfig.PORT ||
  portConfigs.L.PORT !== portLConfig.PORT
) {
  throw new Error('ATmega2560 port addresses disagree with avr8js');
}

// ---------------------------------------------------------------------------
// Timers 0..5
// ---------------------------------------------------------------------------
const dividers_1_8_64_256_1024 = { 0: 0, 1: 1, 2: 8, 3: 64, 4: 256, 5: 1024, 6: 0, 7: 0 };
const dividers_timer2 = { 0: 0, 1: 1, 2: 8, 3: 32, 4: 64, 5: 128, 6: 256, 7: 1024 };

const bits8 = { TOV: 1, OCFA: 2, OCFB: 4, OCFC: 0, TOIE: 1, OCIEA: 2, OCIEB: 4, OCIEC: 0 };
const bits16 = { TOV: 1, OCFA: 2, OCFB: 4, OCFC: 8, TOIE: 1, OCIEA: 2, OCIEB: 4, OCIEC: 8 };

/** Timer0: 8-bit. OC0A = PB7 (D13), OC0B = PG5 (D4), T0 = PD7. */
export const timer0Config: AVRTimerConfig = {
  bits: 8,
  dividers: dividers_1_8_64_256_1024,
  captureInterrupt: 0,
  compAInterrupt: VECTORS.TIMER0_COMPA,
  compBInterrupt: VECTORS.TIMER0_COMPB,
  compCInterrupt: 0,
  ovfInterrupt: VECTORS.TIMER0_OVF,
  TIFR: 0x35,
  OCRA: 0x47,
  OCRB: 0x48,
  OCRC: 0,
  ICR: 0,
  TCNT: 0x46,
  TCCRA: 0x44,
  TCCRB: 0x45,
  TCCRC: 0,
  TIMSK: 0x6e,
  compPortA: portConfigs.B.PORT,
  compPinA: 7,
  compPortB: portConfigs.G.PORT,
  compPinB: 5,
  compPortC: 0,
  compPinC: 0,
  externalClockPort: portConfigs.D.PORT,
  externalClockPin: 7,
  ...bits8,
};

/** Timer1: 16-bit. OC1A = PB5 (D11), OC1B = PB6 (D12), OC1C = PB7 (D13), T1 = PD6. */
export const timer1Config: AVRTimerConfig = {
  bits: 16,
  dividers: dividers_1_8_64_256_1024,
  captureInterrupt: VECTORS.TIMER1_CAPT,
  compAInterrupt: VECTORS.TIMER1_COMPA,
  compBInterrupt: VECTORS.TIMER1_COMPB,
  compCInterrupt: VECTORS.TIMER1_COMPC,
  ovfInterrupt: VECTORS.TIMER1_OVF,
  TIFR: 0x36,
  OCRA: 0x88,
  OCRB: 0x8a,
  OCRC: 0x8c,
  ICR: 0x86,
  TCNT: 0x84,
  TCCRA: 0x80,
  TCCRB: 0x81,
  TCCRC: 0x82,
  TIMSK: 0x6f,
  compPortA: portConfigs.B.PORT,
  compPinA: 5,
  compPortB: portConfigs.B.PORT,
  compPinB: 6,
  compPortC: portConfigs.B.PORT,
  compPinC: 7,
  externalClockPort: portConfigs.D.PORT,
  externalClockPin: 6,
  ...bits16,
};

/** Timer2: 8-bit async-capable. OC2A = PB4 (D10), OC2B = PH6 (D9). */
export const timer2Config: AVRTimerConfig = {
  bits: 8,
  dividers: dividers_timer2,
  captureInterrupt: 0,
  compAInterrupt: VECTORS.TIMER2_COMPA,
  compBInterrupt: VECTORS.TIMER2_COMPB,
  compCInterrupt: 0,
  ovfInterrupt: VECTORS.TIMER2_OVF,
  TIFR: 0x37,
  OCRA: 0xb3,
  OCRB: 0xb4,
  OCRC: 0,
  ICR: 0,
  TCNT: 0xb2,
  TCCRA: 0xb0,
  TCCRB: 0xb1,
  TCCRC: 0,
  TIMSK: 0x70,
  compPortA: portConfigs.B.PORT,
  compPinA: 4,
  compPortB: portConfigs.H.PORT,
  compPinB: 6,
  compPortC: 0,
  compPinC: 0,
  externalClockPort: 0,
  externalClockPin: 0,
  ...bits8,
};

/** Timer3: 16-bit. OC3A = PE3 (D5), OC3B = PE4 (D2), OC3C = PE5 (D3), T3 = PE6. */
export const timer3Config: AVRTimerConfig = {
  bits: 16,
  dividers: dividers_1_8_64_256_1024,
  captureInterrupt: VECTORS.TIMER3_CAPT,
  compAInterrupt: VECTORS.TIMER3_COMPA,
  compBInterrupt: VECTORS.TIMER3_COMPB,
  compCInterrupt: VECTORS.TIMER3_COMPC,
  ovfInterrupt: VECTORS.TIMER3_OVF,
  TIFR: 0x38,
  OCRA: 0x98,
  OCRB: 0x9a,
  OCRC: 0x9c,
  ICR: 0x96,
  TCNT: 0x94,
  TCCRA: 0x90,
  TCCRB: 0x91,
  TCCRC: 0x92,
  TIMSK: 0x71,
  compPortA: portConfigs.E.PORT,
  compPinA: 3,
  compPortB: portConfigs.E.PORT,
  compPinB: 4,
  compPortC: portConfigs.E.PORT,
  compPinC: 5,
  externalClockPort: portConfigs.E.PORT,
  externalClockPin: 6,
  ...bits16,
};

/** Timer4: 16-bit. OC4A = PH3 (D6), OC4B = PH4 (D7), OC4C = PH5 (D8), T4 = PH7. */
export const timer4Config: AVRTimerConfig = {
  bits: 16,
  dividers: dividers_1_8_64_256_1024,
  captureInterrupt: VECTORS.TIMER4_CAPT,
  compAInterrupt: VECTORS.TIMER4_COMPA,
  compBInterrupt: VECTORS.TIMER4_COMPB,
  compCInterrupt: VECTORS.TIMER4_COMPC,
  ovfInterrupt: VECTORS.TIMER4_OVF,
  TIFR: 0x39,
  OCRA: 0xa8,
  OCRB: 0xaa,
  OCRC: 0xac,
  ICR: 0xa6,
  TCNT: 0xa4,
  TCCRA: 0xa0,
  TCCRB: 0xa1,
  TCCRC: 0xa2,
  TIMSK: 0x72,
  compPortA: portConfigs.H.PORT,
  compPinA: 3,
  compPortB: portConfigs.H.PORT,
  compPinB: 4,
  compPortC: portConfigs.H.PORT,
  compPinC: 5,
  externalClockPort: portConfigs.H.PORT,
  externalClockPin: 7,
  ...bits16,
};

/** Timer5: 16-bit. OC5A = PL3 (D46), OC5B = PL4 (D45), OC5C = PL5 (D44), T5 = PL2. */
export const timer5Config: AVRTimerConfig = {
  bits: 16,
  dividers: dividers_1_8_64_256_1024,
  captureInterrupt: VECTORS.TIMER5_CAPT,
  compAInterrupt: VECTORS.TIMER5_COMPA,
  compBInterrupt: VECTORS.TIMER5_COMPB,
  compCInterrupt: VECTORS.TIMER5_COMPC,
  ovfInterrupt: VECTORS.TIMER5_OVF,
  TIFR: 0x3a,
  OCRA: 0x128,
  OCRB: 0x12a,
  OCRC: 0x12c,
  ICR: 0x126,
  TCNT: 0x124,
  TCCRA: 0x120,
  TCCRB: 0x121,
  TCCRC: 0x122,
  TIMSK: 0x73,
  compPortA: portConfigs.L.PORT,
  compPinA: 3,
  compPortB: portConfigs.L.PORT,
  compPinB: 4,
  compPortC: portConfigs.L.PORT,
  compPinC: 5,
  externalClockPort: portConfigs.L.PORT,
  externalClockPin: 2,
  ...bits16,
};

export const timerConfigs = [
  timer0Config,
  timer1Config,
  timer2Config,
  timer3Config,
  timer4Config,
  timer5Config,
] as const;

// ---------------------------------------------------------------------------
// USART0 (Arduino "Serial", pins D0/D1)
// ---------------------------------------------------------------------------
export const usart0Config: USARTConfig = {
  rxCompleteInterrupt: VECTORS.USART0_RX,
  dataRegisterEmptyInterrupt: VECTORS.USART0_UDRE,
  txCompleteInterrupt: VECTORS.USART0_TX,
  UCSRA: 0xc0,
  UCSRB: 0xc1,
  UCSRC: 0xc2,
  UBRRL: 0xc4,
  UBRRH: 0xc5,
  UDR: 0xc6,
};

/** USART1 (Arduino "Serial1", pins D19 RX / D18 TX) */
export const usart1Config: USARTConfig = {
  rxCompleteInterrupt: VECTORS.USART1_RX,
  dataRegisterEmptyInterrupt: VECTORS.USART1_UDRE,
  txCompleteInterrupt: VECTORS.USART1_TX,
  UCSRA: 0xc8,
  UCSRB: 0xc9,
  UCSRC: 0xca,
  UBRRL: 0xcc,
  UBRRH: 0xcd,
  UDR: 0xce,
};

/** TWI (Wire: D20 SDA / D21 SCL): same registers as the 328P, Mega vector */
export const twiConfig2560: TWIConfig = { twiInterrupt: VECTORS.TWI, TWBR: 0xb8, TWSR: 0xb9, TWAR: 0xba, TWDR: 0xbb, TWCR: 0xbc, TWAMR: 0xbd };

/** SPI (D52 SCK / D51 MOSI / D50 MISO / D53 SS) */
export const spiConfig2560: SPIConfig = { spiInterrupt: VECTORS.SPI_STC, SPCR: 0x4c, SPSR: 0x4d, SPDR: 0x4e };

// ---------------------------------------------------------------------------
// ADC: 16 single-ended channels. ADC0..7 are selected with MUX4:0 = 0..7,
// ADC8..15 with MUX5 (bit 3 of ADCSRB) set, i.e. mux value 0x20..0x27.
// avr8js folds MUX5 into bit 5 of the channel index before the lookup.
// ---------------------------------------------------------------------------
const muxChannels: ADCMuxConfiguration = {};
for (let ch = 0; ch < 8; ch++) {
  muxChannels[ch] = { type: ADCMuxInputType.SingleEnded, channel: ch };
  muxChannels[0x20 | ch] = { type: ADCMuxInputType.SingleEnded, channel: 8 + ch };
}
muxChannels[0x1e] = { type: ADCMuxInputType.Constant, voltage: 1.1 }; // 1.1V bandgap
muxChannels[0x1f] = { type: ADCMuxInputType.Constant, voltage: 0 }; // GND

export const adcConfig: ADCConfig = {
  ADMUX: 0x7c,
  ADCSRA: 0x7a,
  ADCSRB: 0x7b,
  ADCL: 0x78,
  ADCH: 0x79,
  DIDR0: 0x7e,
  adcInterrupt: VECTORS.ADC,
  numChannels: 16,
  muxInputMask: 0x3f,
  muxChannels,
  // REFS1:0 = 00 AREF, 01 AVCC, 10 internal 1.1V, 11 internal 2.56V
  adcReferences: [ADCReference.AREF, ADCReference.AVCC, ADCReference.Internal1V1, ADCReference.Internal2V56],
};

/** CLKPR has the same address as on the ATmega328P. */
export const clockConfig = { CLKPR: 0x61 };
