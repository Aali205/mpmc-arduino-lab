/**
 * Drawings of the module parts (sensors, displays, drivers …). Every module
 * is a body with labelled pins over its legs plus a "face" that shows its
 * live state (LCD text, OLED bitmap, servo horn, pressed keys …). The face
 * is re-rendered from the worker's report; the body is static.
 */
import { partDef, type Part } from '../../../circuit/parts';
import { KEYPAD_KEYS } from '../../../sim/modules/keypad';
import { el, LED_CSS, type PartVisual } from '../draw';

type Pt = { x: number; y: number };
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** body height per kind (bench units); default 46 */
const HEIGHTS: Record<string, number> = {
  lcd1602: 70,
  lcd2004: 90,
  'lcd1602-i2c': 70,
  'lcd2004-i2c': 90,
  ssd1306: 84,
  sh1107: 110,
  nokia5110: 80,
  ili9341: 130,
  keypad: 118,
  '7seg': 58,
  'neopixel-matrix': 112,
  'neopixel-ring': 100,
  neopixel: 36,
  max7219: 100,
  servo: 60,
  stepper: 64,
  a4988: 64,
  mpu6050: 40,
  hx711: 40,
  'led-bar': 40,
  'dip-switch-8': 34,
  'rgb-led': 44,
  joystick: 70,
  'ky-040': 60,
  'ir-receiver': 92,
  mfrc522: 70,
  'hc-05': 54,
  'esp-01': 54,
  microsd: 46,
  'clock-gen': 36,
};
/** minimum body width per kind */
const MIN_WIDTHS: Record<string, number> = {
  ssd1306: 150,
  sh1107: 150,
  nokia5110: 120,
  ili9341: 200,
  keypad: 110,
  'neopixel-ring': 100,
  'neopixel-matrix': 112,
  max7219: 100,
  servo: 70,
  stepper: 70,
  a4988: 70,
  'ir-receiver': 96,
  'hc-05': 80,
  'esp-01': 80,
  'lcd1602-i2c': 150,
  'lcd2004-i2c': 180,
  joystick: 70,
  'ky-040': 60,
  neopixel: 120,
};

export function moduleTitle(p: Part): string {
  const d = partDef(p.kind);
  return `${d.label.en} / ${d.label.ar}${d.hint ? ` — ${d.hint.en}` : ''}`;
}

/** draw the body + pins + face; returns the bounding box for the selection outline */
export function drawModule(g: SVGGElement, p: Part, pts: Pt[], vis: PartVisual): Box {
  const def = partDef(p.kind);
  const xs = pts.map((q) => q.x);
  const ys = pts.map((q) => q.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const vertical = maxY - minY > maxX - minX && pts.length > 1;
  const twoRows = new Set(ys).size > 1 && !vertical;
  // bodies sit on the side away from the breadboard centre gap: rows a–e → above, f–j → below
  const above = 'abcde'.includes(p.row);
  const h = HEIGHTS[p.kind] ?? 46;
  const w = Math.max((MIN_WIDTHS[p.kind] ?? 0) + 0, maxX - minX + 20);
  let box: Box;
  if (twoRows) {
    // DIP-style part straddling the gap: body covers the legs
    box = { x: minX - 6, y: minY - 6, w: maxX - minX + 12, h: maxY - minY + 12 };
    for (const q of pts) g.append(el('circle', { cx: q.x, cy: q.y, r: 2.2, class: 'leg-dot' }));
  } else if (vertical) {
    box = { x: above ? minX - w : minX + 10, y: minY - 6, w: w - 10, h: maxY - minY + 12 };
    for (const q of pts) g.append(el('line', { x1: q.x, y1: q.y, x2: above ? box.x + box.w : box.x, y2: q.y, class: 'leg' }));
  } else {
    const cx = (minX + maxX) / 2;
    box = { x: cx - w / 2, y: above ? minY - 10 - h : maxY + 10, w, h };
    for (const q of pts) g.append(el('line', { x1: q.x, y1: q.y, x2: q.x, y2: above ? box.y + box.h : box.y, class: 'leg' }));
  }
  g.append(el('rect', { x: box.x, y: box.y, width: box.w, height: box.h, rx: 4, class: `mod-body mod-${def.category}` }));
  // pin labels
  const labelY = twoRows ? null : above ? box.y + box.h - 3 : box.y + 9;
  def.legs.forEach((l, i) => {
    const q = pts[i];
    if (!q) return;
    const text = l.label ?? l.name;
    if (twoRows) {
      const top = q.y === minY;
      g.append(el('text', { x: q.x, y: top ? q.y + 9 : q.y - 5, class: 'mod-pin dip', transform: `rotate(-90 ${q.x} ${top ? q.y + 9 : q.y - 5})` }, text));
    } else if (vertical) {
      g.append(el('text', { x: above ? box.x + box.w - 3 : box.x + 3, y: q.y + 2.5, class: `mod-pin ${above ? 'end' : 'start'}` }, text));
    } else {
      g.append(el('text', { x: q.x + 2.5, y: labelY!, class: 'mod-pin', transform: `rotate(-90 ${q.x + 2.5} ${labelY})` }, text));
    }
  });
  // name
  const name = def.label.en.split(' (')[0]!;
  if (!['7seg', 'led-bar', 'rgb-led', 'dip-switch-8'].includes(p.kind)) {
    g.append(el('text', { x: box.x + 4, y: box.y + (twoRows ? box.h / 2 + 3 : 10), class: 'mod-name' }, name.length > 22 ? name.slice(0, 21) + '…' : name));
  }
  const face = el('g', { class: 'mod-face' });
  g.append(face);
  renderFace(face, p, box, pts, vis, twoRows);
  return { x: Math.min(box.x, minX) - 2, y: Math.min(box.y, minY) - 2, w: Math.max(box.x + box.w, maxX) - Math.min(box.x, minX) + 4, h: Math.max(box.y + box.h, maxY) - Math.min(box.y, minY) + 4 };
}

/** re-render the face from a new report */
export function updateModule(g: SVGGElement, p: Part, vis: Partial<PartVisual>): void {
  const face = g.querySelector<SVGGElement>('.mod-face');
  const body = g.querySelector<SVGRectElement>('.mod-body');
  if (!face || !body) return;
  const box = { x: Number(body.getAttribute('x')), y: Number(body.getAttribute('y')), w: Number(body.getAttribute('width')), h: Number(body.getAttribute('height')) };
  const pts = [...g.querySelectorAll<SVGLineElement>('line.leg')].map((l) => ({ x: Number(l.getAttribute('x1')), y: Number(l.getAttribute('y1')) }));
  const dots = [...g.querySelectorAll<SVGCircleElement>('circle.leg-dot')].map((c) => ({ x: Number(c.getAttribute('cx')), y: Number(c.getAttribute('cy')) }));
  face.replaceChildren();
  renderFace(face, p, box, pts.length ? pts : dots, { keys: new Set(), controls: {}, elements: {}, ...vis } as PartVisual, dots.length > 0);
}

const GREEN = '#35e05a';
const text = (g: SVGGElement, x: number, y: number, s: string, cls = 'mod-text'): SVGTextElement => {
  const t = el('text', { x, y, class: cls }, s);
  g.append(t);
  return t;
};
const num = (v: unknown, d = 0): string => (typeof v === 'number' ? v.toFixed(d) : '—');

function renderFace(g: SVGGElement, p: Part, box: Box, pts: Pt[], vis: PartVisual, twoRows: boolean): void {
  const r = vis.report ?? {};
  const el2 = vis.elements;
  const powered = r['powered'] !== false;
  const inner = { x: box.x + 4, y: box.y + 14, w: box.w - 8, h: box.h - 18 };
  switch (p.kind) {
    // ------------------------------------------------------------ LED packages (brightness from the solver)
    case 'rgb-led': {
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2 + 4;
      const rr = (el2['r'] ?? 0) * 255;
      const gg = (el2['g'] ?? 0) * 255;
      const bb = (el2['b'] ?? 0) * 255;
      const on = Math.max(el2['r'] ?? 0, el2['g'] ?? 0, el2['b'] ?? 0);
      g.append(el('circle', { cx, cy, r: 16, fill: `rgb(${rr},${gg},${bb})`, style: `opacity:${(0.7 * on).toFixed(2)}`, class: 'led-glow' }));
      g.append(el('circle', { cx, cy, r: 9, fill: on > 0.02 ? `rgb(${rr},${gg},${bb})` : '#cfd6dd', stroke: '#777', 'fill-opacity': (0.4 + 0.6 * on).toFixed(2) }));
      break;
    }
    case 'led-bar': {
      const top = pts.filter((q) => q.y === Math.min(...pts.map((z) => z.y)));
      top.forEach((q, i) => {
        const b = el2[String(i)] ?? 0;
        const color = i < 2 ? LED_CSS.red : i < 5 ? LED_CSS.yellow : LED_CSS.green;
        g.append(el('rect', { x: q.x - 4, y: box.y + 8, width: 8, height: box.h - 16, fill: color, 'fill-opacity': (0.15 + 0.85 * b).toFixed(2), stroke: '#444', 'stroke-width': 0.5 }));
      });
      break;
    }
    case '7seg': {
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const on = (s: string): number => el2[s] ?? 0;
      const seg = (x1: number, y1: number, x2: number, y2: number, s: string): void => {
        g.append(el('line', { x1, y1, x2, y2, stroke: LED_CSS.red, 'stroke-width': 4, 'stroke-linecap': 'round', 'stroke-opacity': (0.12 + 0.88 * on(s)).toFixed(2) }));
      };
      const W = 16;
      const H = 16;
      seg(cx - W / 2, cy - H, cx + W / 2, cy - H, 'a');
      seg(cx + W / 2, cy - H, cx + W / 2, cy, 'b');
      seg(cx + W / 2, cy, cx + W / 2, cy + H, 'c');
      seg(cx - W / 2, cy + H, cx + W / 2, cy + H, 'd');
      seg(cx - W / 2, cy, cx - W / 2, cy + H, 'e');
      seg(cx - W / 2, cy - H, cx - W / 2, cy, 'f');
      seg(cx - W / 2, cy, cx + W / 2, cy, 'g');
      g.append(el('circle', { cx: cx + W / 2 + 7, cy: cy + H, r: 2.2, fill: LED_CSS.red, 'fill-opacity': (0.12 + 0.88 * on('dp')).toFixed(2) }));
      break;
    }
    // ------------------------------------------------------------ switches
    case 'slide-switch': {
      const pos = vis.controls['pos'] ?? 0;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2 + 3;
      g.append(el('rect', { x: cx - 14, y: cy - 6, width: 28, height: 12, rx: 2, fill: '#333', 'data-role': 'toggle:pos' }));
      g.append(el('rect', { x: cx - 13 + (pos >= 0.5 ? 14 : 0), y: cy - 5, width: 12, height: 10, rx: 2, fill: '#ddd', 'data-role': 'toggle:pos' }));
      break;
    }
    case 'tilt-switch': {
      const tilted = (vis.controls['tilted'] ?? 0) >= 0.5;
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2 + 3;
      g.append(el('rect', { x: cx - 8, y: cy - 10, width: 16, height: 20, rx: 3, fill: '#555', transform: `rotate(${tilted ? 40 : 0} ${cx} ${cy})`, 'data-role': 'toggle:tilted' }));
      g.append(el('circle', { cx, cy: cy + (tilted ? -4 : 5), r: 3, fill: '#bbb', 'data-role': 'toggle:tilted' }));
      break;
    }
    case 'dip-switch-8': {
      const bits = vis.controls['bits'] ?? 0;
      const top = pts.filter((q) => q.y === Math.min(...pts.map((z) => z.y)));
      top.forEach((q, i) => {
        const on = (bits >> i) & 1;
        g.append(el('rect', { x: q.x - 4, y: box.y + 7, width: 8, height: box.h - 14, fill: '#c33', 'data-role': `bit:bits:${i}` }));
        g.append(el('rect', { x: q.x - 3, y: on ? box.y + 8 : box.y + box.h / 2, width: 6, height: box.h / 2 - 8, fill: '#eee', 'data-role': `bit:bits:${i}` }));
      });
      break;
    }
    case 'slide-pot': {
      const pos = vis.controls['pos'] ?? 0.5;
      g.append(el('rect', { x: inner.x, y: inner.y + inner.h / 2 - 2, width: inner.w, height: 4, fill: '#333' }));
      g.append(el('rect', { x: inner.x + pos * (inner.w - 10), y: inner.y + inner.h / 2 - 8, width: 10, height: 16, rx: 2, fill: '#ddd', 'data-role': 'slide:pos' }));
      break;
    }
    case 'ntc':
      text(g, box.x + box.w / 2, box.y + box.h - 6, `${num(vis.controls['temp'] ?? 25, 1)} °C`, 'mod-text centred');
      break;
    // ------------------------------------------------------------ sensors
    case 'dht22':
      g.append(el('rect', { x: inner.x, y: inner.y, width: inner.w, height: inner.h, fill: '#f5f5f5', stroke: '#bbb' }));
      for (let i = 0; i < 4; i++) g.append(el('line', { x1: inner.x + 6, y1: inner.y + 5 + i * 6, x2: inner.x + inner.w - 6, y2: inner.y + 5 + i * 6, stroke: '#ccc' }));
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(r['temp'], 1)}°C ${num(r['hum'], 0)}%`, 'mod-text centred');
      break;
    case 'hc-sr04':
      g.append(el('circle', { cx: inner.x + 12, cy: inner.y + inner.h / 2, r: 9, fill: '#bbb', stroke: '#555' }));
      g.append(el('circle', { cx: inner.x + inner.w - 12, cy: inner.y + inner.h / 2, r: 9, fill: '#bbb', stroke: '#555' }));
      text(g, box.x + box.w / 2, box.y + box.h / 2 + 4, `${num(r['dist'], 0)} cm`, 'mod-text centred');
      if (r['measuring']) g.append(el('path', { d: `M ${inner.x + inner.w - 12} ${inner.y + inner.h / 2} m -14 -8 a 16 16 0 0 1 0 16`, stroke: '#35e05a', fill: 'none' }));
      break;
    case 'ds18b20':
      g.append(el('path', { d: `M ${box.x + box.w / 2 - 6} ${inner.y + inner.h} v -12 a 6 6 0 0 1 12 0 v 12 z`, fill: '#111' }));
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(r['temp'], 1)}°C`, 'mod-text centred');
      break;
    case 'pir':
      g.append(el('circle', { cx: box.x + box.w / 2, cy: inner.y + inner.h / 2 + 2, r: 12, fill: r['motion'] ? '#ffe9a8' : '#f7f3e3', stroke: '#999' }));
      text(g, box.x + box.w / 2, inner.y + inner.h / 2 + 6, r['motion'] ? '!' : '', 'mod-text centred');
      break;
    case 'gas-sensor':
    case 'flame-sensor':
    case 'sound-sensor': {
      const lvl = typeof r['level'] === 'number' ? r['level'] : 0;
      g.append(el('rect', { x: inner.x, y: inner.y + inner.h - 8, width: inner.w, height: 6, fill: '#333' }));
      g.append(el('rect', { x: inner.x, y: inner.y + inner.h - 8, width: (inner.w * lvl) / 100, height: 6, fill: r['active'] ? '#e03b3b' : '#35e05a' }));
      text(g, box.x + box.w / 2, inner.y + inner.h / 2, `${num(lvl, 0)}%${r['active'] ? ' DO' : ''}`, 'mod-text centred');
      break;
    }
    case 'mpu6050':
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(vis.controls['ax'] ?? 0, 1)} ${num(vis.controls['ay'] ?? 0, 1)} ${num(vis.controls['az'] ?? 1, 1)} g`, 'mod-text centred');
      break;
    case 'bmp180':
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(vis.controls['pressure'] ?? 1013, 0)} hPa`, 'mod-text centred');
      break;
    case 'hx711':
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(vis.controls['weight'] ?? 0, 0)} g`, 'mod-text centred');
      break;
    case 'ds1307':
      text(g, box.x + box.w / 2, box.y + box.h - 5, typeof r['time'] === 'string' ? r['time'] : '--:--:--', 'mod-text centred mono');
      break;
    // ------------------------------------------------------------ inputs
    case 'ky-040': {
      const cx = box.x + box.w / 2;
      const cy = inner.y + inner.h / 2 + 2;
      const pos = vis.controls['pos'] ?? 0;
      g.append(el('circle', { cx, cy, r: 14, fill: '#444', stroke: '#222', 'data-role': 'press:sw' }));
      g.append(el('line', { x1: cx, y1: cy, x2: cx, y2: cy - 11, stroke: '#eee', 'stroke-width': 2, transform: `rotate(${(pos * 18) % 360} ${cx} ${cy})` }));
      g.append(el('text', { x: cx - 24, y: cy + 4, class: 'mod-text centred big', 'data-role': 'step:pos:-1' }, '◀'));
      g.append(el('text', { x: cx + 24, y: cy + 4, class: 'mod-text centred big', 'data-role': 'step:pos:1' }, '▶'));
      if (vis.keys.has('sw')) g.append(el('circle', { cx, cy, r: 5, fill: '#35e05a' }));
      break;
    }
    case 'joystick': {
      const cx = box.x + box.w / 2;
      const cy = inner.y + inner.h / 2 + 2;
      const x = vis.controls['x'] ?? 0;
      const y = vis.controls['y'] ?? 0;
      g.append(el('circle', { cx, cy, r: 20, fill: '#333', stroke: '#111', 'data-role': 'joy' }));
      g.append(el('circle', { cx: cx + x * 12, cy: cy - y * 12, r: 9, fill: vis.keys.has('sw') ? '#35e05a' : '#888', stroke: '#222', 'data-role': 'joy' }));
      break;
    }
    case 'keypad': {
      const pressed = new Set((r['pressed'] as string[] | undefined) ?? []);
      const kw = (inner.w - 6) / 4;
      const kh = (inner.h - 6) / 4;
      KEYPAD_KEYS.forEach((row, ri) =>
        row.forEach((k, ci) => {
          const x = inner.x + 3 + ci * kw;
          const y = inner.y + 3 + ri * kh;
          const down = pressed.has(k) || vis.keys.has(`${ri}${ci}`);
          g.append(el('rect', { x: x + 1, y: y + 1, width: kw - 2, height: kh - 2, rx: 2, fill: down ? '#35e05a' : '#2b2b2b', stroke: '#777', 'data-role': `press:${ri}${ci}` }));
          g.append(el('text', { x: x + kw / 2, y: y + kh / 2 + 3.5, class: 'mod-key', 'data-role': `press:${ri}${ci}` }, k));
        }),
      );
      break;
    }
    case 'ir-receiver': {
      // a little remote under the receiver: NEC codes of a common 21-key remote
      const keys: [string, number][] = [
        ['⏻', 0xa2],
        ['M', 0x62],
        ['⏹', 0xe2],
        ['◀', 0x22],
        ['▶', 0x02],
        ['⏯', 0xc2],
        ['−', 0xe0],
        ['+', 0xa8],
        ['EQ', 0x90],
        ['0', 0x68],
        ['⟲', 0x98],
        ['☰', 0xb0],
        ['1', 0x30],
        ['2', 0x18],
        ['3', 0x7a],
        ['4', 0x10],
        ['5', 0x38],
        ['6', 0x5a],
        ['7', 0x42],
        ['8', 0x4a],
        ['9', 0x52],
      ];
      g.append(el('rect', { x: box.x + box.w / 2 - 7, y: box.y + 12, width: 14, height: 10, rx: 2, fill: '#111' }));
      g.append(el('circle', { cx: box.x + box.w / 2, cy: box.y + 17, r: 3, fill: r['burst'] ? '#e03b3b' : '#333' }));
      const kw = (box.w - 10) / 3;
      keys.forEach(([k, code], i) => {
        const x = box.x + 5 + (i % 3) * kw;
        const y = box.y + 26 + Math.floor(i / 3) * 9;
        g.append(el('rect', { x: x + 1, y, width: kw - 2, height: 8, rx: 2, fill: '#3a3a3a', stroke: '#666', 'stroke-width': 0.5, 'data-role': `event:key:${code}` }));
        g.append(el('text', { x: x + kw / 2, y: y + 6, class: 'mod-key tiny', 'data-role': `event:key:${code}` }, k));
      });
      break;
    }
    case 'mfrc522': {
      const card = (vis.controls['card'] ?? 0) >= 0.5;
      g.append(el('rect', { x: inner.x + 8, y: inner.y + 4, width: inner.w - 16, height: inner.h - 8, rx: 3, fill: 'none', stroke: '#8f8', 'stroke-dasharray': '3 2' }));
      g.append(el('rect', { x: inner.x + inner.w / 2 - 16, y: inner.y + inner.h / 2 - 9 + (card ? 0 : 14), width: 32, height: 18, rx: 2, fill: card ? '#1e88e5' : '#555', 'data-role': 'toggle:card' }));
      text(g, box.x + box.w / 2, inner.y + inner.h / 2 + 3 + (card ? 0 : 14), 'RFID', 'mod-key');
      break;
    }
    // ------------------------------------------------------------ outputs / motors
    case 'servo': {
      const cx = box.x + box.w / 2;
      const cy = inner.y + inner.h / 2 + 2;
      const angle = typeof r['angle'] === 'number' ? r['angle'] : 90;
      g.append(el('rect', { x: inner.x + 4, y: cy - 10, width: inner.w - 8, height: 20, rx: 2, fill: '#1a4e8a' }));
      g.append(el('circle', { cx, cy, r: 9, fill: '#eee', stroke: '#777' }));
      g.append(el('line', { x1: cx, y1: cy, x2: cx + 22, y2: cy, stroke: '#eee', 'stroke-width': 3, 'stroke-linecap': 'round', transform: `rotate(${180 - angle} ${cx} ${cy})`, class: 'servo-horn' }));
      text(g, box.x + box.w - 4, box.y + box.h - 4, `${num(angle, 0)}°`, 'mod-text end');
      break;
    }
    case 'stepper':
    case 'a4988': {
      const cx = box.x + box.w / 2;
      const cy = inner.y + inner.h / 2 + 2;
      const angle = typeof r['angle'] === 'number' ? r['angle'] : 0;
      g.append(el('circle', { cx, cy, r: 16, fill: '#444', stroke: '#222' }));
      g.append(el('circle', { cx, cy, r: 4, fill: '#999' }));
      g.append(el('line', { x1: cx, y1: cy, x2: cx, y2: cy - 14, stroke: '#ffd23b', 'stroke-width': 2, transform: `rotate(${angle} ${cx} ${cy})` }));
      text(g, box.x + box.w - 4, box.y + box.h - 4, `${num(angle, 0)}°`, 'mod-text end');
      break;
    }
    case 'relay-module': {
      const on = !!r['on'];
      g.append(el('rect', { x: inner.x + 6, y: inner.y + 2, width: inner.w - 12, height: inner.h - 4, rx: 2, fill: '#1e6fd0', stroke: '#0e3550' }));
      g.append(el('circle', { cx: inner.x + 12, cy: box.y + box.h - 8, r: 3, fill: on ? '#e03b3b' : '#4a1a1a' }));
      text(g, box.x + box.w / 2 + 4, inner.y + inner.h / 2 + 4, on ? 'ON' : 'OFF', 'mod-text centred');
      break;
    }
    case 'neopixel':
    case 'neopixel-ring':
    case 'neopixel-matrix': {
      const count = typeof r['count'] === 'number' ? r['count'] : p.kind === 'neopixel-ring' ? 16 : p.kind === 'neopixel-matrix' ? 64 : Number(p.params['count'] ?? 8);
      const px = (r['pixels'] as number[] | undefined) ?? new Array<number>(count).fill(0);
      const color = (v: number): string => `rgb(${(v >> 16) & 255},${(v >> 8) & 255},${v & 255})`;
      if (p.kind === 'neopixel-ring') {
        const cx = box.x + box.w / 2;
        const cy = inner.y + inner.h / 2 + 2;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 - Math.PI / 2;
          g.append(el('rect', { x: cx + Math.cos(a) * 34 - 4, y: cy + Math.sin(a) * 34 - 4, width: 8, height: 8, rx: 1, fill: px[i] ? color(px[i]!) : '#2a2a2a', stroke: '#555', 'stroke-width': 0.5 }));
        }
      } else if (p.kind === 'neopixel-matrix') {
        const s = Math.min(inner.w, inner.h) / 8;
        for (let i = 0; i < 64; i++) {
          g.append(el('rect', { x: inner.x + (i % 8) * s + 1, y: inner.y + Math.floor(i / 8) * s + 1, width: s - 2, height: s - 2, rx: 1, fill: px[i] ? color(px[i]!) : '#2a2a2a' }));
        }
      } else {
        const s = Math.min(14, (inner.w - 4) / count);
        for (let i = 0; i < count; i++) {
          g.append(el('rect', { x: inner.x + 2 + i * s, y: inner.y + inner.h / 2 - s / 2 + 2, width: s - 2, height: s - 2, rx: 1, fill: px[i] ? color(px[i]!) : '#2a2a2a', stroke: '#555', 'stroke-width': 0.5 }));
        }
      }
      break;
    }
    case 'tm1637': {
      const segs = (r['segs'] as number[] | undefined) ?? [0, 0, 0, 0];
      const on = r['on'] !== false;
      const dw = (inner.w - 8) / 4;
      for (let d = 0; d < 4; d++) {
        const s = on ? (segs[d] ?? 0) : 0;
        const cx = inner.x + 4 + d * dw + dw / 2;
        const cy = inner.y + inner.h / 2 + 2;
        const W = Math.min(10, dw - 6);
        const H = 9;
        const seg = (x1: number, y1: number, x2: number, y2: number, bit: number): void => {
          g.append(el('line', { x1, y1, x2, y2, stroke: '#ff3b3b', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-opacity': (s >> bit) & 1 ? 1 : 0.12 }));
        };
        seg(cx - W / 2, cy - H, cx + W / 2, cy - H, 0);
        seg(cx + W / 2, cy - H, cx + W / 2, cy, 1);
        seg(cx + W / 2, cy, cx + W / 2, cy + H, 2);
        seg(cx - W / 2, cy + H, cx + W / 2, cy + H, 3);
        seg(cx - W / 2, cy, cx - W / 2, cy + H, 4);
        seg(cx - W / 2, cy - H, cx - W / 2, cy, 5);
        seg(cx - W / 2, cy, cx + W / 2, cy, 6);
        if (d === 1) g.append(el('circle', { cx: cx + W / 2 + 4, cy: cy - 3, r: 1.3, fill: '#ff3b3b', 'fill-opacity': (s >> 7) & 1 ? 1 : 0.12 }));
      }
      break;
    }
    case 'max7219': {
      const fb = (r['rows'] as number[] | undefined) ?? [0, 0, 0, 0, 0, 0, 0, 0];
      const s = Math.min(inner.w, inner.h) / 8;
      for (let y = 0; y < 8; y++)
        for (let x = 0; x < 8; x++) {
          const on = ((fb[y] ?? 0) >> (7 - x)) & 1;
          g.append(el('circle', { cx: inner.x + x * s + s / 2, cy: inner.y + y * s + s / 2, r: s / 2 - 1, fill: on ? '#ff3b3b' : '#2a2a2a' }));
        }
      break;
    }
    case '74hc595':
    case '74hc165': {
      const q = typeof r['q'] === 'number' ? r['q'] : 0;
      for (let i = 0; i < 8; i++) g.append(el('circle', { cx: box.x + 10 + i * ((box.w - 20) / 7), cy: box.y + box.h / 2 - 6, r: 2.2, fill: (q >> i) & 1 ? GREEN : '#333' }));
      break;
    }
    // ------------------------------------------------------------ displays
    case 'lcd1602':
    case 'lcd2004':
    case 'lcd1602-i2c':
    case 'lcd2004-i2c': {
      const cols = p.kind.startsWith('lcd2004') ? 20 : 16;
      const rows = p.kind.startsWith('lcd2004') ? 4 : 2;
      const lines = (r['lines'] as string[] | undefined) ?? Array.from({ length: rows }, () => ' '.repeat(cols));
      const bl = r['backlight'] !== false && powered;
      const scr = { x: inner.x + 2, y: inner.y + 2, w: inner.w - 4, h: inner.h - 4 };
      g.append(el('rect', { x: scr.x, y: scr.y, width: scr.w, height: scr.h, rx: 2, fill: bl ? '#2f7fd6' : '#1b2e45', stroke: '#0e3550' }));
      const cw = scr.w / cols;
      const ch = scr.h / rows;
      const fs = Math.min(cw * 1.5, ch * 0.8);
      if (r['display'] !== false) {
        lines.forEach((line, li) => {
          const t = el('text', { x: scr.x + 1, y: scr.y + ch * li + ch * 0.72, class: 'lcd-text', style: `font-size:${fs.toFixed(1)}px;letter-spacing:${(cw - fs * 0.6).toFixed(1)}px` }, line.replace(/\u0000(\d)/g, '▮').replace(/ /g, '\u00a0'));
          t.setAttribute('textLength', String(scr.w - 2));
          t.setAttribute('lengthAdjust', 'spacing');
          g.append(t);
        });
        const cur = r['cursor'] as [number, number] | null | undefined;
        if (cur) g.append(el('rect', { x: scr.x + cur[1] * cw, y: scr.y + ch * (cur[0] + 1) - 2, width: cw, height: 1.5, fill: '#fff' }));
      }
      break;
    }
    case 'ssd1306':
    case 'sh1107':
    case 'nokia5110':
    case 'ili9341': {
      const scr = { x: inner.x + 2, y: inner.y + 2, w: inner.w - 4, h: inner.h - 4 };
      const img = typeof r['image'] === 'string' ? r['image'] : frameImage(p.kind, r);
      g.append(el('rect', { x: scr.x, y: scr.y, width: scr.w, height: scr.h, fill: p.kind === 'nokia5110' ? '#9fb88a' : '#000', stroke: '#333' }));
      if (img && r['on'] !== false) {
        const im = el('image', { x: scr.x, y: scr.y, width: scr.w, height: scr.h, preserveAspectRatio: 'none', href: img, style: 'image-rendering:pixelated' });
        g.append(im);
      }
      break;
    }
    case 'microsd':
      g.append(el('rect', { x: inner.x + inner.w / 2 - 10, y: inner.y + 2, width: 20, height: inner.h - 4, rx: 2, fill: '#222', stroke: '#777' }));
      text(g, box.x + box.w / 2, box.y + box.h - 5, typeof r['files'] === 'number' ? `${r['files']} files` : '', 'mod-text centred');
      break;
    case 'hc-05': {
      const con = !!r['connected'];
      g.append(el('rect', { x: inner.x + 4, y: inner.y + 2, width: inner.w - 8, height: inner.h - 4, rx: 3, fill: '#1e6fd0' }));
      g.append(el('circle', { cx: inner.x + 12, cy: inner.y + inner.h / 2, r: 3, fill: con ? '#e03b3b' : '#4a1a1a', class: con ? 'blink' : '' }));
      // the Bluetooth name the student gave it (what the phone app shows), then the link state
      text(g, box.x + box.w / 2 + 6, inner.y + inner.h / 2 - 2, String(p.params['name'] ?? 'HC-05').slice(0, 14), 'mod-text centred mono');
      text(g, box.x + box.w / 2 + 6, inner.y + inner.h / 2 + 8, con ? 'CONNECTED' : 'pairing…', 'mod-text centred');
      break;
    }
    case 'esp-01': {
      // the small black ESP-01 board with its metal-can chip and the antenna track
      const con = !!r['connected'];
      g.append(el('rect', { x: inner.x + 4, y: inner.y + 2, width: inner.w - 8, height: inner.h - 4, rx: 3, fill: '#1b1b1b', stroke: '#444' }));
      g.append(el('rect', { x: inner.x + 8, y: inner.y + 6, width: 14, height: inner.h - 12, rx: 1, fill: '#9aa3ad' }));
      g.append(el('path', { d: `M${inner.x + inner.w - 16} ${inner.y + 5} h8 v4 h-6 v4 h6 v4 h-6 v4 h6`, fill: 'none', stroke: '#c9a227', 'stroke-width': 1.2 }));
      g.append(el('circle', { cx: inner.x + 28, cy: inner.y + inner.h / 2, r: 3, fill: con ? '#2ec4ff' : '#133b4a', class: con ? 'blink' : '' }));
      text(g, box.x + box.w / 2 + 8, inner.y + inner.h / 2 - 2, String(p.params['name'] ?? 'ESP-01').slice(0, 14), 'mod-text centred mono');
      text(g, box.x + box.w / 2 + 8, inner.y + inner.h / 2 + 8, con ? 'WiFi LINKED' : 'WiFi…', 'mod-text centred');
      break;
    }
    case 'clock-gen':
      text(g, box.x + box.w / 2, box.y + box.h - 5, `${num(vis.controls['hz'] ?? 1000, 0)} Hz`, 'mod-text centred mono');
      break;
    default:
      if (p.kind.startsWith('gate-')) {
        text(g, box.x + box.w / 2, inner.y + inner.h / 2 + 4, p.kind.slice(5).toUpperCase(), 'mod-text centred');
        g.append(el('circle', { cx: box.x + box.w - 7, cy: box.y + 7, r: 2.5, fill: r['y'] ? GREEN : '#333' }));
      }
      break;
  }
  if (!powered && partDef(p.kind).module?.vcc && !twoRows) {
    g.append(el('text', { x: box.x + box.w - 3, y: box.y + 9, class: 'mod-text end warn' }, '⚡?'));
  }
}

/** turn a reported frame buffer into a data URL (mono packed pages for OLED/Nokia, RGB565 for the TFT) */
const frameCache = new WeakMap<object, string>();
function frameImage(kind: string, r: Record<string, unknown>): string | null {
  const fb = r['fb'];
  if (!Array.isArray(fb) && !(fb instanceof Uint8Array) && !(fb instanceof Uint16Array)) return null;
  const cached = frameCache.get(fb as object);
  if (cached) return cached;
  const width = typeof r['width'] === 'number' ? r['width'] : 128;
  const height = typeof r['height'] === 'number' ? r['height'] : 64;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const img = ctx.createImageData(width, height);
  const inverse = r['inverse'] === true;
  if (kind === 'ili9341') {
    const data = fb as ArrayLike<number>;
    for (let i = 0; i < width * height; i++) {
      const v = data[i] ?? 0;
      img.data[i * 4] = ((v >> 11) & 0x1f) * 8;
      img.data[i * 4 + 1] = ((v >> 5) & 0x3f) * 4;
      img.data[i * 4 + 2] = (v & 0x1f) * 8;
      img.data[i * 4 + 3] = 255;
    }
  } else {
    const data = fb as ArrayLike<number>;
    const on = kind === 'nokia5110' ? [20, 30, 20] : [235, 240, 255];
    const off = kind === 'nokia5110' ? [159, 184, 138] : [0, 0, 0];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        let bit = ((data[(y >> 3) * width + x] ?? 0) >> (y & 7)) & 1;
        if (inverse) bit ^= 1;
        const c = bit ? on : off;
        const i = (y * width + x) * 4;
        img.data[i] = c[0]!;
        img.data[i + 1] = c[1]!;
        img.data[i + 2] = c[2]!;
        img.data[i + 3] = 255;
      }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  frameCache.set(fb as object, url);
  return url;
}
