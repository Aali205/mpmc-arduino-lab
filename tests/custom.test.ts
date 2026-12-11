import { describe, expect, it } from 'vitest';
import { EXPERIMENTS } from '../src/experiments/catalog';
import { buildCustomExperiment, CUSTOM_ID_BASE, nextCustomId, parseCustomList, parsePins, toInput } from '../src/experiments/custom';

describe('custom experiments', () => {
  it('parses pins with roles, analog names and flags', () => {
    expect(parsePins('13 LED, 8 button, A0 pot')).toEqual([
      { pin: 13, role: 'LED' },
      { pin: 8, role: 'button', input: true },
      { pin: 54, role: 'pot', analogChannel: 0 },
    ]);
    expect(parsePins('D9 pwm fade')).toEqual([{ pin: 9, role: 'pwm fade', pwm: true }]);
    expect(parsePins('الرجل 7 زر')).toEqual([]); // words before the number are not a pin token
    expect(parsePins('7 زر؛ 7 again; 99; A16')).toEqual([{ pin: 7, role: 'زر', input: true }]);
    expect(parsePins('')).toEqual([]);
  });

  it('ids continue after the built-ins and never collide', () => {
    expect(nextCustomId(EXPERIMENTS)).toBe(CUSTOM_ID_BASE);
    const a = buildCustomExperiment({ titleAr: 'تجربة', titleEn: '', descAr: '', descEn: '', parts: '', pins: '', wiring: '' }, CUSTOM_ID_BASE);
    expect(nextCustomId([...EXPERIMENTS, a])).toBe(CUSTOM_ID_BASE + 1);
  });

  it('fills a missing translation from the other language and round-trips through the form', () => {
    const e = buildCustomExperiment(
      { titleAr: 'عدّاد', titleEn: '', descAr: '', descEn: 'Count presses', parts: 'button, LED', pins: '2 button, 13 LED', wiring: 'pull-down on 2' },
      CUSTOM_ID_BASE,
      new Date('2026-12-11T00:00:00Z'),
    );
    expect(e.custom).toBe(true);
    expect(e.title).toEqual({ ar: 'عدّاد', en: 'عدّاد' });
    expect(e.description).toEqual({ ar: 'Count presses', en: 'Count presses' });
    expect(e.slug).toBe('custom-101');
    expect(e.pins.map((p) => p.pin)).toEqual([2, 13]);
    expect(toInput(e)).toEqual({ titleAr: 'عدّاد', titleEn: 'عدّاد', descAr: 'Count presses', descEn: 'Count presses', parts: 'button, LED', pins: '2 button, 13 LED', wiring: 'pull-down on 2' });
  });

  it('rejects an experiment without a title', () => {
    expect(() => buildCustomExperiment({ titleAr: ' ', titleEn: '', descAr: '', descEn: '', parts: '', pins: '', wiring: '' }, CUSTOM_ID_BASE)).toThrow();
  });

  it('ignores malformed persisted data', () => {
    expect(parseCustomList(null)).toEqual([]);
    expect(parseCustomList('not json')).toEqual([]);
    expect(parseCustomList('{"a":1}')).toEqual([]);
    const good = buildCustomExperiment({ titleAr: '', titleEn: 'Servo sweep', descAr: '', descEn: '', parts: '', pins: '9 servo', wiring: '' }, 105);
    const list = parseCustomList(JSON.stringify([good, { id: 'x' }, 42, { custom: true, id: 7 }]));
    expect(list).toHaveLength(1);
    expect(list[0]!.slug).toBe('servo-sweep-105');
  });
});
