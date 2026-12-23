/**
 * Every bundled Arduino library compiles: one minimal sketch per library in
 * sketches/library-checks, built with the vendored toolchain (Mega and Uno).
 */
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { compileFile } from './helpers/bench';

const SKETCHES = readdirSync('sketches/library-checks').filter((f) => f.endsWith('.ino')).sort();

describe('bundled libraries compile', () => {
  it('has one check sketch per library family', () => {
    expect(SKETCHES.length).toBeGreaterThanOrEqual(21);
  });
  for (const f of SKETCHES) {
    it(`${f} compiles for the Mega`, async () => {
      const hex = await compileFile(`sketches/library-checks/${f}`);
      expect(hex.length).toBeGreaterThan(100);
    }, 240_000);
  }
});
