/**
 * Browser demo support. Inside Electron the preload script defines window.mpmc
 * before any page script runs; in a plain browser (the GitHub Pages demo) it is
 * missing, so this module installs a stand-in that makes the front end usable:
 * wiring, checks, diagrams, languages and the emulator UI work, while Verify /
 * Upload explain that compiling needs the installed desktop app. There is no
 * solutions vault in the demo, so teacher mode cannot unlock anything.
 */
import { DEFAULT_EXAM_CONFIG, type ExamConfig, type ExamResult, type MpmcBridge } from '../shared/ipc';
import { onLangChange, t } from './i18n';

const DOWNLOAD_URL = 'https://github.com/Aali205/mpmc-arduino-lab/releases/latest';
const CONFIG_KEY = 'mpmc.web.examConfig';
const RESULTS_KEY = 'mpmc.web.examResults';

export const isWebDemo = (): boolean => typeof (window as { mpmc?: unknown }).mpmc === 'undefined';

function compileMessage(): string {
  return [
    'This is the browser demo: there is no compiler here.',
    'Verify and Upload work in the installed Windows app, which carries the real arduino-cli + avr-gcc toolchain.',
    `Download: ${DOWNLOAD_URL}`,
    '',
    'هذه نسخة العرض في المتصفح ولا تحتوي على مترجم.',
    'التحقق والرفع يعملان في التطبيق المثبّت على ويندوز (مترجم أردوينو الحقيقي مضمّن فيه).',
  ].join('\n');
}

function webBridge(): MpmcBridge {
  return {
    compile: async () => ({ ok: false, output: compileMessage(), diagnostics: [], durationMs: 0 }),
    toolchainInfo: async () => ({ arduinoCliVersion: '', core: 'arduino:avr', fqbn: 'arduino:avr:mega', ok: false, error: 'browser demo (no compiler)' }),
    teacherStatus: async () => ({ unlocked: false, customPasscode: false, resultsDir: 'browser storage' }),
    teacherUnlock: async () => ({ ok: false, reason: 'missing', retryInSec: 0 }),
    teacherLock: async () => undefined,
    teacherSolution: async () => {
      throw new Error('no solutions in the browser demo');
    },
    teacherChangePasscode: async () => {
      throw new Error('no solutions in the browser demo');
    },
    examGetConfig: async () => {
      const raw = localStorage.getItem(CONFIG_KEY);
      return raw ? ({ ...DEFAULT_EXAM_CONFIG, ...(JSON.parse(raw) as ExamConfig) }) : { ...DEFAULT_EXAM_CONFIG };
    },
    examSetConfig: async (c: ExamConfig) => {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
    },
    examSave: async (r: ExamResult) => {
      const all = JSON.parse(localStorage.getItem(RESULTS_KEY) ?? '[]') as ExamResult[];
      all.push(r);
      localStorage.setItem(RESULTS_KEY, JSON.stringify(all));
      return { path: 'browser storage (localStorage)' };
    },
    examList: async () => [],
    examOpenFolder: async () => undefined,
  };
}

/** A strip under the header telling visitors what the demo can and cannot do. */
function addNotice(): void {
  const bar = document.createElement('div');
  bar.className = 'web-demo-bar';
  const text = document.createElement('span');
  const link = document.createElement('a');
  link.href = DOWNLOAD_URL;
  link.target = '_blank';
  link.rel = 'noopener';
  const render = (): void => {
    text.textContent = t('webDemoNotice');
    link.textContent = t('webDemoDownload');
  };
  render();
  onLangChange(render);
  bar.append(text, link);
  document.querySelector('.topbar')?.after(bar);
  document.body.classList.add('web-demo');
}

if (isWebDemo()) {
  (window as unknown as { mpmc: MpmcBridge }).mpmc = webBridge();
  addNotice();
}
