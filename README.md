# MPMC Arduino Lab

Offline desktop simulator of the Arduino Mega 2560 for the Microprocessors &
Microcontrollers course. Student code is compiled with the real Arduino
toolchain (arduino-cli + avr-gcc, `arduino:avr:mega`) and executed on an
emulated ATmega2560 (avr8js).

## Download / التحميل

**Windows installer:** <https://github.com/Aali205/mpmc-arduino-lab/releases/latest>
— download `MPMC Arduino Lab Setup <version>.exe`, double-click, done. No
administrator rights and no internet needed after that. Windows SmartScreen
shows *unknown publisher* once: click **More info → Run anyway**.

**مثبّت ويندوز:** من الرابط أعلاه حمّل ملف `Setup` وشغّله. لا يحتاج صلاحيات مدير
ولا إنترنت بعد التثبيت. إذا ظهرت رسالة SmartScreen اضغط **More info ← Run anyway**.

**Browser demo / نسخة العرض في المتصفح:** <https://aali205.github.io/mpmc-arduino-lab/>
— the same front end running in the browser: experiments, breadboard wiring,
wiring check, schematics, plots and exam mode. Verify / Upload need the real
compiler, so they only work in the installed Windows app.
نفس الواجهة تعمل في المتصفح للتجربة؛ التحقق والرفع يحتاجان التطبيق المثبّت.

The installer is built by GitHub Actions (`.github/workflows/build.yml`) on
every push; pushing a tag `vX.Y.Z` publishes it on the Releases page.

## Build from source

```powershell
npm ci
npm run fetch:toolchain      # arduino-cli 1.6.0 + arduino:avr 1.8.8 → vendor/ (~250 MB download)
npm test
npm run dev                  # run the app
npm run pack                 # dist/MPMC Arduino Lab Setup <version>.exe
```

The 10 solution sketches live in `sketches/solutions/` and are built into the
app. The **Solution** button places the reference wiring on the breadboard and
loads the solution code, for everyone, except during an exam. There is no
teacher passcode.

## The full lab (0.6): boards, parts, zoom

- **Boards:** Arduino Mega 2560, Uno, Nano and Pro Mini (all emulated with
  avr8js; the compiler is told the board's FQBN). Pick one with the board
  button in the top bar; pins that do not exist on the new board lose their
  wires. ESP32, Pico, STM32, Leonardo and Due cannot be emulated offline with
  free software, so they are not offered.
- **Bench:** full-size breadboard (63 columns). Mouse wheel zooms, dragging
  the background pans, `+` `−` `0` keys and the Fit / Breadboard buttons.
- **Parts:** the "Add a part" button opens a full-screen gallery with a picture
  of every part, category tabs and search (`src/circuit/catalog.ts`, ~55
  kinds modelled on the Wokwi list). Every list in the app is a full-screen
  chooser rather than a drop-down. Recently used parts stay in the bin.
- **Modules** (sensors, displays, drivers) are simulated cycle by cycle in
  `src/sim/` through a digital/analog bus between the emulator and each
  behaviour (`src/sim/modules/*`, contract in `docs/MODULE_CONTRACT.md`):
  DHT22, HC-SR04, DS18B20 (1-Wire), PIR, gas/flame/sound, NTC, MPU6050,
  BMP180, HX711, DS1307, KY-040 encoder, joystick, 4×4 keypad, IR remote,
  RC522 RFID, servo, stepper, A4988, relay, NeoPixel strip/ring/matrix,
  TM1637, MAX7219, 74HC595/165, LCD 16×2 / 20×4 (parallel and I2C),
  SSD1306 / SH1107 OLED, Nokia 5110, ILI9341 TFT, microSD, HC-05 Bluetooth
  (with a phone terminal in the inspector), logic gates, clock generator,
  plus the passives: RGB LED, bar graph, 7-segment, slide/tilt/DIP switches,
  slide pot.
- **Inspector:** selecting a module shows its sliders and toggles
  (temperature, distance, weight, acceleration, card on the reader …) and,
  for the HC-05, the phone terminal.
- **Experiments 11–20** use the new parts without any extra library:
  ultrasonic distance, PIR alarm, relay lamp, RGB colours, 7-segment
  counter, 74HC595 LEDs, joystick, keypad lock, Bluetooth LED control
  (HC-05 over SoftwareSerial, with the phone terminal), and the phone
  station (HC-SR04 + HC-05 + LCD 16×2 I2C + LDR night light, all
  pre-wired: choosing it opens the 📱 Phone panel and takes the sensor's
  distance from the phone's Bluetooth signal strength, a rough estimate
  of the real phone-to-PC distance; it shows live on the LCD and comes
  back as centimetres on the phone, the phone's light sensor switches the
  LED on in the dark, and the phone's quick buttons force the LED on, off
  or blinking).


### Bundled Arduino libraries (0.6.1)

The installer ships 25 Arduino libraries so sketches that `#include` Servo, Stepper,
LiquidCrystal (parallel and I2C), DHT, OneWire + DallasTemperature, Adafruit NeoPixel,
Keypad, IRremote, TM1637, LedControl, HX711, Adafruit BMP085, RTClib, Adafruit GFX /
SSD1306 / SH110x / PCD8544 / ILI9341 / MPU6050, MFRC522 and SD compile offline.
`npm run fetch:libraries` downloads them once (≈ 6 MB, pinned GitHub tags) into
`vendor/arduino-user/libraries`; `sketches/library-checks/` holds one minimal sketch per
library and `tests/libraries.test.ts` compiles them all.

### Serial pins RX/TX on the board (0.6.2)

The header pins print their UART role like the real silkscreen: `0 RX0` / `1 TX0` for
`Serial`, and on the Mega `14 TX3`, `15 RX3`, `16 TX2`, `17 RX2`, `18 TX1`, `19 RX1` for
`Serial3`…`Serial1` (the Uno, Nano and Pro Mini have `0 RX` / `1 TX`). Hovering a pin names
the port. The board also has the TX and RX LEDs next to `L` and `ON`: TX flashes while the
sketch is `Serial.print`ing; RX stays dark because nothing sends to the board's USB serial
input in the simulator (`src/circuit/boards.ts` `serialLabels`, `src/renderer/workbench/draw.ts`).

## Phone link: a real phone over Bluetooth (0.7)

<a id="phone-link"></a>
A phone paired with the PC becomes part of the bench. The phone app (`android/`,
**MPMC Lab Phone**, APK on the release page) opens a Bluetooth serial (SPP) connection
to the PC's *incoming* Bluetooth COM port; the lab feeds those bytes into the simulated
HC-05 on the bench, so the sketch reads them exactly as from a real module, and the
sketch's answers go back to the phone. The phone's own sensors can drive the bench
parts: motion → MPU6050, microphone → sound sensor, light → LDRs (room light), and a
distance slider or the phone's Bluetooth LE signal strength → HC-SR04 (a rough estimate,
about ±1 m; calibrate once with the phone 1 m away).

Setup, once: pair the phone in Windows Bluetooth settings; *More Bluetooth settings →
COM Ports → Add → Incoming* (the 📱 Phone panel has a button that opens that dialog);
install the APK on the phone. Then: in the phone app connect to the PC, on the bench
open the 📱 Phone panel and *Open link*. Lines the phone sends that start with `@`
are control lines (`@hello`, `@hb`, `@sens …`, `@dist …`, see `android/README.md` and
`src/shared/phoneProtocol.ts`); everything else is raw text for the HC-05. PC side:
`src/main/phoneLink.ts` (serialport), `src/renderer/phoneLink.ts` (panel, routing,
RSSI → distance via Web Bluetooth `watchAdvertisements`). The browser demo shows the
panel disabled.

### The PC finds the phone's beacon by itself (0.12.1, 0.12.2)

Experiment 20 no longer needs a *Find phone* click. When an experiment asks for the
phone's distance, the lab starts its own Bluetooth LE scanner, `tools/ble-scan/ble-scan.exe`
(a 7 KB C# program on the Windows advertisement watcher, source and build script beside
it; installed under `resources/vendor/ble-scan`), and every advertisement of the phone's
beacon arrives as a signal strength in dBm. The panel shows *Listening for the phone
beacon…*, then `-61 dBm ≈ 1.1 m · <phone name>`, and *Beacon lost* when no advertisement
came for 5 s (phone app closed or *Advertise for distance* off). Calibrate once with the
phone 1 m away. On other platforms the Web Bluetooth *Find phone* button remains. PC
side: `src/main/bleScan.ts`; the reading is still an estimate from signal strength
(about ±1–2 m in a room): consumer Bluetooth exposes no time-of-flight.

### WiFi or Bluetooth: two fronts in the phone app (0.12)

The phone app now opens on a question, *How is the Arduino connected to the phone?*,
with two cards. **Bluetooth** (blue front) is the link above: paired PC, HC-05 on the
bench, proximity beacon. **WiFi** (green front) needs no pairing: phone and PC on the
same WiFi, the lab's 📱 panel offers *WiFi · local network* in its port list, *Open
link* starts a small server on this PC and shows its address with a QR code; the phone
app scans the QR code (or takes the address typed in) and the same terminal, quick
buttons and sensor stream work over the network. On the bench the WiFi bytes go to the
new **ESP-01 WiFi serial module** (RXD, TXD, GND, VCC; a transparent 9600-baud serial
link like the HC-05, with a name the phone app shows), or to an HC-05 when that is the
only module there. The choice is remembered on the phone; *Change connection* at the
top of the lab screen goes back to the chooser. PC side: `src/main/wifiLink.ts` (TCP
server, port 7331), the same `@` line protocol; phone side: `android/.../WifiLink.kt`,
`ChooserActivity.kt`.

### Installing the phone app from a QR code (0.7.1)

The header has a small QR code next to the language button. Click it for a
full-screen one: scanning it with the phone camera downloads the Android app
(`MPMC-Lab-Phone.apk`, the fixed-name copy that every release attaches), so
students never need to type a link. Since 0.7.3 the code points at the copy on
the Pages site (<https://aali205.github.io/mpmc-arduino-lab/MPMC-Lab-Phone.apk>),
because github.com is unreachable from some mobile networks (Syrian carriers,
for one) while `*.github.io` opens; the Pages deploy copies the APK there from
the release, and the popup shows the release link as well. The code is generated offline inside the
app (`src/shared/qr.ts`, a small ISO 18004 encoder with its own round-trip test).

### Each student's own Bluetooth name (0.7.2)

When an HC-05 is added to the bench the lab asks for its *Bluetooth name* (the
real module's `AT+NAME`; default `HC-05`), and the inspector lets the student
change it any time. The name is printed on the module, and as soon as the phone
connects the PC answers its `@hello` with `@name <name>` (`src/shared/phoneProtocol.ts`),
so the phone app shows *Connected to "Ahmad" (the HC-05 on ALIS-PC)* and, from
then on, lists that PC under the student's name in its paired-devices picker.
Renaming while the phone is connected updates it at once.

### Every pin of every board (0.7.2)

`tests/boards.pins.test.ts` checks each board's drawn header against the real
board: the Mega now has its 2×18 end header (22–53 with the 5V and GND pairs,
`columns` in `src/circuit/boards.ts`), the Pro Mini its inboard A4–A7 (so I2C
works on it) and the RAW / VCC silkscreen; a repeated 5V / GND is drawn as
`5V1` / `GND2` and maps back to the power net. The parts catalogue was checked
module by module against the real pinouts.


## Live error checking in the editor

While the student types, `src/lint/sketchLint.ts` checks the sketch (no
compiler involved): misspelt or wrongly-capitalised Arduino names
(`pinmode`, `dealy`, `Serial.printn`), `ON`/`OFF` instead of `HIGH`/`LOW`,
missing `;`, `=` inside a condition, missing or extra `(` `)` `{` `}`,
wrong argument counts or a missing comma in `pinMode` / `digitalWrite` /
`delay` …, undeclared variables, Arabic characters or curly quotes in code,
unclosed strings and comments, missing `setup()`/`loop()`. Each finding is a
red (error) or amber (warning) wavy underline with a dot in the gutter; hovering
shows what is wrong and how to write it, in the UI language, with a one-click
**Fix it / صحّح** button when the fix is a simple replacement. The real
compiler still runs on Verify / Upload and its errors are shown the same way.

## New experiment / تجربة جديدة

The last row of the experiments list, **+ تجربة جديدة**, opens a form where a
student or teacher describes their own experiment: title and goal (Arabic and
English), parts list, pins used (e.g. `2 button, 13 LED, A0 pot`) and wiring
notes. It is added to the list as experiment 11, 12, … with its own sketch and
breadboard, saved on that computer. Optional: keep the current breadboard as
the reference wiring (Auto-wire loads it) and, for an unlocked teacher, the
current code as the solution. Custom experiments have no automatic wiring
check or schematic and are not part of exam mode. Edit / delete from the card.

آخر صف في قائمة التجارب **+ تجربة جديدة** يفتح نموذجاً يصف فيه الطالب أو المدرّس
تجربته الخاصة، فتُضاف إلى القائمة بكود ولوحة توصيل خاصين بها وتُحفظ على الجهاز.

### Drawing the diagram of a custom experiment (0.9)

A custom experiment has no ready-made diagram, so its **Circuit diagram** button
opens a full-screen schematic editor (`src/renderer/schematicEditor.ts`): a
palette of standard symbols (Arduino box with editable pin names, module/IC box,
resistor, LED, diode, capacitor, push button, switch, potentiometer, LDR, buzzer,
lamp, motor, NPN transistor, battery, 5V, GND, junction, text) on the side and a
grid canvas. Click a symbol to add it, drag it into place (snaps to the grid),
`R` rotates, double-click edits the label (and pins / LED colour), `W` or a click
on a terminal starts a wire that goes from click to click and snaps to
terminals, `Delete` removes, `Ctrl+Z` / `Ctrl+Y` undo and redo. **Save diagram**
stores it with the experiment (`schematic` on the custom experiment,
`src/circuit/schematicDoc.ts` is the model and `schematicDraw.ts` draws it with
the same symbol style as the built-in diagrams); from then on the button shows
the diagram with an **Edit diagram** button, exactly like a built-in experiment.

التجربة المخصصة ليس لها مخطط جاهز، لذا يفتح زر **المخطط الكهربائي** فيها
محرّراً بملء الشاشة: رموز قياسية في الجانب (أردوينو بأرجل قابلة للتعديل، وحدة،
مقاومة، ليد، ديود، مكثف، زر، مفتاح، مقاومة متغيرة، LDR، بازر، مصباح، محرك،
ترانزستور، بطارية، 5V، GND، نقطة وصل، نص) ولوحة بشبكة. انقر الرمز لإضافته
واسحبه، R للتدوير، نقرة مزدوجة للتسمية، W أو نقرة على طرف لبدء سلك، ثم **حفظ
المخطط** فيُعرض بعدها كمخطط التجربة مع زر **تعديل المخطط**.

## Registers tab: an 8-bit processor, one step at a time (0.8)

<a id="registers"></a>
The third tab, **Registers / المسجلات**, is the course's register-level lab: the
student writes a short assembly program for the classic 8-bit processor of the
lectures (Intel 8085 instruction set and syntax, the same the lecture slides and
sim8085 use), assembles it and watches it run register by register.

* **Program**: a CodeMirror editor with assembly highlighting. Errors are
  underlined while typing and listed under the editor with the line number, in
  Arabic and English. **Assemble & load** puts the program in memory; **New**
  and **Solution** work like the Arduino tab. The assembler accepts labels
  (`AGAIN:`), `ORG`, `EQU`, `SET`, `DB`, `DW`, `DS`, `END`, numbers with `H`,
  `D`, `O`/`Q`, `B` suffixes, `'A'` characters, `$` and expressions.
* **Machine code**: address, bytes, label and instruction for every line; the
  line about to run is marked, the one just run is tinted.
* **Registers & flags**: A, B, C, D, E, H, L as glowing seven-segment hex digits
  with their 8 bit lamps and decimal value; SP and PC as 16-bit digits; the five
  flags S Z AC P CY as amber lamps; a memory bar with the address just read or
  written. A register that changed flashes, and an arrow with a moving dot shows
  where the data came from and where it went (B → A for `ADD B`, A → M for `STA`).
* **Timeline**: ⏮ ◀ ▶ ▶| ⏭, a slider and *Step n of N*. ▶ plays one
  instruction per second (speed 0.5× to 10×); ◀ steps **back**: registers,
  flags, memory and ports return to their previous values, the arrow runs in
  reverse in amber. Keys: → step, ← back, space play/pause. Stepping back and
  forward is exact because every step is recorded (up to 20 000 steps; a
  program that never reaches `HLT` stops there with a note).
* **What happened in this step**: the instruction with its bytes and address, a
  one-line explanation in the current language with the other language under it
  (`A ← A + B = 03H + 03H = 06H (flags: P=1)`, `Z = 0 → jump to AGAIN (0006H)`),
  and the next instruction. T-states are counted.
* **Memory**: 64 bytes around the address the program is using (it follows the
  program), with the bytes written this step highlighted; click a byte to edit
  it (input data for the program). **I/O ports**: every port the program uses
  with its bits; click to set the value `IN` will read.
* **Register experiments**: twelve programs with a description, preloaded data
  and an expected result, from the lecture's multiply-by-repeated-addition
  (3 × 4 with `ADD B` / `DCR C` / `JNZ`) to carry handling, largest number in
  an array, bit counting, BCD conversion, a factorial with `CALL`/`RET`, a
  reverse copy with two pointers, a counter on an output port and `PUSH`/`POP`.
  **Check result** runs the student's program and compares A, memory or the
  port with the expected values.
* **Your own register experiments (0.10)**: the **+ New register experiment**
  row at the end of the list opens a form: title and goal in Arabic and
  English, the data to preload in memory (`2000: 7F 85`, one block per line),
  the expected result at `HLT` (`A = 0CH, M[2100H] = 0CH, PORT 01H = 03H`) and
  a tick to save the program currently in the editor as its solution. The
  experiment is numbered after the built-in ones, saved on that PC, judged by
  **Check result** like any other, and has **Edit** and **Delete** buttons.

The processor core is in `src/registers/` (instruction table, two-pass
assembler, CPU with exact 8085 flag rules, timeline) and is tested in
`tests/registers.test.ts`; it also runs in the browser demo, no compiler needed.

## Layout: three full-size views

The window opens maximised with three tabs under the header. **Board &
experiments** shows the experiment list and card on one side and the workbench
(Arduino Mega + breadboard) across the rest of the screen, with the wiring
result, pin cards and plotter under it. **Code** shows the editor full height
with the compiler output and Serial Monitor beside it. Verify / Upload / Stop
sit in the tab bar and work from both tabs; a failed compile switches to the
Code tab so the underlined error is visible. **Registers** is the assembly
lab above. The chosen tab is remembered.

## Status: Milestone 6 — Installer, offline check, teacher guide

- `npm run pack` builds `dist/MPMC Arduino Lab Setup <version>.exe`: a per-user
  NSIS installer (no admin rights, installs under `%LOCALAPPDATA%\Programs`,
  desktop + Start-menu shortcut, English/Arabic installer UI). Config in
  `electron-builder.yml`; app icon drawn by `npm run gen:icon`.
- The installer carries arduino-cli, the `arduino:avr` core and avr-gcc
  (`resources/vendor`), the licences and the teacher guide. It leaves out
  avrdude, arduinoOTA and the 60 MB library index.
- `docs/TEACHER_GUIDE.md`: bilingual guide (install, teacher mode, exam mode,
  building). It is also installed next to the app as `resources/TEACHER_GUIDE.md`.
- `scripts/verify-installed.ps1` checks an installed copy: files present,
  a compile with the shipped toolchain behind a dead
  HTTP proxy, and that the app window opens (screenshot in `.tmp/`).
- Offline: the app never opens a network connection. The toolchain runs with
  the updater and metrics disabled, the renderer's CSP allows only `'self'`,
  and the smoke test can run with a dead HTTP proxy to prove compiles need no network.

## Milestone 5 — Solutions, teacher dialog, exam mode

- **Solutions are open.** The 10 solution sketches (`sketches/solutions/`) are
  bundled as text (`src/renderer/solutions.ts`). The **Solution** button puts
  the reference wiring on the breadboard and the solution code in the editor.
  Hidden during an exam. (Earlier versions encrypted them behind a teacher
  passcode; that was removed in 0.4.0 at the course's request.)
- **Teacher** button: opens the exam settings and the results list directly.
- **Exam mode**: teacher sets the allowed experiments, how many each student
  gets at random, the duration and whether the circuit diagram is allowed.
  The student enters name + ID; the sidebar shows only the assigned experiments,
  Auto-wire and Solution are off, a countdown runs in a red bar, and the exam
  survives a reload. Submit (or time-out) re-checks every assigned circuit,
  scores 1 point for correct wiring + 1 for a sketch that compiled and ran, and
  writes `%APPDATA%\MPMC Arduino Lab\exam-results\<time>_<id>_<name>.json`
  with the sketches and circuits for the teacher to grade. Practice work is untouched.
- the packaged app has no menu and no DevTools.

## Milestone 4 — Experiments UI

Milestone 4 gives the app its real front-end, modelled on the course's web prototype:

- three columns: experiments sidebar (EN + AR names, ✓ when wiring passed and
  the sketch ran), centre experiment card (description, parts, pins, 4 steps,
  Circuit diagram / Check wiring / Auto-wire / Unplug all) + bench + wiring
  messages + pin plotter (last 6 s, 0–255) + pin cards, right column with round
  Verify / Upload / Stop buttons, New sketch, Solution, tabbed CodeMirror editor
  (C++ colours, line numbers, compiler errors underlined), status strip,
  compiler output and Serial Monitor (Autoscroll + Clear)
- Arabic (RTL, default) / English toggle in the header (`src/renderer/i18n.ts`);
  every label, hint and warning is bilingual
- schematic view per experiment (`src/renderer/schematic.ts`)
- circuit and sketch are remembered per experiment (localStorage)
- Exam mode button is present but disabled until Milestone 5

Milestone 3 adds the breadboard workbench (`src/circuit/`, `src/renderer/workbench/`):

- half-size breadboard (30 columns, rails tied to 5V/GND) next to the Mega
  headers; parts bin (resistor 220/330/1k/10k, LED in 4 colours, button, pot,
  buzzer, LDR); click-to-place, drag, R to rotate, Del, undo/redo, wires by
  clicking two holes/pins; circuit saved in localStorage
- netlist by union-find over strips / rails / header pins (`netlist.ts`)
- resistive DC solver (`solver.ts`): LED current → brightness, PWM duty scales
  it, buzzer tone from the pin frequency, input-pin voltages, floating-input
  detection, 5V–GND short, pin overload, **LED burn-out without a resistor**
- topology wiring check per experiment with bilingual messages (`checker.ts`,
  `src/experiments/wiring.ts`): missing / extra parts, wrong value or colour,
  reversed LED, LED without resistor, button on one strip, pot wired from an
  end leg, missing pull-down …
- Auto-wire (ideal layout) and Unplug all; buzzer sound through Web Audio;
  interactive button (mouse or Space), pot knob (drag), room-light slider for the LDR
- `tests/circuit.test.ts`: netlist, solver and checker unit tests
- `scripts/smoke-cdp.mjs`: 5 end-to-end scenarios in the real window

Milestone 2 (PWM, ADC, buttons):

- `PinMonitor` (duty cycle, frequency, edge intervals) shared by tests and UI
- the 10 course solutions in `sketches/solutions/` (bundled into the app
  encrypts them) and their catalogue in `src/experiments/catalog.ts`
- `tests/solutions.integration.test.ts`: every solution compiles with the real
  toolchain and behaves correctly with ideal wiring injected directly
  (buttons → pin inputs, pot/LDR → ADC voltage): PWM on Timer0 OC0A at 976 Hz,
  ADC → duty mapping, tone() at 1000 Hz, debounce, traffic-light timing, …
- virtual inputs in the UI: sketch picker, hold-button for pin 8 (mouse or
  Space), A0 voltage slider, live pin cards (level · duty · frequency)

Milestone 1 (engine proof):

- bundled `arduino-cli` 1.6.0 + `arduino:avr` 1.8.8 core compile sketches offline (`vendor/`)
- real compiler errors with file/line/column
- ATmega2560 emulation: 256 KB flash, 8 KB SRAM, 22-bit PC, ports A–L,
  timers 0–5 with output-compare pins, USART0, 16-channel ADC (MUX5)
- Arduino pin → port/bit/timer map generated from the core's `pins_arduino.h`
- minimal UI: editor, Verify / Upload / Stop, pin-13 LED, Serial Monitor,
  real-time pacing (1 simulated s ≈ 1 real s) with a speed read-out

## Run

```powershell
npm install
npm run dev
```

`npm run dev` starts Electron with hot reload. Other scripts:

| Script | What it does |
|---|---|
| `npm test` | Vitest: pin map, ATmega2560 config, Intel HEX, circuit (netlist/solver/checker), Blink integration, all 10 solutions (compile + emulate; hex cached in `.tmp/hex-cache`) |
| `npm run typecheck` | strict TypeScript for main/preload/renderer |
| `npm run build` | production bundles in `out/` |
| `npm run gen:pinmap` | regenerate `src/emulator/pinmap.generated.ts` from the bundled core |

Dev-only smoke check of the real window (DevTools protocol):

```powershell
$env:MPMC_REMOTE_DEBUG_PORT = "9333"; npm run dev
```

```powershell
node scripts/smoke-cdp.mjs 9333 --close
```

## Layout

```
src/main/       Electron main process (window, IPC to the compiler)
src/preload/    typed contextBridge (window.mpmc)
src/renderer/   UI (main.ts, i18n, editor, plotter, schematic), workbench/ (store, SVG drawing, interaction), simWorker.ts (emulator + circuit solver in a Web Worker)
src/circuit/    geometry, parts, netlist, solver, wiring checker
src/compiler/   arduino-cli wrapper (Node only)
src/emulator/   ATmega2560 config, board, pin map, pin monitor, Intel HEX
src/experiments/ experiment catalogue (pins, titles EN/AR), expected circuits + ideal wiring
src/shared/     types shared across processes
vendor/         arduino-cli + arduino-data (core, avr-gcc) — bundled, offline
sketches/       Blink demo + the 10 solution sketches (tests + UI picker)
tests/          Vitest
```

Third-party licences: see `THIRD_PARTY_LICENSES.md`.
