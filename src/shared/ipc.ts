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
/** a serial port the phone link can use (Windows "Standard Serial over Bluetooth link") */
export interface PhonePort {
  path: string;
  name: string;
  /** true for the Bluetooth *incoming* port (the one a phone connects to) */
  incoming: boolean;
  bluetooth: boolean;
  /** the WiFi link (a TCP server on this PC's local network), not a serial port */
  wifi?: boolean;
}

/** the WiFi link while it is open: what the phone app needs to find this PC */
export interface PhoneWifiInfo {
  port: number;
  /** this PC's IPv4 addresses on the local networks, most likely one first */
  addresses: string[];
  /** the phone currently connected, if any */
  client: string | null;
}

export interface PhoneLinkState {
  open: boolean;
  path: string | null;
  error: string | null;
  /** set while the open link is the WiFi one */
  wifi?: PhoneWifiInfo;
}

export interface MpmcBridge {
  compile(source: string, fqbn?: string): Promise<CompileResult>;
  toolchainInfo(): Promise<ToolchainInfo>;
  examGetConfig(): Promise<ExamConfig>;
  examSetConfig(config: ExamConfig): Promise<void>;
  examSave(result: ExamResult): Promise<{ path: string }>;
  examList(): Promise<ExamResultSummary[]>;
  examOpenFolder(): Promise<void>;
  // --- phone link (Bluetooth serial port of this PC → simulated HC-05)
  phonePorts(): Promise<PhonePort[]>;
  phoneOpen(path: string): Promise<PhoneLinkState>;
  phoneClose(): Promise<void>;
  phoneWrite(bytes: number[]): Promise<void>;
  /** bytes received from the phone; returns an unsubscribe function */
  onPhoneData(cb: (bytes: number[]) => void): () => void;
  onPhoneState(cb: (state: PhoneLinkState) => void): () => void;
  /** open the Windows Bluetooth COM-port settings */
  phoneBluetoothSettings(): Promise<void>;
  /** stop a pending Bluetooth LE device pick (requestDevice) */
  phoneCancelPick(): Promise<void>;
}

export const IPC = {
  compile: 'compiler:compile',
  toolchainInfo: 'compiler:info',
  examGetConfig: 'exam:get-config',
  examSetConfig: 'exam:set-config',
  examSave: 'exam:save',
  examList: 'exam:list',
  examOpenFolder: 'exam:open-folder',
  phonePorts: 'phone:ports',
  phoneOpen: 'phone:open',
  phoneClose: 'phone:close',
  phoneWrite: 'phone:write',
  phoneData: 'phone:data',
  phoneState: 'phone:state',
  phoneBluetoothSettings: 'phone:bt-settings',
  phoneCancelPick: 'phone:cancel-pick',
} as const;

export const DEFAULT_EXAM_CONFIG: ExamConfig = {
  experimentIds: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  pick: 3,
  minutes: 45,
  allowDiagram: false,
};
