/**
 * Two-pass assembler for the Registers tab (Intel 8085 assembly, the syntax
 * of the Intel 8080/8085 Assembly Language Programming Manual that the
 * course and sim8085 use):
 *
 *   [LABEL:]  MNEMONIC  [operand[, operand]]   ; comment
 *   NAME      EQU | SET  expression
 *             ORG | DB | DW | DS | END
 *
 * Numbers: 1FH (hex, must start with a digit), 25 / 25D (decimal), 17O / 17Q
 * (octal), 1010B (binary), 'A' (ASCII). Expressions: + - * / MOD ( ) and the
 * location counter $. Labels and mnemonics are case-insensitive.
 *
 * Output: the memory image, a listing line per source line (address, bytes),
 * the symbol table and bilingual errors with line numbers.
 */
import { lookupOpcode, MNEMONICS, PAIR_NAMES, PUSH_NAMES, REG_NAMES, type OpInfo } from './isa';

export interface Msg {
  en: string;
  ar: string;
}

export interface AsmError {
  line: number;
  message: Msg;
}

export interface ListingLine {
  line: number;
  /** address of the first byte, or undefined for lines with no bytes */
  addr?: number;
  bytes: number[];
  label?: string;
  /** source text of the line (trimmed) */
  text: string;
  /** the instruction this line assembles to (undefined for data/directives) */
  op?: OpInfo;
}

export interface Program {
  /** memory image: address → byte (sparse, in order of assembly) */
  image: { addr: number; bytes: number[] }[];
  listing: ListingLine[];
  symbols: Map<string, number>;
  /** address of the first instruction or data byte (the ORG before it, else 0) */
  entry: number;
  errors: AsmError[];
  /** source line that holds the instruction at an address */
  lineAt: Map<number, number>;
  /** label at an address, when one is defined there */
  labelAt: Map<number, string>;
}

const err = (line: number, en: string, ar: string): AsmError => ({ line, message: { en, ar } });

const REGS: ReadonlySet<string> = new Set(REG_NAMES);
const PAIRS: ReadonlySet<string> = new Set(PAIR_NAMES);
const PUSHES: ReadonlySet<string> = new Set(PUSH_NAMES);
const DIRECTIVES: ReadonlySet<string> = new Set(['ORG', 'EQU', 'SET', 'DB', 'DW', 'DS', 'END']);
const IDENT = /^[A-Z?@_][A-Z0-9?@_]*$/;

/** strip the comment, keeping ';' inside quotes */
function stripComment(line: string): string {
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'") q = !q;
    else if (c === ';' && !q) return line.slice(0, i);
  }
  return line;
}

/** split operands on commas outside quotes and parentheses */
function splitOperands(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let q = false;
  let cur = '';
  for (const c of s) {
    if (c === "'") q = !q;
    if (!q) {
      if (c === '(') depth++;
      else if (c === ')') depth--;
      else if (c === ',' && depth === 0) {
        out.push(cur.trim());
        cur = '';
        continue;
      }
    }
    cur += c;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}

// ------------------------------------------------------------------ expressions
type Tok = { k: 'num'; v: number } | { k: 'id'; v: string } | { k: 'op'; v: string };

function tokenize(src: string, line: number, errors: AsmError[]): Tok[] | null {
  const toks: Tok[] = [];
  let i = 0;
  const s = src;
  while (i < s.length) {
    const c = s[i]!;
    if (c === ' ' || c === '\t') {
      i++;
      continue;
    }
    if (c === "'") {
      // ASCII constant: '' inside is one quote
      let j = i + 1;
      let text = '';
      for (;;) {
        if (j >= s.length) {
          errors.push(err(line, 'unterminated quote', 'علامة اقتباس غير مغلقة'));
          return null;
        }
        if (s[j] === "'") {
          if (s[j + 1] === "'") {
            text += "'";
            j += 2;
            continue;
          }
          break;
        }
        text += s[j];
        j++;
      }
      if (text.length === 0 || text.length > 2) {
        errors.push(err(line, `ASCII constant '${text}' must be one or two characters`, `الثابت '${text}' يجب أن يكون حرفاً أو حرفين`));
        return null;
      }
      let v = 0;
      for (const ch of text) v = (v << 8) | (ch.charCodeAt(0) & 0xff);
      toks.push({ k: 'num', v });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9A-Za-z]/.test(s[j]!)) j++;
      const raw = s.slice(i, j).toUpperCase();
      const v = parseNumber(raw);
      if (v === null) {
        errors.push(err(line, `bad number "${raw}"`, `رقم غير صحيح "${raw}"`));
        return null;
      }
      toks.push({ k: 'num', v });
      i = j;
      continue;
    }
    if (/[A-Za-z?@_$]/.test(c)) {
      let j = i;
      while (j < s.length && /[A-Za-z0-9?@_$]/.test(s[j]!)) j++;
      const id = s.slice(i, j).toUpperCase();
      if (id === 'MOD') toks.push({ k: 'op', v: 'MOD' });
      else if (id === 'SHL' || id === 'SHR' || id === 'AND' || id === 'OR' || id === 'XOR' || id === 'NOT') toks.push({ k: 'op', v: id });
      else toks.push({ k: 'id', v: id });
      i = j;
      continue;
    }
    if ('+-*/()'.includes(c)) {
      toks.push({ k: 'op', v: c });
      i++;
      continue;
    }
    errors.push(err(line, `unexpected character "${c}"`, `حرف غير متوقع "${c}"`));
    return null;
  }
  return toks;
}

/** 1FH, 25, 25D, 17O, 17Q, 1010B */
export function parseNumber(raw: string): number | null {
  const m = /^([0-9][0-9A-F]*?)([HDOQB]?)$/.exec(raw);
  if (!m) return null;
  const digits = m[1]!;
  const suffix = m[2] || 'D';
  const radix = suffix === 'H' ? 16 : suffix === 'D' ? 10 : suffix === 'B' ? 2 : 8;
  const valid = radix === 16 ? /^[0-9A-F]+$/ : radix === 10 ? /^[0-9]+$/ : radix === 2 ? /^[01]+$/ : /^[0-7]+$/;
  if (!valid.test(digits)) return null;
  return parseInt(digits, radix);
}

interface EvalCtx {
  symbols: Map<string, number>;
  here: number;
  /** pass 1: unknown symbols are allowed (forward references) */
  lenient: boolean;
  line: number;
  errors: AsmError[];
}

/** evaluates an expression; returns null (with an error pushed) when it cannot */
export function evalExpr(src: string, ctx: EvalCtx): number | null {
  const toks = tokenize(src, ctx.line, ctx.errors);
  if (!toks) return null;
  if (toks.length === 0) {
    ctx.errors.push(err(ctx.line, 'missing operand', 'عامل ناقص'));
    return null;
  }
  let p = 0;
  let unknown = false;
  const peek = (): Tok | undefined => toks[p];
  const fail = (en: string, ar: string): null => {
    ctx.errors.push(err(ctx.line, en, ar));
    return null;
  };
  const primary = (): number | null => {
    const t = toks[p++];
    if (!t) return fail('unexpected end of expression', 'نهاية غير متوقعة للتعبير');
    if (t.k === 'num') return t.v;
    if (t.k === 'id') {
      if (t.v === '$') return ctx.here;
      const v = ctx.symbols.get(t.v);
      if (v === undefined) {
        if (ctx.lenient) {
          unknown = true;
          return 0;
        }
        return fail(`undefined label "${t.v}"`, `العنوان "${t.v}" غير معرّف`);
      }
      return v;
    }
    if (t.v === '(') {
      const v = expr();
      if (v === null) return null;
      const close = toks[p++];
      if (!close || close.k !== 'op' || close.v !== ')') return fail('missing ")"', 'قوس إغلاق ناقص');
      return v;
    }
    if (t.v === '-') {
      const v = primary();
      return v === null ? null : -v;
    }
    if (t.v === '+') return primary();
    if (t.v === 'NOT') {
      const v = primary();
      return v === null ? null : ~v;
    }
    return fail(`unexpected "${t.v}"`, `"${t.v}" غير متوقع`);
  };
  const term = (): number | null => {
    let v = primary();
    while (v !== null) {
      const t = peek();
      if (!t || t.k !== 'op' || !['*', '/', 'MOD', 'SHL', 'SHR'].includes(t.v)) break;
      p++;
      const r = primary();
      if (r === null) return null;
      if (t.v === '*') v = v * r;
      else if (t.v === '/') {
        if (r === 0) return fail('division by zero', 'قسمة على صفر');
        v = Math.trunc(v / r);
      } else if (t.v === 'MOD') {
        if (r === 0) return fail('division by zero', 'قسمة على صفر');
        v = v % r;
      } else if (t.v === 'SHL') v = v << r;
      else v = v >> r;
    }
    return v;
  };
  const sum = (): number | null => {
    let v = term();
    while (v !== null) {
      const t = peek();
      if (!t || t.k !== 'op' || !['+', '-'].includes(t.v)) break;
      p++;
      const r = term();
      if (r === null) return null;
      v = t.v === '+' ? v + r : v - r;
    }
    return v;
  };
  const expr = (): number | null => {
    let v = sum();
    while (v !== null) {
      const t = peek();
      if (!t || t.k !== 'op' || !['AND', 'OR', 'XOR'].includes(t.v)) break;
      p++;
      const r = sum();
      if (r === null) return null;
      v = t.v === 'AND' ? v & r : t.v === 'OR' ? v | r : v ^ r;
    }
    return v;
  };
  const v = expr();
  if (v === null) return null;
  if (p < toks.length) return fail('extra text after the operand', 'نص زائد بعد العامل');
  return unknown && ctx.lenient ? 0 : v;
}

// ------------------------------------------------------------------ lines
interface Parsed {
  line: number;
  text: string;
  label?: string;
  /** name field of EQU/SET (no colon) */
  name?: string;
  mnem?: string;
  operands: string[];
}

function parseLine(raw: string, line: number, errors: AsmError[]): Parsed | null {
  const text = raw.trim();
  const body = stripComment(raw).trim();
  const out: Parsed = { line, text, operands: [] };
  if (!body) return out;
  let rest = body;
  // label with colon
  const lm = /^([A-Za-z?@_][A-Za-z0-9?@_]*)\s*:\s*/.exec(rest);
  if (lm) {
    out.label = lm[1]!.toUpperCase();
    rest = rest.slice(lm[0].length);
    if (!rest) return out;
  }
  const words = rest.split(/\s+/);
  let first = words[0]!.toUpperCase();
  // "NAME EQU expr" / "NAME SET expr": the first word is a name, the second the directive
  if (words.length >= 2 && (words[1]!.toUpperCase() === 'EQU' || words[1]!.toUpperCase() === 'SET')) {
    if (!IDENT.test(first)) {
      errors.push(err(line, `bad name "${words[0]}"`, `اسم غير صالح "${words[0]}"`));
      return null;
    }
    out.name = first;
    out.mnem = words[1]!.toUpperCase();
    out.operands = [words.slice(2).join(' ').trim()];
    return out;
  }
  // a label without a colon in front of a directive (DB/DW/DS) is also accepted
  if (words.length >= 2 && !MNEMONICS.has(first) && !DIRECTIVES.has(first) && IDENT.test(first)) {
    const second = words[1]!.toUpperCase();
    if (MNEMONICS.has(second) || DIRECTIVES.has(second)) {
      out.label = first;
      words.shift();
      first = second;
    }
  }
  out.mnem = first;
  const opText = words.slice(1).join(' ').trim();
  out.operands = opText ? splitOperands(opText) : [];
  return out;
}

// ------------------------------------------------------------------ encoding
type Operand = { kind: 'reg'; name: string } | { kind: 'expr'; text: string };

function classify(o: string): Operand {
  const u = o.toUpperCase().trim();
  if (REGS.has(u) || PAIRS.has(u) || PUSHES.has(u)) return { kind: 'reg', name: u };
  return { kind: 'expr', text: o.trim() };
}

/** the operand pattern of the instruction as written ("A,B", "B,d8", "a16", "", "0".."7") */
function pattern(mnem: string, ops: string[], line: number, errors: AsmError[]): { args: string; exprs: string[] } | null {
  const exprs: string[] = [];
  const parts: string[] = [];
  const operand = (o: string): string => {
    const c = classify(o);
    if (c.kind === 'reg') return c.name;
    exprs.push(c.text);
    return '?';
  };
  const bad = (): null => {
    errors.push(err(line, `wrong operands for ${mnem}`, `عوامل غير صحيحة للأمر ${mnem}`));
    return null;
  };
  for (const o of ops) parts.push(operand(o));
  const n = parts.length;
  switch (mnem) {
    case 'MOV':
      if (n !== 2 || parts[0] === '?' || parts[1] === '?' || !REGS.has(parts[0]!) || !REGS.has(parts[1]!)) return bad();
      if (parts[0] === 'M' && parts[1] === 'M') {
        errors.push(err(line, 'MOV M,M does not exist (that opcode is HLT)', 'الأمر MOV M,M غير موجود (هذا الرمز هو HLT)'));
        return null;
      }
      return { args: `${parts[0]},${parts[1]}`, exprs };
    case 'MVI':
      if (n !== 2 || parts[0] === '?' || !REGS.has(parts[0]!) || parts[1] !== '?') return bad();
      return { args: `${parts[0]},d8`, exprs };
    case 'LXI':
      if (n !== 2 || parts[0] === '?' || !PAIRS.has(parts[0]!) || parts[1] !== '?') return bad();
      return { args: `${parts[0]},d16`, exprs };
    case 'STAX':
    case 'LDAX':
      if (n !== 1 || (parts[0] !== 'B' && parts[0] !== 'D')) return bad();
      return { args: parts[0]!, exprs };
    case 'INX':
    case 'DCX':
    case 'DAD':
      if (n !== 1 || parts[0] === '?' || !PAIRS.has(parts[0]!)) return bad();
      return { args: parts[0]!, exprs };
    case 'PUSH':
    case 'POP':
      if (n !== 1 || parts[0] === '?' || !PUSHES.has(parts[0]!)) return bad();
      return { args: parts[0]!, exprs };
    case 'INR':
    case 'DCR':
    case 'ADD':
    case 'ADC':
    case 'SUB':
    case 'SBB':
    case 'ANA':
    case 'XRA':
    case 'ORA':
    case 'CMP':
      if (n !== 1 || parts[0] === '?' || !REGS.has(parts[0]!)) return bad();
      return { args: parts[0]!, exprs };
    case 'RST':
      if (n !== 1 || parts[0] !== '?') return bad();
      return { args: 'rst', exprs };
    default: {
      // everything else takes 0 or 1 expression operand; the table says which
      const probe = n === 0 ? '' : n === 1 && parts[0] === '?' ? 'x' : null;
      if (probe === null) return bad();
      const shapes = probe === '' ? [''] : ['a16', 'd8', 'p8'];
      for (const s of shapes) if (lookupOpcode(mnem, s)) return { args: s, exprs };
      return bad();
    }
  }
}

/** instruction size in bytes for pass 1 (null when the form is wrong) */
function sizeOf(mnem: string, ops: string[], line: number, errors: AsmError[]): { op: OpInfo; exprs: string[] } | null {
  const pat = pattern(mnem, ops, line, errors);
  if (!pat) return null;
  if (pat.args === 'rst') {
    // RST n: resolve n in pass 2; size is 1
    const op = lookupOpcode('RST', '0')!;
    return { op, exprs: pat.exprs };
  }
  const op = lookupOpcode(mnem, pat.args);
  if (!op) {
    errors.push(err(line, `wrong operands for ${mnem}`, `عوامل غير صحيحة للأمر ${mnem}`));
    return null;
  }
  return { op, exprs: pat.exprs };
}

export function assemble(source: string): Program {
  const errors: AsmError[] = [];
  const symbols = new Map<string, number>();
  const lines = source.replace(/\r\n?/g, '\n').split('\n');
  const parsed: (Parsed | null)[] = lines.map((l, i) => parseLine(l, i + 1, errors));

  // ---- pass 1: addresses and symbols
  type Item = { p: Parsed; addr: number; size: number; op?: OpInfo; exprs: string[] };
  const items: Item[] = [];
  let here = 0;
  let entry: number | null = null;
  const define = (name: string, value: number, line: number, redefinable = false): void => {
    if (symbols.has(name) && !redefinable) {
      errors.push(err(line, `label "${name}" defined twice`, `العنوان "${name}" معرّف مرتين`));
      return;
    }
    symbols.set(name, value & 0xffff);
  };
  const dataSize = (p: Parsed): number => {
    if (p.mnem === 'DB') {
      let n = 0;
      for (const o of p.operands) {
        const m = /^'((?:[^']|'')*)'$/.exec(o.trim());
        n += m ? m[1]!.replace(/''/g, "'").length : 1;
      }
      return n;
    }
    if (p.mnem === 'DW') return p.operands.length * 2;
    return 0;
  };
  let ended = false;
  for (const p of parsed) {
    if (!p || ended) continue;
    if (p.label) define(p.label, here, p.line);
    if (!p.mnem) continue;
    const m = p.mnem;
    if (m === 'EQU' || m === 'SET') {
      const v = evalExpr(p.operands[0] ?? '', { symbols, here, lenient: false, line: p.line, errors });
      if (v !== null && p.name) define(p.name, v, p.line, m === 'SET');
      continue;
    }
    if (m === 'ORG') {
      const v = evalExpr(p.operands[0] ?? '', { symbols, here, lenient: false, line: p.line, errors });
      if (v !== null) {
        here = v & 0xffff;
        if (p.label) symbols.set(p.label, here);
      }
      continue;
    }
    if (m === 'END') {
      ended = true;
      continue;
    }
    if (m === 'DS') {
      const v = evalExpr(p.operands[0] ?? '', { symbols, here, lenient: false, line: p.line, errors });
      const size = v === null ? 0 : v;
      items.push({ p, addr: here, size, exprs: [] });
      if (entry === null) entry = here;
      here = (here + size) & 0xffff;
      continue;
    }
    if (m === 'DB' || m === 'DW') {
      const size = dataSize(p);
      items.push({ p, addr: here, size, exprs: [] });
      if (entry === null) entry = here;
      here = (here + size) & 0xffff;
      continue;
    }
    if (!MNEMONICS.has(m)) {
      errors.push(err(p.line, `unknown instruction "${m}"`, `أمر غير معروف "${m}"`));
      continue;
    }
    const s = sizeOf(m, p.operands, p.line, errors);
    if (!s) continue;
    items.push({ p, addr: here, size: s.op.bytes, op: s.op, exprs: s.exprs });
    if (entry === null) entry = here;
    here = (here + s.op.bytes) & 0xffff;
  }

  // ---- pass 2: bytes
  const listing: ListingLine[] = [];
  const image: { addr: number; bytes: number[] }[] = [];
  const lineAt = new Map<number, number>();
  const labelAt = new Map<number, string>();
  const byLine = new Map<number, Item>();
  for (const it of items) byLine.set(it.p.line, it);
  const written = new Set<number>();
  const emit = (addr: number, bytes: number[], line: number): void => {
    for (let i = 0; i < bytes.length; i++) {
      const a = (addr + i) & 0xffff;
      if (written.has(a)) errors.push(err(line, `address ${a.toString(16).toUpperCase().padStart(4, '0')}H assembled twice (overlapping ORG)`, `العنوان ${a.toString(16).toUpperCase().padStart(4, '0')}H استُخدم مرتين (تداخل ORG)`));
      written.add(a);
    }
    image.push({ addr, bytes });
  };
  const value = (text: string, line: number, here2: number): number | null => evalExpr(text, { symbols, here: here2, lenient: false, line, errors });
  for (const p of parsed) {
    if (!p) continue;
    const it = byLine.get(p.line);
    const entryLine: ListingLine = { line: p.line, text: p.text, bytes: [] };
    if (p.label) entryLine.label = p.label;
    if (it) {
      entryLine.addr = it.addr;
      if (it.op) entryLine.op = it.op;
      const bytes: number[] = [];
      const m = p.mnem!;
      if (m === 'DB') {
        for (const o of p.operands) {
          const sm = /^'((?:[^']|'')*)'$/.exec(o.trim());
          if (sm && sm[1]!.length !== 1) {
            for (const ch of sm[1]!.replace(/''/g, "'")) bytes.push(ch.charCodeAt(0) & 0xff);
            continue;
          }
          const v = value(o, p.line, it.addr);
          if (v === null) continue;
          if (v < -128 || v > 255) errors.push(err(p.line, `${o} does not fit in one byte`, `${o} لا يتسع في بايت واحد`));
          bytes.push(v & 0xff);
        }
      } else if (m === 'DW') {
        for (const o of p.operands) {
          const v = value(o, p.line, it.addr);
          if (v === null) continue;
          if (v < -32768 || v > 65535) errors.push(err(p.line, `${o} does not fit in two bytes`, `${o} لا يتسع في بايتين`));
          bytes.push(v & 0xff, (v >> 8) & 0xff);
        }
      } else if (m === 'DS') {
        // reserved, nothing emitted
      } else if (it.op) {
        let op = it.op;
        if (op.mnem === 'RST') {
          const v = value(it.exprs[0] ?? '', p.line, it.addr);
          if (v === null || v < 0 || v > 7) errors.push(err(p.line, 'RST needs a number 0..7', 'RST يحتاج رقماً من 0 إلى 7'));
          else op = lookupOpcode('RST', String(v))!;
          bytes.push(op.op);
        } else {
          bytes.push(op.op);
          if (op.bytes === 2) {
            const v = value(it.exprs[0] ?? '', p.line, it.addr);
            if (v !== null) {
              if (v < -128 || v > 255) errors.push(err(p.line, `${it.exprs[0]} does not fit in one byte (0..FFH)`, `${it.exprs[0]} لا يتسع في بايت واحد (0..FFH)`));
              bytes.push(v & 0xff);
            }
          } else if (op.bytes === 3) {
            const v = value(it.exprs[0] ?? '', p.line, it.addr);
            if (v !== null) {
              if (v < 0 || v > 0xffff) errors.push(err(p.line, `${it.exprs[0]} is not a 16-bit address`, `${it.exprs[0]} ليس عنواناً من 16 بت`));
              bytes.push(v & 0xff, (v >> 8) & 0xff);
            }
          }
        }
        entryLine.op = op;
        lineAt.set(it.addr, p.line);
      }
      entryLine.bytes = bytes;
      if (bytes.length) emit(it.addr, bytes, p.line);
      if (p.label) labelAt.set(it.addr, p.label);
    } else if (p.label && symbols.has(p.label)) {
      entryLine.addr = symbols.get(p.label)!;
      labelAt.set(symbols.get(p.label)!, p.label);
    }
    listing.push(entryLine);
  }
  errors.sort((a, b) => a.line - b.line);
  return { image, listing, symbols, entry: entry ?? 0, errors, lineAt, labelAt };
}
