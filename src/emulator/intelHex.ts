/**
 * Minimal Intel HEX parser (record types 00, 01, 02, 04). Enough for the
 * .hex files avr-objcopy produces for the ATmega2560 (which needs type 04
 * extended-linear records once code passes 64 KB).
 */
export function parseIntelHex(text: string, flashSize: number): Uint8Array {
  const flash = new Uint8Array(flashSize);
  flash.fill(0xff);
  let upper = 0; // bits 16..31 of the address
  let maxAddr = 0;

  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim();
    if (line.length === 0) continue;
    if (line[0] !== ':') throw new Error(`Intel HEX line ${i + 1}: missing ':'`);

    const bytes: number[] = [];
    for (let j = 1; j + 1 < line.length; j += 2) {
      const b = parseInt(line.substr(j, 2), 16);
      if (Number.isNaN(b)) throw new Error(`Intel HEX line ${i + 1}: bad hex digit`);
      bytes.push(b);
    }
    const sum = bytes.reduce((a, b) => (a + b) & 0xff, 0);
    if (sum !== 0) throw new Error(`Intel HEX line ${i + 1}: checksum error`);

    const len = bytes[0]!;
    const addr = (bytes[1]! << 8) | bytes[2]!;
    const type = bytes[3]!;
    const data = bytes.slice(4, 4 + len);

    switch (type) {
      case 0x00: {
        const base = upper + addr;
        if (base + len > flashSize) {
          throw new Error(`Program does not fit in flash (${flashSize} bytes)`);
        }
        flash.set(data, base);
        maxAddr = Math.max(maxAddr, base + len);
        break;
      }
      case 0x01:
        return flash;
      case 0x02:
        upper = ((data[0]! << 8) | data[1]!) << 4;
        break;
      case 0x04:
        upper = ((data[0]! << 8) | data[1]!) << 16;
        break;
      case 0x03:
      case 0x05:
        break; // start address records: ignored
      default:
        throw new Error(`Intel HEX line ${i + 1}: unsupported record type ${type}`);
    }
  }
  return flash;
}
