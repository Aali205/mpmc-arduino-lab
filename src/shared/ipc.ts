/** Types shared by main, preload and renderer. Keep this file free of Node/DOM imports. */
import type { Circuit } from '../circuit/parts';

export interface CompileDiagnostic {
  severity: 'error' | 'warning' | 'note' | 'unknown';
  message: string;
  file: string;
  line: number;
  column: number;
}

export interface CompileResult {
  ok: boolean;
  /** Intel HEX text (present when ok) */
  hex?: string;
  /** Raw compiler stdout+stderr, as the Arduino IDE would show it */
  output: string;
  diagnostics: CompileDiagnostic[];
  durationMs: number;
  /** Program size report, e.g. "Sketch uses 2756 bytes (1%)…" */
  sizeReport?: string;
}

export interface ToolchainInfo {
  arduinoCliVersion: string;
  core: string;
  fqbn: string;
  ok: boolean;
  error?: string;
}

// ---------------------------------------------------------------- teacher / vault
export interface TeacherStatus {
  unlocked: boolean;
  /** a passcode set from inside the app replaces the build-time one */
  customPasscode: boolean;
  /** folder where exam result files are written */
  resultsDir: string;
}

export type UnlockResult = { ok: true } | { ok: false; reason: 'wrong' | 'locked'; retryInSec: number };

// ---------------------------------------------------------------- exam mode
export interface ExamConfig {
  /** experiments the teacher allows in the exam */
  experimentIds: number[];
  /** how many of them each student gets, picked at random; 0 = all of them */
  pick: number;
  minutes: number;
  allowDiagram: boolean;
}

export interface ExamExperimentResult {
  id: number;
  wiringOk: boolean;
  /** wiring issues found at submission (English) */
  issues: string[];
  compiled: boolean;
  ran: boolean;
  sketch: string;
  circuit: Circuit;
}

export interface ExamScore {
  wiring: number;
  run: number;
  total: number;
  max: number;
}

export interface ExamResult {
  student: { name: string; id: string };
  startedAt: string;
  endedAt: string;
  submitted: 'manual' | 'timeout';
  config: ExamConfig;
  experiments: ExamExperimentResult[];
  score: ExamScore;
  appVersion: string;
}

export interface ExamResultSummary {
  file: string;
  student: { name: string; id: string };
  startedAt: string;
  endedAt: string;
  submitted: ExamResult['submitted'];
  score: ExamScore;
  experimentIds: number[];
}

/** The typed bridge exposed on window.mpmc by the preload script. */
export interface MpmcBridge {
  compile(source: string): Promise<CompileResult>;
  toolchainInfo(): Promise<ToolchainInfo>;
  teacherStatus(): Promise<TeacherStatus>;
  teacherUnlock(passcode: string): Promise<UnlockResult>;
  teacherLock(): Promise<void>;
  /** rejects while locked */
  teacherSolution(experimentId: number): Promise<string>;
  /** rejects while locked */
  teacherChangePasscode(newPasscode: string): Promise<void>;
  examGetConfig(): Promise<ExamConfig>;
  /** rejects while locked */
  examSetConfig(config: ExamConfig): Promise<void>;
  examSave(result: ExamResult): Promise<{ path: string }>;
  /** rejects while locked */
  examList(): Promise<ExamResultSummary[]>;
  /** rejects while locked */
  examOpenFolder(): Promise<void>;
}

export const IPC = {
  compile: 'compiler:compile',
  toolchainInfo: 'compiler:info',
  teacherStatus: 'teacher:status',
  teacherUnlock: 'teacher:unlock',
  teacherLock: 'teacher:lock',
  teacherSolution: 'teacher:solution',
  teacherChangePasscode: 'teacher:change-passcode',
  examGetConfig: 'exam:get-config',
  examSetConfig: 'exam:set-config',
  examSave: 'exam:save',
  examList: 'exam:list',
  examOpenFolder: 'exam:open-folder',
} as const;

export const DEFAULT_EXAM_CONFIG: ExamConfig = {
  experimentIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  pick: 3,
  minutes: 45,
  allowDiagram: false,
};
