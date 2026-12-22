/**
 * Circuit diagrams (schematic view) for the 10 experiments, drawn as SVG with
 * standard symbols. Hand-laid-out per circuit family; pins are labelled with
 * the Arduino names used on the bench.
 */
import { el } from './workbench/draw';
import { EXPECTED } from '../experiments/wiring';
import { PART_DEFS } from '../circuit/parts';
import { getLang } from './i18n';

type G = SVGGElement;

const stroke = (g: G, d: string, cls = 'sch-wire'): void => {
  g.append(el('path', { d, class: cls }));
};
const text = (g: G, x: number, y: number, s: string, cls = 'sch-label', anchor = 'middle'): void => {
  g.append(el('text', { x, y, class: cls, 'text-anchor': anchor }, s));
};
const dot = (g: G, x: number, y: number): void => {
  g.append(el('circle', { cx: x, cy: y, r: 2.5, class: 'sch-dot' }));
};

/** horizontal resistor centred at (x,y), 40 wide */
function resistorH(g: G, x: number, y: number, label: string): void {
  let d = `M ${x - 20} ${y} l 5 0`;
  for (let i = 0; i < 6; i++) d += ` l 2.5 ${i % 2 ? 6 : -6}`;
  d += ` l 2.5 ${6}`;
  d = `M ${x - 20} ${y} l 4 0 l 2 -6 l 4 12 l 4 -12 l 4 12 l 4 -12 l 4 12 l 4 -12 l 2 6 l 4 0`;
  stroke(g, d, 'sch-sym');
  text(g, x, y - 11, label);
}

/** vertical resistor centred at (x,y), 40 tall */
function resistorV(g: G, x: number, y: number, label: string): void {
  const d = `M ${x} ${y - 20} l 0 4 l -6 2 l 12 4 l -12 4 l 12 4 l -12 4 l 12 4 l -12 4 l 6 2 l 0 4`;
  stroke(g, d, 'sch-sym');
  text(g, x + 10, y + 4, label, 'sch-label', 'start');
}

/** LED pointing right (anode left) centred at (x,y) */
function ledH(g: G, x: number, y: number, color: string): void {
  stroke(g, `M ${x - 20} ${y} L ${x - 8} ${y} M ${x + 8} ${y} L ${x + 20} ${y}`, 'sch-sym');
  g.append(el('path', { d: `M ${x - 8} ${y - 8} L ${x + 8} ${y} L ${x - 8} ${y + 8} Z`, class: 'sch-sym', fill: color, 'fill-opacity': 0.7 }));
  stroke(g, `M ${x + 8} ${y - 8} L ${x + 8} ${y + 8}`, 'sch-sym');
  stroke(g, `M ${x - 2} ${y - 11} l 6 -6 m -2 0 l 2 0 l 0 2 M ${x + 4} ${y - 11} l 6 -6 m -2 0 l 2 0 l 0 2`, 'sch-sym thin');
  text(g, x, y + 20, 'LED');
}

/** LED pointing down (anode top) centred at (x,y) */
function ledV(g: G, x: number, y: number, color: string): void {
  stroke(g, `M ${x} ${y - 20} L ${x} ${y - 8} M ${x} ${y + 8} L ${x} ${y + 20}`, 'sch-sym');
  g.append(el('path', { d: `M ${x - 8} ${y - 8} L ${x} ${y + 8} L ${x + 8} ${y - 8} Z`, class: 'sch-sym', fill: color, 'fill-opacity': 0.7 }));
  stroke(g, `M ${x - 8} ${y + 8} L ${x + 8} ${y + 8}`, 'sch-sym');
  stroke(g, `M ${x + 11} ${y - 4} l 6 -6 m -2 0 l 2 0 l 0 2 M ${x + 11} ${y + 3} l 6 -6 m -2 0 l 2 0 l 0 2`, 'sch-sym thin');
}

/** push button, horizontal, centred at (x,y) */
function switchH(g: G, x: number, y: number): void {
  stroke(g, `M ${x - 20} ${y} L ${x - 10} ${y} M ${x + 10} ${y} L ${x + 20} ${y}`, 'sch-sym');
  dot(g, x - 10, y);
  dot(g, x + 10, y);
  stroke(g, `M ${x - 12} ${y - 7} L ${x + 12} ${y - 7} M ${x} ${y - 7} L ${x} ${y - 14}`, 'sch-sym');
  text(g, x, y + 16, 'button');
}

function potV(g: G, x: number, y: number): void {
  resistorV(g, x, y, '10kΩ');
  // wiper arrow from the right
  stroke(g, `M ${x + 22} ${y} L ${x + 9} ${y} l 5 -3 m -5 3 l 5 3`, 'sch-sym');
}

function buzzer(g: G, x: number, y: number): void {
  g.append(el('circle', { cx: x, cy: y, r: 11, class: 'sch-sym' }));
  stroke(g, `M ${x - 11} ${y + 3} L ${x + 11} ${y + 3}`, 'sch-sym');
  text(g, x, y - 16, 'buzzer');
  text(g, x - 9, y - 1, '+', 'sch-label small');
}

function ldrV(g: G, x: number, y: number): void {
  resistorV(g, x, y, 'LDR');
  stroke(g, `M ${x - 22} ${y - 12} l 10 6 m -3 -4 l 3 4 l -4 1 M ${x - 22} ${y - 2} l 10 6 m -3 -4 l 3 4 l -4 1`, 'sch-sym thin');
}

/** Arduino box with pin stubs on its right side; returns y of each pin */
function board(g: G, x: number, y: number, pins: string[]): Record<string, { x: number; y: number }> {
  const h = Math.max(70, pins.length * 24 + 20);
  g.append(el('rect', { x, y, width: 90, height: h, rx: 6, class: 'sch-board' }));
  text(g, x + 45, y + 16, 'Arduino', 'sch-board-label');
  text(g, x + 45, y + 28, 'Mega 2560', 'sch-board-label');
  const out: Record<string, { x: number; y: number }> = {};
  pins.forEach((p, i) => {
    const py = y + 44 + i * 24;
    stroke(g, `M ${x + 90} ${py} L ${x + 110} ${py}`);
    text(g, x + 86, py + 4, p, 'sch-pin', 'end');
    out[p] = { x: x + 110, y: py };
  });
  return out;
}

const COLORS = { red: '#ff4d4d', yellow: '#ffd23b', green: '#35e05a' };

function ledChain(g: G, from: { x: number; y: number }, color: string, gndX: number): void {
  // pin → resistor → LED → down to GND rail
  stroke(g, `M ${from.x} ${from.y} L ${from.x + 20} ${from.y}`);
  resistorH(g, from.x + 40, from.y, '220Ω');
  stroke(g, `M ${from.x + 60} ${from.y} L ${from.x + 80} ${from.y}`);
  ledH(g, from.x + 100, from.y, color);
  stroke(g, `M ${from.x + 120} ${from.y} L ${gndX} ${from.y}`);
}

/** the 5V header pin feeds the 5V symbol drawn next to the parts */
function vccStub(g: G, p: { x: number; y: number }): void {
  stroke(g, `M ${p.x} ${p.y} L ${p.x + 10} ${p.y}`);
  text(g, p.x + 14, p.y + 4, '→ 5V', 'sch-label small', 'start');
}

function gndSymbol(g: G, x: number, y: number): void {
  stroke(g, `M ${x} ${y} l 0 8 m -10 0 l 20 0 m -16 5 l 12 0 m -8 5 l 4 0`, 'sch-sym');
  text(g, x, y + 30, 'GND');
}

function vccSymbol(g: G, x: number, y: number): void {
  stroke(g, `M ${x} ${y} l 0 -10 m -6 0 l 12 0`, 'sch-sym');
  text(g, x, y - 14, '5V');
}

function buttonBlock(g: G, pin: { x: number; y: number }, gndX: number): void {
  // 5V ── button ──┬── pin
  //                └── 10k ── GND
  const sx = pin.x + 60;
  vccSymbol(g, sx + 50, pin.y - 30);
  stroke(g, `M ${sx + 50} ${pin.y - 30} L ${sx + 50} ${pin.y - 20}`);
  // vertical switch at sx+50 from y-20 to y
  const sw = el('g', { transform: `translate(${sx + 50} ${pin.y - 10}) rotate(90)` });
  switchH(sw, 0, 0);
  sw.querySelector('text')?.remove();
  g.append(sw);
  text(g, sx + 62, pin.y - 10, 'button', 'sch-label', 'start');
  stroke(g, `M ${sx + 50} ${pin.y} L ${sx + 50} ${pin.y + 10} L ${pin.x} ${pin.y + 10} L ${pin.x} ${pin.y}`);
  dot(g, sx + 50, pin.y + 10);
  stroke(g, `M ${sx + 50} ${pin.y + 10} L ${sx + 50} ${pin.y + 20}`);
  resistorV(g, sx + 50, pin.y + 40, '10kΩ');
  stroke(g, `M ${sx + 50} ${pin.y + 60} L ${sx + 50} ${pin.y + 70} L ${gndX} ${pin.y + 70}`);
}

export function renderSchematic(experimentId: number): SVGSVGElement {
  const svg = el('svg', { viewBox: '0 0 460 230', class: 'schematic' });
  const g = el('g');
  svg.append(g);
  const gndX = 420;
  switch (experimentId) {
    case 1:
    case 3: {
      const p = board(g, 20, 40, ['D13', 'GND']);
      ledChain(g, p['D13']!, COLORS.red, gndX);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y} L ${gndX} ${p['D13']!.y}`);
      dot(g, gndX, p['GND']!.y);
      gndSymbol(g, gndX, p['GND']!.y);
      break;
    }
    case 2:
    case 4:
    case 8: {
      const p = board(g, 20, 20, ['D13', 'D8', '5V', 'GND']);
      ledChain(g, p['D13']!, COLORS.red, gndX);
      buttonBlock(g, p['D8']!, gndX);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y}`);
      stroke(g, `M ${gndX} ${p['D13']!.y} L ${gndX} ${p['D8']!.y + 70}`);
      dot(g, gndX, p['GND']!.y);
      gndSymbol(g, gndX, p['D8']!.y + 70);
      vccStub(g, p['5V']!);
      break;
    }
    case 5:
    case 6: {
      const p = board(g, 20, 20, ['D13', 'A0', '5V', 'GND']);
      ledChain(g, p['D13']!, COLORS.red, gndX);
      const px = p['A0']!.x + 80;
      vccSymbol(g, px, p['A0']!.y - 10);
      stroke(g, `M ${px} ${p['A0']!.y - 10} L ${px} ${p['A0']!.y + 10}`);
      potV(g, px, p['A0']!.y + 30);
      stroke(g, `M ${px + 22} ${p['A0']!.y + 30} L ${px + 30} ${p['A0']!.y + 30} L ${px + 30} ${p['A0']!.y} L ${p['A0']!.x} ${p['A0']!.y}`);
      text(g, px + 34, p['A0']!.y + 34, 'wiper', 'sch-label small', 'start');
      stroke(g, `M ${px} ${p['A0']!.y + 50} L ${px} ${p['A0']!.y + 70} L ${gndX} ${p['A0']!.y + 70}`);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y}`);
      stroke(g, `M ${gndX} ${p['D13']!.y} L ${gndX} ${p['A0']!.y + 70}`);
      dot(g, gndX, p['GND']!.y);
      gndSymbol(g, gndX, p['A0']!.y + 70);
      text(g, px - 26, p['A0']!.y + 34, 'pot', 'sch-label', 'end');
      vccStub(g, p['5V']!);
      break;
    }
    case 7: {
      const p = board(g, 20, 20, ['D9', 'D8', '5V', 'GND']);
      const d9 = p['D9']!;
      stroke(g, `M ${d9.x} ${d9.y} L ${d9.x + 60} ${d9.y}`);
      buzzer(g, d9.x + 71, d9.y);
      stroke(g, `M ${d9.x + 82} ${d9.y} L ${gndX} ${d9.y}`);
      buttonBlock(g, p['D8']!, gndX);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y}`);
      stroke(g, `M ${gndX} ${d9.y} L ${gndX} ${p['D8']!.y + 70}`);
      dot(g, gndX, p['GND']!.y);
      gndSymbol(g, gndX, p['D8']!.y + 70);
      vccStub(g, p['5V']!);
      break;
    }
    case 9: {
      const p = board(g, 20, 20, ['D12', 'D11', 'D10', 'GND']);
      ledChain(g, p['D12']!, COLORS.red, gndX);
      ledChain(g, p['D11']!, COLORS.yellow, gndX);
      ledChain(g, p['D10']!, COLORS.green, gndX);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y} L ${gndX} ${p['D12']!.y}`);
      dot(g, gndX, p['D11']!.y);
      dot(g, gndX, p['D10']!.y);
      gndSymbol(g, gndX, p['GND']!.y);
      break;
    }
    case 10: {
      const p = board(g, 20, 20, ['D13', 'A0', '5V', 'GND']);
      ledChain(g, p['D13']!, COLORS.red, gndX);
      const px = p['A0']!.x + 80;
      vccSymbol(g, px, p['A0']!.y - 10);
      stroke(g, `M ${px} ${p['A0']!.y - 10} L ${px} ${p['A0']!.y}`);
      ldrV(g, px, p['A0']!.y + 20);
      stroke(g, `M ${px} ${p['A0']!.y + 40} L ${px} ${p['A0']!.y + 50}`);
      dot(g, px, p['A0']!.y + 45);
      stroke(g, `M ${px} ${p['A0']!.y + 45} L ${p['A0']!.x} ${p['A0']!.y + 45} L ${p['A0']!.x} ${p['A0']!.y}`);
      resistorV(g, px, p['A0']!.y + 70, '10kΩ');
      stroke(g, `M ${px} ${p['A0']!.y + 90} L ${px} ${p['A0']!.y + 100} L ${gndX} ${p['A0']!.y + 100}`);
      stroke(g, `M ${p['GND']!.x} ${p['GND']!.y} L ${gndX} ${p['GND']!.y}`);
      stroke(g, `M ${gndX} ${p['D13']!.y} L ${gndX} ${p['A0']!.y + 100}`);
      dot(g, gndX, p['GND']!.y);
      gndSymbol(g, gndX, p['A0']!.y + 100);
      svg.setAttribute('viewBox', '0 0 460 260');
      vccStub(g, p['5V']!);
      break;
    }
    default:
      genericDiagram(svg, g, experimentId);
  }
  return svg;
}

/**
 * Block diagram built from the experiment's expected wiring: the board pins
 * on the left, every part as a box with its legs on the right, a line for
 * each connection (leg-on-pin and series constraints).
 */
function genericDiagram(svg: SVGSVGElement, g: G, experimentId: number): void {
  const spec = EXPECTED[experimentId];
  if (!spec) {
    text(g, 230, 115, `No diagram for experiment ${experimentId}`);
    return;
  }
  const lang = getLang();
  const pinsUsed = new Set<string>();
  const links: { from: string; to: string; label?: string }[] = [];
  for (const c of spec.constraints) {
    if (c.type === 'leg-on-pin') {
      links.push({ from: c.pin, to: c.leg });
      if (c.pin.startsWith('pin:')) pinsUsed.add(c.pin.slice(4));
    } else if (c.type === 'series') {
      const chain = [c.from, ...c.parts.map((p) => `${p.key}.*`), c.to];
      for (let i = 0; i + 1 < chain.length; i++) links.push({ from: chain[i]!, to: chain[i + 1]! });
      for (const t of [c.from, c.to]) if (t.startsWith('pin:')) pinsUsed.add(t.slice(4));
    } else if (c.type === 'switch') {
      links.push({ from: c.a, to: `${c.key}.*` });
      for (const b of c.b) links.push({ from: b, to: `${c.key}.*` });
      for (const t of [c.a, ...c.b]) if (t.startsWith('pin:')) pinsUsed.add(t.slice(4));
    } else if (c.type === 'pot') {
      links.push({ from: c.ends[0], to: `${c.key}.end1` }, { from: c.ends[1], to: `${c.key}.end2` }, { from: c.wiper, to: `${c.key}.wiper` });
      for (const t of [...c.ends, c.wiper]) if (t.startsWith('pin:')) pinsUsed.add(t.slice(4));
    } else if (c.type === 'polar') {
      links.push({ from: c.plus, to: `${c.key}.${c.plusLeg}` }, { from: c.minus, to: `${c.key}.${c.minusLeg}` });
      for (const t of [c.plus, c.minus]) if (t.startsWith('pin:')) pinsUsed.add(t.slice(4));
    }
  }
  const pins = [...pinsUsed].sort((a, b) => (a === '5V' ? -1 : b === '5V' ? 1 : a === 'GND' ? 1 : b === 'GND' ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  const rowH = 16;
  const pinPos = new Map<string, { x: number; y: number }>();
  const boardH = Math.max(60, pins.length * rowH + 20);
  g.append(el('rect', { x: 10, y: 20, width: 70, height: boardH, rx: 6, class: 'sch-board' }));
  text(g, 45, 36, 'Arduino', 'sch-pin');
  pins.forEach((p, i) => {
    const y = 50 + i * rowH;
    pinPos.set(`pin:${p}`, { x: 80, y });
    text(g, 76, y + 3, p.replace(/^D/, ''), 'sch-pin', 'end');
    stroke(g, `M 80 ${y} l 14 0`);
  });
  // parts as boxes, stacked on the right
  const legPos = new Map<string, { x: number; y: number }>();
  let y = 20;
  const boxX = 230;
  for (const part of spec.parts) {
    const def = PART_DEFS[part.kind];
    const legs = def?.module ? def.legs.map((l) => l.name) : part.kind === 'led' ? ['anode', 'cathode'] : part.kind === 'resistor' ? ['1', '2'] : (def?.legs.map((l) => l.name) ?? []);
    const usedLegs = legs.filter((l) => links.some((k) => k.to === `${part.key}.${l}` || k.from === `${part.key}.${l}`));
    const shown = usedLegs.length ? usedLegs : legs.slice(0, 1);
    const h = Math.max(24, shown.length * 13 + 14);
    g.append(el('rect', { x: boxX, y, width: 180, height: h, rx: 4, class: 'sch-box' }));
    text(g, boxX + 90, y + 11, part.label[lang], 'sch-label');
    shown.forEach((l, i) => {
      const ly = y + 20 + i * 13;
      legPos.set(`${part.key}.${l}`, { x: boxX, y: ly });
      stroke(g, `M ${boxX} ${ly} l -10 0`);
      text(g, boxX + 4, ly + 3, l, 'sch-pin', 'start');
    });
    legPos.set(`${part.key}.*`, { x: boxX, y: y + h / 2 });
    y += h + 8;
  }
  const at = (t: string): { x: number; y: number } | undefined => pinPos.get(t) ?? legPos.get(t) ?? legPos.get(`${t.split('.')[0]}.*`);
  for (const k of links) {
    const a = at(k.from);
    const b = at(k.to);
    if (!a || !b) continue;
    const ax = a.x === 80 ? 94 : a.x - 10;
    const bx = b.x === 80 ? 94 : b.x - 10;
    const midX = 160;
    stroke(g, `M ${ax} ${a.y} L ${midX} ${a.y} L ${midX} ${b.y} L ${bx} ${b.y}`);
  }
  svg.setAttribute('viewBox', `0 0 460 ${Math.max(230, y + 10, boardH + 40)}`);
}

// the unused horizontal helper variants are kept for other families
void ledV;
