// Smoke test for the running dev app: drives the Electron window over the
// Chrome DevTools Protocol. Scenarios: 1 Blink on an auto-wired LED, 2 buzzer
// with a breadboard button (1 kHz on pin 9 while held), 3 pot → PWM
// brightness, 4 LED without resistor burns out, 5 button without pull-down
// floats, 6 live checker + compile error underlined, 7 Solution places wiring + code / exam settings,
// 8 exam mode (restricted UI, timer, result file), 9 a student-made
// experiment (create, reference wiring, edit, reload, delete), 10 an HC-SR04 module
// experiment end to end (bus, inspector slider), 11 HC-05 Bluetooth via SoftwareSerial,
// 13 a custom experiment's hand-drawn circuit diagram (editor, drag, wire, save, reopen),
// 14 a student-made register experiment (dialog, check, reload, edit, bad input, delete),
// 15 experiment 20, the phone station (HC-SR04 + HC-05 + I2C LCD + LDR night light; the beacon scanner starts by itself),
// 16 the WiFi phone link (a TCP "phone" from this script switches the LED of experiment 19),
// 12 the Registers tab (assemble the multiply program, run, step back, memory edit, check). Screenshots in .tmp/.
//
//   MPMC_REMOTE_DEBUG_PORT=9333 npm run dev     (in one terminal)
//   node scripts/smoke-cdp.mjs 9333 [--close]   (in another)
import { writeFileSync, mkdirSync } from 'node:fs';
import { connect } from 'node:net';

const port = process.argv[2] ?? '9333';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function findPage() {
  for (let i = 0; i < 120; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page' && !t.url.startsWith('devtools://'));
      if (page) return page;
    } catch {
      /* electron not up yet */
    }
    await sleep(500);
  }
  throw new Error('Electron window did not appear on the debug port');
}

const page = await findPage();
console.log('page:', page.url);
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res, rej) => {
  ws.onopen = res;
  ws.onerror = rej;
});

// On any failure still close the window (with --close) so no stray instance keeps the debug port.
process.on('unhandledRejection', (err) => {
  console.error('SMOKE CRASHED:', err instanceof Error ? err.message : err);
  if (process.argv.includes('--close')) {
    ws.send(JSON.stringify({ id: 999999, method: 'Runtime.evaluate', params: { expression: 'setTimeout(() => window.close(), 100); 0' } }));
  }
  setTimeout(() => process.exit(1), 500);
});

let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) {
    pending.get(msg.id)(msg);
    pending.delete(msg.id);
  }
};
const send = (method, params = {}) =>
  new Promise((res) => {
    const id = nextId++;
    pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
  });
const evaluate = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
  return r.result?.result?.value;
};
const screenshot = async (file) => {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  mkdirSync('.tmp', { recursive: true });
  writeFileSync(file, Buffer.from(shot.result.data, 'base64'));
  console.log('screenshot:', file);
};
const readUi = () =>
  evaluate(`({
    status: document.getElementById('status').textContent,
    serial: document.getElementById('serial').textContent,
    simTime: document.getElementById('sim-time').textContent,
    speed: document.getElementById('sim-speed').textContent,
    compile: document.getElementById('compile-output').textContent,
    pins: Object.fromEntries([...document.querySelectorAll('.pin-card')].map(c => [c.querySelector('.name').textContent, c.querySelector('.lvl').textContent + ' ' + c.querySelector('.meta').textContent])),
  })`);
const upload = async (predicate) => {
  await evaluate(`document.getElementById('btn-upload').click(); 'clicked'`);
  let ui = null;
  for (let i = 0; i < 90; i++) {
    await sleep(500);
    ui = await readUi();
    if (ui.status.startsWith('Compilation failed') || ui.status.startsWith('Compiler error')) break;
    if (predicate(ui)) break;
  }
  return ui;
};

// Wait for the renderer to be ready (toolchain line filled in). Clearing storage before the
// app page has loaded would hit the initial blank document (another origin) and do nothing.
const waitReady = async () => {
  for (let i = 0; i < 60; i++) {
    const t = await evaluate(`location.host === 'localhost:5173' ? (document.getElementById('toolchain')?.textContent ?? '') : ''`);
    if (t) return t;
    await sleep(500);
  }
  throw new Error('renderer did not become ready');
};
await waitReady();

// Start from a clean slate: forget saved circuits / sketches / language, reload.
await evaluate(`localStorage.clear(); 0`);
await send('Page.reload');
await sleep(2500);
console.log('toolchain:', await waitReady());

// --- Scenario 0: a fresh start shows the sketch template, and a saved sketch survives a reload
const boot0 = await evaluate(`window.__mpmc.editor.getValue()`);
await evaluate(`window.__mpmc.editor.setValue(['// keep me', 'void setup() {}', 'void loop() {}', ''].join(String.fromCharCode(10))); window.__mpmc.selectExperiment(2); window.__mpmc.selectExperiment(1); 0`);
await send('Page.reload');
await sleep(2500);
for (let i = 0; i < 60; i++) {
  if (await evaluate(`document.getElementById('toolchain')?.textContent ?? ''`)) break;
  await sleep(500);
}
const boot1 = await evaluate(`window.__mpmc.editor.getValue()`);
console.log('scenario 0:', JSON.stringify({ template: boot0.split('\n')[0], reloaded: boot1.split('\n')[0] }));
const ok0 = boot0.includes('void setup()') && boot0.includes('1: Blink an LED') && boot1.startsWith('// keep me');

// the UI defaults to Arabic; the checks below read English strings
const setLang = (lang) => evaluate(`(() => { if (document.documentElement.lang !== ${JSON.stringify(lang)}) document.getElementById('btn-lang').click(); return document.documentElement.lang + '/' + document.documentElement.dir; })()`);
console.log('lang:', await setLang('en'));

// Solutions are open to everyone: the Solution button places the reference wiring and loads the code.

/** number of built-in experiments in the sidebar */
const BUILTIN = 20;

const BLINK_DEMO = `void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);
  Serial.println("Blink started");
}
void loop() {
  digitalWrite(13, HIGH);
  Serial.println("LED ON");
  delay(1000);
  digitalWrite(13, LOW);
  Serial.println("LED OFF");
  delay(1000);
}
`;
/** select an experiment and load its solution (or the given code) into the editor */
const selectSketch = (id, code) =>
  evaluate(`(() => { window.__mpmc.selectExperiment(${id}); ${code ? `window.__mpmc.editor.setValue(${JSON.stringify(code)})` : `document.getElementById('btn-solution').click()`}; return document.getElementById('tab-name').textContent; })()`);

const click = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).click(); 'clicked'`);
const readBench = () =>
  evaluate(`({
    warn: document.getElementById('bench-warn').hidden ? '' : document.getElementById('bench-warn').textContent,
    msgs: document.getElementById('wiring-msgs').textContent,
    msgsClass: document.getElementById('wiring-msgs').className,
    leds: [...document.querySelectorAll('#bench .part.led')].map(g => ({ id: g.dataset.part, glow: Number(g.querySelector('.led-glow').style.opacity), burned: g.classList.contains('burned') })),
    parts: [...document.querySelectorAll('#bench .part')].map(g => g.dataset.part),
    wires: document.querySelectorAll('.wire-g').length,
  })`);
const pressCap = (down) =>
  evaluate(`(() => {
    const cap = document.querySelector('#bench [data-role="cap"]');
    if (!cap) return 'no button';
    if (${down}) cap.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0, clientX: 0, clientY: 0 }));
    else window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0 }));
    return 'ok';
  })()`);

// --- Scenario 1: Blink demo on the auto-wired LED --------------------------
await selectSketch(1, BLINK_DEMO);
await click('btn-autowire');
const b1 = await readBench();
console.log('scenario 1 bench:', b1.parts, 'wires:', b1.wires);
const s1 = await upload((ui) => ui.serial.includes('LED OFF\r\nLED ON\r\nLED OFF'));
console.log('scenario 1:', JSON.stringify({ status: s1.status, speed: s1.speed, pins: s1.pins }, null, 1));
// sample the LED glow a few times: it must be seen both on and off
const glows = new Set();
for (let i = 0; i < 12; i++) {
  glows.add((await readBench()).leds[0]?.glow > 0.3 ? 'on' : 'off');
  await sleep(200);
}
console.log('scenario 1 LED states seen:', [...glows]);
await screenshot('.tmp/smoke-blink.png');
const ok1 =
  s1.serial.includes('Blink started') && b1.wires === 2 && glows.has('on') && glows.has('off');

// --- Scenario 2: experiment 7, buzzer with button on the breadboard --------
await click('btn-stop');
await selectSketch(7);
await click('btn-autowire');
await click('btn-check');
const chk2 = await readBench();
console.log('scenario 2 check:', chk2.msgsClass, '|', chk2.msgs.trim().split('\n')[0]);
await upload((ui) => ui.status.startsWith('Program loaded') && parseFloat(ui.simTime) > 0.5);
await sleep(400);
const s2a = await readUi();
console.log('scenario 2 (released):', s2a.pins['D9'], '| D8:', s2a.pins['D8']);
console.log('press:', await pressCap(true));
await sleep(1200);
const s2b = await readUi();
console.log('scenario 2 (held):', s2b.pins['D9'], '| D8:', s2b.pins['D8']);
await screenshot('.tmp/smoke-buzzer.png');
await pressCap(false);
await sleep(600);
const s2c = await readUi();
console.log('scenario 2 (released again):', s2c.pins['D9'], '| D8:', s2c.pins['D8']);
const ok2 =
  chk2.msgsClass.includes('ok') &&
  /^LOW 0%$/.test(s2a.pins['D9']) &&
  /^input 0\.0\d V$/.test(s2a.pins['D8']) &&
  /^(LOW|HIGH) 50% · (99\d Hz|1\.0\d kHz)$/.test(s2b.pins['D9']) &&
  /^input (4\.9\d|5\.00) V$/.test(s2b.pins['D8']) &&
  /^LOW 0%$/.test(s2c.pins['D9']);

// --- Scenario 3: experiment 5, pot (mid position) → brightness --------------
await click('btn-stop');
await selectSketch(5);
await click('btn-autowire');
await upload((ui) => /Pot: 51\d/.test(ui.serial));
await sleep(400);
const s3 = await readUi();
const b3 = await readBench();
console.log('scenario 3:', s3.pins['D13'], '| A0:', s3.pins['A0'], '|', s3.serial.trim().split('\n').at(-1), '| glow', b3.leds[0]?.glow);
await screenshot('.tmp/smoke-pot.png');
const ok3 =
  /^(LOW|HIGH) (49|50|51)% · 97[67] Hz$/.test(s3.pins['D13']) &&
  /Pot: 51\d\s+Brightness: 12[78]/.test(s3.serial) &&
  b3.leds[0]?.glow > 0.3 && b3.leds[0]?.glow < 0.45;

// --- Scenario 4: LED without resistor burns; wiring check explains ---------
await click('btn-stop');
await selectSketch(1, BLINK_DEMO);
await evaluate(`(() => {
  const { store, idealWiring } = window.__mpmc;
  const c = idealWiring(1);
  const r = c.parts.find(p => p.kind === 'resistor');
  c.parts = c.parts.filter(p => p !== r);
  c.wires.push({ id: 'short', from: { type: 'hole', col: r.col, row: 'c' }, to: { type: 'hole', col: r.col + 3, row: 'c' }, color: 'red' });
  store.replace(c);
  return 'replaced';
})()`);
await click('btn-check');
const chk4 = await readBench();
console.log('scenario 4 check:', chk4.msgsClass, '|', chk4.msgs.trim().split('\n')[0]);
const s4 = await upload((ui) => ui.serial.includes('LED ON'));
await sleep(400);
const b4 = await readBench();
console.log('scenario 4 bench:', b4.warn.trim().split('\n')[0], '| burned:', b4.leds[0]?.burned);
await screenshot('.tmp/smoke-burn.png');
const ok4 = chk4.msgsClass.includes('err') && /No resistor in series/.test(chk4.msgs) && b4.leds[0]?.burned === true && /burned/.test(b4.warn);

// --- Scenario 5: button without pull-down → floating input ----------------
await click('btn-stop');
await selectSketch(2);
await evaluate(`(() => {
  const { store, idealWiring } = window.__mpmc;
  const c = idealWiring(2);
  c.parts = c.parts.filter(p => !(p.kind === 'resistor' && p.params.value === 10000));
  store.replace(c);
  return 'replaced';
})()`);
await click('btn-check');
const chk5 = await readBench();
const s5 = await upload((ui) => ui.status.startsWith('Program loaded') && parseFloat(ui.simTime) > 0.5);
const b5 = await readBench();
console.log('scenario 5:', chk5.msgs.trim().split('\n')[0], '| D8:', s5.pins['D8'], '|', b5.warn.trim().split('\n')[0]);
const ok5 = /Missing part: 10kΩ pull-down/.test(chk5.msgs) && /FLOATING/.test(s5.pins['D8']) && /floating/.test(b5.warn);
await click('btn-stop');

// --- Scenario 6: live checker underlines a missing ; before compiling; hover explains; quick fix repairs it
const BROKEN = `void setup() {
  pinMode(13, OUTPUT)
}
void loop() {
  digitalWrite(13, HIGH);
}
`;
await selectSketch(1, BROKEN);
await evaluate(`window.__mpmc.setView('code'); 0`); // the editor must be on screen for hovering
await sleep(900); // the live checker runs ~350 ms after the last edit
const s6live = await evaluate(`({
  marks: document.querySelectorAll('.cm-lintRange-error').length,
  gutter: document.querySelectorAll('.cm-lint-marker-error').length,
  text: document.querySelector('.cm-lintRange-error')?.textContent,
})`);
// hover the underlined text → tooltip with the note and the fix
await send('Page.bringToFront');
let s6hover = { tip: '', action: false };
for (let i = 0; i < 6 && !s6hover.action; i++) {
  // CodeMirror shows the note ~300 ms after the pointer rests on the underline; send the move both
  // as a real input event and as a DOM event (the window may not be the foreground window)
  const box = await evaluate(`(() => { const r = document.querySelector('.cm-lintRange-error').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x + (i % 2), y: box.y });
  await evaluate(`(() => { const el = document.querySelector('.cm-lintRange-error'); const r = el.getBoundingClientRect();
    for (const dx of [0, 1]) el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: r.left + r.width / 2 + dx, clientY: r.top + r.height / 2, buttons: 0 }));
    return 0; })()`);
  await sleep(800);
  s6hover = await evaluate(`({ tip: document.querySelector('.cm-tooltip-lint')?.textContent ?? '', action: !!document.querySelector('.cm-diagnosticAction') })`);
}
await screenshot('.tmp/smoke-livelint.png');
await evaluate(`document.querySelector('.cm-diagnosticAction')?.click(); 0`);
await sleep(900);
const s6fixed = await evaluate(`({ marks: document.querySelectorAll('.cm-lintRange-error').length, line2: window.__mpmc.editor.getValue().split(String.fromCharCode(10))[1] })`);
console.log('scenario 6 live:', JSON.stringify({ ...s6live, hover: s6hover.tip.slice(0, 80), action: s6hover.action, fixed: s6fixed }));
const ok6live = s6live.marks >= 1 && s6live.gutter >= 1 && /\)$/.test(s6live.text ?? '') && /Missing ;/.test(s6hover.tip) && /How to fix/.test(s6hover.tip) && s6hover.action && s6fixed.marks === 0 && s6fixed.line2 === '  pinMode(13, OUTPUT);';
// the compiler still has the last word
await selectSketch(1, BROKEN);
await click('btn-verify');
let s6 = null;
for (let i = 0; i < 40; i++) {
  await sleep(500);
  s6 = await evaluate(`({ status: document.getElementById('status').textContent, marks: document.querySelectorAll('.cm-lintRange-error').length, lines: document.querySelectorAll('.cm-gutterElement').length })`);
  if (/failed|error/i.test(s6.status)) break;
}
console.log('scenario 6:', JSON.stringify(s6));
await screenshot('.tmp/smoke-error.png');
const ok6 = ok6live && /Compilation failed: 1 error/.test(s6.status) && s6.marks >= 1 && s6.lines >= 6;

// --- Scenario 7: Solution = reference wiring + code for everyone; teacher dialog = exam settings
const dlgOpen = (id) => evaluate(`document.getElementById(${JSON.stringify(id)}).open`);
await selectSketch(1, BLINK_DEMO);
await evaluate(`window.__mpmc.store.clear(); 0`);
await evaluate(`document.getElementById('btn-solution').click(); 0`);
await sleep(400);
const s7a = await evaluate(`({
  bench: window.__mpmc.store.circuit.parts.length,
  wires: window.__mpmc.store.circuit.wires.length,
  sol: window.__mpmc.editor.getValue().split(String.fromCharCode(10))[0],
  msg: document.getElementById('wiring-msgs').textContent,
  status: document.getElementById('status').textContent,
  solutionShown: !document.getElementById('btn-solution').hidden,
})`);
await evaluate(`document.getElementById('btn-teacher').click(); 0`);
await sleep(800);
const s7b = {
  dialog: await dlgOpen('dlg-teacher'),
  noPasscode: await evaluate(`!document.getElementById('passcode') && !document.getElementById('btn-unlock')`),
  checks: await evaluate(`document.querySelectorAll('#exam-exp-list input').length`),
  examBarHidden: await evaluate(`getComputedStyle(document.getElementById('exam-bar')).display === 'none'`),
};
await screenshot('.tmp/smoke-teacher.png');
// configure the exam while we are here: only experiment 1, all of it, 1 minute, no diagram
await evaluate(`(() => {
  for (const cb of document.querySelectorAll('#exam-exp-list input')) cb.checked = cb.value === '1';
  document.getElementById('exam-pick').value = '0';
  document.getElementById('exam-minutes').value = '1';
  document.getElementById('exam-allow-diagram').checked = false;
  document.getElementById('btn-save-exam').click();
  return 0;
})()`);
await sleep(800);
const s7saved = await evaluate(`document.getElementById('exam-save-msg').textContent`);
await evaluate(`document.getElementById('dlg-teacher').close(); 0`);
console.log('scenario 7:', JSON.stringify({ ...s7a, ...s7b, saved: s7saved }));
const ok7 = s7a.bench === 2 && s7a.wires >= 2 && /Experiment 1: Blink/.test(s7a.sol) && /Ideal wiring placed/.test(s7a.msg) && /Solution placed/.test(s7a.status) && s7a.solutionShown && s7b.dialog && s7b.noPasscode && s7b.checks === BUILTIN && s7b.examBarHidden && /Saved/.test(s7saved);

// --- Scenario 8: exam mode — restricted UI, timed, result file -------------
await evaluate(`document.getElementById('btn-exam').click(); 0`);
await sleep(600);
await evaluate(`document.getElementById('btn-start-exam').click(); 0`); // empty form → error, no exam
await sleep(200);
const s8empty = await evaluate(`({ err: document.getElementById('exam-start-error').textContent, exam: window.__mpmc.getExam() !== null, name: document.getElementById('student-name').value, val: JSON.stringify(window.__mpmc.getExam()), body: document.body.className, dlg: document.getElementById('dlg-exam-start').open })`);
await evaluate(`document.getElementById('student-name').value = 'Test Student'; document.getElementById('student-id').value = '2026-001'; document.getElementById('btn-start-exam').click(); 0`);
await sleep(800);
const s8 = await evaluate(`({
  exam: window.__mpmc.getExam() !== null,
  ids: window.__mpmc.getExam()?.experimentIds,
  sidebar: document.querySelectorAll('#exp-list li').length,
  autowireDisabled: document.getElementById('btn-autowire').disabled,
  diagramDisabled: document.getElementById('btn-diagram').disabled,
  solutionHidden: document.getElementById('btn-solution').hidden,
  examBtnHidden: document.getElementById('btn-exam').hidden,
  barShown: getComputedStyle(document.getElementById('exam-bar')).display !== 'none',
  timer: document.getElementById('exam-timer').textContent,
  bench: window.__mpmc.store.circuit.parts.length,
  badge: document.getElementById('exp-done').textContent,
})`);
console.log('scenario 8 empty form:', JSON.stringify(s8empty));
console.log('scenario 8 start:', JSON.stringify(s8));
// the student wires experiment 1 (the test places the parts through the store) and uploads a sketch
await evaluate(`(() => { const { store, idealWiring } = window.__mpmc; store.replace(idealWiring(1)); return 0; })()`);
await evaluate(`window.__mpmc.editor.setValue(${JSON.stringify(BLINK_DEMO)}); 0`);
await upload((ui) => ui.status.startsWith('Program loaded'));
await sleep(500);
await screenshot('.tmp/smoke-exam.png');
await evaluate(`window.confirm = () => true; document.getElementById('btn-submit-exam').click(); 0`);
await sleep(1500);
const s8done = await evaluate(`({
  dialog: document.getElementById('dlg-exam-done').open,
  score: document.getElementById('exam-done-score').textContent,
  path: document.getElementById('exam-done-path').textContent,
  exam: window.__mpmc.getExam() !== null,
  sidebar: document.querySelectorAll('#exp-list li').length,
  barShown: getComputedStyle(document.getElementById('exam-bar')).display !== 'none',
  practiceSketchBack: window.__mpmc.editor.getValue().includes('Blink started'),
})`);
console.log('scenario 8 done:', JSON.stringify(s8done));
await evaluate(`document.getElementById('dlg-exam-done').close(); 0`);
// the teacher sees the result and restores the default exam settings
await evaluate(`document.getElementById('btn-teacher').click(); 0`);
await sleep(600);
await sleep(1000);
const s8rows = await evaluate(`[...document.querySelectorAll('#results-list tbody tr')].map(tr => [...tr.cells].map(c => c.textContent))`);
console.log('scenario 8 results:', JSON.stringify(s8rows));
await evaluate(`(() => {
  for (const cb of document.querySelectorAll('#exam-exp-list input')) cb.checked = true;
  document.getElementById('exam-pick').value = '3';
  document.getElementById('exam-minutes').value = '45';
  document.getElementById('btn-save-exam').click();
  return 0;
})()`);
await sleep(800);
await evaluate(`document.getElementById('dlg-teacher').close(); 0`);
const checks8 = {
  emptyFormRejected: !s8empty.exam && s8empty.err.length > 0,
  started: s8.exam && JSON.stringify(s8.ids) === '[1]' && s8.sidebar === 1,
  restricted: s8.autowireDisabled && s8.diagramDisabled && s8.solutionHidden && s8.examBtnHidden && s8.barShown,
  timer: /^(1:00|0:5\d)$/.test(s8.timer),
  cleanBench: s8.bench === 0 && /1 of 1/.test(s8.badge),
  submitted: s8done.dialog && /Wiring 1\/1 · Sketch ran 1\/1 · Total 2\/2/.test(s8done.score) && /exam-results/.test(s8done.path),
  backToPractice: !s8done.exam && s8done.sidebar === BUILTIN + 1 /* experiments + the "new experiment" row */ && !s8done.barShown && s8done.practiceSketchBack,
  teacherSeesResult: s8rows.some((r) => r[1] === 'Test Student' && r[2] === '2026-001' && r[4].startsWith('2/2')),
};
console.log('scenario 8 checks:', JSON.stringify(checks8));
const ok8 = Object.values(checks8).every(Boolean);

// --- Scenario 9: a student makes a new experiment ("تجربة جديدة") ---------
await selectSketch(1);
const s9before = await evaluate(`({ rows: document.querySelectorAll('#exp-list li').length, add: !!document.getElementById('exp-add') })`);
// the "+" row opens the form; a title is required
await evaluate(`document.getElementById('exp-add').click(); 0`);
await sleep(300);
await evaluate(`document.getElementById('btn-save-custom').click(); 0`);
const s9empty = await evaluate(`({ open: document.getElementById('dlg-custom').open, err: document.getElementById('custom-error').textContent, sketchRowShown: !document.getElementById('custom-use-sketch-row').hidden })`);
// put two parts on the bench first so "save the current breadboard" has something to keep
await evaluate(`(() => { const { store, idealWiring } = window.__mpmc; store.replace(idealWiring(1)); return 0; })()`);
await evaluate(`(() => {
  document.getElementById('custom-title-ar').value = 'عدّاد الضغطات';
  document.getElementById('custom-title-en').value = 'Press counter';
  document.getElementById('custom-desc-en').value = 'Count button presses and print them on Serial.';
  document.getElementById('custom-parts').value = '1 button, 1 LED, 220Ω + 10kΩ';
  document.getElementById('custom-pins').value = '2 button, 13 LED, A0 pot';
  document.getElementById('custom-wiring').value = 'Button to pin 2 with a 10kΩ pull-down.';
  document.getElementById('custom-use-bench').checked = true;
  document.getElementById('btn-save-custom').click();
  return 0;
})()`);
await sleep(400);
const s9 = await evaluate(`({
  open: document.getElementById('dlg-custom').open,
  rows: document.querySelectorAll('#exp-list li').length,
  activeNo: document.querySelector('#exp-list li.active .n')?.textContent,
  activeTitle: document.querySelector('#exp-list li.active .t1')?.textContent,
  num: document.getElementById('exp-num').textContent,
  title: document.getElementById('exp-title').textContent,
  pins: document.getElementById('exp-pins').textContent,
  badge: document.getElementById('exp-done').textContent,
  template: window.__mpmc.editor.getValue().split(String.fromCharCode(10))[0],
  bench: window.__mpmc.store.circuit.parts.length,
  checkDisabled: document.getElementById('btn-check').disabled,
  diagramDisabled: document.getElementById('btn-diagram').disabled,
  editShown: !document.getElementById('btn-edit-exp').hidden,
  saved: window.__mpmc.getCustoms().length,
  refParts: window.__mpmc.getCustoms()[0]?.referenceCircuit?.parts.length,
  tab: document.getElementById('tab-name').textContent,
})`);
console.log('scenario 9 created:', JSON.stringify(s9));
// a new experiment starts with an empty bench; Auto-wire brings the saved reference back
await evaluate(`window.__mpmc.store.clear(); document.getElementById('btn-autowire').click(); 0`);
await sleep(200);
const s9auto = await evaluate(`({ bench: window.__mpmc.store.circuit.parts.length, msg: document.getElementById('wiring-msgs').textContent })`);
// edit: rename, keep the reference wiring
await evaluate(`document.getElementById('btn-edit-exp').click(); 0`);
await sleep(300);
const s9edit = await evaluate(`({ heading: document.getElementById('custom-heading').textContent, titleEn: document.getElementById('custom-title-en').value, pins: document.getElementById('custom-pins').value })`);
await evaluate(`document.getElementById('custom-title-en').value = 'Press counter v2'; document.getElementById('btn-save-custom').click(); 0`);
await sleep(300);
// it survives a reload and sits after the 10 built-ins
await evaluate(`window.__mpmc.editor.setValue('// my counter sketch'); window.__mpmc.selectExperiment(1); 0`);
await send('Page.reload');
await sleep(2500);
for (let i = 0; i < 60; i++) {
  if (await evaluate(`document.getElementById('toolchain')?.textContent ?? ''`)) break;
  await sleep(500);
}
await setLang('en');
const customId = await evaluate(`window.__mpmc.getCustoms()[0]?.id ?? 0`);
await evaluate(`window.__mpmc.selectExperiment(${customId}); 0`);
await sleep(200);
const s9reload = await evaluate(`({
  rows: document.querySelectorAll('#exp-list li').length,
  title: document.getElementById('exp-title').textContent,
  num: document.getElementById('exp-num').textContent,
  sketch: window.__mpmc.editor.getValue(),
  refParts: window.__mpmc.getCustoms()[0]?.referenceCircuit?.parts.length,
})`);
await screenshot('.tmp/smoke-custom.png');
// delete: back to experiment 1, storage cleaned
await evaluate(`window.confirm = () => true; document.getElementById('btn-delete-exp').click(); 0`);
await sleep(300);
const s9del = await evaluate(`({
  rows: document.querySelectorAll('#exp-list li').length,
  num: document.getElementById('exp-num').textContent,
  saved: window.__mpmc.getCustoms().length,
  leftovers: Object.keys(localStorage).filter(k => k.endsWith('.${customId}')).length,
  editHidden: document.getElementById('btn-edit-exp').hidden,
})`);
console.log('scenario 9 after:', JSON.stringify({ s9auto, s9edit, s9reload: { ...s9reload, sketch: s9reload.sketch.slice(0, 20) }, s9del }));
const checks9 = {
  addRow: s9before.rows === BUILTIN + 1 && s9before.add,
  titleRequired: s9empty.open && s9empty.err.length > 0 && s9empty.sketchRowShown,
  created: !s9.open && s9.rows === BUILTIN + 2 && s9.activeNo === String(BUILTIN + 1) && s9.activeTitle === 'Press counter' && s9.num === String(BUILTIN + 1) && s9.title === 'Press counter',
  pins: s9.pins === 'D2 (button), D13 (LED), A0 (pot)',
  freshExperiment: s9.template.includes(`${BUILTIN + 1}: Press counter`) && s9.bench === 0 && s9.badge === 'custom' && s9.tab === 'sketch_press_counter_101.ino',
  restricted: s9.checkDisabled && !s9.diagramDisabled && s9.editShown && s9.saved === 1 && s9.refParts === 2,
  autoWire: s9auto.bench === 2 && /Reference wiring placed/.test(s9auto.msg),
  edit: /Edit experiment/.test(s9edit.heading) && s9edit.titleEn === 'Press counter' && s9edit.pins === '2 button, 13 LED, A0 pot',
  reload: s9reload.rows === BUILTIN + 2 && s9reload.title === 'Press counter v2' && s9reload.num === String(BUILTIN + 1) && s9reload.sketch === '// my counter sketch' && s9reload.refParts === 2,
  deleted: s9del.rows === BUILTIN + 1 && s9del.num === '1' && s9del.saved === 0 && s9del.leftovers === 0 && s9del.editHidden,
};
console.log('scenario 9 checks:', JSON.stringify(checks9));
const ok9 = Object.values(checks9).every(Boolean);

// --- Scenario 10: a module experiment end to end (HC-SR04 on the bus) --------
await evaluate(`window.__mpmc.selectExperiment(11); 0`);
await sleep(300);
await evaluate(`document.getElementById('btn-solution').click(); 0`);
await sleep(300);
const s10wiring = await evaluate(`({ parts: document.querySelectorAll('#bench .part').length, wires: document.querySelectorAll('#bench .wire-g').length, title: document.getElementById('exp-title').textContent })`);
await upload((ui) => /Distance: \d/.test(ui.serial));
await sleep(1500);
const s10a = await evaluate(`({ serial: document.getElementById('serial').textContent.trim().split(String.fromCharCode(10)).slice(-2), status: document.getElementById('status').textContent, warn: document.getElementById('bench-warn').hidden ? '' : document.getElementById('bench-warn').textContent })`);
// move the object to 50 cm with the inspector slider and expect the reading to follow
await evaluate(`(() => { const id = window.__mpmc.store.circuit.parts.find(p => p.kind === 'hc-sr04').id; window.__mpmc.store.select({ kind: 'part', id }); return 0; })()`);
await sleep(300);
const s10slider = await evaluate(`(() => { const r = document.querySelector('#inspector input[type=range]'); if (!r) return 'no slider'; r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); return r.value; })()`);
await sleep(2500);
const s10b = await evaluate(`document.getElementById('serial').textContent.trim().split(String.fromCharCode(10)).slice(-2)`);
await screenshot('.tmp/smoke-module.png');
await evaluate(`document.getElementById('btn-stop').click(); 0`);
await sleep(300);
const dist = (lines) => Number((/Distance: ([\d.]+) cm/.exec(lines.join(' ')) ?? [])[1]);
console.log('scenario 10:', JSON.stringify({ ...s10wiring, serial: s10a.serial, status: s10a.status, warn: s10a.warn, slider: s10slider, after: s10b }));
const checks10 = {
  solutionPlaced: s10wiring.parts === 1 && s10wiring.wires === 4 && /HC-SR04/.test(s10wiring.title),
  running: /loaded|running/i.test(s10a.status),
  reads100: Math.abs(dist(s10a.serial) - 100) < 2,
  noFloatingWarning: !/floating/.test(s10a.warn),
  reads50: Math.abs(dist(s10b) - 50) < 2,
};
console.log('scenario 10 checks:', JSON.stringify(checks10));
const ok10 = Object.values(checks10).every(Boolean);

// --- Scenario 11: Bluetooth (HC-05 over SoftwareSerial): the phone switches the LED
await evaluate(`window.__mpmc.selectExperiment(19); 0`);
await sleep(300);
await evaluate(`document.getElementById('btn-solution').click(); 0`);
await sleep(300);
await upload((ui) => ui.status.startsWith('Program loaded'));
await sleep(800);
await evaluate(`(() => { const id = window.__mpmc.store.circuit.parts.find(p => p.kind === 'hc-05').id; window.__mpmc.store.select({ kind: 'part', id }); return 0; })()`);
await sleep(400);
const s11hello = await evaluate(`document.querySelector('#inspector .phone-log')?.textContent ?? ''`);
await evaluate(`(() => { const i = document.querySelector('#inspector .phone-row input'); i.value = '1'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 0; })()`);
await sleep(1500);
const s11 = await evaluate(`({ log: document.querySelector('#inspector .phone-log')?.textContent ?? '', serial: document.getElementById('serial').textContent, glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0) })`);
await evaluate(`(() => { const i = document.querySelector('#inspector .phone-row input'); i.value = '0'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 0; })()`);
await sleep(1500);
const s11off = await evaluate(`({ serial: document.getElementById('serial').textContent, glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0) })`);
await screenshot('.tmp/smoke-bluetooth.png');
await evaluate(`document.getElementById('btn-stop').click(); 0`);
console.log('scenario 11:', JSON.stringify({ hello: s11hello.trim().slice(0, 40), on: { glow: s11.glow, serial: s11.serial.trim().split(String.fromCharCode(10)).slice(-1) }, log: s11.log.trim().slice(-40), off: s11off }));
const checks11 = {
  helloFromArduino: /Hello from Arduino/.test(s11hello),
  ledOn: s11.glow > 0.3 && /LED ON/.test(s11.serial) && /LED ON/.test(s11.log),
  ledOff: s11off.glow < 0.1 && /LED OFF/.test(s11off.serial),
};
console.log('scenario 11 checks:', JSON.stringify(checks11));
const ok11 = Object.values(checks11).every(Boolean);

// --- Scenario 12: the Registers tab — assemble, run to the end, step back, memory edit, check
await evaluate(`window.__mpmc.setView('registers'); window.__mpmc.registers.selectExperiment('r1'); window.__mpmc.registers.solution(); 0`);
await sleep(300);
const s12loaded = await evaluate(`(() => { const r = window.__mpmc.registers; const s = r.timeline.state(); return { runRowHidden: document.querySelector('.run-row').hidden, listing: document.querySelectorAll('#reg-listing .ll').length, next: s.next, assembled: document.getElementById('reg-errors').textContent }; })()`);
await evaluate(`window.__mpmc.registers.goTo(3); window.__mpmc.registers.stepForward(); 0`);
await sleep(400);
const s12step = await evaluate(`(() => { const r = window.__mpmc.registers; const s = r.timeline.state(); return { a: s.regs.a, cursor: s.cursor, instr: document.getElementById('reg-instr').textContent, explain: document.getElementById('reg-explain').textContent, flows: document.querySelectorAll('#reg-board .flow').length, aDigits: [...document.querySelectorAll('#rg-A .seg.on')].length, nextRow: document.querySelector('#reg-listing .ll.next .src')?.textContent }; })()`);
await screenshot('.tmp/smoke-registers-step.png');
await evaluate(`window.__mpmc.registers.runToEnd(); 0`);
await sleep(300);
const s12end = await evaluate(`(() => { const r = window.__mpmc.registers; const s = r.timeline.state(); return { a: s.regs.a, z: s.regs.z, halted: s.halted, length: s.length, mem: r.timeline.cpu.mem[0x2100], memCell: document.querySelector('#reg-mem .mcell.written, #reg-mem .mcell.changed')?.textContent, memBase: document.getElementById('reg-goto').value, next: document.getElementById('reg-next').textContent }; })()`);
await evaluate(`window.__mpmc.registers.stepBack(); window.__mpmc.registers.stepBack(); 0`);
await sleep(300);
const s12back = await evaluate(`(() => { const r = window.__mpmc.registers; const s = r.timeline.state(); return { cursor: s.cursor, mem: r.timeline.cpu.mem[0x2100], halted: s.halted, next: s.next?.text, backFlow: document.querySelectorAll('#reg-board .flow.back').length }; })()`);
const s12check = await evaluate(`JSON.stringify(window.__mpmc.registers.check())`);
await sleep(300);
const s12checkUi = await evaluate(`({ out: document.getElementById('reg-check-out').textContent, done: document.querySelector('#reg-exp-list li.done') !== null })`);
// play: two steps at 100 ms
await evaluate(`(() => { const r = window.__mpmc.registers; r.goTo(0); r.timeline.setInterval(100); r.play(); return 0; })()`);
await sleep(650);
const s12play = await evaluate(`(() => { const r = window.__mpmc.registers; const playing = r.timeline.playing; const btn = document.getElementById('reg-play').textContent; r.pause(); return { playing, cursor: r.timeline.state().cursor, btn }; })()`);
// an error line is reported with its number, in both languages
await evaluate(`window.__mpmc.registers.setSource('MVI A,00H\\nMOV A,Q\\nHLT'); 0`);
await sleep(500);
const s12err = await evaluate(`({ errors: document.getElementById('reg-errors').textContent, loaded: window.__mpmc.registers.load().errors.length })`);
await screenshot('.tmp/smoke-registers.png');
console.log('scenario 12:', JSON.stringify({ s12loaded, s12step, s12end, s12back, s12check, s12checkUi, s12play, s12err }));
const checks12 = {
  loaded: s12loaded.runRowHidden === true && s12loaded.listing === 8 && s12loaded.next?.text === 'MVI A,00H' && /15 bytes/.test(s12loaded.assembled),
  step4: s12step.a === 3 && s12step.cursor === 4 && /ADD B/.test(s12step.instr) && /A ← A \+ B = 00H \+ 03H = 03H/.test(s12step.explain) && s12step.flows >= 1 && s12step.nextRow?.trim().startsWith('DCR C'),
  end: s12end.a === 12 && s12end.z === 1 && s12end.halted && s12end.length === 17 && s12end.mem === 12 && s12end.memCell === '0C' && s12end.memBase === '2100' && /HLT/.test(s12end.next),
  back: s12back.cursor === 15 && s12back.mem === 0 && !s12back.halted && s12back.next === 'STA 2100H' && s12back.backFlow >= 1,
  check: /"ok":true/.test(s12check) && /A = 0CH/.test(s12checkUi.out) && s12checkUi.done,
  play: s12play.playing && s12play.cursor >= 3 && s12play.cursor <= 8 && s12play.btn === '⏸',
  error: /line 2/.test(s12err.errors) && /السطر 2/.test(s12err.errors) === false && s12err.loaded === 1,
};
console.log('scenario 12 checks:', JSON.stringify(checks12));
const ok12 = Object.values(checks12).every(Boolean);

// --- Scenario 13: a custom experiment gets its own hand-drawn circuit diagram
await evaluate(`window.__mpmc.setView('board'); 0`);
if (!(await evaluate(`window.__mpmc.getCustoms().length`))) {
  await evaluate(`document.getElementById('exp-add').click(); 0`);
  await sleep(300);
  await evaluate(`document.getElementById('custom-title-en').value = 'Press counter'; document.getElementById('custom-pins').value = '2 button, 13 LED'; document.getElementById('btn-save-custom').click(); 0`);
  await sleep(400);
}
const customId13 = await evaluate(`window.__mpmc.getCustoms()[0].id`);
await evaluate(`window.__mpmc.selectExperiment(${customId13}); 0`);
await sleep(300);
const s13before = await evaluate(`({ enabled: !document.getElementById('btn-diagram').disabled, hasDoc: !!window.__mpmc.getCustoms()[0].schematic })`);
// no diagram yet → the Diagram button opens the editor straight away
await evaluate(`document.getElementById('btn-diagram').click(); 0`);
await sleep(400);
if (s13before.hasDoc) {
  await evaluate(`document.getElementById('btn-edit-diagram').click(); 0`);
  await sleep(300);
  await evaluate(`document.getElementById('sch-clear').click(); 0`);
}
const s13open = await evaluate(`({ editor: !!document.querySelector('.sch-editor'), palette: document.querySelectorAll('.sch-pal').length })`);
// add symbols like clicks on the palette would, then drag the LED with real pointer events and draw a wire with clicks
await evaluate(`document.querySelector('.sch-pal[data-kind="arduino"]').click(); document.querySelector('.sch-pal[data-kind="resistor"]').click(); document.querySelector('.sch-pal[data-kind="led"]').click(); document.querySelector('.sch-pal[data-kind="gnd"]').click(); 0`);
const s13drag = await evaluate(`(() => {
  const h = window.__mpmc.schematic();
  const led = h.doc().symbols.find(s => s.kind === 'led');
  const ctm = document.querySelector('.sch-canvas svg').getScreenCTM();
  const toClient = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(ctm); return { clientX: p.x, clientY: p.y }; };
  const wrap = document.querySelector('.sch-canvas');
  wrap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ...toClient(led.x, led.y) }));
  window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, button: 0, ...toClient(led.x + 200, led.y + 100) }));
  window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, ...toClient(led.x + 200, led.y + 100) }));
  const moved = h.doc().symbols.find(s => s.id === led.id);
  return { dx: moved.x - led.x, dy: moved.y - led.y };
})()`);
const s13wire = await evaluate(`(() => {
  const h = window.__mpmc.schematic();
  const d = h.doc();
  const r = d.symbols.find(s => s.kind === 'resistor');
  const l = d.symbols.find(s => s.kind === 'led');
  const ctm = document.querySelector('.sch-canvas svg').getScreenCTM();
  const toClient = (x, y) => { const p = new DOMPoint(x, y).matrixTransform(ctm); return { clientX: p.x, clientY: p.y }; };
  const wrap = document.querySelector('.sch-canvas');
  const click = (pt) => { wrap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, ...pt })); window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, ...pt })); };
  click(toClient(r.x + 22, r.y + 1));   // the resistor's right terminal starts a wire
  click(toClient(l.x - 20, r.y));       // corner
  click(toClient(l.x - 19, l.y + 2));   // snaps to the LED anode
  wrap.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, ...toClient(l.x - 20, l.y) }));
  const w = h.doc().wires[0];
  return { wires: h.doc().wires.length, start: w && w.points[0], end: w && w.points[w.points.length - 1], anode: { x: l.x - 20, y: l.y }, right: { x: r.x + 20, y: r.y } };
})()`);
await evaluate(`(() => { const h = window.__mpmc.schematic(); const g = h.doc().symbols.find(s => s.kind === 'gnd'); h.select(g.id); h.rotate(); h.rotate(); h.undo(); return 0; })()`);
const s13rot = await evaluate(`window.__mpmc.schematic().doc().symbols.find(s => s.kind === 'gnd').rot`);
await screenshot('.tmp/smoke-schematic-editor.png');
await evaluate(`document.getElementById('sch-save').click(); 0`);
await sleep(400);
const s13saved = await evaluate(`({ editorGone: !document.querySelector('.sch-editor'), stored: (JSON.parse(localStorage.getItem('mpmc.custom'))[0].schematic || { symbols: [] }).symbols.length, shown: !document.getElementById('diagram').hidden && !!document.querySelector('#diagram svg.sch-doc'), editBtn: !!document.getElementById('btn-edit-diagram'), msg: document.getElementById('wiring-msgs').textContent })`);
await screenshot('.tmp/smoke-schematic.png');
// Edit reopens it with the saved content; Escape closes without changes; the button then toggles the diagram
await evaluate(`document.getElementById('btn-edit-diagram').click(); 0`);
await sleep(300);
const s13reopen = await evaluate(`({ editor: !!document.querySelector('.sch-editor'), n: window.__mpmc.schematic().doc().symbols.length })`);
await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); 0`);
await sleep(200);
const s13closed = await evaluate(`!document.querySelector('.sch-editor')`);
await evaluate(`document.getElementById('btn-diagram').click(); 0`);
const s13hidden = await evaluate(`document.getElementById('diagram').hidden`);
await evaluate(`window.__mpmc.selectExperiment(2); document.getElementById('diagram').hidden = true; document.getElementById('btn-diagram').click(); 0`);
const s13builtin = await evaluate(`!!document.querySelector('#diagram svg.schematic') && !document.querySelector('#diagram svg.sch-doc')`);
await evaluate(`document.getElementById('diagram').hidden = true; 0`);
const checks13 = {
  buttonEnabledForCustom: s13before.enabled,
  editorOpens: s13open.editor && s13open.palette === 19,
  dragSnapped: s13drag.dx === 200 && s13drag.dy === 100,
  wireSnapsToTerminals: s13wire.wires === 1 && s13wire.start.x === s13wire.right.x && s13wire.start.y === s13wire.right.y && s13wire.end.x === s13wire.anode.x && s13wire.end.y === s13wire.anode.y,
  undoRevertsOneRotation: s13rot === 90,
  savedAndShown: s13saved.editorGone && s13saved.stored === 4 && s13saved.shown && s13saved.editBtn && /saved|حُفظ/.test(s13saved.msg),
  reopenKeepsContent: s13reopen.editor && s13reopen.n === 4 && s13closed,
  toggles: s13hidden === true,
  builtinUnchanged: s13builtin,
};
console.log('scenario 13:', JSON.stringify({ ...s13before, ...s13open, drag: s13drag, wire: s13wire, rot: s13rot, saved: s13saved, reopen: s13reopen }));
console.log('scenario 13 checks:', JSON.stringify(checks13));
const ok13 = Object.values(checks13).every(Boolean);

// --- Scenario 14: a student adds a register experiment of their own ---------
await evaluate(`window.__mpmc.setView('registers'); 0`);
const SUM3 = ['; add the three bytes at 2000H', 'LXI H,2000H', 'MOV A,M', 'INX H', 'ADD M', 'INX H', 'ADD M', 'STA 2050H', 'HLT', ''].join(String.fromCharCode(10));
await evaluate(`window.__mpmc.registers.setSource(${JSON.stringify(SUM3)}); 0`);
await evaluate(`document.getElementById('reg-add-exp').click(); 0`);
await sleep(300);
const s14open = await evaluate(`({ open: document.getElementById('dlg-reg-custom').open, useProgram: document.getElementById('reg-custom-use-program').checked, heading: document.getElementById('reg-custom-heading').textContent })`);
await evaluate(`document.getElementById('reg-custom-title-ar').value = 'جمع ثلاثة أعداد'; document.getElementById('reg-custom-title-en').value = 'Sum of three bytes'; document.getElementById('reg-custom-desc-en').value = 'Add the three bytes at 2000H and store the sum at 2050H.'; document.getElementById('reg-custom-memory').value = '2000: 01 02 03'; document.getElementById('reg-custom-expect').value = 'A = 06H, M[2050H] = 06H'; 0`);
const s14saveOk = await evaluate(`window.__mpmc.registers.saveCustomDialog()`);
await sleep(300);
const s14saved = await evaluate(`(() => { const r = window.__mpmc.registers; const li = document.querySelectorAll('#reg-exp-list li:not(.add)'); return { closed: !document.getElementById('dlg-reg-custom').open, count: li.length, customs: document.querySelectorAll('#reg-exp-list li.custom').length, active: document.querySelector('#reg-exp-list li.active')?.dataset.id, current: r.currentId(), desc: document.getElementById('reg-exp-desc').textContent, expected: document.getElementById('reg-check-out').textContent, mem: [r.timeline.cpu.mem[0x2000], r.timeline.cpu.mem[0x2001], r.timeline.cpu.mem[0x2002]], memBase: document.getElementById('reg-goto').value, editBtn: !document.getElementById('reg-edit-exp').hidden, stored: JSON.parse(localStorage.getItem('mpmc.reg.custom')).length, solutionKept: window.__mpmc.getCustoms !== undefined && r.getCustoms()[0].solution.includes('STA 2050H') }; })()`);
// the saved program passes its own check; the template does not; Solution brings the program back
const s14check = await evaluate(`JSON.stringify(window.__mpmc.registers.check())`);
await sleep(200);
const s14done = await evaluate(`document.querySelector('#reg-exp-list li.custom.done') !== null`);
await evaluate(`window.__mpmc.registers.newProgram(); 0`);
const s14fail = await evaluate(`JSON.stringify(window.__mpmc.registers.check())`);
await evaluate(`window.__mpmc.registers.solution(); 0`);
const s14solution = await evaluate(`window.__mpmc.registers.getSource().includes('STA 2050H')`);
await screenshot('.tmp/smoke-reg-custom.png');
// it survives a restart
await send('Page.reload');
await sleep(2500);
await waitReady();
await evaluate(`window.__mpmc.setView('registers'); 0`);
await sleep(300);
const s14reload = await evaluate(`({ count: document.querySelectorAll('#reg-exp-list li:not(.add)').length, current: window.__mpmc.registers.currentId(), title: document.querySelector('#reg-exp-list li.active .t1')?.textContent })`);
// editing keeps the program and re-reads the fields
await evaluate(`window.__mpmc.registers.openCustomDialog('rc1'); 0`);
await sleep(200);
const s14edit = await evaluate(`({ memory: document.getElementById('reg-custom-memory').value, expect: document.getElementById('reg-custom-expect').value, useProgram: document.getElementById('reg-custom-use-program').checked })`);
await evaluate(`document.getElementById('reg-custom-expect').value = 'A = 06H'; 0`);
const s14editOk = await evaluate(`window.__mpmc.registers.saveCustomDialog()`);
await sleep(200);
const s14edited = await evaluate(`(() => { const c = window.__mpmc.registers.getCustoms()[0]; return { expect: c.expect.length, solution: c.solution.includes('STA 2050H'), done: document.querySelector('#reg-exp-list li.custom.done') !== null }; })()`);
// a bad expected result is refused with a message and the dialog stays open
await evaluate(`window.__mpmc.registers.openCustomDialog(null); document.getElementById('reg-custom-title-en').value = 'x'; document.getElementById('reg-custom-expect').value = 'A = '; 0`);
const s14badOk = await evaluate(`window.__mpmc.registers.saveCustomDialog()`);
const s14bad = await evaluate(`({ open: document.getElementById('dlg-reg-custom').open, error: document.getElementById('reg-custom-error').textContent })`);
await evaluate(`document.getElementById('dlg-reg-custom').close(); 0`);
// delete goes back to experiment 1
await evaluate(`window.confirm = () => true; window.__mpmc.registers.deleteCustom('rc1'); 0`);
await sleep(200);
const s14deleted = await evaluate(`({ count: document.querySelectorAll('#reg-exp-list li:not(.add)').length, current: window.__mpmc.registers.currentId(), stored: localStorage.getItem('mpmc.reg.custom') })`);
console.log('scenario 14:', JSON.stringify({ s14open, s14saveOk, s14saved, s14check, s14done, s14fail, s14solution, s14reload, s14edit, s14editOk, s14edited, s14badOk, s14bad, s14deleted }));
const checks14 = {
  dialogOpens: s14open.open && s14open.useProgram && s14open.heading.length > 0,
  saved: s14saveOk === true && s14saved.closed && s14saved.count === 13 && s14saved.customs === 1 && s14saved.active === 'rc1' && s14saved.current === 'rc1' && /2050H/.test(s14saved.desc) && /M\[2050H\] = 06H/.test(s14saved.expected) && s14saved.mem.join() === '1,2,3' && s14saved.memBase === '2000' && s14saved.editBtn && s14saved.stored === 1 && s14saved.solutionKept,
  checkJudges: /"ok":true/.test(s14check) && s14done && /"ok":false/.test(s14fail) && /got|الناتج/.test(s14fail) && s14solution,
  survivesRestart: s14reload.count === 13 && s14reload.current === 'rc1' && /Sum of three bytes|جمع ثلاثة أعداد/.test(s14reload.title),
  editable: s14edit.memory === '2000: 01 02 03' && s14edit.expect === 'A = 06H, M[2050H] = 06H' && s14edit.useProgram === false && s14editOk === true && s14edited.expect === 1 && s14edited.solution && s14edited.done === false,
  refusesBadInput: s14badOk === false && s14bad.open && s14bad.error.length > 0,
  deletes: s14deleted.count === 12 && s14deleted.current === 'r1' && s14deleted.stored === '[]',
};
console.log('scenario 14 checks:', JSON.stringify(checks14));
const ok14 = Object.values(checks14).every(Boolean);

// --- Scenario 15: experiment 20, the phone station (HC-SR04 + HC-05 + I2C LCD + LDR night light)
await evaluate(`window.__mpmc.setView('board'); window.__mpmc.selectExperiment(20); 0`);
await sleep(300);
// choosing the phone station opens the phone panel and takes the distance from the phone's signal strength
const s15panel = await evaluate(`({ shown: !document.getElementById('phone-card').hidden, source: document.querySelectorAll('#phone-card select.phone-select')[1]?.value, msg: document.querySelectorAll('#phone-card .phone-msg')[1]?.textContent ?? '' })`);
await sleep(700); // the PC's beacon scanner starts by itself
const s15scan = await evaluate(`(() => { const c = document.getElementById('phone-card'); return { signal: c.querySelector('.phone-signal')?.textContent ?? '', findBtn: [...c.querySelectorAll('button.small')].some(b => !b.hidden && /Find phone/.test(b.textContent)) }; })()`);
// a real phone advertising next to this PC would now drive the distance: set it by hand for the checks below
await evaluate(`(() => { const s = document.querySelectorAll('#phone-card select.phone-select')[1]; s.value = 'slider'; s.dispatchEvent(new Event('change', { bubbles: true })); return 0; })()`);
await sleep(300);
await evaluate(`document.getElementById('btn-solution').click(); 0`);
await sleep(300);
const s15wiring = await evaluate(`({ parts: document.querySelectorAll('#bench .part').length, wires: document.querySelectorAll('#bench .wire-g').length, title: document.getElementById('exp-title').textContent, kinds: window.__mpmc.store.circuit.parts.map(p => p.kind).sort().join(',') })`);
await evaluate(`document.getElementById('btn-check').click(); 0`);
await sleep(300);
const s15check = await evaluate(`({ cls: document.getElementById('wiring-msgs').className, msg: document.getElementById('wiring-msgs').textContent.trim().split(String.fromCharCode(10))[0] })`);
await upload((ui) => /Distance: \d/.test(ui.serial));
await sleep(2500); // LiquidCrystal_I2C::init() sleeps about a second before the first command
await evaluate(`(() => { const r = document.getElementById('room-light'); r.value = '0.9'; r.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`);
await sleep(1200);
const s15day = await evaluate(`({ lcd: [...document.querySelectorAll('#bench .lcd-text')].map(t => t.textContent.replace(/\\u00a0/g, ' ')), serial: (document.getElementById('serial').textContent.split(String.fromCharCode(10)).filter(l => /light \\d/.test(l)).slice(-1)[0] ?? '').trim(), glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0) })`);
await evaluate(`(() => { const r = document.getElementById('room-light'); r.value = '0.05'; r.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`);
await sleep(1200);
const s15night = await evaluate(`({ lcd: [...document.querySelectorAll('#bench .lcd-text')].map(t => t.textContent.replace(/\\u00a0/g, ' ')), serial: (document.getElementById('serial').textContent.split(String.fromCharCode(10)).filter(l => /light \\d/.test(l)).slice(-1)[0] ?? '').trim(), glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0) })`);
// what the phone would receive: the HC-05 terminal log in the inspector
await evaluate(`(() => { const id = window.__mpmc.store.circuit.parts.find(p => p.kind === 'hc-05').id; window.__mpmc.store.select({ kind: 'part', id }); return 0; })()`);
await sleep(400);
const s15phone = await evaluate(`document.querySelector('#inspector .phone-log')?.textContent ?? ''`);
// the phone's "LED OFF" quick button wins over the night light (room still dark), "A" gives it back
await evaluate(`(() => { const i = document.querySelector('#inspector .phone-row input'); i.value = 'LED OFF'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 0; })()`);
await sleep(1500);
const s15off = await evaluate(`({ glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0), lcd: [...document.querySelectorAll('#bench .lcd-text')].map(t => t.textContent.replace(/\\u00a0/g, ' ')), log: document.querySelector('#inspector .phone-log')?.textContent ?? '' })`);
await evaluate(`(() => { const i = document.querySelector('#inspector .phone-row input'); i.value = 'A'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 0; })()`);
await sleep(1500);
const s15auto = await evaluate(`({ glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0), log: document.querySelector('#inspector .phone-log')?.textContent ?? '' })`);
await screenshot('.tmp/smoke-phone-station.png');
await evaluate(`document.getElementById('btn-stop').click(); 0`);
await evaluate(`(() => { const r = document.getElementById('room-light'); r.value = '0.8'; r.dispatchEvent(new Event('input', { bubbles: true })); return 0; })()`);
await sleep(300);
console.log('scenario 15:', JSON.stringify({ ...s15wiring, scan: s15scan, panel: s15panel, check: s15check, day: s15day, night: s15night, phone: s15phone.trim().split(String.fromCharCode(10)).slice(-2), off: { glow: s15off.glow, lcd: s15off.lcd }, auto: s15auto.glow }));
const checks15 = {
  signalSource: s15panel.shown === true && s15panel.source === 'signal' && /Advertise for distance|الإعلان للمسافة/.test(s15panel.msg),
  // the PC's own scanner runs without a click: "Listening…" (or a reading, or "Beacon lost"), never the Web Bluetooth button
  autoScan: /Listening|dBm|Beacon lost/.test(s15scan.signal) && s15scan.findBtn === false,
  phoneLedOff: s15off.glow < 0.1 && /OFF/.test(s15off.lcd[1] ?? '') && /LED mode: off/.test(s15off.log),
  phoneLedAuto: s15auto.glow > 0.3 && /LED mode: auto/.test(s15auto.log),
  solutionPlaced: s15wiring.parts === 7 && s15wiring.wires === 17 && /HC-SR04|phone|Phone/.test(s15wiring.title) && s15wiring.kinds === 'hc-05,hc-sr04,lcd1602-i2c,ldr,led,resistor,resistor',
  wiringOk: /ok/.test(s15check.cls),
  lcdTitle: /Phone distance/.test(s15day.lcd[0] ?? ''),
  lcdDistance: /^(99|100)\.\d cm/.test(s15day.lcd[1] ?? '') && /light/.test(s15day.lcd[1] ?? ''),
  dayLedOff: s15day.glow < 0.1 && /Distance: (99|100)\.\d\d cm, light [5-9]\d\d/.test(s15day.serial),
  nightLedOn: s15night.glow > 0.3 && /dark/.test(s15night.lcd[1] ?? '') && /light \d\d?$/.test(s15night.serial),
  phoneGetsIt: /Distance: (99|100)\.\d\d cm, light \d+/.test(s15phone),
};
console.log('scenario 15 checks:', JSON.stringify(checks15));
const ok15 = Object.values(checks15).every(Boolean);

// --- Scenario 16: the WiFi phone link: a TCP "phone" (this script) talks to the bench over the local network
await evaluate(`window.__mpmc.setView('board'); window.__mpmc.selectExperiment(19); 0`);
await sleep(300);
await evaluate(`document.getElementById('btn-solution').click(); 0`);
await sleep(300);
await upload((ui) => ui.status.startsWith('Program loaded'));
await sleep(800);
// the panel: pick "WiFi · local network" and open the link
await evaluate(`(() => { const card = document.getElementById('phone-card'); card.hidden = false; const sel = card.querySelector('select.phone-select'); sel.value = 'wifi:'; sel.dispatchEvent(new Event('change', { bubbles: true })); card.querySelector('.phone-ctl-row button.teal').click(); return 0; })()`);
await sleep(1000);
const s16panel = await evaluate(`(() => { const w = document.querySelector('#phone-card .phone-wifi'); return { shown: !w.hidden, text: w.querySelector('.phone-wifi-text').textContent, qr: !!w.querySelector('.phone-wifi-qr svg'), target: document.querySelector('#phone-card .hint').textContent, err: document.querySelector('#phone-card .phone-msg').textContent }; })()`);
const phone = await new Promise((res, rej) => { const sock = connect({ host: '127.0.0.1', port: 7331 }, () => res(sock)); sock.once('error', rej); });
let fromPc = '';
phone.on('data', (d) => (fromPc += d.toString()));
let phoneClosed = false;
phone.on('close', () => (phoneClosed = true));
phone.write('@hello SmokePhone 0.0\n');
await sleep(1600);
const s16hello = { reply: fromPc, badge: await evaluate(`document.querySelector('#phone-card .badge').textContent + ' on=' + document.querySelector('#phone-card .badge').classList.contains('on')`), client: await evaluate(`document.querySelector('#phone-card .phone-wifi-text').textContent`) };
phone.write('1\n');
await sleep(1500);
const s16on = await evaluate(`({ glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0), serial: document.getElementById('serial').textContent })`);
phone.write('0\n');
await sleep(1500);
const s16off = await evaluate(`({ glow: Number(document.querySelector('#bench .part.led .led-glow')?.style.opacity ?? 0), serial: document.getElementById('serial').textContent })`);
const s16got = fromPc;
await screenshot('.tmp/smoke-wifi.png');
// closing the link in the panel drops the phone
await evaluate(`document.querySelector('#phone-card .phone-ctl-row button.teal').click(); 0`);
await sleep(1000);
const s16after = await evaluate(`({ wifiHidden: document.querySelector('#phone-card .phone-wifi').hidden, badge: document.querySelector('#phone-card .badge').textContent })`);
phone.destroy();
await evaluate(`document.getElementById('btn-stop').click(); document.getElementById('phone-card').hidden = true; 0`);
console.log('scenario 16:', JSON.stringify({ panel: s16panel, hello: s16hello, on: { glow: s16on.glow, serial: s16on.serial.trim().split(String.fromCharCode(10)).slice(-1) }, off: s16off.glow, got: s16got.trim().split(String.fromCharCode(10)).slice(-3), after: s16after, phoneClosed }));
const checks16 = {
  linkOpen: s16panel.shown && s16panel.qr && /:7331/.test(s16panel.text) && /HC-05/.test(s16panel.target) && s16panel.err === '',
  phoneSeen: /@name /.test(s16hello.reply) && /on=true/.test(s16hello.badge) && /127\.0\.0\.1:\d+/.test(s16hello.client),
  ledOn: s16on.glow > 0.3 && /LED ON/.test(s16on.serial),
  ledOff: s16off.glow < 0.1 && /LED OFF/.test(s16off.serial),
  sketchReachesPhone: /LED ON/.test(s16got) && /LED OFF/.test(s16got),
  unlinkDropsPhone: phoneClosed && s16after.wifiHidden,
};
console.log('scenario 16 checks:', JSON.stringify(checks16));
const ok16 = Object.values(checks16).every(Boolean);

// --- Arabic screenshot of the finished state ------------------------------
await selectSketch(7);
await click('btn-autowire');
await click('btn-diagram');
console.log('lang:', await setLang('ar'));
await sleep(300);
await screenshot('.tmp/smoke-ar.png');
await setLang('en');

console.log({ ok0, ok1, ok2, ok3, ok4, ok5, ok6, ok7, ok8, ok9, ok10, ok11, ok12, ok13, ok14, ok15, ok16 });
const ok = ok0 && ok1 && ok2 && ok3 && ok4 && ok5 && ok6 && ok7 && ok8 && ok9 && ok10 && ok11 && ok12 && ok13 && ok14 && ok15 && ok16;
console.log(ok ? 'SMOKE OK' : 'SMOKE FAILED');
if (process.argv.includes('--close')) {
  // Closing the only window quits the app (see main/index.ts), which also ends `electron-vite dev`.
  await send('Runtime.evaluate', { expression: 'setTimeout(() => window.close(), 100); 0' });
}
ws.close();
process.exit(ok ? 0 : 1);
