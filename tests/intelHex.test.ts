import { describe, expect, it } from 'vitest';
import { parseIntelHex } from '../src/emulator/intelHex';

/** Build a record from its payload hex (len+addr+type+data) and append the checksum. */
function rec(payloadHex: string): string {
  let sum = 0;
  for (let i = 0; i < payloadHex.length; i += 2) sum += parseInt(payloadHex.substr(i, 2), 16);
  return ':' + payloadHex + ((0x100 - (sum & 0xff)) & 0xff).toString(16).padStart(2, '0').toUpperCase();
}
const EOF_RECORD = rec('00000001');

describe('Intel HEX parser', () => {
  it('parses data records and stops at EOF', () => {
    const hex = [rec('020000000C94'), EOF_RECORD].join('\n');
    const flash = parseIntelHex(hex, 64);
    expect(flash[0]).toBe(0x0c);
    expect(flash[1]).toBe(0x94);
    expect(flash[2]).toBe(0xff); // untouched flash reads 0xff
  });

  it('honours extended linear address records (needed beyond 64 KB)', () => {
    const hex = [rec('020000040001'), rec('01000000AA'), EOF_RECORD].join('\n');
    const flash = parseIntelHex(hex, 0x20000);
    expect(flash[0x10000]).toBe(0xaa);
  });

  it('rejects bad checksums and programs that do not fit', () => {
    expect(() => parseIntelHex(':020000000C9400\n' + EOF_RECORD, 64)).toThrow(/checksum/);
    expect(() => parseIntelHex(rec('020000000C94') + '\n' + EOF_RECORD, 1)).toThrow(/fit/);
  });
});
