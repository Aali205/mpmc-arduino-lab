import { describe, expect, it } from 'vitest';
import { parseControl, phoneSplitter } from '../src/shared/phoneProtocol';

const bytes = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));

describe('phone protocol: control lines vs. data for the HC-05', () => {
  it('parses hello / heartbeat / sensors / distance', () => {
    expect(parseControl('@hello SM-S928B 0.1.0')).toEqual({ kind: 'hello', name: 'SM-S928B', version: '0.1.0' });
    expect(parseControl('@hello Galaxy S24 Ultra 0.1.0')).toMatchObject({ name: 'Galaxy S24 Ultra', version: '0.1.0' });
    expect(parseControl('@hb')).toEqual({ kind: 'hb' });
    expect(parseControl('@sens 0.01 -0.02 0.98 1.5 -2.0 0.3 120.5 42')).toMatchObject({ kind: 'sens', az: 0.98, lux: 120.5, db: 42 });
    expect(parseControl('@sens 1 2 3')).toMatchObject({ kind: 'unknown' });
    expect(parseControl('@dist 1.75')).toEqual({ kind: 'dist', metres: 1.75 });
    expect(parseControl('@dist abc')).toMatchObject({ kind: 'unknown' });
  });

  it('forwards plain text immediately and keeps @ lines away from the sketch', () => {
    const sp = phoneSplitter();
    const data: number[][] = [];
    const ctl: string[] = [];
    const feed = (s: string): void => sp.push(bytes(s), (d) => data.push(d), (c) => ctl.push(c.kind));
    feed('LED ON\n@hb\nA');
    feed('B\n@sens 0 0 1 0 0 0 50 10\n');
    // 'A' goes out at once (no line buffering for the sketch), the rest when it arrives
    expect(data.map((d) => String.fromCharCode(...d)).join('|')).toBe('LED ON\nA|B\n');
    expect(ctl).toEqual(['hb', 'sens']);
  });

  it('a control line split across packets is reassembled; an @ inside a line is data', () => {
    const sp = phoneSplitter();
    const data: number[][] = [];
    const ctl: string[] = [];
    const feed = (s: string): void => sp.push(bytes(s), (d) => data.push(d), (c) => ctl.push(c.kind));
    feed('@dist 2.');
    feed('5\nx@y\n');
    expect(ctl).toEqual(['dist']);
    expect(String.fromCharCode(...data.flat())).toBe('x@y\n');
  });
});
