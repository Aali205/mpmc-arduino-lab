/**
 * The processor behind the Registers tab: the Intel 8085 instruction set,
 * one entry per opcode byte. The assembler looks mnemonics up here and the
 * CPU core decodes with it; the T-state counts feed the step metrics.
 *
 * Register codes in the opcode byte: B=0 C=1 D=2 E=3 H=4 L=5 M=6 A=7.
 * Register pairs: B(BC)=0 D(DE)=1 H(HL)=2 SP=3 (PUSH/POP use PSW instead of SP).
 */
export const REG_NAMES = ['B', 'C', 'D', 'E', 'H', 'L', 'M', 'A'] as const;
export const PAIR_NAMES = ['B', 'D', 'H', 'SP'] as const;
export const PUSH_NAMES = ['B', 'D', 'H', 'PSW'] as const;
export const CONDITIONS = ['NZ', 'Z', 'NC', 'C', 'PO', 'PE', 'P', 'M'] as const;

export interface OpInfo {
  /** the opcode byte */
  op: number;
  /** mnemonic, e.g. "MOV" */
  mnem: string;
  /** operand text as written in source, e.g. "A,B" / "B,d8" / "a16" / "" */
  args: string;
  /** instruction length in bytes */
  bytes: 1 | 2 | 3;
  /** T-states; for conditional instructions [not taken, taken] */
  t: number | [number, number];
  /** undocumented 8085 opcode (assembled from source only if written explicitly) */
  undocumented?: boolean;
}

function build(): OpInfo[] {
  const t: OpInfo[] = new Array(256);
  const put = (op: number, mnem: string, args = '', bytes: 1 | 2 | 3 = 1, ts: number | [number, number] = 4, undocumented = false): void => {
    t[op] = { op, mnem, args, bytes, t: ts, undocumented };
  };
  // 0x00-0x3F: the "misc" quadrant, laid out by register pair / register
  const pairT = { LXI: 10, STAX: 7, INX: 6, DAD: 10, LDAX: 7, DCX: 6 };
  for (let rp = 0; rp < 4; rp++) {
    const base = rp << 4;
    const P = PAIR_NAMES[rp]!;
    put(base + 0x1, 'LXI', `${P},d16`, 3, pairT.LXI);
    if (rp < 2) put(base + 0x2, 'STAX', P, 1, pairT.STAX);
    put(base + 0x3, 'INX', P, 1, pairT.INX);
    put(base + 0x9, 'DAD', P, 1, pairT.DAD);
    if (rp < 2) put(base + 0xa, 'LDAX', P, 1, pairT.LDAX);
    put(base + 0xb, 'DCX', P, 1, pairT.DCX);
  }
  for (let r = 0; r < 8; r++) {
    const R = REG_NAMES[r]!;
    const m = r === 6;
    put((r << 3) | 0x4, 'INR', R, 1, m ? 10 : 4);
    put((r << 3) | 0x5, 'DCR', R, 1, m ? 10 : 4);
    put((r << 3) | 0x6, 'MVI', `${R},d8`, 2, m ? 10 : 7);
  }
  put(0x00, 'NOP');
  put(0x07, 'RLC');
  put(0x0f, 'RRC');
  put(0x17, 'RAL');
  put(0x1f, 'RAR');
  put(0x20, 'RIM');
  put(0x22, 'SHLD', 'a16', 3, 16);
  put(0x27, 'DAA');
  put(0x2a, 'LHLD', 'a16', 3, 16);
  put(0x2f, 'CMA');
  put(0x30, 'SIM');
  put(0x32, 'STA', 'a16', 3, 13);
  put(0x37, 'STC');
  put(0x3a, 'LDA', 'a16', 3, 13);
  put(0x3f, 'CMC');
  // undocumented 8085 opcodes (executed by the real chip; assembled only when written)
  put(0x08, 'DSUB', '', 1, 10, true);
  put(0x10, 'ARHL', '', 1, 7, true);
  put(0x18, 'RDEL', '', 1, 10, true);
  put(0x28, 'LDHI', 'd8', 2, 10, true);
  put(0x38, 'LDSI', 'd8', 2, 10, true);
  put(0xcb, 'RSTV', '', 1, [6, 12], true);
  put(0xd9, 'SHLX', '', 1, 10, true);
  put(0xdd, 'JNX5', 'a16', 3, [7, 10], true);
  put(0xed, 'LHLX', '', 1, 10, true);
  put(0xfd, 'JX5', 'a16', 3, [7, 10], true);
  // 0x40-0x7F MOV d,s (0x76 = HLT)
  for (let d = 0; d < 8; d++) {
    for (let s = 0; s < 8; s++) {
      const op = 0x40 | (d << 3) | s;
      if (op === 0x76) put(op, 'HLT', '', 1, 5);
      else put(op, 'MOV', `${REG_NAMES[d]},${REG_NAMES[s]}`, 1, d === 6 || s === 6 ? 7 : 4);
    }
  }
  // 0x80-0xBF ALU op with register
  const alu = ['ADD', 'ADC', 'SUB', 'SBB', 'ANA', 'XRA', 'ORA', 'CMP'];
  for (let a = 0; a < 8; a++) for (let s = 0; s < 8; s++) put(0x80 | (a << 3) | s, alu[a]!, REG_NAMES[s]!, 1, s === 6 ? 7 : 4);
  // 0xC0-0xFF: conditionals, stack, immediates, control
  const aluI = ['ADI', 'ACI', 'SUI', 'SBI', 'ANI', 'XRI', 'ORI', 'CPI'];
  for (let c = 0; c < 8; c++) {
    const base = 0xc0 | (c << 3);
    const C = CONDITIONS[c]!;
    put(base + 0, `R${C}`, '', 1, [6, 12]);
    put(base + 2, `J${C}`, 'a16', 3, [7, 10]);
    put(base + 4, `C${C}`, 'a16', 3, [9, 18]);
    put(base + 6, aluI[c]!, 'd8', 2, 7);
    put(base + 7, 'RST', String(c), 1, 12);
  }
  for (let rp = 0; rp < 4; rp++) {
    put(0xc1 | (rp << 4), 'POP', PUSH_NAMES[rp]!, 1, 10);
    put(0xc5 | (rp << 4), 'PUSH', PUSH_NAMES[rp]!, 1, 12);
  }
  put(0xc3, 'JMP', 'a16', 3, 10);
  put(0xc9, 'RET', '', 1, 10);
  put(0xcd, 'CALL', 'a16', 3, 18);
  put(0xd3, 'OUT', 'p8', 2, 10);
  put(0xdb, 'IN', 'p8', 2, 10);
  put(0xe3, 'XTHL', '', 1, 16);
  put(0xe9, 'PCHL', '', 1, 6);
  put(0xeb, 'XCHG', '', 1, 4);
  put(0xf3, 'DI', '', 1, 4);
  put(0xf9, 'SPHL', '', 1, 6);
  put(0xfb, 'EI', '', 1, 4);
  for (let i = 0; i < 256; i++) if (!t[i]) throw new Error(`opcode table hole at ${i.toString(16)}`);
  return t;
}

export const OPCODES: readonly OpInfo[] = build();

/** "MOV A,B" → 0x78: the assembler's lookup key is mnemonic + normalised operand pattern */
export function opcodeKey(mnem: string, args: string): string {
  return `${mnem} ${args}`.trim();
}

const BY_KEY = new Map<string, OpInfo>();
for (const o of OPCODES) BY_KEY.set(opcodeKey(o.mnem, o.args), o);

export function lookupOpcode(mnem: string, args: string): OpInfo | undefined {
  return BY_KEY.get(opcodeKey(mnem, args));
}

export const MNEMONICS: ReadonlySet<string> = new Set(OPCODES.map((o) => o.mnem));

export const hex2 = (v: number): string => (v & 0xff).toString(16).toUpperCase().padStart(2, '0');
export const hex4 = (v: number): string => (v & 0xffff).toString(16).toUpperCase().padStart(4, '0');
