// Fetch the Arduino libraries the module experiments need into
// vendor/arduino-user/libraries (arduino-cli's user libraries folder, bundled
// by the installer). Pinned GitHub release zips, extracted with the Windows
// bsdtar. Run once: node scripts/fetch-libraries.mjs   (≈ 6 MB download)
import { fileURLToPath } from 'node:url';
import { createWriteStream, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { dirname, join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(root, 'vendor', 'arduino-user', 'libraries');
const tmp = join(root, 'vendor', 'arduino-user', 'tmp');

/** name → GitHub "owner/repo@tag" (the zip's top folder is renamed to `name`) */
export const LIBRARIES = {
  Servo: 'arduino-libraries/Servo@1.2.2',
  Stepper: 'arduino-libraries/Stepper@1.1.3',
  LiquidCrystal: 'arduino-libraries/LiquidCrystal@1.0.7',
  SD: 'arduino-libraries/SD@1.3.0',
  DHT_sensor_library: 'adafruit/DHT-sensor-library@1.4.6',
  Adafruit_Unified_Sensor: 'adafruit/Adafruit_Sensor@1.1.14',
  OneWire: 'PaulStoffregen/OneWire@v2.3.8',
  DallasTemperature: 'milesburton/Arduino-Temperature-Control-Library@v4.0.4',
  Adafruit_NeoPixel: 'adafruit/Adafruit_NeoPixel@1.12.3',
  Keypad: 'Chris--A/Keypad@3.1.1',
  IRremote: 'Arduino-IRremote/Arduino-IRremote@v4.4.1',
  TM1637: 'avishorp/TM1637@v1.2.0',
  LedControl: 'wayoda/LedControl@1.0.6',
  LiquidCrystal_I2C: 'johnrickman/LiquidCrystal_I2C@1.1.3',
  HX711: 'bogde/HX711@0.7.5',
  Adafruit_BMP085_Library: 'adafruit/Adafruit-BMP085-Library@1.2.4',
  RTClib: 'adafruit/RTClib@2.1.4',
  Adafruit_GFX_Library: 'adafruit/Adafruit-GFX-Library@1.11.11',
  Adafruit_BusIO: 'adafruit/Adafruit_BusIO@1.16.2',
  Adafruit_SSD1306: 'adafruit/Adafruit_SSD1306@2.5.13',
  Adafruit_SH110X: 'adafruit/Adafruit_SH110x@2.1.11',
  Adafruit_PCD8544_Nokia_5110_LCD_library: 'adafruit/Adafruit-PCD8544-Nokia-5110-LCD-library@2.0.3',
  Adafruit_ILI9341: 'adafruit/Adafruit_ILI9341@1.6.1',
  Adafruit_MPU6050: 'adafruit/Adafruit_MPU6050@2.2.6',
  MFRC522: 'miguelbalboa/rfid@1.4.11',
};

async function download(url, file) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'User-Agent': 'mpmc-lab-fetch' } });
  if (!res.ok || !res.body) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(file));
}

async function main() {
  const tar = join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'tar.exe');
  if (!existsSync(tar)) throw new Error(`bsdtar not found at ${tar}`);
  mkdirSync(libDir, { recursive: true });
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  let fetched = 0;
  for (const [name, spec] of Object.entries(LIBRARIES)) {
    const dest = join(libDir, name);
    if (existsSync(join(dest, 'library.properties'))) {
      console.log(`  ok   ${name} (present)`);
      continue;
    }
    const [repo, tag] = spec.split('@');
    const url = `https://codeload.github.com/${repo}/zip/refs/tags/${tag}`;
    const zip = join(tmp, `${name}.zip`);
    process.stdout.write(`  get  ${name} ← ${repo} ${tag} … `);
    await download(url, zip);
    const out = join(tmp, name);
    mkdirSync(out, { recursive: true });
    execFileSync(tar, ['-xf', zip, '-C', out]);
    const top = readdirSync(out).find((d) => !d.startsWith('.'));
    if (!top) throw new Error(`empty archive for ${name}`);
    rmSync(dest, { recursive: true, force: true });
    renameSync(join(out, top), dest);
    // examples and docs are not needed by the compiler and bloat the installer
    for (const extra of ['examples', 'docs', 'pictures', 'images', 'extras', '.github']) rmSync(join(dest, extra), { recursive: true, force: true });
    console.log('done');
    fetched++;
  }
  rmSync(tmp, { recursive: true, force: true });
  console.log(`${fetched} librar${fetched === 1 ? 'y' : 'ies'} fetched into ${libDir}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
