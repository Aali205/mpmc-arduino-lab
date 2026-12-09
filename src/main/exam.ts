/**
 * Exam mode storage: the teacher's exam configuration and the students' result
 * files, both under the per-user app data folder.
 */
import { app, ipcMain, shell } from 'electron';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_EXAM_CONFIG, IPC, type ExamConfig, type ExamResult, type ExamResultSummary } from '../shared/ipc';
import { requireUnlocked } from './teacher';

const configPath = (): string => join(app.getPath('userData'), 'exam-config.json');
const resultsDir = (): string => join(app.getPath('userData'), 'exam-results');

export function sanitizeConfig(c: unknown): ExamConfig {
  const o = (c ?? {}) as Partial<ExamConfig>;
  const ids = Array.isArray(o.experimentIds) ? [...new Set(o.experimentIds.filter((n) => Number.isInteger(n) && n >= 1 && n <= 10))] : [];
  const experimentIds = ids.length ? ids.sort((a, b) => a - b) : DEFAULT_EXAM_CONFIG.experimentIds;
  const pick = Number.isInteger(o.pick) && o.pick! >= 0 ? Math.min(o.pick!, experimentIds.length) : DEFAULT_EXAM_CONFIG.pick;
  const minutes = Number.isFinite(o.minutes) && o.minutes! >= 1 ? Math.min(Math.round(o.minutes!), 600) : DEFAULT_EXAM_CONFIG.minutes;
  return { experimentIds, pick, minutes, allowDiagram: o.allowDiagram === true };
}

export async function getConfig(): Promise<ExamConfig> {
  try {
    return sanitizeConfig(JSON.parse(await readFile(configPath(), 'utf8')));
  } catch {
    return DEFAULT_EXAM_CONFIG;
  }
}

export async function setConfig(c: unknown): Promise<void> {
  requireUnlocked();
  await writeFile(configPath(), JSON.stringify(sanitizeConfig(c), null, 2), 'utf8');
}

const safeName = (s: string): string => s.replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40) || 'student';

function validateResult(r: unknown): ExamResult {
  const o = r as ExamResult;
  if (!o || typeof o !== 'object') throw new TypeError('bad exam result');
  if (!o.student || typeof o.student.name !== 'string' || typeof o.student.id !== 'string') throw new TypeError('bad student');
  if (!Array.isArray(o.experiments) || !o.score || typeof o.startedAt !== 'string') throw new TypeError('bad result body');
  if (JSON.stringify(o).length > 4 * 1024 * 1024) throw new RangeError('exam result too large');
  return o;
}

export async function saveResult(r: unknown): Promise<{ path: string }> {
  const result = validateResult(r);
  await mkdir(resultsDir(), { recursive: true });
  const stamp = new Date(result.endedAt || Date.now()).toISOString().replace(/[:.]/g, '-');
  const path = join(resultsDir(), `${stamp}_${safeName(result.student.id)}_${safeName(result.student.name)}.json`);
  await writeFile(path, JSON.stringify(result, null, 2), 'utf8');
  return { path };
}

export async function listResults(): Promise<ExamResultSummary[]> {
  requireUnlocked();
  await mkdir(resultsDir(), { recursive: true });
  const out: ExamResultSummary[] = [];
  for (const f of await readdir(resultsDir())) {
    if (!f.endsWith('.json')) continue;
    try {
      const r = JSON.parse(await readFile(join(resultsDir(), f), 'utf8')) as ExamResult;
      out.push({
        file: f,
        student: r.student,
        startedAt: r.startedAt,
        endedAt: r.endedAt,
        submitted: r.submitted,
        score: r.score,
        experimentIds: r.experiments.map((e) => e.id),
      });
    } catch {
      // skip unreadable files
    }
  }
  return out.sort((a, b) => b.endedAt.localeCompare(a.endedAt));
}

export function registerExamIpc(): void {
  ipcMain.handle(IPC.examGetConfig, () => getConfig());
  ipcMain.handle(IPC.examSetConfig, (_e, c: unknown) => setConfig(c));
  ipcMain.handle(IPC.examSave, (_e, r: unknown) => saveResult(r));
  ipcMain.handle(IPC.examList, () => listResults());
  ipcMain.handle(IPC.examOpenFolder, async () => {
    requireUnlocked();
    await mkdir(resultsDir(), { recursive: true });
    await shell.openPath(resultsDir());
  });
}
