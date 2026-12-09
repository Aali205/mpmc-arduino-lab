import { describe, expect, it } from 'vitest';
import { formatRemaining, pickExperiments, remainingMs, scoreExam, startSession } from '../src/experiments/exam';
import { DEFAULT_EXAM_CONFIG } from '../src/shared/ipc';

describe('exam logic', () => {
  it('picks the requested number of distinct experiments from the allowed list', () => {
    const cfg = { ...DEFAULT_EXAM_CONFIG, experimentIds: [2, 4, 6, 8, 10], pick: 3 };
    let seed = 7;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const ids = pickExperiments(cfg, rnd);
    expect(ids).toHaveLength(3);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(cfg.experimentIds).toContain(id);
    expect(ids).toEqual([...ids].sort((a, b) => a - b));
  });

  it('pick = 0 means all allowed experiments', () => {
    expect(pickExperiments({ ...DEFAULT_EXAM_CONFIG, experimentIds: [9, 1, 5], pick: 0 })).toEqual([1, 5, 9]);
  });

  it('scores one point for wiring and one for a sketch that compiled and ran', () => {
    const s = scoreExam([
      { wiringOk: true, compiled: true, ran: true },
      { wiringOk: false, compiled: true, ran: false },
      { wiringOk: true, compiled: false, ran: false },
    ]);
    expect(s).toEqual({ wiring: 2, run: 1, total: 3, max: 6 });
  });

  it('a session ends at start + minutes', () => {
    const t0 = Date.UTC(2026, 0, 1, 9, 0, 0);
    const s = startSession({ name: 'A', id: '1' }, { ...DEFAULT_EXAM_CONFIG, minutes: 30 }, t0);
    expect(s.startedAt).toBe('2026-01-01T09:00:00.000Z');
    expect(remainingMs(s, t0 + 10 * 60_000)).toBe(20 * 60_000);
    expect(remainingMs(s, t0 + 31 * 60_000)).toBe(0);
    expect(formatRemaining(remainingMs(s, t0 + 10 * 60_000))).toBe('20:00');
    expect(formatRemaining(61_500)).toBe('1:02');
  });
});
