/**
 * The processor core behind the Registers tab: an Intel 8085 with 64 KB of
 * memory and 256 I/O ports, executed one instruction at a time. Every step
 * returns a record of what it did (registers before and after, memory and
 * port writes, which registers fed which) so the timeline can play it back
 * and forth and explain it in words.
 */
import { CONDITIONS, hex2, hex4, OPCODES, REG_NAMES, type OpInfo } from './isa';

export interface Regs {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  h: number;
  l: number;
  sp: number;
  pc: number;
  /** flags, 0 or 1 */
  s: number;
  z: number;
  ac: number;
  p: number;
  cy: number;
  /** interrupts enabled */
  ie: boolean;
  halted: boolean;
}

export type RegName = 'A' | 'B' | 'C' | 'D' | 'E' | 'H' | 'L' | 'SP' | 'PC' | 'M' | 'F';

export interface MemWrite {
  addr: number;
  before: number;
  after: number;
}

export interface PortWrite {
  port: number;
  before: number;
  after: number;
}

export interface StepRecord {
  /** address the instruction was fetched from */
  pc: number;
  bytes: number[];
  op: OpInfo;
  /** instruction as text with the real operand, e.g. "JNZ 0005H" */
  text: string;
  before: Regs;
  after: Regs;
  mem: MemWrite[];
  ports: PortWrite[];
  tstates: number;
  /** data movement for the animation: sources → destinations */
  from: RegName[];
  to: RegName[];
  /** memory address read or written (for M operands, LDA/STA, stack) */
  memAddr?: number;
  /** words for the student */
  explain: { en: string; ar: string };
  /** a conditional branch and whether it was taken */
  taken?: boolean;
}

export const PARITY: readonly number[] = (() => {
  const t: number[] = [];
  for (let i = 0; i < 256; i++) {
    let bits = 0;
    for (let b = i; b; b >>= 1) bits += b & 1;
    t.push(bits % 2 === 0 ? 1 : 0);
  }
  return t;
})();

export function freshRegs(): Regs {
  return { a: 0, b: 0, c: 0, d: 0, e: 0, h: 0, l: 0, sp: 0xffff, pc: 0, s: 0, z: 0, ac: 0, p: 0, cy: 0, ie: false, halted: false };
}

export function cloneRegs(r: Regs): Regs {
  return { ...r };
}

/** PSW byte: S Z 0 AC 0 P 1 CY */
export function pswOf(r: Regs): number {
  return (r.s << 7) | (r.z << 6) | (r.ac << 4) | (r.p << 2) | 0x02 | r.cy;
}

export class Cpu {
  readonly mem = new Uint8Array(0x10000);
  readonly ports = new Uint8Array(0x100);
  r: Regs = freshRegs();
  /** label at an address, used only in the explanations */
  labelAt: (addr: number) => string | undefined = () => undefined;

  reset(): void {
    this.r = freshRegs();
  }

  read(addr: number): number {
    return this.mem[addr & 0xffff]!;
  }

  private hl(): number {
    return (this.r.h << 8) | this.r.l;
  }

  private pair(rp: number): number {
    const r = this.r;
    return rp === 0 ? (r.b << 8) | r.c : rp === 1 ? (r.d << 8) | r.e : rp === 2 ? (r.h << 8) | r.l : r.sp;
  }

  private setPair(rp: number, v: number): void {
    const r = this.r;
    v &= 0xffff;
    if (rp === 0) {
      r.b = v >> 8;
      r.c = v & 0xff;
    } else if (rp === 1) {
      r.d = v >> 8;
      r.e = v & 0xff;
    } else if (rp === 2) {
      r.h = v >> 8;
      r.l = v & 0xff;
    } else r.sp = v;
  }

  private getReg(code: number): number {
    const r = this.r;
    switch (code) {
      case 0: return r.b;
      case 1: return r.c;
      case 2: return r.d;
      case 3: return r.e;
      case 4: return r.h;
      case 5: return r.l;
      case 6: return this.mem[this.hl()]!;
      default: return r.a;
    }
  }

  private cond(c: number): boolean {
    const r = this.r;
    switch (c) {
      case 0: return r.z === 0;
      case 1: return r.z === 1;
      case 2: return r.cy === 0;
      case 3: return r.cy === 1;
      case 4: return r.p === 0;
      case 5: return r.p === 1;
      case 6: return r.s === 0;
      default: return r.s === 1;
    }
  }

  private setSZP(v: number): void {
    const r = this.r;
    r.s = (v >> 7) & 1;
    r.z = v === 0 ? 1 : 0;
    r.p = PARITY[v]!;
  }

  /** A + v + carry → A with all flags */
  private add(v: number, carry: number): void {
    const r = this.r;
    const sum = r.a + v + carry;
    r.ac = ((r.a & 0xf) + (v & 0xf) + carry) > 0xf ? 1 : 0;
    r.cy = sum > 0xff ? 1 : 0;
    r.a = sum & 0xff;
    this.setSZP(r.a);
  }

  /** A − v − borrow (the 8085 adds the two's complement; AC comes from that addition) */
  private sub(v: number, borrow: number, store = true): void {
    const r = this.r;
    const diff = r.a - v - borrow;
    const res = diff & 0xff;
    r.ac = ((r.a & 0xf) - (v & 0xf) - borrow) >= 0 ? 1 : 0;
    r.cy = diff < 0 ? 1 : 0;
    if (store) r.a = res;
    this.setSZP(res);
  }

  /** one instruction */
  step(): StepRecord {
    const r = this.r;
    const before = cloneRegs(r);
    const mem: MemWrite[] = [];
    const ports: PortWrite[] = [];
    const from: RegName[] = [];
    const to: RegName[] = [];
    let memAddr: number | undefined;
    let taken: boolean | undefined;
    const write = (addr: number, v: number): void => {
      addr &= 0xffff;
      v &= 0xff;
      mem.push({ addr, before: this.mem[addr]!, after: v });
      this.mem[addr] = v;
    };
    const regName = (code: number): RegName => REG_NAMES[code] as RegName;

    if (r.halted) {
      const op = OPCODES[0x76]!;
      return {
        pc: r.pc, bytes: [0x76], op, text: 'HLT', before, after: cloneRegs(r), mem, ports, tstates: 0, from, to,
        explain: { en: 'The processor is halted. Load the program again to run it from the start.', ar: 'المعالج متوقف. حمّل البرنامج من جديد لتشغيله من البداية.' },
      };
    }

    const pc0 = r.pc;
    const opc = this.mem[pc0]!;
    const op = OPCODES[opc]!;
    const bytes = [opc];
    const d8 = this.mem[(pc0 + 1) & 0xffff]!;
    const d16 = d8 | (this.mem[(pc0 + 2) & 0xffff]! << 8);
    if (op.bytes >= 2) bytes.push(d8);
    if (op.bytes === 3) bytes.push(this.mem[(pc0 + 2) & 0xffff]!);
    r.pc = (pc0 + op.bytes) & 0xffff;
    let tstates = typeof op.t === 'number' ? op.t : op.t[0];
    const push = (v: number): void => {
      r.sp = (r.sp - 1) & 0xffff;
      write(r.sp, v >> 8);
      r.sp = (r.sp - 1) & 0xffff;
      write(r.sp, v & 0xff);
    };
    const pop = (): number => {
      const lo = this.mem[r.sp]!;
      const hi = this.mem[(r.sp + 1) & 0xffff]!;
      r.sp = (r.sp + 2) & 0xffff;
      return (hi << 8) | lo;
    };
    const label = (a: number): string => {
      const l = this.labelAt(a);
      return l ? `${l} (${hex4(a)}H)` : `${hex4(a)}H`;
    };
    let text = op.args ? `${op.mnem} ${op.args}` : op.mnem;
    if (op.bytes === 2) text = `${op.mnem} ${op.args.replace(/d8|p8/, `${hex2(d8)}H`)}`;
    if (op.bytes === 3) text = `${op.mnem} ${op.args.replace(/d16|a16/, `${hex4(d16)}H`)}`;
    let en = '';
    let ar = '';

    const hi = opc >> 6;
    if (opc === 0x76) {
      ({ en, ar } = this.misc(opc, d8, d16, write, from, to, (a) => (memAddr = a)));
    } else if (hi === 1) {
      // MOV d,s
      const d = (opc >> 3) & 7;
      const s = opc & 7;
      const v = this.getReg(s);
      if (s === 6) memAddr = this.hl();
      if (d === 6) {
        memAddr = this.hl();
        write(memAddr, v);
      } else this.setRegCode(d, v);
      from.push(s === 6 ? 'M' : regName(s));
      to.push(d === 6 ? 'M' : regName(d));
      const dn = d === 6 ? `M[${hex4(this.hl())}H]` : regName(d);
      const sn = s === 6 ? `M[${hex4(this.hl())}H]` : regName(s);
      en = `${dn} ← ${sn} = ${hex2(v)}H`;
      ar = `${dn} ← ${sn} = ${hex2(v)}H`;
    } else if (hi === 2) {
      // ALU A, s
      const a = (opc >> 3) & 7;
      const s = opc & 7;
      const v = this.getReg(s);
      if (s === 6) memAddr = this.hl();
      const a0 = r.a;
      const sn = s === 6 ? `M[${hex4(this.hl())}H]` : regName(s);
      from.push(s === 6 ? 'M' : regName(s), 'A');
      to.push(a === 7 ? 'F' : 'A');
      this.alu(a, v);
      const sym = ['+', '+ CY +', '−', '− CY −', 'AND', 'XOR', 'OR', 'compare'][a]!;
      if (a === 7) {
        en = `compare A (${hex2(a0)}H) with ${sn} (${hex2(v)}H): ${this.flagWords('en')}`;
        ar = `مقارنة A (${hex2(a0)}H) مع ${sn} (${hex2(v)}H): ${this.flagWords('ar')}`;
      } else {
        en = `A ← A ${sym} ${sn} = ${hex2(a0)}H ${sym} ${hex2(v)}H = ${hex2(r.a)}H`;
        ar = `A ← A ${sym} ${sn} = ${hex2(a0)}H ${sym} ${hex2(v)}H = ${hex2(r.a)}H`;
      }
    } else if (hi === 0) {
      // INR/DCR/MVI sit in the low 3 bits (x4/x5/x6, xC/xD/xE); the pair instructions in the low nibble
      const lo3 = opc & 7;
      const rp = (opc >> 4) & 3;
      let lo = lo3 === 4 || lo3 === 5 || lo3 === 6 ? lo3 : opc & 0xf;
      if ((lo === 0x2 || lo === 0xa) && rp >= 2) lo = -1; // SHLD/STA/LHLD/LDA, not STAX/LDAX
      const reg = (opc >> 3) & 7;
      const P = ['B', 'D', 'H', 'SP'][rp]!;
      const pairRegs = (p: number): RegName[] => (p === 0 ? ['B', 'C'] : p === 1 ? ['D', 'E'] : p === 2 ? ['H', 'L'] : ['SP']);
      switch (lo) {
        case 0x1: // LXI
          this.setPair(rp, d16);
          to.push(...pairRegs(rp));
          en = `${P} ← ${hex4(d16)}H`;
          ar = en;
          break;
        case 0x2: // STAX
          memAddr = this.pair(rp);
          write(memAddr, r.a);
          from.push('A');
          to.push('M');
          en = `M[${hex4(memAddr)}H] ← A = ${hex2(r.a)}H`;
          ar = en;
          break;
        case 0x3: // INX
          this.setPair(rp, this.pair(rp) + 1);
          from.push(...pairRegs(rp));
          to.push(...pairRegs(rp));
          en = `${P} ← ${P} + 1 = ${hex4(this.pair(rp))}H`;
          ar = en;
          break;
        case 0x9: // DAD
          {
            const sum = this.hl() + this.pair(rp);
            r.cy = sum > 0xffff ? 1 : 0;
            this.setPair(2, sum);
            from.push(...pairRegs(rp), 'H', 'L');
            to.push('H', 'L');
            en = `HL ← HL + ${P} = ${hex4(sum & 0xffff)}H${r.cy ? ', CY = 1' : ''}`;
            ar = en;
          }
          break;
        case 0xa: // LDAX
          memAddr = this.pair(rp);
          r.a = this.mem[memAddr]!;
          from.push('M');
          to.push('A');
          en = `A ← M[${hex4(memAddr)}H] = ${hex2(r.a)}H`;
          ar = en;
          break;
        case 0xb: // DCX
          this.setPair(rp, this.pair(rp) - 1);
          from.push(...pairRegs(rp));
          to.push(...pairRegs(rp));
          en = `${P} ← ${P} − 1 = ${hex4(this.pair(rp))}H`;
          ar = en;
          break;
        case 0x4: // INR
        case 0x5: {
          // DCR
          const v0 = this.getReg(reg);
          const v = (lo === 0x4 ? v0 + 1 : v0 - 1) & 0xff;
          r.ac = lo === 0x4 ? ((v0 & 0xf) + 1 > 0xf ? 1 : 0) : ((v0 & 0xf) >= 1 ? 1 : 0);
          this.setSZP(v);
          if (reg === 6) {
            memAddr = this.hl();
            write(memAddr, v);
          } else this.setRegCode(reg, v);
          const n: RegName = reg === 6 ? 'M' : regName(reg);
          from.push(n);
          to.push(n, 'F');
          const nm = reg === 6 ? `M[${hex4(this.hl())}H]` : n;
          en = `${nm} ← ${nm} ${lo === 0x4 ? '+' : '−'} 1 = ${hex2(v)}H, ${this.flagWords('en')}`;
          ar = `${nm} ← ${nm} ${lo === 0x4 ? '+' : '−'} 1 = ${hex2(v)}H، ${this.flagWords('ar')}`;
          break;
        }
        case 0x6: {
          // MVI
          if (reg === 6) {
            memAddr = this.hl();
            write(memAddr, d8);
          } else this.setRegCode(reg, d8);
          const n: RegName = reg === 6 ? 'M' : regName(reg);
          to.push(n);
          en = `${reg === 6 ? `M[${hex4(this.hl())}H]` : n} ← ${hex2(d8)}H`;
          ar = en;
          break;
        }
        default:
          ({ en, ar } = this.misc(opc, d8, d16, write, from, to, (a) => (memAddr = a)));
      }
    } else {
      // 0xC0-0xFF: x1/x5 with bit 3 clear are POP/PUSH, with bit 3 set RET/PCHL/SPHL/CALL (misc)
      const lo3 = opc & 7;
      const lo = (lo3 === 1 || lo3 === 5) && (opc & 8) !== 0 ? -1 : lo3;
      const c = (opc >> 3) & 7;
      const rp = (opc >> 4) & 3;
      const C = CONDITIONS[c]!;
      switch (lo) {
        case 0: // Rcc
          taken = this.cond(c);
          if (taken) {
            memAddr = r.sp;
            r.pc = pop();
            tstates = (op.t as [number, number])[1];
          }
          from.push('F');
          to.push('PC');
          en = taken ? `condition ${C} true → return to ${label(r.pc)}` : `condition ${C} false → no return`;
          ar = taken ? `الشرط ${C} محقق ← عودة إلى ${label(r.pc)}` : `الشرط ${C} غير محقق ← لا عودة`;
          break;
        case 2: // Jcc
          taken = this.cond(c);
          if (taken) {
            r.pc = d16;
            tstates = (op.t as [number, number])[1];
          }
          text = `${op.mnem} ${label(d16)}`;
          from.push('F');
          to.push('PC');
          en = taken ? `${this.condWords(c, 'en')} → jump to ${label(d16)}` : `${this.condWords(c, 'en')} → no jump, continue`;
          ar = taken ? `${this.condWords(c, 'ar')} ← قفز إلى ${label(d16)}` : `${this.condWords(c, 'ar')} ← لا قفز، متابعة`;
          break;
        case 4: // Ccc
          taken = this.cond(c);
          text = `${op.mnem} ${label(d16)}`;
          if (taken) {
            push(r.pc);
            memAddr = r.sp;
            r.pc = d16;
            tstates = (op.t as [number, number])[1];
          }
          from.push('F', 'PC');
          to.push('PC', 'M');
          en = taken ? `${this.condWords(c, 'en')} → call ${label(d16)} (return address saved on the stack)` : `${this.condWords(c, 'en')} → no call`;
          ar = taken ? `${this.condWords(c, 'ar')} ← استدعاء ${label(d16)} (عنوان العودة محفوظ في المكدس)` : `${this.condWords(c, 'ar')} ← لا استدعاء`;
          break;
        case 6: {
          // ALU immediate
          const a0 = r.a;
          from.push('A');
          to.push(c === 7 ? 'F' : 'A');
          this.alu(c, d8);
          const sym = ['+', '+ CY +', '−', '− CY −', 'AND', 'XOR', 'OR', 'compare'][c]!;
          if (c === 7) {
            en = `compare A (${hex2(a0)}H) with ${hex2(d8)}H: ${this.flagWords('en')}`;
            ar = `مقارنة A (${hex2(a0)}H) مع ${hex2(d8)}H: ${this.flagWords('ar')}`;
          } else {
            en = `A ← A ${sym} ${hex2(d8)}H = ${hex2(a0)}H ${sym} ${hex2(d8)}H = ${hex2(r.a)}H`;
            ar = en;
          }
          break;
        }
        case 7: // RST n
          push(r.pc);
          memAddr = r.sp;
          r.pc = c * 8;
          from.push('PC');
          to.push('PC', 'M');
          en = `RST ${c}: call ${hex4(c * 8)}H`;
          ar = `RST ${c}: استدعاء ${hex4(c * 8)}H`;
          break;
        case 1: // POP
          memAddr = r.sp;
          {
            const v = pop();
            if (rp === 3) {
              r.a = v >> 8;
              this.setPsw(v & 0xff);
              to.push('A', 'F');
              en = `A ← ${hex2(r.a)}H, flags ← ${hex2(v & 0xff)}H (from the stack)`;
              ar = `A ← ${hex2(r.a)}H، الأعلام ← ${hex2(v & 0xff)}H (من المكدس)`;
            } else {
              this.setPair(rp, v);
              to.push(...(rp === 0 ? ['B', 'C'] : rp === 1 ? ['D', 'E'] : ['H', 'L']) as RegName[]);
              en = `${['B', 'D', 'H'][rp]} ← ${hex4(v)}H (from the stack)`;
              ar = `${['B', 'D', 'H'][rp]} ← ${hex4(v)}H (من المكدس)`;
            }
            from.push('M');
          }
          break;
        case 5: // PUSH
          {
            const v = rp === 3 ? (r.a << 8) | pswOf(r) : this.pair(rp);
            push(v);
            memAddr = r.sp;
            from.push(...(rp === 3 ? ['A', 'F'] : rp === 0 ? ['B', 'C'] : rp === 1 ? ['D', 'E'] : ['H', 'L']) as RegName[]);
            to.push('M');
            en = `push ${['B', 'D', 'H', 'PSW'][rp]} = ${hex4(v)}H on the stack (SP = ${hex4(r.sp)}H)`;
            ar = `دفع ${['B', 'D', 'H', 'PSW'][rp]} = ${hex4(v)}H إلى المكدس (SP = ${hex4(r.sp)}H)`;
          }
          break;
        default:
          ({ en, ar } = this.misc(opc, d8, d16, write, from, to, (a) => (memAddr = a), push, pop, label));
          if (opc === 0xc3 || opc === 0xcd) text = `${op.mnem} ${label(d16)}`;
      }
    }
    if (opc === 0xd3 || opc === 0xdb) {
      // OUT / IN port effects recorded by misc(); nothing more here
    }
    if (opc === 0xd3) ports.push({ port: d8, before: this.lastPortBefore, after: this.ports[d8]! });

    const after = cloneRegs(r);
    const changed = this.changedFlags(before, after);
    if (changed && !/flags|CY = /.test(en)) {
      en += ` (${changed.en})`;
      ar += ` (${changed.ar})`;
    }
    const rec: StepRecord = { pc: pc0, bytes, op, text, before, after, mem, ports, tstates, from, to, explain: { en, ar } };
    if (memAddr !== undefined) rec.memAddr = memAddr;
    if (taken !== undefined) rec.taken = taken;
    return rec;
  }

  private lastPortBefore = 0;

  private setRegCode(code: number, v: number): void {
    const r = this.r;
    switch (code) {
      case 0: r.b = v; break;
      case 1: r.c = v; break;
      case 2: r.d = v; break;
      case 3: r.e = v; break;
      case 4: r.h = v; break;
      case 5: r.l = v; break;
      case 6: this.mem[this.hl()] = v; break;
      default: r.a = v;
    }
  }

  private setPsw(f: number): void {
    const r = this.r;
    r.s = (f >> 7) & 1;
    r.z = (f >> 6) & 1;
    r.ac = (f >> 4) & 1;
    r.p = (f >> 2) & 1;
    r.cy = f & 1;
  }

  private alu(kind: number, v: number): void {
    const r = this.r;
    switch (kind) {
      case 0: this.add(v, 0); break;
      case 1: this.add(v, r.cy); break;
      case 2: this.sub(v, 0); break;
      case 3: this.sub(v, r.cy); break;
      case 4: // ANA: the 8085 sets AC
        r.a &= v;
        r.cy = 0;
        r.ac = 1;
        this.setSZP(r.a);
        break;
      case 5:
        r.a ^= v;
        r.cy = 0;
        r.ac = 0;
        this.setSZP(r.a);
        break;
      case 6:
        r.a |= v;
        r.cy = 0;
        r.ac = 0;
        this.setSZP(r.a);
        break;
      default:
        this.sub(v, 0, false);
    }
  }

  private flagWords(lang: 'en' | 'ar'): string {
    const r = this.r;
    const s = `S=${r.s} Z=${r.z} AC=${r.ac} P=${r.p} CY=${r.cy}`;
    return lang === 'en' ? `flags ${s}` : `الأعلام ${s}`;
  }

  private condWords(c: number, lang: 'en' | 'ar'): string {
    const r = this.r;
    const flag = ['Z', 'Z', 'CY', 'CY', 'P', 'P', 'S', 'S'][c]!;
    const v = flag === 'Z' ? r.z : flag === 'CY' ? r.cy : flag === 'P' ? r.p : r.s;
    return `${flag} = ${v}`;
  }

  private changedFlags(a: Regs, b: Regs): { en: string; ar: string } | null {
    const parts: string[] = [];
    if (a.s !== b.s) parts.push(`S=${b.s}`);
    if (a.z !== b.z) parts.push(`Z=${b.z}`);
    if (a.ac !== b.ac) parts.push(`AC=${b.ac}`);
    if (a.p !== b.p) parts.push(`P=${b.p}`);
    if (a.cy !== b.cy) parts.push(`CY=${b.cy}`);
    if (!parts.length) return null;
    return { en: `flags: ${parts.join(' ')}`, ar: `الأعلام: ${parts.join(' ')}` };
  }

  /** the instructions outside the regular patterns */
  private misc(
    opc: number,
    d8: number,
    d16: number,
    write: (addr: number, v: number) => void,
    from: RegName[],
    to: RegName[],
    setMem: (a: number) => void,
    push?: (v: number) => void,
    pop?: () => number,
    label?: (a: number) => string,
  ): { en: string; ar: string } {
    const r = this.r;
    const same = (s: string): { en: string; ar: string } => ({ en: s, ar: s });
    switch (opc) {
      case 0x00:
        return { en: 'no operation', ar: 'لا عملية' };
      case 0x07: {
        // RLC
        const b7 = r.a >> 7;
        r.a = ((r.a << 1) | b7) & 0xff;
        r.cy = b7;
        from.push('A');
        to.push('A', 'F');
        return { en: `rotate A left: A = ${hex2(r.a)}H, CY = ${r.cy}`, ar: `تدوير A يساراً: A = ${hex2(r.a)}H، CY = ${r.cy}` };
      }
      case 0x0f: {
        // RRC
        const b0 = r.a & 1;
        r.a = (r.a >> 1) | (b0 << 7);
        r.cy = b0;
        from.push('A');
        to.push('A', 'F');
        return { en: `rotate A right: A = ${hex2(r.a)}H, CY = ${r.cy}`, ar: `تدوير A يميناً: A = ${hex2(r.a)}H، CY = ${r.cy}` };
      }
      case 0x17: {
        // RAL
        const b7 = r.a >> 7;
        r.a = ((r.a << 1) | r.cy) & 0xff;
        r.cy = b7;
        from.push('A', 'F');
        to.push('A', 'F');
        return { en: `rotate A left through carry: A = ${hex2(r.a)}H, CY = ${r.cy}`, ar: `تدوير A يساراً عبر الحمل: A = ${hex2(r.a)}H، CY = ${r.cy}` };
      }
      case 0x1f: {
        // RAR
        const b0 = r.a & 1;
        r.a = (r.a >> 1) | (r.cy << 7);
        r.cy = b0;
        from.push('A', 'F');
        to.push('A', 'F');
        return { en: `rotate A right through carry: A = ${hex2(r.a)}H, CY = ${r.cy}`, ar: `تدوير A يميناً عبر الحمل: A = ${hex2(r.a)}H، CY = ${r.cy}` };
      }
      case 0x20: // RIM: no interrupt lines are simulated → A gets the masks (0) and IE
        r.a = r.ie ? 0x08 : 0x00;
        to.push('A');
        return { en: `A ← interrupt status = ${hex2(r.a)}H`, ar: `A ← حالة المقاطعات = ${hex2(r.a)}H` };
      case 0x22: // SHLD
        setMem(d16);
        write(d16, r.l);
        write(d16 + 1, r.h);
        from.push('H', 'L');
        to.push('M');
        return same(`M[${hex4(d16)}H] ← L = ${hex2(r.l)}H, M[${hex4(d16 + 1)}H] ← H = ${hex2(r.h)}H`);
      case 0x27: {
        // DAA
        const a0 = r.a;
        let add = 0;
        let cy = r.cy;
        if ((a0 & 0xf) > 9 || r.ac) add |= 0x06;
        if (a0 > 0x99 || r.cy) {
          add |= 0x60;
          cy = 1;
        }
        const sum = a0 + add;
        r.ac = ((a0 & 0xf) + (add & 0xf)) > 0xf ? 1 : 0;
        r.a = sum & 0xff;
        r.cy = cy;
        this.setSZP(r.a);
        from.push('A', 'F');
        to.push('A', 'F');
        return { en: `decimal adjust A: ${hex2(a0)}H → ${hex2(r.a)}H (BCD), CY = ${r.cy}`, ar: `تعديل عشري لـ A: ${hex2(a0)}H ← ${hex2(r.a)}H (BCD)، CY = ${r.cy}` };
      }
      case 0x2a: // LHLD
        setMem(d16);
        r.l = this.mem[d16]!;
        r.h = this.mem[(d16 + 1) & 0xffff]!;
        from.push('M');
        to.push('H', 'L');
        return same(`L ← M[${hex4(d16)}H] = ${hex2(r.l)}H, H ← M[${hex4(d16 + 1)}H] = ${hex2(r.h)}H`);
      case 0x2f: // CMA
        r.a = ~r.a & 0xff;
        from.push('A');
        to.push('A');
        return { en: `complement A: A = ${hex2(r.a)}H`, ar: `مكمل A: A = ${hex2(r.a)}H` };
      case 0x30: // SIM
        from.push('A');
        return { en: 'set interrupt masks from A (no interrupt lines here)', ar: 'ضبط أقنعة المقاطعات من A (لا خطوط مقاطعة هنا)' };
      case 0x32: // STA
        setMem(d16);
        write(d16, r.a);
        from.push('A');
        to.push('M');
        return same(`M[${hex4(d16)}H] ← A = ${hex2(r.a)}H`);
      case 0x37: // STC
        r.cy = 1;
        to.push('F');
        return { en: 'CY ← 1', ar: 'CY ← 1' };
      case 0x3a: // LDA
        setMem(d16);
        r.a = this.mem[d16]!;
        from.push('M');
        to.push('A');
        return same(`A ← M[${hex4(d16)}H] = ${hex2(r.a)}H`);
      case 0x3f: // CMC
        r.cy ^= 1;
        from.push('F');
        to.push('F');
        return { en: `CY ← NOT CY = ${r.cy}`, ar: `CY ← عكس CY = ${r.cy}` };
      case 0x76: // HLT
        r.halted = true;
        return { en: 'halt: the program is finished', ar: 'توقف: انتهى البرنامج' };
      case 0xc3: // JMP
        r.pc = d16;
        to.push('PC');
        return { en: `jump to ${label!(d16)}`, ar: `قفز إلى ${label!(d16)}` };
      case 0xc9: // RET
        setMem(r.sp);
        r.pc = pop!();
        from.push('M');
        to.push('PC');
        return { en: `return to ${label!(r.pc)}`, ar: `عودة إلى ${label!(r.pc)}` };
      case 0xcd: // CALL
        push!(r.pc);
        setMem(r.sp);
        r.pc = d16;
        from.push('PC');
        to.push('PC', 'M');
        return { en: `call ${label!(d16)} (return address saved on the stack)`, ar: `استدعاء ${label!(d16)} (عنوان العودة محفوظ في المكدس)` };
      case 0xd3: // OUT
        this.lastPortBefore = this.ports[d8]!;
        this.ports[d8] = r.a;
        from.push('A');
        return { en: `port ${hex2(d8)}H ← A = ${hex2(r.a)}H`, ar: `المنفذ ${hex2(d8)}H ← A = ${hex2(r.a)}H` };
      case 0xdb: // IN
        r.a = this.ports[d8]!;
        to.push('A');
        return { en: `A ← port ${hex2(d8)}H = ${hex2(r.a)}H`, ar: `A ← المنفذ ${hex2(d8)}H = ${hex2(r.a)}H` };
      case 0xe3: {
        // XTHL
        setMem(r.sp);
        const l = this.mem[r.sp]!;
        const h = this.mem[(r.sp + 1) & 0xffff]!;
        write(r.sp, r.l);
        write(r.sp + 1, r.h);
        r.l = l;
        r.h = h;
        from.push('H', 'L', 'M');
        to.push('H', 'L', 'M');
        return { en: `exchange HL with the top of the stack: HL = ${hex4((r.h << 8) | r.l)}H`, ar: `تبديل HL مع قمة المكدس: HL = ${hex4((r.h << 8) | r.l)}H` };
      }
      case 0xe9: // PCHL
        r.pc = (r.h << 8) | r.l;
        from.push('H', 'L');
        to.push('PC');
        return { en: `PC ← HL = ${hex4(r.pc)}H`, ar: `PC ← HL = ${hex4(r.pc)}H` };
      case 0xeb: {
        // XCHG
        const h = r.h;
        const l = r.l;
        r.h = r.d;
        r.l = r.e;
        r.d = h;
        r.e = l;
        from.push('H', 'L', 'D', 'E');
        to.push('H', 'L', 'D', 'E');
        return { en: `exchange HL and DE: HL = ${hex4((r.h << 8) | r.l)}H, DE = ${hex4((r.d << 8) | r.e)}H`, ar: `تبديل HL و DE: HL = ${hex4((r.h << 8) | r.l)}H، DE = ${hex4((r.d << 8) | r.e)}H` };
      }
      case 0xf3:
        r.ie = false;
        return { en: 'disable interrupts', ar: 'تعطيل المقاطعات' };
      case 0xf9:
        r.sp = (r.h << 8) | r.l;
        from.push('H', 'L');
        to.push('SP');
        return { en: `SP ← HL = ${hex4(r.sp)}H`, ar: `SP ← HL = ${hex4(r.sp)}H` };
      case 0xfb:
        r.ie = true;
        return { en: 'enable interrupts', ar: 'تفعيل المقاطعات' };
      // ---- undocumented 8085 opcodes: executed like the real chip, explained briefly
      case 0x08: {
        // DSUB: HL ← HL − BC
        const diff = this.hl() - ((r.b << 8) | r.c);
        r.cy = diff < 0 ? 1 : 0;
        this.setPair(2, diff);
        this.setSZP(r.l);
        from.push('B', 'C', 'H', 'L');
        to.push('H', 'L', 'F');
        return same(`HL ← HL − BC = ${hex4(diff & 0xffff)}H`);
      }
      case 0x10: {
        // ARHL: arithmetic shift HL right
        const hl = this.hl();
        r.cy = hl & 1;
        this.setPair(2, (hl >> 1) | (hl & 0x8000));
        from.push('H', 'L');
        to.push('H', 'L', 'F');
        return same(`HL ← HL >> 1 = ${hex4(this.hl())}H`);
      }
      case 0x18: {
        // RDEL: rotate DE left through carry
        const de = (r.d << 8) | r.e;
        const cy = de >> 15;
        const v = ((de << 1) | r.cy) & 0xffff;
        r.cy = cy;
        this.setPair(1, v);
        from.push('D', 'E', 'F');
        to.push('D', 'E', 'F');
        return same(`DE ← rotate left through CY = ${hex4(v)}H`);
      }
      case 0x28: // LDHI d8: DE ← HL + d8
        this.setPair(1, this.hl() + d8);
        from.push('H', 'L');
        to.push('D', 'E');
        return same(`DE ← HL + ${hex2(d8)}H = ${hex4((r.d << 8) | r.e)}H`);
      case 0x38: // LDSI d8: DE ← SP + d8
        this.setPair(1, r.sp + d8);
        from.push('SP');
        to.push('D', 'E');
        return same(`DE ← SP + ${hex2(d8)}H = ${hex4((r.d << 8) | r.e)}H`);
      case 0xcb: // RSTV: no V flag here → no call
        return same('RSTV: overflow flag not modelled, no call');
      case 0xd9: // SHLX: M[DE] ← HL
        setMem((r.d << 8) | r.e);
        write((r.d << 8) | r.e, r.l);
        write(((r.d << 8) | r.e) + 1, r.h);
        from.push('H', 'L');
        to.push('M');
        return same(`M[DE] ← HL`);
      case 0xdd: // JNX5: no X5 flag here → jump
      case 0xfd: // JX5
        if (opc === 0xdd) r.pc = d16;
        to.push('PC');
        return same(opc === 0xdd ? `jump to ${hex4(d16)}H` : 'no jump (X5 flag not modelled)');
      case 0xed: // LHLX: HL ← M[DE]
        setMem((r.d << 8) | r.e);
        r.l = this.mem[(r.d << 8) | r.e]!;
        r.h = this.mem[(((r.d << 8) | r.e) + 1) & 0xffff]!;
        from.push('M');
        to.push('H', 'L');
        return same(`HL ← M[DE] = ${hex4(this.hl())}H`);
      default:
        return same(`opcode ${hex2(opc)}H`);
    }
  }
}
