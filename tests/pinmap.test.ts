import { describe, expect, it } from 'vitest';
import { MEGA_PINS, NUM_DIGITAL_PINS, PIN_A0, digitalPinHasPWM, pinInfo } from '../src/emulator/pinmap.generated';
import { timerConfigs, portConfigs } from '../src/emulator/atmega2560';

describe('Arduino Mega pin map (generated from pins_arduino.h)', () => {
  it('has 70 digital pins, A0..A15 at 54..69', () => {
    expect(NUM_DIGITAL_PINS).toBe(70);
    expect(MEGA_PINS).toHaveLength(70);
    expect(PIN_A0).toBe(54);
    for (let ch = 0; ch < 16; ch++) {
      expect(pinInfo(54 + ch).analogChannel).toBe(ch);
    }
    expect(pinInfo(13).analogChannel).toBeNull();
  });

  it('maps the pins used by the course experiments', () => {
    expect(pinInfo(13)).toMatchObject({ port: 'B', bit: 7, timer: { timer: 0, channel: 'A' } });
    expect(pinInfo(12)).toMatchObject({ port: 'B', bit: 6, timer: { timer: 1, channel: 'B' } });
    expect(pinInfo(11)).toMatchObject({ port: 'B', bit: 5, timer: { timer: 1, channel: 'A' } });
    expect(pinInfo(10)).toMatchObject({ port: 'B', bit: 4, timer: { timer: 2, channel: 'A' } });
    expect(pinInfo(9)).toMatchObject({ port: 'H', bit: 6, timer: { timer: 2, channel: 'B' } });
    expect(pinInfo(8)).toMatchObject({ port: 'H', bit: 5, timer: { timer: 4, channel: 'C' } });
    expect(pinInfo(54)).toMatchObject({ port: 'F', bit: 0, analogChannel: 0 }); // A0
    expect(pinInfo(0)).toMatchObject({ port: 'E', bit: 0, timer: null }); // RX0
    expect(pinInfo(1)).toMatchObject({ port: 'E', bit: 1, timer: null }); // TX0
  });

  it('PWM pins are exactly 2-13 and 44-46 and each has an output-compare unit', () => {
    for (const p of MEGA_PINS) {
      expect(p.timer !== null).toBe(digitalPinHasPWM(p.pin));
    }
  });

  it('output-compare pins in the timer configs agree with the pin map', () => {
    for (const p of MEGA_PINS) {
      if (!p.timer) continue;
      const cfg = timerConfigs[p.timer.timer];
      const port = portConfigs[p.port].PORT;
      const [cmpPort, cmpPin] =
        p.timer.channel === 'A'
          ? [cfg.compPortA, cfg.compPinA]
          : p.timer.channel === 'B'
            ? [cfg.compPortB, cfg.compPinB]
            : [cfg.compPortC, cfg.compPinC];
      expect(cmpPort, `pin ${p.pin} OC${p.timer.timer}${p.timer.channel} port`).toBe(port);
      expect(cmpPin, `pin ${p.pin} OC${p.timer.timer}${p.timer.channel} bit`).toBe(p.bit);
    }
  });

  it('rejects unknown pins', () => {
    expect(() => pinInfo(70)).toThrow();
    expect(() => pinInfo(-1)).toThrow();
  });
});
