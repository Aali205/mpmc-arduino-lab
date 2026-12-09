/**
 * Locates the bundled Arduino toolchain. Node-only (main process and tests).
 *
 * Layout (identical in development and in the installed app):
 *   <vendor>/arduino-cli/arduino-cli.exe
 *   <vendor>/arduino-data/            arduino-cli data dir (package index + cores + tools)
 *   <vendor>/arduino-user/            arduino-cli "user" dir (sketchbook / libraries)
 */
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export interface ToolchainPaths {
  vendorDir: string;
  cliExe: string;
  dataDir: string;
  userDir: string;
  downloadsDir: string;
}

export const FQBN = 'arduino:avr:mega';
export const CORE_ID = 'arduino:avr';

/**
 * @param vendorDir explicit vendor directory. When omitted, uses $MPMC_VENDOR_DIR
 *   or ./vendor relative to the current working directory (development / tests).
 */
export function resolveToolchain(vendorDir?: string): ToolchainPaths {
  const dir = resolve(vendorDir ?? process.env['MPMC_VENDOR_DIR'] ?? join(process.cwd(), 'vendor'));
  const exe = process.platform === 'win32' ? 'arduino-cli.exe' : 'arduino-cli';
  return {
    vendorDir: dir,
    cliExe: join(dir, 'arduino-cli', exe),
    dataDir: join(dir, 'arduino-data'),
    userDir: join(dir, 'arduino-user'),
    downloadsDir: join(dir, 'arduino-data', 'staging'),
  };
}

export function toolchainExists(p: ToolchainPaths): boolean {
  return existsSync(p.cliExe) && existsSync(join(p.dataDir, 'packages', 'arduino', 'hardware', 'avr'));
}

/** Environment for arduino-cli so it never touches the user's own ~/.arduino15 or the network. */
export function toolchainEnv(p: ToolchainPaths): NodeJS.ProcessEnv {
  return {
    ...process.env,
    ARDUINO_DIRECTORIES_DATA: p.dataDir,
    ARDUINO_DIRECTORIES_DOWNLOADS: p.downloadsDir,
    ARDUINO_DIRECTORIES_USER: p.userDir,
    ARDUINO_UPDATER_ENABLE_NOTIFICATION: 'false',
    ARDUINO_METRICS_ENABLED: 'false',
  };
}
