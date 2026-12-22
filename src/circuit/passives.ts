/**
 * Resistive models of the extra passive parts (switches, thermistor, slide
 * pot, multi-LED packages' resistive side…). The solver stamps them like the
 * classic parts; the worker never needs to know them.
 *
 * LED-type legs of multi-LED packages (RGB LED, bar graph, 7-segment) are
 * described by `ledElements()` so the solver's diode iteration can treat each
 * element as an LED.
 */
import type { Stamp } from './solver';
import { controlValue, type BenchState, type LedColor, type Part } from './parts';

const R_SWITCH = 0.05;

/** NTC 10k: resistance at a temperature in °C (beta 3950) */
export function ntcOhms(tempC: number): number {
  const B = 3950;
  const T = tempC + 273.15;
  return 10_000 * Math.exp(B * (1 / T - 1 / 298.15));
}

/**
 * Extra parts whose legs are purely resistive. `legNet` maps a leg name to a net.
 */
export function stampExtraParts(p: Part, legNet: (p: Part, leg: string) => number, bench: BenchState, st: Stamp): void {
  const on = (a: string, b: string, ohms: number): void => st.g(legNet(p, a), legNet(p, b), 1 / Math.max(0.01, ohms));
  switch (p.kind) {
    case 'slide-switch': {
      // common in the middle; position 0 → 1, position 1 → 2
      const pos = controlValue(bench, p, 'pos');
      on('com', pos >= 0.5 ? '2' : '1', R_SWITCH);
      break;
    }
    case 'tilt-switch':
      if (controlValue(bench, p, 'tilted') < 0.5) on('1', '2', R_SWITCH);
      break;
    case 'dip-switch-8': {
      const bits = controlValue(bench, p, 'bits');
      for (let i = 0; i < 8; i++) if ((bits >> i) & 1) on(`${i + 1}a`, `${i + 1}b`, R_SWITCH);
      break;
    }
    case 'slide-pot': {
      const k = Math.max(0, Math.min(1, controlValue(bench, p, 'pos')));
      on('end1', 'wiper', Math.max(1, 10_000 * k));
      on('wiper', 'end2', Math.max(1, 10_000 * (1 - k)));
      break;
    }
    case 'ntc':
      on('1', '2', ntcOhms(controlValue(bench, p, 'temp')));
      break;
    case 'relay-module':
      // the coil state ("on") is injected into the bench by the worker from the module report
      on('COM', controlValue(bench, p, 'on') >= 0.5 ? 'NO' : 'NC', R_SWITCH);
      break;
    default:
      break;
  }
}

/** graph edges of the extra parts for the floating-input check (mirrors stampExtraParts) */
export function linkExtraParts(p: Part, l: (leg: string) => number, bench: BenchState, link: (a: number, b: number) => void): void {
  switch (p.kind) {
    case 'slide-switch':
      link(l('com'), l(controlValue(bench, p, 'pos') >= 0.5 ? '2' : '1'));
      break;
    case 'tilt-switch':
      if (controlValue(bench, p, 'tilted') < 0.5) link(l('1'), l('2'));
      break;
    case 'dip-switch-8': {
      const bits = controlValue(bench, p, 'bits');
      for (let i = 0; i < 8; i++) if ((bits >> i) & 1) link(l(`${i + 1}a`), l(`${i + 1}b`));
      break;
    }
    case 'slide-pot':
      link(l('end1'), l('wiper'));
      link(l('wiper'), l('end2'));
      break;
    case 'ntc':
      link(l('1'), l('2'));
      break;
    case 'relay-module':
      link(l('COM'), l(controlValue(bench, p, 'on') >= 0.5 ? 'NO' : 'NC'));
      break;
    default:
      break;
  }
}

export interface LedElement {
  /** element id inside the part (report key "<partId>/<id>") */
  id: string;
  anode: string;
  cathode: string;
  color: LedColor;
}

/** The individual LEDs inside multi-LED packages. Plain LEDs are handled by the solver directly. */
export function ledElements(p: Part): LedElement[] {
  switch (p.kind) {
    case 'rgb-led':
      return [
        { id: 'r', anode: 'R', cathode: 'COM', color: 'red' },
        { id: 'g', anode: 'G', cathode: 'COM', color: 'green' },
        { id: 'b', anode: 'B', cathode: 'COM', color: 'blue' },
      ];
    case 'led-bar': {
      const colors: LedColor[] = ['red', 'red', 'yellow', 'yellow', 'yellow', 'green', 'green', 'green', 'green', 'green'];
      return Array.from({ length: 10 }, (_, i) => ({ id: `${i}`, anode: `a${i + 1}`, cathode: `c${i + 1}`, color: colors[i]! }));
    }
    case '7seg': {
      // common cathode: segment anodes a..g, dp; cathode COM (two legs internally shorted)
      return ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'dp'].map((s) => ({ id: s, anode: s, cathode: 'COM', color: 'red' as LedColor }));
    }
    default:
      return [];
  }
}
