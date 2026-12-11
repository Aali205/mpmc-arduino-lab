/**
 * Teacher mode: unlocks the encrypted solutions vault with the teacher passcode.
 * The decrypted sketches stay in the main process memory while unlocked and are
 * handed to the renderer one at a time. Nothing about the passcode is persisted.
 *
 * Vault lookup order: <userData>/solutions.enc (written by "change passcode"),
 * then the bundled assets/solutions.enc.
 */
import { app, ipcMain } from 'electron';
import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { IPC, type TeacherStatus, type UnlockResult } from '../shared/ipc';
import { decryptVault, encryptVault, parseVault, WrongPasscodeError, type Solutions } from '../vault/vault';

const MAX_ATTEMPTS = 5;
const LOCKOUT_MS = 30_000;
const MIN_PASSCODE = 6;

export function bundledAssetsDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'assets') : join(app.getAppPath(), 'assets');
}

const customVaultPath = (): string => join(app.getPath('userData'), 'solutions.enc');

/** null when neither a custom nor a bundled vault exists (a build made without the vault secret) */
function vaultText(): string | null {
  const custom = customVaultPath();
  if (existsSync(custom)) return readFileSync(custom, 'utf8');
  const bundled = join(bundledAssetsDir(), 'solutions.enc');
  return existsSync(bundled) ? readFileSync(bundled, 'utf8') : null;
}

let solutions: Solutions | null = null;
let failedAttempts = 0;
let lockedUntil = 0;

export const isUnlocked = (): boolean => solutions !== null;

export function requireUnlocked(): void {
  if (!solutions) throw new Error('teacher mode is locked');
}

export function teacherStatus(): TeacherStatus {
  return { unlocked: isUnlocked(), customPasscode: existsSync(customVaultPath()), resultsDir: join(app.getPath('userData'), 'exam-results') };
}

export function unlock(passcode: string): UnlockResult {
  const now = Date.now();
  if (now < lockedUntil) return { ok: false, reason: 'locked', retryInSec: Math.ceil((lockedUntil - now) / 1000) };
  const text = vaultText();
  if (text === null) return { ok: false, reason: 'missing', retryInSec: 0 };
  try {
    solutions = decryptVault(parseVault(text), passcode);
    failedAttempts = 0;
    return { ok: true };
  } catch (err) {
    if (!(err instanceof WrongPasscodeError)) throw err;
    failedAttempts++;
    if (failedAttempts >= MAX_ATTEMPTS) {
      failedAttempts = 0;
      lockedUntil = now + LOCKOUT_MS;
      return { ok: false, reason: 'locked', retryInSec: LOCKOUT_MS / 1000 };
    }
    return { ok: false, reason: 'wrong', retryInSec: 0 };
  }
}

export function lock(): void {
  solutions = null;
}

export function solutionFor(id: number): string {
  requireUnlocked();
  const s = solutions![String(id)];
  if (s === undefined) throw new Error(`no solution for experiment ${id}`);
  return s;
}

export async function changePasscode(newPasscode: string): Promise<void> {
  requireUnlocked();
  if (newPasscode.length < MIN_PASSCODE) throw new Error(`passcode must be at least ${MIN_PASSCODE} characters`);
  await writeFile(customVaultPath(), JSON.stringify(encryptVault(solutions!, newPasscode)), 'utf8');
}

export function registerTeacherIpc(): void {
  ipcMain.handle(IPC.teacherStatus, () => teacherStatus());
  ipcMain.handle(IPC.teacherUnlock, (_e, passcode: unknown) => {
    if (typeof passcode !== 'string' || passcode.length > 200) throw new TypeError('bad passcode');
    return unlock(passcode);
  });
  ipcMain.handle(IPC.teacherLock, () => lock());
  ipcMain.handle(IPC.teacherSolution, (_e, id: unknown) => {
    if (typeof id !== 'number') throw new TypeError('bad experiment id');
    return solutionFor(id);
  });
  ipcMain.handle(IPC.teacherChangePasscode, (_e, p: unknown) => {
    if (typeof p !== 'string' || p.length > 200) throw new TypeError('bad passcode');
    return changePasscode(p);
  });
}
