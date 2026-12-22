/**
 * Compiles Arduino sketches with the bundled arduino-cli, exactly like the
 * Arduino IDE does (same core, same avr-gcc, same flags for arduino:avr:mega).
 * Node-only: used by the Electron main process and by the tests.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CompileDiagnostic, CompileResult, ToolchainInfo } from '../shared/ipc';
import { CORE_ID, FQBN, resolveToolchain, toolchainEnv, toolchainExists, type ToolchainPaths } from './paths';

interface CliDiagnostic {
  severity?: string;
  message?: string;
  file?: string;
  line?: number;
  column?: number;
}

interface CliCompileJson {
  compiler_out?: string;
  compiler_err?: string;
  success?: boolean;
  error?: string;
  builder_result?: { diagnostics?: CliDiagnostic[] };
}

function runCli(
  p: ToolchainPaths,
  args: string[],
  timeoutMs: number,
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolvePromise) => {
    execFile(
      p.cliExe,
      args,
      { env: toolchainEnv(p), timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, windowsHide: true },
      (error, stdout, stderr) => {
        const code = error && typeof (error as NodeJS.ErrnoException).code === 'number'
          ? ((error as NodeJS.ErrnoException).code as unknown as number)
          : error
            ? 1
            : 0;
        resolvePromise({ code, stdout: String(stdout), stderr: String(stderr) });
      },
    );
  });
}

function mapSeverity(s: string | undefined): CompileDiagnostic['severity'] {
  switch ((s ?? '').toUpperCase()) {
    case 'ERROR':
      return 'error';
    case 'WARNING':
      return 'warning';
    case 'NOTE':
      return 'note';
    default:
      return 'unknown';
  }
}

export interface CompileOptions {
  vendorDir?: string;
  /** arduino-cli board (default: the Mega 2560) */
  fqbn?: string;
  /** Hard limit for one compile. The first compile after install warms caches and can take ~20 s on slow PCs. */
  timeoutMs?: number;
}

/**
 * Compile a single-file sketch for the Arduino Mega 2560.
 * The source is written to a fresh temp sketch folder (arduino-cli requires
 * `<name>/<name>.ino`), compiled with `--format json`, and the .hex read back.
 */
export async function compileSketch(source: string, opts: CompileOptions = {}): Promise<CompileResult> {
  const started = Date.now();
  const p = resolveToolchain(opts.vendorDir);
  if (!toolchainExists(p)) {
    return {
      ok: false,
      output: `Arduino toolchain not found at ${p.vendorDir}`,
      diagnostics: [],
      durationMs: Date.now() - started,
    };
  }

  const work = await mkdtemp(join(tmpdir(), 'mpmc-'));
  const sketchDir = join(work, 'sketch');
  const outDir = join(work, 'out');
  try {
    await mkdir(sketchDir);
    await writeFile(join(sketchDir, 'sketch.ino'), source, 'utf8');

    const { stdout, stderr } = await runCli(
      p,
      ['compile', '--fqbn', opts.fqbn ?? FQBN, '--format', 'json', '--no-color', '--output-dir', outDir, sketchDir],
      opts.timeoutMs ?? 120_000,
    );

    let json: CliCompileJson = {};
    try {
      json = JSON.parse(stdout) as CliCompileJson;
    } catch {
      return {
        ok: false,
        output: (stdout + '\n' + stderr).trim() || 'arduino-cli produced no output',
        diagnostics: [],
        durationMs: Date.now() - started,
      };
    }

    const diagnostics: CompileDiagnostic[] = (json.builder_result?.diagnostics ?? []).map((d) => ({
      severity: mapSeverity(d.severity),
      // first line only; the rest is the source excerpt gcc echoes back
      message: (d.message ?? '').split('\n')[0] ?? '',
      file: d.file ?? '',
      line: d.line ?? 0,
      column: d.column ?? 0,
    }));

    // Make paths student-friendly: the temp sketch file is just "sketch.ino".
    const output = [json.compiler_out ?? '', json.compiler_err ?? '', json.error ?? '']
      .join('\n')
      .split(sketchDir)
      .join('')
      .replace(/[\\/]sketch\.ino/g, 'sketch.ino')
      .trim();

    if (!json.success) {
      return { ok: false, output, diagnostics, durationMs: Date.now() - started };
    }

    const hex = await readFile(join(outDir, 'sketch.ino.hex'), 'utf8');
    const sizeReport = (json.compiler_out ?? '').trim();
    return { ok: true, hex, output, diagnostics, durationMs: Date.now() - started, sizeReport };
  } finally {
    await rm(work, { recursive: true, force: true }).catch(() => undefined);
  }
}

export async function toolchainInfo(vendorDir?: string): Promise<ToolchainInfo> {
  const p = resolveToolchain(vendorDir);
  if (!toolchainExists(p)) {
    return { arduinoCliVersion: '', core: CORE_ID, fqbn: FQBN, ok: false, error: `not found at ${p.vendorDir}` };
  }
  const v = await runCli(p, ['version', '--format', 'json'], 20_000);
  let version = '?';
  try {
    version = String((JSON.parse(v.stdout) as { VersionString?: string }).VersionString ?? '?');
  } catch {
    /* ignore */
  }
  const cores = await runCli(p, ['core', 'list', '--format', 'json'], 30_000);
  let core = CORE_ID;
  try {
    const parsed = JSON.parse(cores.stdout) as { platforms?: { id?: string; installed_version?: string }[] };
    const avr = parsed.platforms?.find((x) => x.id === CORE_ID);
    if (avr?.installed_version) core = `${CORE_ID}@${avr.installed_version}`;
  } catch {
    /* ignore */
  }
  return { arduinoCliVersion: version, core, fqbn: FQBN, ok: true };
}
