import { describe, expect, it } from 'vitest';
import {
  bounds, emptyDoc, hit, isEmptyDoc, nearestTerminal, nextRotation, parseSchematicDoc, rotatePoint, snap, symbolSize, terminals, wireDistance,
  type SchSymbol, type SchematicDoc,
} from '../src/circuit/schematicDoc';

const sym = (over: Partial<SchSymbol> & { kind: SchSymbol['kind'] }): SchSymbol => ({ id: 'a', x: 100, y: 100, rot: 0, ...over });

describe('schematic document geometry', () => {
  it('snaps to the 10-unit grid', () => {
    expect(snap(14)).toBe(10);
    expect(snap(15)).toBe(20);
    expect(snap(-4)).toBe(-0);
  });

  it('rotates points by quarter turns', () => {
    expect(rotatePoint({ x: 20, y: 0 }, 90)).toEqual({ x: -0, y: 20 });
    expect(rotatePoint({ x: 20, y: 0 }, 180)).toEqual({ x: -20, y: -0 });
    expect(rotatePoint({ x: 20, y: 0 }, 270)).toEqual({ x: 0, y: -20 });
    expect(nextRotation(270)).toBe(0);
  });

  it('a resistor has two terminals 20 units either side, following rotation and position', () => {
    const r = sym({ kind: 'resistor' });
    expect(terminals(r).map((t) => [t.x, t.y])).toEqual([[80, 100], [120, 100]]);
    r.rot = 90;
    expect(terminals(r).map((t) => [Math.round(t.x), t.y])).toEqual([[100, 80], [100, 120]]);
    expect(bounds(r)).toEqual({ x: 88, y: 80, w: 24, h: 40 });
  });

  it('an Arduino box grows with its pins and puts them on the right side', () => {
    const a = sym({ kind: 'arduino', pins: ['D13', 'D8', 'A0', '5V', 'GND', 'D2', 'D3'] });
    expect(symbolSize(a).h).toBe(7 * 20 + 40);
    const t = terminals(a);
    expect(t.map((x) => x.name)).toEqual(['D13', 'D8', 'A0', '5V', 'GND', 'D2', 'D3']);
    expect(t.every((x) => x.x === 170)).toBe(true);
    expect(t[1]!.y - t[0]!.y).toBe(20);
    // a module's pins are on the left
    const m = sym({ kind: 'module', pins: ['VCC', 'GND', 'OUT'] });
    expect(terminals(m).every((x) => x.x === 45)).toBe(true);
  });

  it('hit-testing uses the rotated box', () => {
    const l = sym({ kind: 'led' });
    expect(hit(l, { x: 118, y: 108 })).toBe(true);
    expect(hit(l, { x: 100, y: 130 })).toBe(false);
    l.rot = 90;
    expect(hit(l, { x: 100, y: 118 })).toBe(true);
  });

  it('finds the nearest terminal within the radius', () => {
    const doc: SchematicDoc = { ...emptyDoc(), symbols: [sym({ kind: 'resistor' }), sym({ id: 'g', kind: 'gnd', x: 300, y: 200 })] };
    expect(nearestTerminal(doc, { x: 123, y: 104 })?.name).toBe('2');
    expect(nearestTerminal(doc, { x: 305, y: 205 })?.symbol.id).toBe('g');
    expect(nearestTerminal(doc, { x: 200, y: 100 })).toBeNull();
  });

  it('measures the distance to a polyline wire', () => {
    const w = { id: 'w', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }] };
    expect(wireDistance(w, { x: 50, y: 4 })).toBe(4);
    expect(wireDistance(w, { x: 110, y: 25 })).toBe(10);
    expect(wireDistance(w, { x: -10, y: 0 })).toBe(10);
  });

  it('parses stored documents and drops malformed entries', () => {
    const good = parseSchematicDoc({ v: 1, w: 800, h: 480, symbols: [sym({ kind: 'led' }), { id: 'x', kind: 'nope', x: 1, y: 1, rot: 0 }, { id: 'y', kind: 'gnd', x: 1, y: 1, rot: 45 }], wires: [{ id: 'w', points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, { id: 'short', points: [{ x: 0, y: 0 }] }] });
    expect(good?.symbols.map((s) => s.id)).toEqual(['a']);
    expect(good?.wires.map((w) => w.id)).toEqual(['w']);
    expect(parseSchematicDoc(null)).toBeNull();
    expect(parseSchematicDoc({ v: 2, symbols: [], wires: [] })).toBeNull();
    expect(isEmptyDoc(emptyDoc())).toBe(true);
    expect(isEmptyDoc(good)).toBe(false);
  });
});
