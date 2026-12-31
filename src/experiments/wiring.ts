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

/** a module's power legs and signal legs on named pins */
const mod = (key: string, kind: string, label: Msg, legs: Record<string, string>): { part: ExpectedPart; constraints: Constraint[] } => ({
  part: { key, kind, label },
  constraints: Object.entries(legs).map(([leg, pin]) => ({ type: 'leg-on-pin', leg: `${key}.${leg}`, pin: `pin:${pin}`, what: m(`${label.en} ${leg}`, `${label.ar} ${leg}`) })),
});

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
  11: (() => {
    const u = mod('u', 'hc-sr04', m('HC-SR04', 'حساس HC-SR04'), { VCC: '5V', GND: 'GND', TRIG: 'D9', ECHO: 'D8' });
    return { parts: [u.part], constraints: u.constraints };
  })(),
  12: (() => {
    const p = mod('pir', 'pir', m('PIR sensor', 'حساس PIR'), { VCC: '5V', GND: 'GND', OUT: 'D2' });
    return {
      parts: [p.part, { key: 'buz', kind: 'buzzer', label: m('buzzer', 'البازر') }],
      constraints: [...p.constraints, { type: 'polar', key: 'buz', plusLeg: '+', minusLeg: '-', plus: 'pin:D9', minus: 'pin:GND', what: m('buzzer', 'البازر') }],
    };
  })(),
  13: (() => {
    const r = mod('relay', 'relay-module', m('relay module', 'وحدة الريليه'), { VCC: '5V', GND: 'GND', IN: 'D7', COM: '5V' });
    return {
      parts: [r.part, ...buttonParts, ...ledParts('D13')],
      constraints: [
        ...r.constraints,
        ...buttonConstraints('D8'),
        { type: 'series', from: 'relay.NO', to: 'pin:GND', parts: [{ key: 'r' }, { key: 'led', from: 'anode', to: 'cathode' }], what: m('lamp on the relay NO contact', 'المصباح على تلامس NO للريليه') },
      ],
    };
  })(),
  14: {
    parts: [
      { key: 'rgb', kind: 'rgb-led', label: m('RGB LED', 'ليد RGB') },
      resistor('rR', LED_R, m('220Ω for red', 'مقاومة 220Ω للأحمر')),
      resistor('rG', LED_R, m('220Ω for green', 'مقاومة 220Ω للأخضر')),
      resistor('rB', LED_R, m('220Ω for blue', 'مقاومة 220Ω للأزرق')),
    ],
    constraints: [
      { type: 'leg-on-pin', leg: 'rgb.COM', pin: 'pin:GND', what: m('RGB LED common cathode', 'الكاثود المشترك لليد RGB') },
      { type: 'series', from: 'pin:D9', to: 'rgb.R', parts: [{ key: 'rR' }], what: m('red channel', 'قناة الأحمر') },
      { type: 'series', from: 'pin:D10', to: 'rgb.G', parts: [{ key: 'rG' }], what: m('green channel', 'قناة الأخضر') },
      { type: 'series', from: 'pin:D11', to: 'rgb.B', parts: [{ key: 'rB' }], what: m('blue channel', 'قناة الأزرق') },
    ],
  },
  15: {
    parts: [{ key: 'seg', kind: '7seg', label: m('7-segment display', 'شاشة 7 قطع') }, ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((sg) => resistor(`r${sg}`, LED_R, m(`220Ω for segment ${sg}`, `مقاومة 220Ω للقطعة ${sg}`)))],
    constraints: [
      { type: 'leg-on-pin', leg: 'seg.COM', pin: 'pin:GND', what: m('display common cathode', 'الكاثود المشترك للشاشة') },
      ...['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((sg, i): Constraint => ({ type: 'series', from: `pin:D${2 + i}`, to: `seg.${sg}`, parts: [{ key: `r${sg}` }], what: m(`segment ${sg}`, `القطعة ${sg}`) })),
    ],
  },
  16: (() => {
    const sr = mod('sr', '74hc595', m('74HC595', 'مسجل 74HC595'), { VCC: '5V', GND: 'GND', MR: '5V', OE: 'GND', DS: 'D11', SHCP: 'D12', STCP: 'D8' });
    const outs = ['QA', 'QB', 'QC', 'QD'];
    return {
      parts: [sr.part, ...outs.flatMap((q, i) => [resistor(`r${i}`, LED_R, m(`220Ω for ${q}`, `مقاومة 220Ω لـ ${q}`)), led(`led${i}`, m(`LED on ${q}`, `الليد على ${q}`))])],
      constraints: [...sr.constraints, ...outs.map((q, i): Constraint => ({ type: 'series', from: `sr.${q}`, to: 'pin:GND', parts: [{ key: `r${i}` }, { key: `led${i}`, from: 'anode', to: 'cathode' }], what: m(`LED on ${q}`, `الليد على ${q}`) }))],
    };
  })(),
  17: (() => {
    const j = mod('joy', 'joystick', m('joystick', 'عصا التحكم'), { '+5V': '5V', GND: 'GND', VRx: 'A0', VRy: 'A1', SW: 'D2' });
    return { parts: [j.part], constraints: j.constraints };
  })(),
  18: (() => {
    const k = mod('kp', 'keypad', m('keypad', 'لوحة المفاتيح'), { R1: 'D2', R2: 'D3', R3: 'D4', R4: 'D5', C1: 'D6', C2: 'D7', C3: 'D8', C4: 'D9' });
    return { parts: [k.part, ...ledParts('D13')], constraints: [...k.constraints, ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13'))] };
  })(),
  19: (() => {
    const bt = mod('bt', 'hc-05', m('HC-05 module', 'وحدة HC-05'), { VCC: '5V', GND: 'GND', TXD: 'D10', RXD: 'D11' });
    return { parts: [bt.part, ...ledParts('D13')], constraints: [...bt.constraints, ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13'))] };
  })(),
  20: (() => {
    const u = mod('u', 'hc-sr04', m('HC-SR04', 'حساس HC-SR04'), { VCC: '5V', GND: 'GND', TRIG: 'D9', ECHO: 'D8' });
    const bt = mod('bt', 'hc-05', m('HC-05 module', 'وحدة HC-05'), { VCC: '5V', GND: 'GND', TXD: 'D10', RXD: 'D11' });
    const lcd = mod('lcd', 'lcd1602-i2c', m('LCD 16×2 (I2C)', 'شاشة LCD 16×2 (I2C)'), { GND: 'GND', VCC: '5V', SDA: 'D20', SCL: 'D21' });
    return {
      parts: [u.part, bt.part, lcd.part, { key: 'ldr', kind: 'ldr', label: m('LDR', 'المقاومة الضوئية') }, resistor('rdiv', [10000], m('10kΩ divider resistor', 'مقاومة المجزئ 10kΩ')), ...ledParts('D13')],
      constraints: [
        ...u.constraints,
        ...bt.constraints,
        ...lcd.constraints,
        { type: 'series', from: 'pin:5V', to: 'pin:A0', parts: [{ key: 'ldr' }], what: m('LDR', 'المقاومة الضوئية') },
        { type: 'series', from: 'pin:A0', to: 'pin:GND', parts: [{ key: 'rdiv' }], what: m('10kΩ to GND', 'مقاومة 10kΩ إلى الأرضي') },
        ledChain('D13', 'r', 'led', m('LED on pin 13', 'الليد على الرجل 13')),
      ],
    };
  })(),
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
    case 11: {
      // HC-SR04 on row a, cols 20-23: VCC TRIG ECHO GND
      parts.push(part('hc-sr04', 20, 'a'));
      wires.push(wire(hole(20, 'b'), rail('T+', 15), 'red'), wire(hole(23, 'b'), rail('T-', 15), 'black'), wire(hole(21, 'c'), pin('D9'), 'orange'), wire(hole(22, 'c'), pin('D8'), 'green'));
      break;
    }
    case 12: {
      parts.push(part('pir', 20, 'a'));
      wires.push(wire(hole(22, 'b'), rail('T+', 15), 'red'), wire(hole(20, 'b'), rail('T-', 15), 'black'), wire(hole(21, 'c'), pin('D2'), 'green'));
      parts.push(part('buzzer', 30, 'c'));
      wires.push(wire(hole(30, 'a'), pin('D9'), 'purple'), wire(hole(31, 'a'), rail('T-', 20), 'black'));
      break;
    }
    case 13: {
      // relay module cols 20-25: VCC GND IN COM NO NC
      parts.push(part('relay-module', 20, 'a'));
      wires.push(wire(hole(20, 'b'), rail('T+', 15), 'red'), wire(hole(21, 'b'), rail('T-', 15), 'black'), wire(hole(22, 'c'), pin('D7'), 'orange'), wire(hole(23, 'b'), rail('T+', 16), 'red'));
      // lamp: NO (col 24) → resistor cols 24..27 row c → LED anode 27 cathode 28 → GND
      parts.push(part('resistor', 24, 'c', { value: 220 }), part('led', 27, 'd', { color: 'yellow' }));
      wires.push(wire(hole(28, 'e'), rail('T-', 20), 'black'));
      buttonAt(40, 'D8');
      break;
    }
    case 14: {
      // RGB LED cols 20-23 row d: R COM G B. Each colour leg runs by wire to a resistor on a free strip, then to its PWM pin.
      parts.push(part('rgb-led', 20, 'd'));
      wires.push(wire(hole(21, 'e'), rail('T-', 15), 'black'));
      const ch: [number, string, number][] = [[20, 'D9', 30], [22, 'D10', 35], [23, 'D11', 40]];
      for (const [col, pn, rc] of ch) {
        parts.push(part('resistor', rc, 'b', { value: 220 }));
        wires.push(wire(hole(col, 'a'), hole(rc, 'a'), 'yellow'), wire(hole(rc + 3, 'a'), pin(pn), 'orange'));
      }
      break;
    }
    case 15: {
      parts.push(part('7seg', 20, 'e'));
      // top row legs: g f COM a b at cols 20..24 (rows a-e strips) ; bottom: e d COM2 c dp at cols 20..24 (rows f-j)
      wires.push(wire(hole(22, 'a'), rail('T-', 15), 'black'));
      const top: [string, number][] = [['g', 20], ['f', 21], ['a', 23], ['b', 24]];
      const pinsOf: Record<string, string> = { a: 'D2', b: 'D3', c: 'D4', d: 'D5', e: 'D6', f: 'D7', g: 'D8' };
      let rc = 30;
      for (const [sg, col] of top) {
        parts.push(part('resistor', rc, 'b', { value: 220 }));
        wires.push(wire(hole(col, 'a'), hole(rc, 'a'), 'yellow'), wire(hole(rc + 3, 'a'), pin(pinsOf[sg]!), 'orange'));
        rc += 5;
      }
      const bottom: [string, number][] = [['e', 20], ['d', 21], ['c', 23]];
      rc = 30;
      for (const [sg, col] of bottom) {
        parts.push(part('resistor', rc, 'h', { value: 220 }));
        wires.push(wire(hole(col, 'j'), hole(rc, 'j'), 'yellow'), wire(hole(rc + 3, 'j'), pin(pinsOf[sg]!), 'orange'));
        rc += 5;
      }
      break;
    }
    case 16: {
      // 74HC595 straddling the gap at cols 20..27 (top: QB QC QD QE QF QG QH GND; bottom: VCC QA DS OE STCP SHCP MR QH')
      parts.push(part('74hc595', 20, 'e'));
      wires.push(
        wire(hole(27, 'a'), rail('T-', 20), 'black'), // GND
        wire(hole(20, 'j'), rail('B+', 15), 'red'), // VCC
        wire(hole(26, 'j'), rail('B+', 16), 'red'), // MR high
        wire(hole(23, 'j'), rail('B-', 15), 'black'), // OE low
        wire(hole(22, 'i'), pin('D11'), 'green'), // DS
        wire(hole(25, 'i'), pin('D12'), 'blue'), // SHCP
        wire(hole(24, 'i'), pin('D8'), 'orange'), // STCP
      );
      // LEDs on QA (21 bottom), QB QC QD (20 21 22 top)
      const outs: [number, 'a' | 'j'][] = [[21, 'j'], [20, 'a'], [21, 'a'], [22, 'a']];
      let c = 35;
      outs.forEach(([col, row], i) => {
        parts.push(part('resistor', c, 'b', { value: 220 }), part('led', c + 3, 'd', { color: 'red' }));
        wires.push(wire(hole(col, row), hole(c, 'a'), i === 0 ? 'yellow' : 'orange'), wire(hole(c + 4, 'e'), rail('T-', 25 + i), 'black'));
        c += 6;
      });
      break;
    }
    case 17: {
      parts.push(part('joystick', 20, 'a')); // GND +5V VRx VRy SW
      wires.push(wire(hole(20, 'b'), rail('T-', 15), 'black'), wire(hole(21, 'b'), rail('T+', 15), 'red'), wire(hole(22, 'c'), pin('A0'), 'blue'), wire(hole(23, 'c'), pin('A1'), 'green'), wire(hole(24, 'c'), pin('D2'), 'yellow'));
      break;
    }
    case 18: {
      parts.push(part('keypad', 20, 'f')); // R1..R4 C1..C4 at cols 20..27
      ['D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8', 'D9'].forEach((pn, i) => wires.push(wire(hole(20 + i, 'g'), pin(pn), i < 4 ? 'orange' : 'green')));
      add(ledBlock('D13', 40));
      break;
    }
    case 19: {
      parts.push(part('hc-05', 20, 'a')); // STATE RXD TXD GND VCC EN
      wires.push(wire(hole(23, 'b'), rail('T-', 15), 'black'), wire(hole(24, 'b'), rail('T+', 15), 'red'), wire(hole(22, 'c'), pin('D10'), 'green'), wire(hole(21, 'c'), pin('D11'), 'yellow'));
      add(ledBlock('D13', 40));
      break;
    }
    case 20: {
      // HC-SR04 on row a, cols 20-23: VCC TRIG ECHO GND; HC-05 on row a, cols 30-35: STATE RXD TXD GND VCC EN
      parts.push(part('hc-sr04', 20, 'a'));
      wires.push(wire(hole(20, 'b'), rail('T+', 15), 'red'), wire(hole(23, 'b'), rail('T-', 15), 'black'), wire(hole(21, 'c'), pin('D9'), 'orange'), wire(hole(22, 'c'), pin('D8'), 'green'));
      parts.push(part('hc-05', 30, 'a'));
      wires.push(wire(hole(33, 'b'), rail('T-', 25), 'black'), wire(hole(34, 'b'), rail('T+', 25), 'red'), wire(hole(32, 'c'), pin('D10'), 'blue'), wire(hole(31, 'c'), pin('D11'), 'yellow'));
      // LCD 16×2 I2C on row a, cols 40-43: GND VCC SDA SCL (I2C pins 20/21 of the Mega)
      parts.push(part('lcd1602-i2c', 40, 'a'));
      wires.push(wire(hole(40, 'b'), rail('T-', 35), 'black'), wire(hole(41, 'b'), rail('T+', 35), 'red'), wire(hole(42, 'c'), pin('D20'), 'purple'), wire(hole(43, 'c'), pin('D21'), 'white'));
      // night light as in experiment 10: LED on D13 (cols 3-7), LDR 5V → A0, 10 kΩ A0 → GND (cols 10-14)
      add(ledBlock('D13', 3));
      parts.push(part('ldr', 10, 'c'));
      wires.push(wire(hole(10, 'a'), rail('T+', 5), 'red'));
      wires.push(wire(hole(11, 'a'), pin('A0'), 'blue'));
      parts.push(part('resistor', 11, 'd', { value: 10000 }));
      wires.push(wire(hole(14, 'e'), rail('T-', 5), 'black'));
      break;
    }
    default:
      throw new Error(`no ideal wiring for experiment ${id_}`);
  }
  return { parts, wires };
}

/** Ideal wiring for an experiment (fresh object each call). */
export function idealWiring(experimentId: number): Circuit {
  return build(experimentId);
}
