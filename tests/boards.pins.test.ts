import { describe, expect, it } from 'vitest';
import { BOARD_KINDS, arduinoPinNumber, boardDef, canonicalPinName, pinSilkscreen } from '../src/circuit/boards';
import { VIEW, boardRect, drawnPins, hasDrawnPin, pinXY } from '../src/circuit/geometry';

/** every pin a student can wire on each board, checked against the real boards' headers */
describe('board headers', () => {
  it('Mega 2560: 0–53 digital, A0–A15, I2C, power, and the 2×18 end header', () => {
    for (let d = 0; d <= 53; d++) expect(hasDrawnPin(`D${d}`, 'mega'), `D${d}`).toBe(true);
    for (let a = 0; a <= 15; a++) expect(hasDrawnPin(`A${a}`, 'mega'), `A${a}`).toBe(true);
    for (const p of ['SDA', 'SCL', 'AREF', 'IOREF', 'RESET', '3V3', '5V', 'VIN', 'GND']) expect(hasDrawnPin(p, 'mega'), p).toBe(true);
    // the end header carries a second 5V pair and a GND pair
    expect(hasDrawnPin('5V1', 'mega')).toBe(true);
    expect(hasDrawnPin('5V2', 'mega')).toBe(true);
    expect(hasDrawnPin('GND3', 'mega')).toBe(true);
    expect(canonicalPinName('5V2', 'mega')).toBe('5V');
    expect(canonicalPinName('GND3', 'mega')).toBe('GND');
    expect(pinSilkscreen('5V1', 'mega')).toBe('5V');
    expect(pinSilkscreen('D22', 'mega')).toBe('22');
    expect(arduinoPinNumber('D53', 'mega')).toBe(53);
    // 22 / 23 share a row, 22 inboard
    expect(pinXY('D22', 'mega').y).toBe(pinXY('D23', 'mega').y);
    expect(pinXY('D22', 'mega').x).toBeLessThan(pinXY('D23', 'mega').x);
    expect(pinXY('D52', 'mega').y - pinXY('D22', 'mega').y).toBe(15 * 12);
  });

  it('Uno: 0–13, A0–A5, I2C on the R3 header, power', () => {
    for (let d = 0; d <= 13; d++) expect(hasDrawnPin(`D${d}`, 'uno'), `D${d}`).toBe(true);
    for (let a = 0; a <= 5; a++) expect(hasDrawnPin(`A${a}`, 'uno'), `A${a}`).toBe(true);
    for (const p of ['SDA', 'SCL', 'AREF', 'IOREF', 'RESET', '3V3', '5V', 'VIN', 'GND', 'GND1', 'GND2']) expect(hasDrawnPin(p, 'uno'), p).toBe(true);
    expect(canonicalPinName('SDA', 'uno')).toBe('A4');
  });

  it('Nano: 0–13, A0–A7, AREF, power on both rows', () => {
    for (let d = 0; d <= 13; d++) expect(hasDrawnPin(`D${d}`, 'nano'), `D${d}`).toBe(true);
    for (let a = 0; a <= 7; a++) expect(hasDrawnPin(`A${a}`, 'nano'), `A${a}`).toBe(true);
    for (const p of ['AREF', 'RESET', '3V3', '5V', 'VIN', 'GND', 'GND1']) expect(hasDrawnPin(p, 'nano'), p).toBe(true);
  });

  it('Pro Mini: 0–13, A0–A7 (A4–A7 inboard), RAW / VCC silkscreen', () => {
    for (let d = 0; d <= 13; d++) expect(hasDrawnPin(`D${d}`, 'promini'), `D${d}`).toBe(true);
    for (let a = 0; a <= 7; a++) expect(hasDrawnPin(`A${a}`, 'promini'), `A${a}`).toBe(true);
    expect(canonicalPinName('SDA', 'promini')).toBe('A4');
    expect(arduinoPinNumber('A7', 'promini')).toBe(21);
    expect(pinSilkscreen('VIN', 'promini')).toBe('RAW');
    expect(pinSilkscreen('5V', 'promini')).toBe('VCC');
    expect(pinSilkscreen('5V', 'uno')).toBe('5V');
    // the inner pairs sit between the two header rows
    const r = boardRect('promini');
    for (const a of ['A4', 'A5', 'A6', 'A7']) {
      const { x, y } = pinXY(a, 'promini');
      expect(y).toBeGreaterThan(r.y + 20);
      expect(y).toBeLessThan(r.y + r.height - 20);
      expect(x).toBeGreaterThan(r.x);
      expect(x).toBeLessThan(r.x + r.width);
    }
  });

  it('every drawn pin is inside its board and inside the view, with no two pins on the same spot', () => {
    for (const kind of BOARD_KINDS) {
      const r = boardRect(kind);
      expect(r.y).toBeGreaterThanOrEqual(0);
      expect(r.y + r.height).toBeLessThanOrEqual(VIEW.height);
      const spots = new Set<string>();
      for (const name of drawnPins(kind)) {
        const { x, y } = pinXY(name, kind);
        expect(x, `${kind} ${name}`).toBeGreaterThanOrEqual(r.x);
        expect(x, `${kind} ${name}`).toBeLessThanOrEqual(r.x + r.width);
        expect(y, `${kind} ${name}`).toBeGreaterThanOrEqual(r.y);
        expect(y, `${kind} ${name}`).toBeLessThanOrEqual(r.y + r.height);
        const key = `${x},${y}`;
        expect(spots.has(key), `${kind} ${name} overlaps another pin`).toBe(false);
        spots.add(key);
        // neighbouring holes are at least one pitch apart
        for (const other of drawnPins(kind)) {
          if (other === name) continue;
          const o = pinXY(other, kind);
          expect(Math.hypot(o.x - x, o.y - y), `${kind} ${name} too close to ${other}`).toBeGreaterThanOrEqual(12 - 1e-9);
        }
      }
      // every numbered pin the board has is drawn
      const b = boardDef(kind);
      for (let d = 0; d < b.digitalCount; d++) expect(hasDrawnPin(`D${d}`, kind), `${kind} D${d}`).toBe(true);
      for (let a = 0; a < b.analogCount; a++) expect(hasDrawnPin(`A${a}`, kind), `${kind} A${a}`).toBe(true);
    }
  });
});
