# Writing a module behaviour (src/sim/modules/*.ts)

A module behaviour simulates one part kind from `src/circuit/catalog.ts`. It is
created by a factory `(ctx: ModuleContext) => ModuleBehaviour` (types in
`src/sim/types.ts`) and registered in `src/sim/registry.ts`.

Rules:
- Never touch the emulator directly. Use `ctx.level(leg)`, `ctx.drive(leg, 'high'|'low'|'z')`,
  `ctx.analogOut(leg, volts)`, `ctx.after(cycles, cb)` (16 cycles = 1 µs; `ctx.cyclesPerUs`),
  `ctx.control(key)` (inspector slider/toggle from the catalog `controls`), `ctx.option(key, fallback)`
  (part option), `ctx.pressed(key)`, `ctx.takeEvent()` (UI events), `ctx.report({...})`.
- `onLevel(leg, high, cycles)` is called when the net of one of the module's legs changes level
  (cycle-accurate, inside the emulator). `tick()` is called ~every 15 ms of wall time.
- I2C slave: return `i2c: { sdaLeg, sclLeg, address(), start(write), write(byte) → ack, read() → byte, stop() }`.
  The bus only connects it when SDA/SCL legs are wired to the board's SDA/SCL pins.
- SPI slave: return `spi: { csLeg, sckLeg, mosiLeg, misoLeg, transfer(mosi) → miso, select?(), deselect?() }`.
  Connected only when SCK/MOSI legs are on the hardware SPI pins; `transfer` is called while CS is low.
- Bit-banged protocols (shiftOut, software SPI, 1-Wire, DHT, WS2812) are decoded from `onLevel` edges.
- `ctx.powered()` is false until VCC/GND legs are on 5V/GND nets; behave as dead then.
- Report only plain JSON (numbers, strings, arrays). Big frame buffers: report the whole
  buffer only when it changed (keep a dirty flag).
- The drawing in `src/renderer/workbench/parts/modules.ts` reads these report keys:
  - ds1307: `{ time: 'HH:MM:SS' }`; max7219: `{ rows: number[8] }` (bit 7 = left pixel);
    74hc165: `{ q }`; nokia5110: `{ fb: number[] (84×6 pages, packed like SSD1306), width: 84, height: 48 }`;
    ili9341: `{ fb: Uint16Array|number[] RGB565 320×240 (width 240 height 320 in portrait), width, height }`;
    microsd: `{ files }`; ir-receiver: `{ burst }`; mfrc522: none; mpu6050/bmp180/hx711: none (faces use controls).
- Add a unit test in `tests/` that exercises the behaviour with a fake ModuleContext (see tests/modules.test.ts
  helper `fakeContext`) — no compiler needed.
