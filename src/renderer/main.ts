// must come first: in a plain browser it installs window.mpmc before anything below uses it
import { WEB_DEMO } from './webBridge';
import '../circuit/catalog';
import { BOARDS, BOARD_KINDS, boardDef, canonicalPinName, pinNameOf, type BoardKind } from '../circuit/boards';
import { hasDrawnPin } from '../circuit/geometry';
import { checkWiring, OK_MESSAGE, type CheckReport } from '../circuit/checker';
import { PART_DEFS, WIRE_COLORS, type Circuit, type PartParams } from '../circuit/parts';
import type { Warning } from '../circuit/solver';
import type { ExperimentPin } from '../experiments/catalog';
import type { PinSummary } from '../emulator/pinMonitor';
import { EXPERIMENTS, type Experiment } from '../experiments/catalog';
import { buildCustomExperiment, isCustom, nextCustomId, parseCustomList, toInput, type CustomExperiment } from '../experiments/custom';
import { formatRemaining, remainingMs, scoreExam, startSession, type ExamSession } from '../experiments/exam';
import { EXPECTED, idealWiring } from '../experiments/wiring';
import type { CompileResult, ExamConfig, ExamExperimentResult, ExamResult, MpmcBridge } from '../shared/ipc';
import type { BenchReport, FromWorker, ToWorker } from '../shared/simProtocol';
import { BuzzerAudio } from './audio';
import { createEditor, type Editor } from './editor';
import { boardThumbnail, setupInspector, setupPicker } from './partsUi';
import { choose } from './chooser';
import { applyI18n, getLang, onLangChange, otherLang, setLang, t, tm, type Msg } from './i18n';
import { PinPlotter } from './plotter';
import { renderSchematic } from './schematic';
import { renderSchematicDoc } from './schematicDraw';
import { openSchematicEditor, type SchematicEditorHandle } from './schematicEditor';
import { isEmptyDoc } from '../circuit/schematicDoc';
import { setupPhoneLink } from './phoneLink';
import { SOLUTIONS } from './solutions';
import { PHONE_APK_RELEASE_URL, PHONE_APK_URL } from '../shared/links';
import { qrEncode, qrSvg } from '../shared/qr';
import { WIRE_CSS } from './workbench/draw';
import { WorkbenchStore } from './workbench/store';
import { Workbench } from './workbench/workbench';
import { setupRegisters } from './registersUi';

declare global {
  interface Window {
    mpmc: MpmcBridge;
  }
}

const KEY_EXP = 'mpmc.exp';
const KEY_DONE = 'mpmc.done';
const KEY_EXAM = 'mpmc.exam.session';
const KEY_CUSTOM = 'mpmc.custom';
const PLOT_COLORS = ['#14b8a6', '#f59e0b', '#60a5fa', '#f472b6', '#a3e635'];

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`missing #${id}`);
  return el as T;
};

const btnVerify = $<HTMLButtonElement>('btn-verify');
const btnUpload = $<HTMLButtonElement>('btn-upload');
const btnStop = $<HTMLButtonElement>('btn-stop');
const sound = $<HTMLInputElement>('sound');
const pinCards = $<HTMLDivElement>('pin-cards');
const compileOutput = $<HTMLPreElement>('compile-output');
const serial = $<HTMLPreElement>('serial');
const autoscroll = $<HTMLInputElement>('autoscroll');
const status = $<HTMLSpanElement>('status');
const toolchain = $<HTMLSpanElement>('toolchain');
const simTime = $<HTMLElement>('sim-time');
const simSpeed = $<HTMLElement>('sim-speed');
const modeHint = $<HTMLDivElement>('mode-hint');
const benchWarn = $<HTMLDivElement>('bench-warn');
const wiringMsgs = $<HTMLDivElement>('wiring-msgs');
const roomLight = $<HTMLInputElement>('room-light');
const roomLightValue = $<HTMLSpanElement>('room-light-value');
const boardSelect = $<HTMLSelectElement>('board-select');
const runBadge = $<HTMLSpanElement>('run-badge');
const diagram = $<HTMLDivElement>('diagram');
const btnHold = $<HTMLButtonElement>('btn-hold');
const tabName = $<HTMLSpanElement>('tab-name');
const btnSolution = $<HTMLButtonElement>('btn-solution');
const btnAutowire = $<HTMLButtonElement>('btn-autowire');
const btnDiagram = $<HTMLButtonElement>('btn-diagram');
const btnTeacher = $<HTMLButtonElement>('btn-teacher');
const btnExam = $<HTMLButtonElement>('btn-exam');
const examBar = $<HTMLDivElement>('exam-bar');
const examTimer = $<HTMLElement>('exam-timer');

applyI18n();

// ---------------------------------------------------------------- editor
const editor: Editor = createEditor($<HTMLDivElement>('editor'), { lang: () => getLang(), fixLabel: () => t('quickFix') });

// ---------------------------------------------------------------- state
/** experiments made in the app ("تجربة جديدة"), kept on this computer */
let customs: CustomExperiment[] = parseCustomList(localStorage.getItem(KEY_CUSTOM));
const saveCustoms = (): void => localStorage.setItem(KEY_CUSTOM, JSON.stringify(customs));
const allExperiments = (): readonly Experiment[] => [...EXPERIMENTS, ...customs];
function expById(id: number): Experiment {
  const e = allExperiments().find((x) => x.id === id);
  if (!e) throw new Error(`No experiment ${id}`);
  return e;
}
/** built-ins show their id; custom ones continue the numbering after them */
const displayNo = (e: Experiment): number => (isCustom(e) ? EXPERIMENTS.length + customs.indexOf(e) + 1 : e.id);

let currentId = Number(localStorage.getItem(KEY_EXP) ?? '1') || 1;
if (!allExperiments().some((e) => e.id === currentId)) currentId = 1;
const done = new Set<number>(JSON.parse(localStorage.getItem(KEY_DONE) ?? '[]') as number[]);
/** experiments whose last wiring check passed / whose sketch ran, this session or earlier */
const wiringOk = new Set<number>();
const ranOk = new Set<number>();
/** the running exam, if any (persisted so a reload cannot escape it) */
let exam: ExamSession | null = null;

/** practice and exam work are stored under different keys so the exam starts clean */
const keyCircuit = (id: number, inExam = exam !== null): string => `${inExam ? 'mpmc.exam' : 'mpmc'}.circuit.${id}`;
const keySketch = (id: number, inExam = exam !== null): string => `${inExam ? 'mpmc.exam' : 'mpmc'}.sketch.${id}`;

function sketchTemplate(e: Experiment): string {
  return `// ${t('experiment')} ${displayNo(e)}: ${e.title.en}\n// ${e.title.ar}\n\nvoid setup() {\n  \n}\n\nvoid loop() {\n  \n}\n`;
}

function saveDone(): void {
  localStorage.setItem(KEY_DONE, JSON.stringify([...done]));
}

function markProgress(): void {
  if (exam) return;
  if (wiringOk.has(currentId) && ranOk.has(currentId) && !done.has(currentId)) {
    done.add(currentId);
    saveDone();
    renderSidebar();
    renderCard();
  }
}

const visibleExperiments = (): readonly Experiment[] => (exam ? EXPERIMENTS.filter((e) => exam!.experimentIds.includes(e.id)) : allExperiments());

function renderSidebar(): void {
  const list = $<HTMLUListElement>('exp-list');
  list.replaceChildren(
    ...visibleExperiments().map((e) => {
      const li = document.createElement('li');
      li.className = (e.id === currentId ? 'active ' : '') + (!exam && done.has(e.id) ? 'done ' : '') + (isCustom(e) ? 'custom' : '');
      li.dataset['id'] = String(e.id);
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = String(displayNo(e));
      const titles = document.createElement('div');
      const t1 = document.createElement('div');
      t1.className = 't1';
      t1.textContent = tm(e.title);
      const t2 = document.createElement('div');
      t2.className = 't2';
      t2.textContent = e.title[otherLang()];
      titles.append(t1, t2);
      const chk = document.createElement('span');
      chk.className = 'chk';
      chk.textContent = '✓';
      li.append(n, titles, chk);
      li.addEventListener('click', () => selectExperiment(e.id));
      return li;
    }),
  );
  if (!exam) {
    const li = document.createElement('li');
    li.className = 'add';
    li.id = 'exp-add';
    const n = document.createElement('span');
    n.className = 'n';
    n.textContent = '+';
    const titles = document.createElement('div');
    const t1 = document.createElement('div');
    t1.className = 't1';
    t1.textContent = t('newExperiment');
    titles.append(t1);
    li.append(n, titles);
    li.addEventListener('click', () => openCustomDialog(null));
    list.appendChild(li);
  }
}

/** the Arduino on the bench */
const currentBoard = (): BoardKind => store.circuit.board ?? 'mega';
function pinLabel(pin: number): string {
  return pinNameOf(pin, currentBoard());
}
/** experiment pins are written for the Mega (A0 = 54); map analog ones onto the bench board */
function expPin(p: ExperimentPin): number {
  return p.analogChannel !== undefined ? boardDef(currentBoard()).analogBase + p.analogChannel : p.pin;
}

function renderCard(): void {
  const e = expById(currentId);
  const custom = isCustom(e);
  $('exp-num').textContent = String(displayNo(e));
  $('exp-num').classList.toggle('custom', custom);
  $('exp-title').textContent = tm(e.title);
  $('exp-title-alt').textContent = e.title[otherLang()];
  $('exp-desc').textContent = tm(e.description);
  $('exp-parts').textContent = tm(e.partsList);
  $('exp-pins').textContent = e.pins.map((p) => `${pinLabel(expPin(p))} (${p.role})`).join(', ');
  $('exp-wiring').textContent = tm(e.wiring);
  const badge = $('exp-done');
  if (exam) {
    badge.hidden = false;
    badge.textContent = t('examExpOf', { i: exam.experimentIds.indexOf(e.id) + 1, n: exam.experimentIds.length });
  } else {
    badge.hidden = !done.has(e.id);
    badge.textContent = `✓ ${t('done')}`;
  }
  if (custom && !exam && !done.has(e.id)) {
    badge.hidden = false;
    badge.textContent = t('customBadge');
  }
  for (const b of document.querySelectorAll<HTMLButtonElement>('.custom-only')) b.hidden = !custom || exam !== null;
  tabName.textContent = `sketch_${e.slug.replace(/-/g, '_')}.ino`;
  if (!diagram.hidden) diagram.replaceChildren(renderSchematic(e.id));
  applyModeRestrictions();
}

function setWiringMessage(text: string, cls = 'msgs muted'): void {
  wiringMsgs.textContent = text;
  wiringMsgs.className = cls;
}

let lastCheck: CheckReport | null = null;

function showCheck(rep: CheckReport | null): void {
  lastCheck = rep;
  if (!rep) {
    setWiringMessage(t('notChecked'));
    wb.setIssues([]);
    return;
  }
  wiringMsgs.replaceChildren();
  wiringMsgs.className = rep.ok ? 'msgs ok' : 'msgs err';
  const items: Msg[] = rep.ok ? [OK_MESSAGE] : rep.issues.map((i) => i.msg);
  for (const m of items) {
    const row = document.createElement('div');
    row.className = 'msg';
    const main = document.createElement('div');
    main.textContent = tm(m);
    const alt = document.createElement('div');
    alt.className = 'alt';
    alt.lang = otherLang();
    alt.dir = otherLang() === 'ar' ? 'rtl' : 'ltr';
    alt.textContent = m[otherLang()];
    row.append(main, alt);
    wiringMsgs.appendChild(row);
  }
  wb.setIssues(rep.issues.flatMap((i) => i.partIds));
}

// ---------------------------------------------------------------- workbench + worker
const store = new WorkbenchStore();
const worker = new Worker(new URL('./simWorker.ts', import.meta.url), { type: 'module' });
const send = (m: ToWorker): void => worker.postMessage(m);
const audio = new BuzzerAudio();
let currentMode = 'idle';

const wb = new Workbench($<SVGSVGElement & HTMLElement>('bench'), store, {
  onBench: (bench) => send({ type: 'setBench', bench }),
  onMode: (mode) => {
    currentMode = mode;
    renderModeHint();
  },
  onEvent: (partId, key, value) => send({ type: 'event', partId, key, value }),
  onView: (zoom) => {
    $('zoom-level').textContent = `${Math.round(zoom * 100)}%`;
  },
});

function renderModeHint(): void {
  modeHint.textContent = currentMode === 'place' ? t('hintPlace') : currentMode === 'wire' ? t('hintWire') : `${t('hintIdle')} ${t('hintIdleZoom')}`;
}

let circuitSendQueued = false;
/** the circuit the simulator has; selecting a part also emits a store change, and that must not rebuild the bench */
let lastSentCircuit = '';
function circuitChanged(): void {
  if (circuitSendQueued) return;
  circuitSendQueued = true;
  // a timer, not requestAnimationFrame: a covered or minimised window gets no
  // frames, and the bench must still reach the simulator (phone in hand, lab window behind)
  setTimeout(() => {
    circuitSendQueued = false;
    const json = JSON.stringify(store.circuit);
    if (json !== lastSentCircuit) {
      lastSentCircuit = json;
      send({ type: 'setCircuit', circuit: store.circuit });
      localStorage.setItem(keyCircuit(currentId), json);
    }
    $<HTMLButtonElement>('btn-undo').disabled = !store.canUndo;
    $<HTMLButtonElement>('btn-redo').disabled = !store.canRedo;
  });
}
store.onChange(circuitChanged);

function readCircuit(key: string): Circuit {
  try {
    const saved = localStorage.getItem(key);
    return saved ? (JSON.parse(saved) as Circuit) : { parts: [], wires: [] };
  } catch {
    return { parts: [], wires: [] };
  }
}

/** false until the first experiment is on screen: nothing to save before that */
let booted = false;

function selectExperiment(id: number): void {
  if (running) stopSim();
  if (booted) localStorage.setItem(keySketch(currentId), editor.getValue());
  currentId = id;
  localStorage.setItem(KEY_EXP, String(id));
  const e = expById(id);
  editor.setValue(localStorage.getItem(keySketch(id)) ?? sketchTemplate(e));
  editor.clearDiagnostics();
  store.replace(readCircuit(keyCircuit(id)));
  boardSelect.value = currentBoard();
  renderBoardButton();
  rebuildPinCards();
  diagram.hidden = true;
  showCheck(null);
  plotter.setSeries(e.pins.map((p, i) => ({ pin: expPin(p), label: `${pinLabel(expPin(p))} ${p.role}`, color: PLOT_COLORS[i % PLOT_COLORS.length]! })));
  renderSidebar();
  renderCard();
  phoneLink.setExperiment(e);
  if (e.phoneDistance) showPhonePanel(true); // the phone is part of this experiment: bring its panel up
  compileOutput.textContent = '';
  setStatus(t('ready'));
}

// parts bin (picker), inspector, zoom, board
const uiHost = {
  beginPlace: (kind: string, params: PartParams) => wb.beginPlace(kind, params),
  sendEvent: (partId: string, key: string, value: number) => send({ type: 'event', partId, key, value }),
};
setupPicker($('picker'), uiHost);
const inspector = setupInspector($('inspector'), store, wb, uiHost);
const phoneCard = $('phone-card');
const phoneLink = setupPhoneLink(phoneCard, {
  store,
  wb,
  host: uiHost,
  appendTerminal: (id, bytes) => inspector.appendTerminal(id, bytes),
  setRoomLight: (v) => {
    roomLight.value = String(v);
    applyRoomLight();
  },
});
// Header QR code: scan it with the phone to download the phone app; click for a big one.
const phoneQr = qrEncode(PHONE_APK_URL);
$('qr-mini').innerHTML = qrSvg(phoneQr);
$('btn-qr').addEventListener('click', () => {
  const overlay = document.createElement('div');
  overlay.className = 'chooser';
  overlay.setAttribute('role', 'dialog');
  const panel = document.createElement('div');
  panel.className = 'chooser-panel';
  const head = document.createElement('div');
  head.className = 'chooser-head';
  const title = document.createElement('h2');
  title.textContent = t('phoneQrTitle');
  const close = document.createElement('button');
  close.className = 'chooser-close';
  close.textContent = '✕';
  head.append(title, close);
  const body = document.createElement('div');
  body.className = 'qr-popup';
  body.innerHTML = qrSvg(phoneQr);
  const hint = document.createElement('div');
  hint.className = 'hint';
  hint.textContent = t('phoneQrHint');
  const linkLabel = document.createElement('div');
  linkLabel.className = 'hint';
  linkLabel.textContent = t('phoneQrLink');
  const url = document.createElement('div');
  url.className = 'qr-url';
  url.textContent = PHONE_APK_URL;
  const altLabel = document.createElement('div');
  altLabel.className = 'hint';
  altLabel.textContent = t('phoneQrAlt');
  const alt = document.createElement('div');
  alt.className = 'qr-url';
  alt.textContent = PHONE_APK_RELEASE_URL;
  body.append(hint, linkLabel, url, altLabel, alt);
  panel.append(head, body);
  overlay.appendChild(panel);
  const done = (): void => {
    overlay.remove();
    window.removeEventListener('keydown', onKey);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') done();
  };
  close.addEventListener('click', done);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) done();
  });
  window.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
});

function showPhonePanel(show: boolean): void {
  phoneCard.hidden = !show;
  $('btn-phone').classList.toggle('active', show);
}
$('btn-phone').addEventListener('click', () => showPhonePanel(phoneCard.hidden === true));
$('btn-zoom-in').addEventListener('click', () => wb.zoomBy(1.25));
$('btn-zoom-out').addEventListener('click', () => wb.zoomBy(1 / 1.25));
$('btn-zoom-fit').addEventListener('click', () => wb.zoomFit());
$('btn-zoom-board').addEventListener('click', () => wb.zoomBoard());
boardSelect.value = currentBoard();
const btnBoard = $<HTMLButtonElement>('btn-board');
const renderBoardButton = (): void => {
  btnBoard.textContent = `${BOARDS[currentBoard()].name} ▾`;
};
renderBoardButton();
btnBoard.addEventListener('click', () => {
  void choose<BoardKind>({
    title: t('chooseBoard'),
    current: currentBoard(),
    items: BOARD_KINDS.map((k) => ({ value: k, label: BOARDS[k].name, sub: `${BOARDS[k].chip} · ${BOARDS[k].digitalCount} I/O · ${BOARDS[k].analogCount} analog`, picture: boardThumbnail(k) })),
  }).then((k) => {
    if (k && k !== currentBoard()) {
      boardSelect.value = k;
      boardSelect.dispatchEvent(new Event('change'));
    }
  });
});
boardSelect.addEventListener('change', () => {
  const kind = boardSelect.value as BoardKind;
  if (!BOARD_KINDS.includes(kind)) return;
  if (running) stopSim();
  store.setBoard(kind, (name) => hasDrawnPin(name, kind) || hasDrawnPin(canonicalPinName(name, kind), kind));
  rebuildPinCards();
  renderCard();
  renderBoardButton();
  setStatus(t('boardChanged', { b: BOARDS[kind].name }));
});
{
  const sw = $<HTMLDivElement>('swatches');
  for (const c of WIRE_COLORS) {
    const s = document.createElement('button');
    s.className = 'swatch' + (c === wb.wireColor ? ' active' : '');
    s.style.background = WIRE_CSS[c];
    s.title = `${c} wire`;
    s.dataset['color'] = c;
    s.addEventListener('click', () => {
      wb.wireColor = c;
      for (const x of sw.children) x.classList.toggle('active', x === s);
      if (store.selection?.kind === 'wire') store.recolorWire(store.selection.id, c);
    });
    sw.appendChild(s);
  }
}
$('btn-undo').addEventListener('click', () => store.undo());
$('btn-redo').addEventListener('click', () => store.redo());
$('btn-rotate').addEventListener('click', () => {
  if (store.selection?.kind === 'part') store.rotatePart(store.selection.id);
});
$('btn-delete').addEventListener('click', () => store.deleteSelected());
$('btn-unplug').addEventListener('click', () => {
  store.clear();
  showCheck(null);
});
btnAutowire.addEventListener('click', () => {
  if (exam) return;
  const e = expById(currentId);
  if (isCustom(e)) {
    if (!e.referenceCircuit) {
      setWiringMessage(t('customNoReference'));
      return;
    }
    store.replace(e.referenceCircuit);
    showCheck(null);
    setWiringMessage(t('customReferencePlaced'));
    return;
  }
  store.replace(idealWiring(currentId));
  showCheck(null);
  setWiringMessage(t('idealPlaced'));
});
$('btn-check').addEventListener('click', () => {
  const spec = EXPECTED[currentId];
  if (!spec) {
    setWiringMessage(t('customNoCheck'));
    return;
  }
  const rep = checkWiring(store.circuit, spec);
  showCheck(rep);
  if (rep.ok) {
    wiringOk.add(currentId);
    markProgress();
  }
});
/** the schematic editor while it is open (DEV handle for the smoke test) */
let schematicEditor: SchematicEditorHandle | null = null;
/** a custom experiment's own diagram: open the editor when it has none, else show it with an Edit button */
function openCustomDiagram(e: CustomExperiment, edit = false): void {
  if (edit || isEmptyDoc(e.schematic)) {
    schematicEditor = openSchematicEditor({
      title: t('schEditorTitle', { title: tm(e.title) }),
      doc: e.schematic ?? null,
      onSave: (doc) => {
        e.schematic = doc;
        customs = customs.map((c) => (c.id === e.id ? e : c));
        saveCustoms();
        setWiringMessage(t('schSaved'));
        diagram.hidden = false;
        showCustomDiagram(e);
      },
      onClose: () => {
        schematicEditor = null;
      },
    });
    return;
  }
  diagram.hidden = !diagram.hidden;
  if (!diagram.hidden) showCustomDiagram(e);
}
function showCustomDiagram(e: CustomExperiment): void {
  const edit = document.createElement('button');
  edit.className = 'small sch-edit-btn';
  edit.id = 'btn-edit-diagram';
  edit.textContent = t('schEdit');
  edit.addEventListener('click', () => openCustomDiagram(e, true));
  diagram.replaceChildren(renderSchematicDoc(e.schematic!), edit);
  diagram.scrollIntoView({ block: 'nearest' });
}
btnDiagram.addEventListener('click', () => {
  if (exam && !exam.config.allowDiagram) return;
  const e = expById(currentId);
  if (isCustom(e)) {
    openCustomDiagram(e);
    return;
  }
  diagram.hidden = !diagram.hidden;
  if (!diagram.hidden) diagram.replaceChildren(renderSchematic(currentId));
});
$('btn-new').addEventListener('click', () => {
  editor.setValue(sketchTemplate(expById(currentId)));
  editor.clearDiagnostics();
});
/** Solution = the reference wiring on the breadboard + the solution code in the editor (everyone, not in an exam) */
btnSolution.addEventListener('click', () => {
  if (exam) return;
  const e = expById(currentId);
  if (isCustom(e)) {
    if (!e.referenceCircuit && !e.solution) {
      setStatus(t('customNoSolution'));
      return;
    }
    if (e.referenceCircuit) store.replace(e.referenceCircuit);
    if (e.solution) editor.setValue(e.solution);
    editor.clearDiagnostics();
    showCheck(null);
    setStatus(t('solutionPlaced'));
    return;
  }
  store.replace(idealWiring(e.id));
  editor.setValue(SOLUTIONS[e.id] ?? sketchTemplate(e));
  editor.clearDiagnostics();
  showCheck(null);
  setWiringMessage(t('idealPlaced'));
  setStatus(t('solutionPlaced'));
});
$('btn-lang').addEventListener('click', () => setLang(otherLang()));
onLangChange(() => {
  editor.relint();
  renderSidebar();
  renderCard();
  renderModeHint();
  if (lastCheck) showCheck(lastCheck);
  else setWiringMessage(t('notChecked'));
  for (const c of cards.values()) if (c.root.classList.contains('input')) c.lvl.textContent = t('input');
  applyModeRestrictions();
  renderExamBar();
});

function applyRoomLight(): void {
  const v = Number(roomLight.value);
  roomLightValue.textContent = `${Math.round(v * 100)}%`;
  wb.setRoomLight(v);
}
roomLight.addEventListener('input', applyRoomLight);
applyRoomLight();

sound.addEventListener('change', () => audio.setEnabled(sound.checked));

function holdButton(down: boolean): void {
  btnHold.classList.toggle('pressed', down);
  wb.pressAnyButton(down);
}
btnHold.addEventListener('mousedown', () => holdButton(true));
btnHold.addEventListener('mouseup', () => holdButton(false));
btnHold.addEventListener('mouseleave', () => {
  if (btnHold.classList.contains('pressed')) holdButton(false);
});

const inEditor = (): boolean => {
  const a = document.activeElement as HTMLElement | null;
  return !!a && (a.closest('.editor') !== null || a.closest('dialog') !== null || a.tagName === 'SELECT' || a.tagName === 'INPUT');
};
window.addEventListener('keydown', (e) => {
  if (inEditor()) return;
  if (e.code === 'Space') {
    if (!e.repeat) holdButton(true);
    e.preventDefault();
    return;
  }
  if (wb.onKey(e)) e.preventDefault();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && !inEditor()) {
    holdButton(false);
    e.preventDefault();
  }
});

// ---------------------------------------------------------------- views: Board / Code / Registers
type View = 'board' | 'code' | 'registers';
const VIEWS: Record<View, { pane: HTMLElement; tab: HTMLElement }> = {
  board: { pane: $('pane-board'), tab: $('view-board') },
  code: { pane: $('pane-code'), tab: $('view-code') },
  registers: { pane: $('pane-registers'), tab: $('view-registers') },
};
const runRow = document.querySelector<HTMLElement>('.run-row')!;
let view: View = 'board';
const registers = setupRegisters(VIEWS.registers.pane);

/** Show one full-size pane; the Arduino run buttons live in the view bar and work from Board and Code. */
function setView(v: View): void {
  view = v;
  for (const [k, { pane, tab }] of Object.entries(VIEWS)) {
    const on = k === v;
    pane.hidden = !on;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', String(on));
  }
  runRow.hidden = v === 'registers';
  localStorage.setItem('mpmc.view', v);
  if (v === 'code') editor.focus();
  if (v === 'registers') registers.shown();
}
for (const k of Object.keys(VIEWS) as View[]) VIEWS[k].tab.addEventListener('click', () => setView(k));
{
  const saved = localStorage.getItem('mpmc.view');
  setView(saved === 'code' || saved === 'registers' ? saved : 'board');
}

// ---------------------------------------------------------------- pin cards + plotter
interface Card {
  root: HTMLDivElement;
  lamp: HTMLSpanElement;
  lvl: HTMLSpanElement;
  meta: HTMLSpanElement;
}
const cards = new Map<number, Card>();
function rebuildPinCards(): void {
  cards.clear();
  pinCards.replaceChildren();
  const b = boardDef(currentBoard());
  for (const pin of [8, 9, 10, 11, 12, 13, b.analogBase]) {
    const root = document.createElement('div');
    root.className = 'pin-card';
    root.id = `pin-card-${pin}`;
    const lamp = document.createElement('span');
    lamp.className = 'lamp';
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = pinLabel(pin);
    const lvl = document.createElement('span');
    lvl.className = 'lvl';
    lvl.textContent = '—';
    const meta = document.createElement('span');
    meta.className = 'meta';
    root.append(lamp, name, lvl, meta);
    pinCards.appendChild(root);
    cards.set(pin, { root, lamp, lvl, meta });
  }
}
rebuildPinCards();

const plotter = new PinPlotter($<HTMLCanvasElement>('plot'));

/** the board's TX LED flashes while Serial is sending (bytes arrive in flushes, so each flush is one flash) */
let txLedTimer = 0;
function blinkTxLed(): void {
  const led = document.getElementById('mega-ledtx');
  if (!led) return;
  led.classList.add('lit');
  window.clearTimeout(txLedTimer);
  txLedTimer = window.setTimeout(() => led.classList.remove('lit'), 120);
}

function lampColor(duty: number): string {
  const b = Math.max(0, Math.min(1, duty));
  return `rgb(${Math.round(60 + 195 * b)}, ${Math.round(40 + 60 * b)}, ${Math.round(40 + 10 * b)})`;
}

const inputInfo = new Map<number, { volts: number; floating: boolean }>();

function renderPinStats(tUs: number, pins: PinSummary[]): void {
  const plotValues = new Map<number, number>();
  for (const s of pins) {
    const inp = inputInfo.get(s.pin);
    const duty = s.level === 'input' ? 0 : s.duty;
    plotValues.set(s.pin, s.level === 'input' ? (inp ? (inp.volts / 5) * 255 : 0) : duty * 255);
    const c = cards.get(s.pin);
    if (!c) continue;
    c.lamp.style.background = lampColor(duty);
    c.root.classList.toggle('input', s.level === 'input');
    c.lvl.textContent = s.level === 'input' ? t('input') : s.level.toUpperCase();
    if (s.level === 'input' && inp) {
      c.meta.textContent = inp.floating ? t('floating') : `${inp.volts.toFixed(2)} V`;
      c.root.classList.toggle('floating', inp.floating);
    } else {
      c.root.classList.remove('floating');
      if (s.frequencyHz >= 20) {
        c.meta.textContent = `${Math.round(duty * 100)}% · ${s.frequencyHz >= 1000 ? (s.frequencyHz / 1000).toFixed(2) + ' kHz' : Math.round(s.frequencyHz) + ' Hz'}`;
      } else if (s.level === 'input') {
        c.meta.textContent = t('notDriven');
      } else {
        c.meta.textContent = `${Math.round(duty * 100)}%`;
      }
    }
    if (s.pin === 13) {
      const led13 = document.getElementById('mega-led13');
      if (led13) led13.style.fill = lampColor(duty);
    }
  }
  plotter.push(tUs / 1e6, plotValues);
}

function warningText(w: Warning): string {
  switch (w.kind) {
    case 'short-5v-gnd':
      return t('warnShort');
    case 'pin-overcurrent':
      return t('warnPinOver', { p: pinLabel(w.pin), mA: w.milliamps.toFixed(0) });
    case 'led-overcurrent':
      return t('warnLedOver', { mA: w.milliamps.toFixed(0) });
  }
}

function renderBench(r: BenchReport): void {
  wb.setBrightness(r.leds);
  audio.update(r.buzzers);
  inputInfo.clear();
  for (const i of r.inputs) inputInfo.set(i.pin, { volts: i.volts, floating: i.floating });
  if (r.burnedNow.length) store.setBurned(r.burnedNow);
  const texts = r.warnings.map(warningText);
  const burnedLeds = store.circuit.parts.filter((p) => p.kind === 'led' && p.burned);
  if (burnedLeds.length && !r.warnings.some((w) => w.kind === 'led-overcurrent')) {
    texts.push(`${burnedLeds.length} ${t('burnedLed')}`);
  }
  for (const i of r.inputs) if (i.floating) texts.push(t('warnFloating', { p: pinLabel(i.pin) }));
  for (const id of r.unpowered) {
    const p = store.part(id);
    if (p) texts.push(t('warnUnpowered', { part: tm(PART_DEFS[p.kind]!.label) }));
  }
  benchWarn.hidden = texts.length === 0;
  benchWarn.replaceChildren(...texts.map((x) => Object.assign(document.createElement('div'), { textContent: x })));
}

// ---------------------------------------------------------------- run control
let running = false;

function setStatus(text: string, kind: 'ok' | 'err' | '' = ''): void {
  status.textContent = text;
  status.className = kind ? `status-${kind}` : '';
}

function setRunning(r: boolean): void {
  running = r;
  btnStop.disabled = !r;
  btnUpload.disabled = r;
  btnVerify.disabled = r;
  runBadge.textContent = r ? t('running') : t('notRunning');
  runBadge.classList.toggle('on', r);
  if (!r) audio.silenceAll();
}

function stopSim(): void {
  send({ type: 'stop' });
  setRunning(false);
  setStatus(t('stopped'));
}

worker.onmessage = (ev: MessageEvent<FromWorker>) => {
  const m = ev.data;
  switch (m.type) {
    case 'loaded':
      setStatus(t('loadedRunning'), 'ok');
      break;
    case 'pinstats':
      renderPinStats(m.tUs, m.pins);
      break;
    case 'modules':
      wb.setReports(m.reports);
      for (const [id, r] of Object.entries(m.reports)) {
        const rx = r['rx'];
        if (Array.isArray(rx) && rx.length) {
          inspector.appendTerminal(id, rx as number[]);
          phoneLink.onModuleRx(id, rx as number[]);
        }
      }
      break;
    case 'bench':
      renderBench(m.report);
      break;
    case 'serial': {
      blinkTxLed();
      serial.textContent += m.text;
      if (serial.textContent && serial.textContent.length > 200_000) {
        serial.textContent = serial.textContent.slice(-150_000);
      }
      if (autoscroll.checked) serial.scrollTop = serial.scrollHeight;
      break;
    }
    case 'stats':
      simTime.textContent = `${m.simTime.toFixed(3)} s`;
      simSpeed.textContent = m.running ? t('realTime', { x: m.speed.toFixed(2) }) : t('stopped');
      if (!m.running && running) setRunning(false);
      break;
    case 'error':
      setStatus(t('emulatorError', { m: m.message }), 'err');
      setRunning(false);
      break;
  }
};

// ---------------------------------------------------------------- compile / run
function showCompileResult(r: CompileResult): void {
  compileOutput.textContent = '';
  const frag = document.createDocumentFragment();
  if (r.ok) {
    const ok = document.createElement('span');
    ok.className = 'ok';
    ok.textContent = `${t('doneCompiling', { s: (r.durationMs / 1000).toFixed(1) })}\n`;
    frag.appendChild(ok);
    frag.appendChild(document.createTextNode(r.sizeReport ?? ''));
  } else {
    for (const d of r.diagnostics.filter((d) => d.severity === 'error')) {
      const line = document.createElement('span');
      line.className = 'err';
      line.textContent = `sketch.ino:${d.line}:${d.column}: error: ${d.message}\n`;
      frag.appendChild(line);
    }
    frag.appendChild(document.createTextNode('\n' + r.output));
  }
  compileOutput.appendChild(frag);
  editor.setDiagnostics(r.diagnostics.filter((d) => d.severity === 'error').map((d) => ({ line: d.line, column: d.column, message: d.message })));
}

function examProgress(id: number): { compiled: boolean; ran: boolean } {
  if (!exam) return { compiled: false, ran: false };
  return (exam.progress[id] ??= { compiled: false, ran: false });
}

async function compile(): Promise<CompileResult | null> {
  setStatus(t('compiling'));
  compileOutput.textContent = '…';
  localStorage.setItem(keySketch(currentId), editor.getValue());
  try {
    const r = await window.mpmc.compile(editor.getValue(), BOARDS[currentBoard()].fqbn);
    showCompileResult(r);
    if (!r.ok) {
      const n = r.diagnostics.filter((d) => d.severity === 'error').length;
      // the browser demo has no compiler at all: say so instead of "0 errors"
      setStatus(WEB_DEMO ? t('webDemoNoCompiler') : t('compileFailed', { n }), 'err');
      setView('code');
      return null;
    }
    setStatus(t('compiledIn', { s: (r.durationMs / 1000).toFixed(1) }), 'ok');
    if (exam) {
      examProgress(currentId).compiled = true;
      saveExam();
    }
    return r;
  } catch (err) {
    setStatus(t('compilerError', { m: err instanceof Error ? err.message : String(err) }), 'err');
    return null;
  }
}

btnVerify.addEventListener('click', () => void compile());

btnUpload.addEventListener('click', async () => {
  btnUpload.disabled = true;
  btnVerify.disabled = true;
  const r = await compile();
  if (!r?.hex) {
    btnUpload.disabled = false;
    btnVerify.disabled = false;
    return;
  }
  serial.textContent = '';
  simTime.textContent = '0.000 s';
  simSpeed.textContent = '—';
  plotter.clear();
  send({ type: 'load', hex: r.hex });
  send({ type: 'start' });
  setRunning(true);
  if (exam) {
    examProgress(currentId).ran = true;
    saveExam();
  } else {
    ranOk.add(currentId);
    markProgress();
  }
});

btnStop.addEventListener('click', stopSim);

$('btn-serial-clear').addEventListener('click', () => {
  serial.textContent = '';
});

// ---------------------------------------------------------------- teacher dialog (exam settings + results)
const dlgTeacher = $<HTMLDialogElement>('dlg-teacher');

/** buttons and panels that depend on exam state */
function applyModeRestrictions(): void {
  document.body.classList.toggle('exam', exam !== null);
  btnSolution.title = t('solutionNote');
  btnSolution.hidden = exam !== null;
  const custom = isCustom(expById(currentId));
  btnAutowire.disabled = exam !== null;
  btnAutowire.title = exam ? t('examAutoWireOff') : custom ? t('customUseBench') : '';
  btnDiagram.disabled = exam !== null && !exam.config.allowDiagram;
  btnDiagram.title = exam && !exam.config.allowDiagram ? t('examDiagramOff') : custom ? t('customDrawDiagram') : '';
  $<HTMLButtonElement>('btn-check').disabled = custom;
  $<HTMLButtonElement>('btn-check').title = custom ? t('customNoCheck') : '';
  btnExam.hidden = exam !== null;
  examBar.hidden = exam === null;
}

async function openTeacherDialog(): Promise<void> {
  renderExamConfig(await window.mpmc.examGetConfig());
  await renderResults();
  dlgTeacher.showModal();
}
btnTeacher.addEventListener('click', () => void openTeacherDialog());

function renderExamConfig(c: ExamConfig): void {
  const list = $<HTMLDivElement>('exam-exp-list');
  list.replaceChildren(
    ...EXPERIMENTS.map((e) => {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = String(e.id);
      cb.checked = c.experimentIds.includes(e.id);
      const span = document.createElement('span');
      span.textContent = `${e.id}. ${tm(e.title)}`;
      label.append(cb, span);
      return label;
    }),
  );
  $<HTMLInputElement>('exam-pick').value = String(c.pick);
  $<HTMLInputElement>('exam-minutes').value = String(c.minutes);
  $<HTMLInputElement>('exam-allow-diagram').checked = c.allowDiagram;
  $('exam-save-msg').textContent = '';
}

function readExamConfig(): ExamConfig {
  const ids = [...$<HTMLDivElement>('exam-exp-list').querySelectorAll<HTMLInputElement>('input:checked')].map((i) => Number(i.value));
  return {
    experimentIds: ids,
    pick: Number($<HTMLInputElement>('exam-pick').value) || 0,
    minutes: Number($<HTMLInputElement>('exam-minutes').value) || 45,
    allowDiagram: $<HTMLInputElement>('exam-allow-diagram').checked,
  };
}
$('btn-save-exam').addEventListener('click', async () => {
  await window.mpmc.examSetConfig(readExamConfig());
  renderExamConfig(await window.mpmc.examGetConfig());
  $('exam-save-msg').textContent = t('saved');
});

async function renderResults(): Promise<void> {
  const box = $<HTMLDivElement>('results-list');
  const rows = await window.mpmc.examList();
  if (!rows.length) {
    box.replaceChildren(Object.assign(document.createElement('div'), { className: 'empty', textContent: t('noResults') }));
    return;
  }
  const table = document.createElement('table');
  const head = table.createTHead().insertRow();
  for (const k of ['date', 'student', 'studentId', 'experiments', 'score'] as const) {
    const th = document.createElement('th');
    th.textContent = t(k);
    head.appendChild(th);
  }
  const body = table.createTBody();
  for (const r of rows) {
    const tr = body.insertRow();
    tr.insertCell().textContent = new Date(r.endedAt).toLocaleString();
    tr.insertCell().textContent = r.student.name;
    tr.insertCell().textContent = r.student.id;
    tr.insertCell().textContent = r.experimentIds.join(', ');
    tr.insertCell().textContent = `${r.score.total}/${r.score.max}${r.submitted === 'timeout' ? ' ⏱' : ''}`;
  }
  box.replaceChildren(table);
}
$('btn-results-refresh').addEventListener('click', () => void renderResults());
$('btn-results-folder').addEventListener('click', () => void window.mpmc.examOpenFolder());

// ---------------------------------------------------------------- exam mode
const dlgExamStart = $<HTMLDialogElement>('dlg-exam-start');
const dlgExamDone = $<HTMLDialogElement>('dlg-exam-done');
let examConfigForStart: ExamConfig | null = null;
let examTick: number | null = null;
let submitting = false;

function saveExam(): void {
  if (exam) localStorage.setItem(KEY_EXAM, JSON.stringify(exam));
  else localStorage.removeItem(KEY_EXAM);
}

function renderExamBar(): void {
  if (!exam) return;
  $('exam-student').textContent = `${exam.student.name} · ${exam.student.id}`;
  const ms = remainingMs(exam);
  examTimer.textContent = formatRemaining(ms);
  examTimer.parentElement!.classList.toggle('low', ms < 5 * 60_000);
}

btnExam.addEventListener('click', async () => {
  examConfigForStart = await window.mpmc.examGetConfig();
  const n = examConfigForStart.pick > 0 ? Math.min(examConfigForStart.pick, examConfigForStart.experimentIds.length) : examConfigForStart.experimentIds.length;
  $('exam-intro').textContent = t('examIntro', { n, m: examConfigForStart.minutes });
  $('exam-start-error').textContent = '';
  dlgExamStart.showModal();
  $<HTMLInputElement>('student-name').focus();
});

$('btn-start-exam').addEventListener('click', () => {
  const name = $<HTMLInputElement>('student-name').value.trim();
  const id = $<HTMLInputElement>('student-id').value.trim();
  if (!name || !id || !examConfigForStart) {
    $('exam-start-error').textContent = t('fillStudent');
    return;
  }
  dlgExamStart.close();
  beginExam(startSession({ name, id }, examConfigForStart));
});

function beginExam(session: ExamSession): void {
  if (running) stopSim();
  // keep the practice sketch of the current experiment before switching key spaces
  if (!exam) localStorage.setItem(keySketch(currentId, false), editor.getValue());
  exam = session;
  saveExam();
  applyModeRestrictions();
  renderExamBar();
  if (examTick !== null) clearInterval(examTick);
  examTick = window.setInterval(() => {
    if (!exam) return;
    renderExamBar();
    if (remainingMs(exam) <= 0) void submitExam('timeout');
  }, 1000);
  selectExperiment(exam.experimentIds[0]!);
}

async function submitExam(reason: ExamResult['submitted']): Promise<void> {
  if (!exam || submitting) return;
  submitting = true;
  if (examTick !== null) clearInterval(examTick);
  examTick = null;
  if (running) stopSim();
  localStorage.setItem(keySketch(currentId), editor.getValue());
  const session = exam;
  const experiments: ExamExperimentResult[] = session.experimentIds.map((id) => {
    const circuit = readCircuit(keyCircuit(id, true));
    const spec = EXPECTED[id];
    const rep = spec ? checkWiring(circuit, spec) : null;
    const p = session.progress[id] ?? { compiled: false, ran: false };
    return {
      id,
      wiringOk: rep?.ok ?? false,
      issues: rep ? rep.issues.map((i) => i.msg.en) : [],
      compiled: p.compiled,
      ran: p.ran,
      sketch: localStorage.getItem(keySketch(id, true)) ?? '',
      circuit,
    };
  });
  const result: ExamResult = {
    student: session.student,
    startedAt: session.startedAt,
    endedAt: new Date().toISOString(),
    submitted: reason,
    config: session.config,
    experiments,
    score: scoreExam(experiments),
    appVersion: __APP_VERSION__,
  };
  let pathLine: string;
  try {
    pathLine = t('savedTo', { p: (await window.mpmc.examSave(result)).path });
  } catch (err) {
    pathLine = t('saveFailed', { m: err instanceof Error ? err.message : String(err) });
  }
  // leave exam mode: forget the exam work and return to the practice state
  for (const id of session.experimentIds) {
    localStorage.removeItem(keyCircuit(id, true));
    localStorage.removeItem(keySketch(id, true));
  }
  exam = null;
  saveExam();
  submitting = false;
  applyModeRestrictions();
  selectExperiment(currentId);
  const n = experiments.length;
  $('exam-done-reason').textContent = reason === 'timeout' ? t('examTimeout') : '';
  $('exam-done-score').textContent = t('scoreLine', { w: result.score.wiring, r: result.score.run, n, t: result.score.total, max: result.score.max });
  $('exam-done-path').textContent = pathLine;
  dlgExamDone.showModal();
}

$('btn-submit-exam').addEventListener('click', () => {
  if (confirm(t('confirmSubmit'))) void submitExam('manual');
});

// ---------------------------------------------------------------- custom experiments
const dlgCustom = $<HTMLDialogElement>('dlg-custom');
/** id being edited, or null when creating */
let editingCustomId: number | null = null;
const customField = (id: string): HTMLInputElement | HTMLTextAreaElement => $<HTMLInputElement | HTMLTextAreaElement>(id);

function openCustomDialog(id: number | null): void {
  if (exam) return;
  editingCustomId = id;
  const existing = id === null ? null : customs.find((c) => c.id === id) ?? null;
  const v = existing ? toInput(existing) : { titleAr: '', titleEn: '', descAr: '', descEn: '', parts: '', pins: '', wiring: '' };
  customField('custom-title-ar').value = v.titleAr;
  customField('custom-title-en').value = v.titleEn;
  customField('custom-desc-ar').value = v.descAr;
  customField('custom-desc-en').value = v.descEn;
  customField('custom-parts').value = v.parts;
  customField('custom-pins').value = v.pins;
  customField('custom-wiring').value = v.wiring;
  $<HTMLInputElement>('custom-use-bench').checked = false;
  $<HTMLInputElement>('custom-use-sketch').checked = false;
  $('custom-error').textContent = '';
  $('custom-heading').textContent = existing ? t('editExperimentTitle') : t('newExperiment');
  dlgCustom.showModal();
  customField('custom-title-ar').focus();
}

function saveCustomDialog(): void {
  const input = {
    titleAr: customField('custom-title-ar').value,
    titleEn: customField('custom-title-en').value,
    descAr: customField('custom-desc-ar').value,
    descEn: customField('custom-desc-en').value,
    parts: customField('custom-parts').value,
    pins: customField('custom-pins').value,
    wiring: customField('custom-wiring').value,
  };
  if (!input.titleAr.trim() && !input.titleEn.trim()) {
    $('custom-error').textContent = t('customTitleRequired');
    return;
  }
  const existing = editingCustomId === null ? null : customs.find((c) => c.id === editingCustomId) ?? null;
  const e = buildCustomExperiment(input, existing?.id ?? nextCustomId(allExperiments()));
  if (existing) {
    e.createdAt = existing.createdAt;
    if (existing.referenceCircuit) e.referenceCircuit = existing.referenceCircuit;
    if (existing.solution) e.solution = existing.solution;
    if (existing.schematic) e.schematic = existing.schematic;
  }
  if ($<HTMLInputElement>('custom-use-bench').checked) e.referenceCircuit = structuredClone(store.circuit);
  if ($<HTMLInputElement>('custom-use-sketch').checked) e.solution = editor.getValue();
  if (existing) customs = customs.map((c) => (c.id === existing.id ? e : c));
  else customs = [...customs, e];
  saveCustoms();
  dlgCustom.close();
  if (existing && existing.id === currentId) {
    // keep the student's sketch/circuit; just redraw the card and plot series
    renderSidebar();
    renderCard();
    plotter.setSeries(e.pins.map((p, i) => ({ pin: expPin(p), label: `${pinLabel(expPin(p))} ${p.role}`, color: PLOT_COLORS[i % PLOT_COLORS.length]! })));
  } else {
    selectExperiment(e.id);
  }
  setStatus(t('customSaved'));
}

function deleteCustom(id: number): void {
  if (!customs.some((c) => c.id === id)) return;
  if (!confirm(t('confirmDeleteExperiment'))) return;
  customs = customs.filter((c) => c.id !== id);
  saveCustoms();
  for (const inExam of [false, true]) {
    localStorage.removeItem(keyCircuit(id, inExam));
    localStorage.removeItem(keySketch(id, inExam));
  }
  done.delete(id);
  saveDone();
  if (currentId === id) {
    booted = false; // nothing of the deleted experiment should be written back
    selectExperiment(EXPERIMENTS[0]!.id);
    booted = true;
  } else {
    renderSidebar();
  }
}

$('btn-save-custom').addEventListener('click', saveCustomDialog);
$('btn-edit-exp').addEventListener('click', () => openCustomDialog(currentId));
$('btn-delete-exp').addEventListener('click', () => deleteCustom(currentId));

// dev-only handle for the CDP smoke test (scripts/smoke-cdp.mjs)
if (import.meta.env.DEV) {
  (window as unknown as { __mpmc: unknown }).__mpmc = {
    store, wb, idealWiring, selectExperiment, editor, beginExam, submitExam, getExam: () => exam, setView, getView: () => view,
    openCustomDialog, saveCustomDialog, deleteCustom, getCustoms: () => customs, registers, schematic: () => schematicEditor,
  };
}

void window.mpmc.toolchainInfo().then((info) => {
  toolchain.textContent = info.ok
    ? `arduino-cli ${info.arduinoCliVersion} · ${info.core} · ${info.fqbn} · avr8js`
    : `Toolchain missing: ${info.error ?? ''}`;
});

// ---------------------------------------------------------------- boot
setLang(getLang());
{
  const saved = localStorage.getItem(KEY_EXAM);
  if (saved) {
    try {
      exam = JSON.parse(saved) as ExamSession;
    } catch {
      exam = null;
    }
  }
}
if (exam) {
  if (!exam.experimentIds.includes(currentId)) currentId = exam.experimentIds[0]!;
  beginExam(exam);
  if (remainingMs(exam) <= 0) void submitExam('timeout');
} else {
  applyModeRestrictions();
  selectExperiment(currentId);
}
booted = true;
send({ type: 'setBench', bench: wb.bench });
