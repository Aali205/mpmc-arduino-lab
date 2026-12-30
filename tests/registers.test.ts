import { describe, expect, it } from 'vitest';
import { assemble, parseNumber } from '../src/registers/assembler';
import { Cpu } from '../src/registers/cpu';
import { lookupOpcode, OPCODES } from '../src/registers/isa';
import { MAX_STEPS, Timeline } from '../src/registers/timeline';

const DOCTOR = `; multiply 3 x 4 by repeated addition
MVI A,00H
MVI B,03H
MVI C,04H
AGAIN: ADD B
DCR C
JNZ AGAIN
STA 2100H
HLT`;

/** run source on a fresh CPU until HLT; returns the cpu */
function run(src: string, steps = 10_000): Cpu {
  const p = assemble(src);
  expect(p.errors, src).toEqual([]);
  const cpu = new Cpu();
  for (const blk of p.image) blk.bytes.forEach((b, i) => (cpu.mem[blk.addr + i] = b));
  cpu.r.pc = p.entry;
  while (!cpu.r.halted && steps-- > 0) cpu.step();
  expect(cpu.r.halted).toBe(true);
  return cpu;
}

describe('instruction table', () => {
  it('has all 256 opcodes with the right sizes', () => {
    expect(OPCODES).toHaveLength(256);
    expect(lookupOpcode('MOV', 'A,B')!.op).toBe(0x78);
    expect(lookupOpcode('MVI', 'A,d8')!.op).toBe(0x3e);
    expect(lookupOpcode('LXI', 'H,d16')!.op).toBe(0x21);
    expect(lookupOpcode('JNZ', 'a16')!.op).toBe(0xc2);
    expect(lookupOpcode('HLT', '')!.op).toBe(0x76);
    expect(lookupOpcode('PUSH', 'PSW')!.op).toBe(0xf5);
    expect(lookupOpcode('RST', '7')!.op).toBe(0xff);
    expect(OPCODES.filter((o) => !o.undocumented)).toHaveLength(246);
  });
});

describe('assembler', () => {
  it('parses every number form', () => {
    expect(parseNumber('1FH')).toBe(0x1f);
    expect(parseNumber('0FFH')).toBe(255);
    expect(parseNumber('25')).toBe(25);
    expect(parseNumber('25D')).toBe(25);
    expect(parseNumber('17O')).toBe(15);
    expect(parseNumber('17Q')).toBe(15);
    expect(parseNumber('1010B')).toBe(10);
    expect(parseNumber('FFH')).toBeNull(); // must start with a digit
  });

  it("assembles the doctor's program byte for byte", () => {
    const p = assemble(DOCTOR);
    expect(p.errors).toEqual([]);
    const bytes = p.image.flatMap((b) => b.bytes);
    expect(bytes).toEqual([0x3e, 0x00, 0x06, 0x03, 0x0e, 0x04, 0x80, 0x0d, 0xc2, 0x06, 0x00, 0x32, 0x00, 0x21, 0x76]);
    expect(p.symbols.get('AGAIN')).toBe(0x0006);
    expect(p.listing.find((l) => l.label === 'AGAIN')!.addr).toBe(6);
    expect(p.lineAt.get(0x0b)).toBe(8);
  });

  it('handles ORG, EQU, SET, DB, DW, DS, $, expressions, strings and case', () => {
    const p = assemble(`
      org 2000h
      count equ 3
      step  set 1
      step  set step + 1
      data: db 10h, 'AB', -1, count * 2
      word: dw 1234h, data
      buf:  ds 4
      start: lxi h, data
             mvi c, count
             jmp $ + 3
             hlt
             end
      this line is after END and ignored`);
    expect(p.errors).toEqual([]);
    expect(p.symbols.get('COUNT')).toBe(3);
    expect(p.symbols.get('STEP')).toBe(2);
    expect(p.symbols.get('DATA')).toBe(0x2000);
    expect(p.symbols.get('WORD')).toBe(0x2005);
    expect(p.symbols.get('BUF')).toBe(0x2009);
    expect(p.symbols.get('START')).toBe(0x200d);
    expect(p.image[0]!.bytes).toEqual([0x10, 0x41, 0x42, 0xff, 0x06]);
    expect(p.image[1]!.bytes).toEqual([0x34, 0x12, 0x00, 0x20]);
    const start = p.listing.find((l) => l.label === 'START')!;
    expect(start.bytes).toEqual([0x21, 0x00, 0x20]);
    expect(p.entry).toBe(0x2000);
  });

  it('reports errors with line numbers in both languages', () => {
    const p = assemble(`MVI A,300H
MOV A,Q
JMP NOWHERE
FOO
L1: NOP
L1: NOP
MOV M,M`);
    const lines = p.errors.map((e) => e.line);
    expect(lines).toEqual([1, 2, 3, 4, 6, 7]);
    expect(p.errors[0]!.message.en).toMatch(/one byte/);
    expect(p.errors[0]!.message.ar).toBeTruthy();
    expect(p.errors[2]!.message.en).toMatch(/undefined label "NOWHERE"/);
    expect(p.errors[3]!.message.en).toMatch(/unknown instruction "FOO"/);
    expect(p.errors[4]!.message.en).toMatch(/defined twice/);
    expect(p.errors[5]!.message.en).toMatch(/HLT/);
  });

  it('accepts labels without a colon before data and keeps comments out of strings', () => {
    const p = assemble(`msg db 'a;b' ; comment
     hlt`);
    expect(p.errors).toEqual([]);
    expect(p.image[0]!.bytes).toEqual([0x61, 0x3b, 0x62]);
  });
});

describe('cpu', () => {
  it("runs the doctor's program: 3 x 4 = 12 stored at 2100H", () => {
    const cpu = run(DOCTOR);
    expect(cpu.r.a).toBe(12);
    expect(cpu.r.c).toBe(0);
    expect(cpu.mem[0x2100]).toBe(12);
    expect(cpu.r.z).toBe(1);
  });

  it('sets the flags like the 8085 for add, sub, inr, dcr, logic, compare', () => {
    let c = run('MVI A,0FFH\nADI 01H\nHLT');
    expect([c.r.a, c.r.z, c.r.cy, c.r.ac, c.r.s, c.r.p]).toEqual([0, 1, 1, 1, 0, 1]);
    c = run('MVI A,09H\nADI 08H\nHLT'); // 9+8 = 17 = 11H: AC set (9+8 > 15), parity of 0x11 is even
    expect([c.r.a, c.r.ac, c.r.cy, c.r.p]).toEqual([0x11, 1, 0, 1]);
    c = run('MVI A,05H\nSUI 07H\nHLT'); // 5-7 = FEH, borrow
    expect([c.r.a, c.r.cy, c.r.s, c.r.z, c.r.ac]).toEqual([0xfe, 1, 1, 0, 0]);
    c = run('MVI A,07H\nSUI 05H\nHLT');
    expect([c.r.a, c.r.cy, c.r.ac]).toEqual([2, 0, 1]);
    c = run('MVI B,00H\nDCR B\nHLT'); // DCR never touches CY
    expect([c.r.b, c.r.s, c.r.z, c.r.cy, c.r.ac, c.r.p]).toEqual([0xff, 1, 0, 0, 0, 1]);
    c = run('STC\nMVI B,0FH\nINR B\nHLT');
    expect([c.r.b, c.r.ac, c.r.cy]).toEqual([0x10, 1, 1]);
    c = run('STC\nMVI A,0F0H\nANI 0FH\nHLT'); // ANA/ANI: CY=0, AC=1
    expect([c.r.a, c.r.z, c.r.cy, c.r.ac]).toEqual([0, 1, 0, 1]);
    c = run('STC\nMVI A,0F0H\nORI 0FH\nHLT');
    expect([c.r.a, c.r.cy, c.r.ac, c.r.s, c.r.p]).toEqual([0xff, 0, 0, 1, 1]);
    c = run('MVI A,0AAH\nXRA A\nHLT');
    expect([c.r.a, c.r.z, c.r.p]).toEqual([0, 1, 1]);
    c = run('MVI A,05H\nCPI 07H\nHLT'); // compare keeps A, sets CY (A < data)
    expect([c.r.a, c.r.cy, c.r.z]).toEqual([5, 1, 0]);
    c = run('MVI A,07H\nCPI 07H\nHLT');
    expect([c.r.cy, c.r.z]).toEqual([0, 1]);
    c = run('MVI A,80H\nADC A\nHLT'); // 80+80 = 100H → A=0, CY=1, Z=1
    expect([c.r.a, c.r.cy, c.r.z]).toEqual([0, 1, 1]);
    c = run('STC\nMVI A,01H\nACI 01H\nHLT');
    expect(c.r.a).toBe(3);
    c = run('STC\nMVI A,05H\nSBI 01H\nHLT');
    expect(c.r.a).toBe(3);
  });

  it('rotates, complements, DAA, DAD, 16-bit moves', () => {
    let c = run('MVI A,81H\nRLC\nHLT');
    expect([c.r.a, c.r.cy]).toEqual([0x03, 1]);
    c = run('MVI A,81H\nRRC\nHLT');
    expect([c.r.a, c.r.cy]).toEqual([0xc0, 1]);
    c = run('STC\nMVI A,80H\nRAL\nHLT');
    expect([c.r.a, c.r.cy]).toEqual([0x01, 1]);
    c = run('MVI A,01H\nRAR\nHLT');
    expect([c.r.a, c.r.cy]).toEqual([0x00, 1]);
    c = run('MVI A,55H\nCMA\nHLT');
    expect(c.r.a).toBe(0xaa);
    c = run('MVI A,19H\nADI 28H\nDAA\nHLT'); // 19 + 28 = 47 in BCD
    expect([c.r.a, c.r.cy]).toEqual([0x47, 0]);
    c = run('MVI A,99H\nADI 01H\nDAA\nHLT'); // 99 + 1 = 100 → 00 with carry
    expect([c.r.a, c.r.cy]).toEqual([0x00, 1]);
    c = run('LXI H,0FFFFH\nLXI B,0001H\nDAD B\nHLT');
    expect([c.r.h, c.r.l, c.r.cy]).toEqual([0, 0, 1]);
    c = run('LXI H,1234H\nSHLD 2050H\nLXI H,0\nLHLD 2050H\nXCHG\nHLT');
    expect([c.mem[0x2050], c.mem[0x2051], c.r.d, c.r.e, c.r.h, c.r.l]).toEqual([0x34, 0x12, 0x12, 0x34, 0, 0]);
    c = run('LXI SP,3000H\nLXI H,0ABCDH\nPUSH H\nLXI H,0\nPOP D\nHLT');
    expect([c.r.d, c.r.e, c.r.sp, c.mem[0x2fff], c.mem[0x2ffe]]).toEqual([0xab, 0xcd, 0x3000, 0xab, 0xcd]);
    c = run('LXI SP,3000H\nMVI A,0F0H\nSTC\nPUSH PSW\nXRA A\nPOP PSW\nHLT');
    expect([c.r.a, c.r.cy, c.r.s]).toEqual([0xf0, 1, 0]); // MVI sets no flags, so S stays 0 in the pushed PSW
    c = run('LXI SP,3000H\nLXI H,1111H\nPUSH H\nLXI H,2222H\nXTHL\nHLT');
    expect([c.r.h, c.r.l, c.mem[0x2ffe], c.mem[0x2fff]]).toEqual([0x11, 0x11, 0x22, 0x22]);
  });

  it('calls, returns, conditionals, RST, PCHL, memory operands and ports', () => {
    let c = run('LXI SP,3000H\nCALL SUB\nHLT\nSUB: MVI A,42H\nRET');
    expect([c.r.a, c.r.sp]).toEqual([0x42, 0x3000]);
    c = run('MVI A,0\nCPI 0\nCZ YES\nHLT\nYES: MVI B,1\nRET\n');
    expect(c.r.b).toBe(1);
    c = run('MVI A,1\nCPI 0\nCZ YES\nHLT\nYES: MVI B,1\nRET');
    expect(c.r.b).toBe(0);
    c = run('ORG 0\nJMP MAIN\nORG 8\nMVI C,8\nRET\nORG 100H\nMAIN: LXI SP,3000H\nRST 1\nHLT');
    expect(c.r.c).toBe(8);
    c = run('LXI H,DONE\nPCHL\nHLT\nDONE: MVI A,7\nHLT');
    expect(c.r.a).toBe(7);
    c = run('LXI H,2000H\nMVI M,5\nINR M\nMOV A,M\nADD M\nHLT');
    expect([c.mem[0x2000], c.r.a]).toEqual([6, 12]);
    c = run('MVI A,0C3H\nOUT 10H\nIN 10H\nMOV B,A\nHLT');
    expect([c.ports[0x10], c.r.b]).toEqual([0xc3, 0xc3]);
    c = run('MVI A,80H\nORA A\nJM NEG\nMVI B,0\nHLT\nNEG: MVI B,1\nHLT');
    expect(c.r.b).toBe(1);
    c = run('MVI A,03H\nORA A\nJPO ODD\nMVI B,0\nHLT\nODD: MVI B,1\nHLT');
    expect(c.r.b).toBe(0); // 03H has even parity → P=1 → JPO not taken
    c = run('MVI A,0\nCPI 1\nJNC NO\nMVI B,1\nHLT\nNO: MVI B,0\nHLT');
    expect(c.r.b).toBe(1);
    c = run('LXI D,2000H\nMVI A,9\nSTAX D\nLDAX D\nINX D\nDCX D\nHLT');
    expect([c.mem[0x2000], c.r.a, c.r.d, c.r.e]).toEqual([9, 9, 0x20, 0]);
  });

  it('records what each step did, for the timeline and the explanation', () => {
    const p = assemble(DOCTOR);
    const cpu = new Cpu();
    cpu.labelAt = (a) => p.labelAt.get(a);
    for (const blk of p.image) blk.bytes.forEach((b, i) => (cpu.mem[blk.addr + i] = b));
    cpu.r.pc = p.entry;
    const r1 = cpu.step();
    expect(r1.text).toBe('MVI A,00H');
    expect(r1.explain.en).toBe('A ← 00H');
    cpu.step();
    cpu.step();
    const add = cpu.step();
    expect(add.text).toBe('ADD B');
    expect(add.from).toEqual(['B', 'A']);
    expect(add.to).toEqual(['A']);
    expect(add.explain.en).toBe('A ← A + B = 00H + 03H = 03H (flags: P=1)');
    expect(add.explain.ar).toContain('الأعلام');
    const dcr = cpu.step();
    expect(dcr.explain.en).toMatch(/^C ← C − 1 = 03H, flags/);
    const jnz = cpu.step();
    expect(jnz.text).toBe('JNZ AGAIN (0006H)');
    expect(jnz.taken).toBe(true);
    expect(jnz.explain.en).toBe('Z = 0 → jump to AGAIN (0006H)');
    expect(jnz.after.pc).toBe(6);
    expect(jnz.tstates).toBe(10);
    while (!cpu.r.halted) {
      const r = cpu.step();
      if (r.text === 'STA 2100H') {
        expect(r.mem).toEqual([{ addr: 0x2100, before: 0, after: 12 }]);
        expect(r.memAddr).toBe(0x2100);
      }
    }
  });

  it('stays halted after HLT', () => {
    const cpu = run('HLT');
    const r = cpu.step();
    expect(r.tstates).toBe(0);
    expect(cpu.r.halted).toBe(true);
  });
});

describe('timeline', () => {
  it('steps forward, back, jumps and plays back exactly', () => {
    const tl = new Timeline();
    const p = tl.load(DOCTOR);
    expect(p.errors).toEqual([]);
    expect(tl.state().next).toEqual({ pc: 0, text: 'MVI A,00H', line: 2 });
    tl.runToEnd();
    const end = tl.state();
    expect(end.halted).toBe(true);
    expect(end.regs.a).toBe(12);
    expect(end.length).toBe(17); // 3 MVI + 4 × (ADD DCR JNZ) + STA + HLT
    expect(end.cursor).toBe(17);
    expect(end.tstates).toBe(7 * 3 + 4 * 4 + 4 * 4 + 10 * 3 + 7 + 13 + 5);
    expect(tl.cpu.mem[0x2100]).toBe(12);
    // back over STA and HLT: memory write undone
    tl.stepBack();
    tl.stepBack();
    expect(tl.cpu.mem[0x2100]).toBe(0);
    expect(tl.state().halted).toBe(false);
    expect(tl.state().next!.text).toBe('STA 2100H');
    tl.goTo(4);
    expect(tl.state().regs.a).toBe(3);
    expect(tl.state().last!.text).toBe('ADD B');
    tl.goTo(0);
    expect(tl.state().regs).toMatchObject({ a: 0, b: 0, c: 0, pc: 0 });
    // a jump past the history executes the missing steps
    const fresh = new Timeline();
    fresh.load(DOCTOR);
    fresh.goTo(4);
    expect(fresh.state()).toMatchObject({ cursor: 4, length: 4 });
    expect(fresh.state().regs.a).toBe(3);
    tl.goTo(17);
    expect(tl.state().regs.a).toBe(12);
    expect(tl.cpu.mem[0x2100]).toBe(12);
    expect(tl.state().length).toBe(17);
  });

  it('stops a program that never halts at the step cap', () => {
    const tl = new Timeline();
    tl.load('LOOP: INR A\nJMP LOOP');
    tl.runToEnd();
    const s = tl.state();
    expect(s.overflow).toBe(true);
    expect(s.length).toBe(MAX_STEPS);
  });

  it('keeps preloaded data across loads and clears the rest', () => {
    const tl = new Timeline();
    tl.setPreload([{ addr: 0x2000, bytes: [5, 3] }]);
    tl.load('LDA 2000H\nMOV B,A\nLDA 2001H\nADD B\nSTA 2002H\nHLT');
    tl.runToEnd();
    expect(tl.cpu.mem[0x2002]).toBe(8);
    tl.load('HLT');
    expect(tl.cpu.mem[0x2000]).toBe(5);
    expect(tl.cpu.mem[0x2002]).toBe(0);
  });

  it('refuses to run a program with errors', () => {
    const tl = new Timeline();
    const p = tl.load('MOV A,Q');
    expect(p.errors).toHaveLength(1);
    expect(tl.loaded).toBe(false);
    expect(tl.stepForward()).toBe(false);
  });
});
