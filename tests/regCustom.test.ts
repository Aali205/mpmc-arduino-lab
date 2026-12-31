import { describe, expect, it } from 'vitest';
import { buildRegCustom, formatExpect, formatMemory, nextRegCustomId, parseExpectText, parseHexDefault, parseMemoryText, parseRegCustomList, parseValue, toRegInput } from '../src/experiments/regCustom';
import { REG_EXPERIMENTS } from '../src/experiments/registers';
import { assemble } from '../src/registers/assembler';
import { Cpu } from '../src/registers/cpu';

describe('register experiment values', () => {
  it('reads numbers the way the assembler and the memory grid do', () => {
    expect(parseValue('0CH')).toBe(12);
    expect(parseValue('FFH')).toBe(255); // no leading zero needed here
    expect(parseValue('12')).toBe(12); // bare digits are decimal
    expect(parseValue('0C')).toBe(12); // a hex letter without a suffix can only be hex
    expect(parseValue('0x21')).toBe(0x21);
    expect(parseValue('1010B')).toBe(10);
    expect(parseValue('')).toBeNull();
    expect(parseValue('G1')).toBeNull();
    expect(parseHexDefault('2000')).toBe(0x2000); // memory text is hex by default
    expect(parseHexDefault('16D')).toBe(0x16d); // every digit is hex there, D included
    expect(parseHexDefault('7FH')).toBe(127);
  });

  it('reads memory blocks and refuses nonsense', () => {
    const m = parseMemoryText('2000: 7F 85\n2100H = 01, 02\n 3000 AA');
    expect(m.bad).toEqual([]);
    expect(m.blocks).toEqual([
      { addr: 0x2000, bytes: [0x7f, 0x85] },
      { addr: 0x2100, bytes: [1, 2] },
      { addr: 0x3000, bytes: [0xaa] },
    ]);
    expect(parseMemoryText('').blocks).toEqual([]);
    expect(parseMemoryText('2000: 1FF').bad).toEqual(['2000: 1FF']); // not a byte
    expect(parseMemoryText('hello').bad).toEqual(['hello']);
    expect(parseMemoryText('12345: 00').bad).toHaveLength(1); // address past FFFFH
  });

  it('reads expected results in every accepted form', () => {
    const r = parseExpectText('A = 0CH, M[2100H] = 0CH; 2003H=01H، PORT 01H = 03H, p2 = 5, منفذ 03H = 1, [2004H] = 0FFH, B=12');
    expect(r.bad).toEqual([]);
    expect(r.checks).toEqual([
      { kind: 'reg', reg: 'A', value: 12 },
      { kind: 'mem', addr: 0x2100, value: 12 },
      { kind: 'mem', addr: 0x2003, value: 1 },
      { kind: 'port', port: 1, value: 3 },
      { kind: 'port', port: 2, value: 5 },
      { kind: 'port', port: 3, value: 1 },
      { kind: 'mem', addr: 0x2004, value: 255 },
      { kind: 'reg', reg: 'B', value: 12 },
    ]);
    expect(parseExpectText('').checks).toEqual([]);
    expect(parseExpectText('A').bad).toEqual(['A']); // no value
    expect(parseExpectText('Q = 1').bad).toEqual(['Q = 1']); // no such register
    expect(parseExpectText('A = 100H').bad).toEqual(['A = 100H']); // not a byte
    expect(parseExpectText('PORT 100H = 1').bad).toHaveLength(1);
  });

  it('formats what it parsed so the edit form round-trips', () => {
    const mem = parseMemoryText('2000: 7F 85\n2100: 01').blocks;
    expect(formatMemory(mem)).toBe('2000: 7F 85\n2100: 01');
    expect(parseMemoryText(formatMemory(mem)).blocks).toEqual(mem);
    const exp = parseExpectText('A = 0CH, M[2100H] = 0CH, PORT 01H = 03H').checks;
    expect(formatExpect(exp)).toBe('A = 0CH, M[2100H] = 0CH, PORT 01H = 03H');
    expect(parseExpectText(formatExpect(exp)).checks).toEqual(exp);
  });
});

describe('custom register experiments', () => {
  const input = {
    titleAr: 'جمع ثلاثة أعداد',
    titleEn: '',
    descAr: 'اجمع البايتات الثلاثة في 2000H وخزّن الناتج في 2050H.',
    descEn: 'Add the three bytes at 2000H and store the sum at 2050H.',
    memory: '2000: 01 02 03',
    expect: 'A = 06H, M[2050H] = 06H',
    solution: 'LXI H,2000H\nMOV A,M\nINX H\nADD M\nINX H\nADD M\nSTA 2050H\nHLT\n',
  };

  it('builds an experiment the check can judge, with the other language filled in', () => {
    const e = buildRegCustom(input, 'rc1', new Date('2026-12-31T10:00:00Z'));
    expect(e.custom).toBe(true);
    expect(e.title).toEqual({ ar: 'جمع ثلاثة أعداد', en: 'جمع ثلاثة أعداد' });
    expect(e.description.en).toBe(input.descEn);
    expect(e.memory).toEqual([{ addr: 0x2000, bytes: [1, 2, 3] }]);
    expect(e.expect).toEqual([
      { kind: 'reg', reg: 'A', value: 6 },
      { kind: 'mem', addr: 0x2050, value: 6 },
    ]);
    expect(e.createdAt).toBe('2026-12-31T10:00:00.000Z');
    // the saved solution really produces the expected result
    const p = assemble(e.solution);
    expect(p.errors).toEqual([]);
    const cpu = new Cpu();
    for (const b of e.memory) b.bytes.forEach((v, i) => (cpu.mem[b.addr + i] = v));
    for (const b of p.image) b.bytes.forEach((v, i) => (cpu.mem[b.addr + i] = v));
    cpu.r.pc = p.entry;
    for (let n = 0; n < 100 && !cpu.r.halted; n++) cpu.step();
    expect(cpu.r.halted).toBe(true);
    expect(cpu.r.a).toBe(6);
    expect(cpu.mem[0x2050]).toBe(6);
    expect(toRegInput(e)).toEqual({ ...input, titleEn: 'جمع ثلاثة أعداد', memory: '2000: 01 02 03' });
  });

  it('refuses a missing title or unreadable fields, naming the field', () => {
    expect(() => buildRegCustom({ ...input, titleAr: '', titleEn: ' ' }, 'rc1')).toThrow('title');
    expect(() => buildRegCustom({ ...input, memory: '2000: zz' }, 'rc1')).toThrow('memory');
    expect(() => buildRegCustom({ ...input, expect: 'A = ' }, 'rc1')).toThrow('expect');
    // no expected result and no data is allowed: the check then only wants HLT
    expect(buildRegCustom({ ...input, memory: '', expect: '' }, 'rc1').expect).toEqual([]);
  });

  it('numbers new experiments after the existing ones', () => {
    expect(nextRegCustomId([])).toBe('rc1');
    expect(nextRegCustomId([{ id: 'rc1' }, { id: 'rc7' }, { id: 'r3' }])).toBe('rc8');
    expect(REG_EXPERIMENTS.some((e) => /^rc\d+$/.test(e.id))).toBe(false); // built-ins never clash
  });

  it('keeps only well-formed entries from storage', () => {
    const good = buildRegCustom(input, 'rc1');
    const json = JSON.stringify([good, { custom: true, id: 'rc2' }, 'junk', { ...good, id: 3 }]);
    expect(parseRegCustomList(json).map((e) => e.id)).toEqual(['rc1']);
    expect(parseRegCustomList(null)).toEqual([]);
    expect(parseRegCustomList('{not json')).toEqual([]);
    expect(parseRegCustomList('{"a":1}')).toEqual([]);
  });
});
