import { describe, expect, it } from 'vitest';
import {
  VECTORS,
  adcConfig,
  portConfigs,
  timerConfigs,
  usart0Config,
  PORT_LETTERS,
} from '../src/emulator/atmega2560';
import { Mega2560Board } from '../src/emulator/board';

describe('ATmega2560 configuration', () => {
  it('interrupt vectors are unique, even, and within the 57-entry table', () => {
    const addrs = Object.values(VECTORS);
    expect(new Set(addrs).size).toBe(addrs.length);
    for (const a of addrs) {
      expect(a % 2).toBe(0);
      expect(a).toBeGreaterThan(0);
      expect(a).toBeLessThanOrEqual(56 * 2);
    }
  });

  it('no two peripherals claim the same I/O register', () => {
    const used = new Map<number, string>();
    const claim = (addr: number, name: string): void => {
      if (addr === 0) return;
      const prev = used.get(addr);
      expect(prev, `${name} and ${prev} both use 0x${addr.toString(16)}`).toBeUndefined();
      used.set(addr, name);
    };
    for (const L of PORT_LETTERS) {
      const p = portConfigs[L];
      claim(p.PIN, `PIN${L}`);
      claim(p.DDR, `DDR${L}`);
      claim(p.PORT, `PORT${L}`);
    }
    timerConfigs.forEach((t, i) => {
      claim(t.TCCRA, `TCCR${i}A`);
      claim(t.TCCRB, `TCCR${i}B`);
      claim(t.TCCRC, `TCCR${i}C`);
      claim(t.TCNT, `TCNT${i}`);
      claim(t.OCRA, `OCR${i}A`);
      claim(t.OCRB, `OCR${i}B`);
      claim(t.OCRC, `OCR${i}C`);
      claim(t.ICR, `ICR${i}`);
      claim(t.TIMSK, `TIMSK${i}`);
      claim(t.TIFR, `TIFR${i}`);
      if (t.bits === 16) {
        // 16-bit registers occupy two bytes
        claim(t.TCNT + 1, `TCNT${i}H`);
        claim(t.OCRA + 1, `OCR${i}AH`);
        claim(t.OCRB + 1, `OCR${i}BH`);
        claim(t.OCRC + 1, `OCR${i}CH`);
        claim(t.ICR + 1, `ICR${i}H`);
      }
    });
    for (const [k, v] of Object.entries(usart0Config)) {
      if (k.endsWith('Interrupt')) continue;
      claim(v, k);
    }
    for (const k of ['ADMUX', 'ADCSRA', 'ADCSRB', 'ADCL', 'ADCH', 'DIDR0'] as const) {
      claim(adcConfig[k], k);
    }
  });

  it('ADC exposes 16 single-ended channels through MUX5', () => {
    expect(adcConfig.numChannels).toBe(16);
    for (let ch = 0; ch < 8; ch++) {
      expect(adcConfig.muxChannels[ch]).toMatchObject({ channel: ch });
      expect(adcConfig.muxChannels[0x20 | ch]).toMatchObject({ channel: 8 + ch });
    }
  });

  it('board boots with 256 KB flash, 8 KB SRAM and a 22-bit PC', () => {
    const b = new Mega2560Board();
    expect(b.cpu.progBytes.length).toBe(256 * 1024);
    expect(b.cpu.pc22Bits).toBe(true);
    expect(b.cpu.data.length).toBe(0x2200); // registers + extended I/O + 8 KB SRAM (RAMEND = 0x21FF)
    expect(b.timers).toHaveLength(6);
    // all pins are inputs after reset
    expect(b.pinState(13)).toBe(2);
  });
});
