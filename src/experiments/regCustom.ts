/**
 * Student/teacher-made register experiments ("تجربة مسجلات جديدة"). They live
 * after the twelve built-in ones in the Registers tab, with a description,
 * preloaded memory, an expected result that "Check result" judges, and an
 * optional reference program. Pure helpers here; the tab persists the list in
 * localStorage.
 */
import { parseNumber } from '../registers/assembler';
import type { Msg, RegCheck, RegExperiment } from './registers';

export interface RegCustomExperiment extends RegExperiment {
  custom: true;
  createdAt: string;
}

/** What the form collects. Empty translations fall back to the other language. */
export interface RegCustomInput {
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  /** "2000H: 7F 85" per line */
  memory: string;
  /** "A = 0CH, M[2100H] = 0CH, PORT 01H = 03H" */
  expect: string;
  /** the reference program, '' for none */
  solution: string;
}

export const isRegCustom = (e: RegExperiment): e is RegCustomExperiment => (e as RegCustomExperiment).custom === true;

const either = (a: string, b: string): Msg => ({ ar: a.trim() || b.trim(), en: b.trim() || a.trim() });

const hex2 = (v: number): string => v.toString(16).toUpperCase().padStart(2, '0') + 'H';
const hex4 = (v: number): string => v.toString(16).toUpperCase().padStart(4, '0') + 'H';

/**
 * A number as the assembler writes it (2100H, 12, 0FFH) or as C does (0x21).
 * FFH without the leading zero is accepted, and so is a bare 0C: a token with
 * a hex letter and no suffix can only be hex. Bare digits are decimal.
 */
export function parseValue(raw: string): number | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;
  if (/^0X[0-9A-F]+$/.test(s)) return parseInt(s.slice(2), 16);
  const n = parseNumber(s);
  if (n !== null) return n;
  if (/^[0-9A-F]+H$/.test(s)) return parseInt(s.slice(0, -1), 16);
  if (/^[0-9A-F]+$/.test(s) && /[A-F]/.test(s)) return parseInt(s, 16);
  return null;
}

/** memory bytes and addresses are hex unless suffixed, like the memory grid: "2000: 7F 85" */
export function parseHexDefault(raw: string): number | null {
  const s = raw.trim().toUpperCase();
  if (/^[0-9A-F]+$/.test(s)) return parseInt(s, 16);
  return parseValue(s);
}

const SPLIT = /[,;\n،؛]+/;

/** "2000H: 7F 85" lines → memory blocks; lines that make no sense are returned in `bad` */
export function parseMemoryText(text: string): { blocks: { addr: number; bytes: number[] }[]; bad: string[] } {
  const blocks: { addr: number; bytes: number[] }[] = [];
  const bad: string[] = [];
  for (const raw of text.split(/[\n;؛]+/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^([0-9A-Za-z]+)\s*[:=]?\s+(.+)$/.exec(line) ?? /^([0-9A-Za-z]+)\s*[:=]\s*(.*)$/.exec(line);
    const addr = m ? parseHexDefault(m[1]!) : null;
    if (!m || addr === null || addr > 0xffff) {
      bad.push(line);
      continue;
    }
    const bytes: number[] = [];
    let ok = true;
    for (const tok of m[2]!.split(/[\s,،]+/)) {
      if (!tok) continue;
      const v = parseHexDefault(tok);
      if (v === null || v > 0xff) {
        ok = false;
        break;
      }
      bytes.push(v);
    }
    if (!ok || !bytes.length) bad.push(line);
    else blocks.push({ addr, bytes });
  }
  return { blocks, bad };
}

export const formatMemory = (blocks: readonly { addr: number; bytes: number[] }[]): string => blocks.map((b) => `${hex4(b.addr).slice(0, 4)}: ${b.bytes.map((v) => hex2(v).slice(0, 2)).join(' ')}`).join('\n');

const REGS = new Set(['A', 'B', 'C', 'D', 'E', 'H', 'L']);

/**
 * "A = 0CH, M[2100H] = 0CH, 2003H = 01H, PORT 01H = 03H" → checks.
 * A bare number on the left is a memory address; PORT / P / OUT / منفذ marks a port.
 */
export function parseExpectText(text: string): { checks: RegCheck[]; bad: string[] } {
  const checks: RegCheck[] = [];
  const bad: string[] = [];
  for (const raw of text.split(SPLIT)) {
    const item = raw.trim();
    if (!item) continue;
    const eq = item.indexOf('=');
    if (eq < 0) {
      bad.push(item);
      continue;
    }
    const left = item.slice(0, eq).trim().toUpperCase().replace(/^(ال)?منفذ\s*/i, 'PORT ');
    const value = parseValue(item.slice(eq + 1));
    if (value === null || value > 0xff) {
      bad.push(item);
      continue;
    }
    if (REGS.has(left)) {
      checks.push({ kind: 'reg', reg: left as 'A', value });
      continue;
    }
    const port = /^(?:PORT|P|OUT|IN)\s*([0-9A-Z]+)$/.exec(left);
    if (port) {
      const p = parseValue(port[1]!);
      if (p === null || p > 0xff) bad.push(item);
      else checks.push({ kind: 'port', port: p, value });
      continue;
    }
    const mem = /^(?:M|MEM|MEMORY|ذاكرة|الذاكرة)?\s*\[?\s*([0-9A-Z]+)\s*\]?$/.exec(left);
    const addr = mem ? parseValue(mem[1]!) : null;
    if (addr === null || addr > 0xffff) bad.push(item);
    else checks.push({ kind: 'mem', addr, value });
  }
  return { checks, bad };
}

export const formatExpect = (checks: readonly RegCheck[]): string =>
  checks.map((c) => (c.kind === 'reg' ? `${c.reg} = ${hex2(c.value)}` : c.kind === 'mem' ? `M[${hex4(c.addr)}] = ${hex2(c.value)}` : `PORT ${hex2(c.port)} = ${hex2(c.value)}`)).join(', ');

export function nextRegCustomId(existing: readonly { id: string }[]): string {
  let max = 0;
  for (const e of existing) {
    const m = /^rc(\d+)$/.exec(e.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `rc${max + 1}`;
}

export type RegCustomError = 'title' | 'memory' | 'expect';

/** Build an experiment from the form. Throws a RegCustomError name when a field is unusable. */
export function buildRegCustom(input: RegCustomInput, id: string, now = new Date()): RegCustomExperiment {
  const title = either(input.titleAr, input.titleEn);
  if (!title.en && !title.ar) throw new Error('title');
  const mem = parseMemoryText(input.memory);
  if (mem.bad.length) throw new Error('memory');
  const exp = parseExpectText(input.expect);
  if (exp.bad.length) throw new Error('expect');
  return {
    custom: true,
    id,
    title,
    description: either(input.descAr, input.descEn),
    memory: mem.blocks,
    solution: input.solution,
    expect: exp.checks,
    createdAt: now.toISOString(),
  };
}

/** Form values for editing an existing custom experiment */
export function toRegInput(e: RegCustomExperiment): RegCustomInput {
  return {
    titleAr: e.title.ar,
    titleEn: e.title.en,
    descAr: e.description.ar,
    descEn: e.description.en,
    memory: formatMemory(e.memory),
    expect: formatExpect(e.expect),
    solution: e.solution,
  };
}

/** Parse the persisted list, dropping anything malformed. */
export function parseRegCustomList(json: string | null): RegCustomExperiment[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter((x): x is RegCustomExperiment => {
      const e = x as RegCustomExperiment;
      return typeof e === 'object' && e !== null && e.custom === true && typeof e.id === 'string' && typeof e.title?.en === 'string' && Array.isArray(e.memory) && Array.isArray(e.expect) && typeof e.solution === 'string';
    });
  } catch {
    return [];
  }
}
