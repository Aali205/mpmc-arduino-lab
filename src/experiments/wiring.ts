/**
 * Per-experiment expected circuits (for the wiring check) and ideal
 * breadboard layouts (auto-wire / tests). Layout convention: parts on the
 * top strips (rows a–e), rails already tied to 5V/GND by the bench.
 */
import type { Constraint, ExpectedCircuit, ExpectedPart, Msg } from '../circuit/checker';
import type { Endpoint } from '../circuit/geometry';
import type { Circuit, LedColor, Part, Wire, WireColor } from '../circuit/parts';

const m = (en: string, ar: string): Msg => ({ en, ar });

const LED_R = [220, 330];

const resistor = (key: string, values: number[], label: Msg): ExpectedPart => ({ key, kind: 'resistor', values, label });
const led = (key: string, label: Msg, color?: LedColor): ExpectedPart => (color ? { key, kind: 'led', color, label } : { key, kind: 'led', label });

/** pin → 220Ω → LED(anode→cathode) → GND, resistor and LED in either order */
const ledChain = (pin: string, rKey: string, ledKey: string, what: Msg): Constraint => ({
  type: 'series',
  from: `pin:${pin}`,
  to: 'pin:GND',
  parts: [{ key: rKey }, { key: ledKey, from: 'anode', to: 'cathode' }],
  what,
});

const ledParts = (pin: string, rKey = 'r', ledKey = 'led', color?: LedColor): ExpectedPart[] => [
  resistor(rKey, LED_R, m(`220Ω resistor for the LED on ${pin}`, `مقاومة 220Ω لليد على ${pin}`)),
  led(ledKey, m(`LED on ${pin}`, `الليد على ${pin}`), color),
];

const buttonParts: ExpectedPart[] = [
  { key: 'btn', kind: 'button', label: m('push button', 'الزر') },
  resistor('rpd', [10000], m('10kΩ pull-down resistor', 'مقاومة سحب للأسفل 10kΩ')),
];

const buttonConstraints = (pin: string): Constraint[] => [
  { type: 'switch', key: 'btn', a: 'pin:5V', b: [`pin:${pin}`] },
  {
    type: 'series',
    from: `pin:${pin}`,
    to: 'pin:GND',
    parts: [{ key: 'rpd' }],
    what: m(`pull-down on pin ${pin.slice(1)}`, `مقاومة السحب على الرجل ${pin.slice(1)}`),
  },
];

const ledOn13: ExpectedCircuit = {
  parts: ledParts('D13'),
  constraints: [ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13'))],
};

const buttonAndLed: ExpectedCircuit = {
  parts: [...buttonParts, ...ledParts('D13')],
  constraints: [...buttonConstraints('D8'), ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13'))],
};

const potAndLed: ExpectedCircuit = {
  parts: [{ key: 'pot', kind: 'pot', label: m('potentiometer', 'المقاومة المتغيرة') }, ...ledParts('D13')],
  constraints: [
    { type: 'pot', key: 'pot', ends: ['pin:5V', 'pin:GND'], wiper: 'pin:A0' },
    ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13')),
  ],
};

export const EXPECTED: Record<number, ExpectedCircuit> = {
  1: ledOn13,
  2: buttonAndLed,
  3: ledOn13,
  4: buttonAndLed,
  5: potAndLed,
  6: potAndLed,
  7: {
    parts: [...buttonParts, { key: 'buz', kind: 'buzzer', label: m('buzzer', 'البازر') }],
    constraints: [
      ...buttonConstraints('D8'),
      { type: 'polar', key: 'buz', plusLeg: '+', minusLeg: '-', plus: 'pin:D9', minus: 'pin:GND', what: m('buzzer', 'البازر') },
    ],
  },
  8: buttonAndLed,
  9: {
    parts: [
      ...ledParts('D12', 'rR', 'ledR', 'red'),
      ...ledParts('D11', 'rY', 'ledY', 'yellow'),
      ...ledParts('D10', 'rG', 'ledG', 'green'),
    ],
    constraints: [
      ledChain('D12', 'rR', 'ledR', m('red LED on pin 12', 'الليد الأحمر على الرجل 12')),
      ledChain('D11', 'rY', 'ledY', m('yellow LED on pin 11', 'الليد الأصفر على الرجل 11')),
      ledChain('D10', 'rG', 'ledG', m('green LED on pin 10', 'الليد الأخضر على الرجل 10')),
    ],
  },
  10: {
    parts: [
      { key: 'ldr', kind: 'ldr', label: m('LDR', 'المقاومة الضوئية') },
      resistor('rdiv', [10000], m('10kΩ divider resistor', 'مقاومة المجزئ 10kΩ')),
      ...ledParts('D13'),
    ],
    constraints: [
      { type: 'series', from: 'pin:5V', to: 'pin:A0', parts: [{ key: 'ldr' }], what: m('LDR', 'المقاومة الضوئية') },
      { type: 'series', from: 'pin:A0', to: 'pin:GND', parts: [{ key: 'rdiv' }], what: m('10kΩ to GND', 'مقاومة 10kΩ إلى الأرضي') },
      ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13')),
    ],
  },
};

// ---------------------------------------------------------------- ideal layouts
let nextId = 0;
const id = (p: string): string => `${p}${++nextId}`;
const hole = (col: number, row: Part['row']): Endpoint => ({ type: 'hole', col, row });
const pin = (name: string): Endpoint => ({ type: 'pin', name });
const rail = (r: 'T+' | 'T-' | 'B+' | 'B-', index: number): Endpoint => ({ type: 'rail', rail: r, index });
const wire = (from: Endpoint, to: Endpoint, color: WireColor): Wire => ({ id: id('w'), from, to, color });
const part = (kind: Part['kind'], col: number, row: Part['row'], params: Part['params'] = {}, rotation: Part['rotation'] = 0): Part => ({
  id: id(kind),
  kind,
  col,
  row,
  rotation,
  params,
});

/** LED chain on `pinName`: resistor cols c..c+3 row b, LED anode at c+3, cathode c+4 → GND rail */
function ledBlock(pinName: string, c: number, color: LedColor = 'red', railIndex = 0): { parts: Part[]; wires: Wire[] } {
  return {
    parts: [part('resistor', c, 'b', { value: 220 }), part('led', c + 3, 'd', { color })],
    wires: [wire(pin(pinName), hole(c, 'a'), 'orange'), wire(hole(c + 4, 'e'), rail('T-', railIndex), 'black')],
  };
}

function build(id_: number): Circuit {
  nextId = 0;
  const parts: Part[] = [];
  const wires: Wire[] = [];
  const add = (b: { parts: Part[]; wires: Wire[] }): void => {
    parts.push(...b.parts);
    wires.push(...b.wires);
  };
  const buttonAt = (c: number, pinName: string): void => {
    // button legs: (c,e),(c+2,e) top side; (c,f),(c+2,f) bottom side
    parts.push(part('button', c, 'e'));
    wires.push(wire(hole(c, 'a'), rail('T+', 5), 'red')); // top side → 5V
    wires.push(wire(hole(c + 2, 'j'), pin(pinName), 'green')); // bottom side → pin
    // pull-down 10k: bottom strip col c → col c+3 … row h, then col c+3 (hole) → GND rail
    parts.push(part('resistor', c, 'h', { value: 10000 }));
    wires.push(wire(hole(c + 3, 'j'), rail('B-', 5), 'black'));
  };
  switch (id_) {
    case 1:
    case 3:
      add(ledBlock('D13', 3));
      break;
    case 2:
    case 4:
    case 8:
      add(ledBlock('D13', 3));
      buttonAt(14, 'D8');
      break;
    case 5:
    case 6:
      add(ledBlock('D13', 3));
      parts.push(part('pot', 14, 'c'));
      wires.push(wire(hole(14, 'a'), rail('T+', 10), 'red'));
      wires.push(wire(hole(15, 'a'), pin('A0'), 'blue'));
      wires.push(wire(hole(16, 'a'), rail('T-', 10), 'black'));
      break;
    case 7:
      buttonAt(3, 'D8');
      parts.push(part('buzzer', 14, 'c'));
      wires.push(wire(hole(14, 'a'), pin('D9'), 'purple'));
      wires.push(wire(hole(15, 'a'), rail('T-', 15), 'black'));
      break;
    case 9:
      add(ledBlock('D12', 3, 'red', 0));
      add(ledBlock('D11', 11, 'yellow', 2));
      add(ledBlock('D10', 19, 'green', 4));
      break;
    case 10:
      add(ledBlock('D13', 3));
      parts.push(part('ldr', 14, 'c'));
      wires.push(wire(hole(14, 'a'), rail('T+', 10), 'red'));
      wires.push(wire(hole(15, 'a'), pin('A0'), 'blue'));
      parts.push(part('resistor', 15, 'd', { value: 10000 }));
      wires.push(wire(hole(18, 'e'), rail('T-', 10), 'black'));
      break;
    default:
      throw new Error(`no ideal wiring for experiment ${id_}`);
  }
  return { parts, wires };
}

/** Ideal wiring for an experiment (fresh object each call). */
export function idealWiring(experimentId: number): Circuit {
  return build(experimentId);
}
