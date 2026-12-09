// Download the Arduino toolchain into vendor/ (what the installer bundles):
//   vendor/arduino-cli/arduino-cli.exe        arduino-cli 1.6.0 (GPL-3.0)
//   vendor/arduino-data/                      arduino:avr 1.8.8 core + avr-gcc (data dir)
//
//   npm run fetch:toolchain
//
// Only arduino-cli itself is fetched by this script; the core and avr-gcc are
// installed by arduino-cli from Arduino's package index. Runs on Windows, which
// is the only platform the installer targets. Safe to re-run: skips what exists.
import { existsSync, mkdirSync, rmSync, writeFileSync, createWriteStream } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const CLI_VERSION = '1.6.0';
const CORE = 'arduino:avr@1.8.8';
const CLI_URL = `https://github.com/arduino/arduino-cli/releases/download/v${CLI_VERSION}/arduino-cli_${CLI_VERSION}_Windows_64bit.zip`;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const vendor = join(root, 'vendor');
const cliDir = join(vendor, 'arduino-cli');
const cliExe = join(cliDir, 'arduino-cli.exe');
const dataDir = join(vendor, 'arduino-data');
const env = {
  ...process.env,
  ARDUINO_DIRECTORIES_DATA: dataDir,
  ARDUINO_DIRECTORIES_DOWNLOADS: join(dataDir, 'staging'),
  ARDUINO_DIRECTORIES_USER: join(vendor, 'arduino-user'),
  ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
  ARDUINO_METRICS_ENABLED: 'false',
};
const cli = (...args) => execFileSync(cliExe, args, { env, stdio: 'inherit' });

if (process.platform !== 'win32') {
  console.error('fetch-toolchain: the installer is Windows-only; run this on Windows.');
  process.exit(1);
}

if (!existsSync(cliExe)) {
  console.log(`downloading ${CLI_URL}`);
  mkdirSync(cliDir, { recursive: true });
  const zip = join(vendor, 'arduino-cli.zip');
  const res = await fetch(CLI_URL);
  if (!res.ok || !res.body) throw new Error(`download failed: HTTP ${res.status}`);
  await pipeline(Readable.fromWeb(res.body), createWriteStream(zip));
  // Windows ships bsdtar, which reads zip. Use it by absolute path: a `tar` on PATH may be GNU tar (no zip support).
  const bsdtar = join(process.env.SystemRoot ?? 'C:\Windows', 'System32', 'tar.exe');
  execFileSync(bsdtar, ['-xf', zip, '-C', cliDir], { stdio: 'inherit' });
  rmSync(zip);
  if (!existsSync(cliExe)) throw new Error(`extraction produced no ${cliExe}`);
  console.log(`arduino-cli ${CLI_VERSION} → ${cliDir}`);
} else {
  console.log(`arduino-cli already at ${cliExe}`);
}

const coreDir = join(dataDir, 'packages', 'arduino', 'hardware', 'avr', CORE.split('@')[1]);
if (!existsSync(coreDir)) {
  mkdirSync(dataDir, { recursive: true });
  cli('core', 'update-index');
  cli('core', 'install', CORE);
  console.log(`${CORE} → ${coreDir}`);
} else {
  console.log(`${CORE} already at ${coreDir}`);
}

cli('version');
cli('core', 'list');
writeFileSync(join(vendor, 'VERSIONS.txt'), `arduino-cli ${CLI_VERSION}\n${CORE}\nfetched ${new Date().toISOString()}\n`);
