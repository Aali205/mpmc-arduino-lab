/**
 * Exam mode logic that does not touch the DOM: which experiments a student
 * gets, how a submission is scored, and the time bookkeeping.
 */
import type { ExamConfig, ExamExperimentResult, ExamScore } from '../shared/ipc';

/** Picks `config.pick` experiments at random from the allowed list (0 = all), ascending. */
export function pickExperiments(config: ExamConfig, random: () => number = Math.random): number[] {
  const pool = [...config.experimentIds];
  if (config.pick <= 0 || config.pick >= pool.length) return pool.sort((a, b) => a - b);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, config.pick).sort((a, b) => a - b);
}

/** 1 point for correct wiring + 1 point for a sketch that compiled and ran, per experiment. */
export function scoreExam(results: readonly Pick<ExamExperimentResult, 'wiringOk' | 'compiled' | 'ran'>[]): ExamScore {
  let wiring = 0;
  let run = 0;
  for (const r of results) {
    if (r.wiringOk) wiring++;
    if (r.compiled && r.ran) run++;
  }
  return { wiring, run, total: wiring + run, max: results.length * 2 };
}

export interface ExamSession {
  student: { name: string; id: string };
  experimentIds: number[];
  startedAt: string;
  /** epoch ms */
  deadline: number;
  config: ExamConfig;
  /** per experiment: did a compile succeed / did an upload run, during this exam */
  progress: Record<number, { compiled: boolean; ran: boolean }>;
}

export function startSession(student: ExamSession['student'], config: ExamConfig, now = Date.now(), random?: () => number): ExamSession {
  return {
    student,
    experimentIds: pickExperiments(config, random),
    startedAt: new Date(now).toISOString(),
    deadline: now + config.minutes * 60_000,
    config,
    progress: {},
  };
}

export const remainingMs = (s: ExamSession, now = Date.now()): number => Math.max(0, s.deadline - now);

export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  return `${m}:${sec.toString().padStart(2, '0')}`;
}
