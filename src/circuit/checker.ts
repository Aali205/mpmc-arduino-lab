/**
 * Wiring check: compares the student's netlist with an experiment's expected
 * circuit by topology (which legs share nets, which parts sit in series
 * between which pins), never by hole positions. Produces specific bilingual
 * messages.
 */
import { Netlist } from './netlist';
import { resistorLabel, type Circuit, type LedColor, type Part, type PartKind } from './parts';

export interface Msg {
  en: string;
  ar: string;
}

export interface ExpectedPart {
  key: string;
  kind: PartKind;
  /** acceptable resistor values */
  values?: number[];
  color?: LedColor;
  /** how to name it in messages */
  label: Msg;
}

/** A terminal: 'pin:D13' | 'pin:GND' | 'pin:5V' | '<partKey>.<leg>' */
export type Term = string;

export type Constraint =
  /** pin → parts in series (any order) → pin. `from`/`to` on a part give polarity. */
  | { type: 'series'; from: Term; to: Term; parts: { key: string; from?: string; to?: string }[]; what: Msg }
  /** a part leg must share a net with a pin */
  | { type: 'leg-on-pin'; leg: Term; pin: Term; what: Msg }
  /** 4-leg button: one side on `a`, the other side on all of `b` */
  | { type: 'switch'; key: string; a: Term; b: Term[] }
  /** pot: ends on the two `ends` (either order), wiper on `wiper` */
  | { type: 'pot'; key: string; ends: [Term, Term]; wiper: Term }
  /** two-leg polarised part: + on `plus`, − on `minus` (buzzer) */
  | { type: 'polar'; key: string; plusLeg: string; minusLeg: string; plus: Term; minus: Term; what: Msg };

export interface ExpectedCircuit {
  parts: ExpectedPart[];
  constraints: Constraint[];
}

export interface CheckIssue {
  code: string;
  msg: Msg;
  /** student part ids involved, for highlighting */
  partIds: string[];
  /** expected-part key this issue is about (for de-duplication) */
  key?: string;
}

export interface CheckReport {
  ok: boolean;
  issues: CheckIssue[];
  /** expected key → student part id */
  assignment: Record<string, string>;
}

// ---------------------------------------------------------------- messages
const m = (en: string, ar: string): Msg => ({ en, ar });

export const PIN_LABEL = (pin: string): Msg => {
  const n = pin.replace(/^pin:/, '');
  if (n === 'GND') return m('GND', 'الأرضي GND');
  if (n === '5V') return m('5V', '5V');
  return m(`pin ${n.replace(/^D/, '')}`, `الرجل ${n.replace(/^D/, '')}`);
};

function fmt(t: Msg, vars: Record<string, Msg | string>): Msg {
  const sub = (s: string, lang: 'en' | 'ar'): string =>
    s.replace(/\{(\w+)\}/g, (_, k: string) => {
      const v = vars[k];
      if (v === undefined) return `{${k}}`;
      return typeof v === 'string' ? v : v[lang];
    });
  return { en: sub(t.en, 'en'), ar: sub(t.ar, 'ar') };
}

const T = {
  missing: m('Missing part: {part}.', 'قطعة ناقصة: {part}.'),
  extra: m('{part} is on the board but this experiment does not use it.', '{part} موجودة على اللوحة لكن التجربة لا تحتاجها.'),
  wrongValue: m('{part}: expected {expected}, found {found}.', '{part}: المطلوب {expected} لكن الموجود {found}.'),
  wrongColor: m('{part}: expected a {expected} LED, found {found}.', '{part}: المطلوب ليد {expected} لكن الموجود {found}.'),
  shorted: m('{what}: {from} is connected straight to {to} (short circuit).', '{what}: {from} موصول مباشرة بـ {to} (قصر كهربائي).'),
  reversed: m('{part} is reversed. The longer leg (anode, +) must face {from}.', '{part} مقلوبة. الرجل الطويلة (الموجب) يجب أن تكون باتجاه {from}.'),
  noResistor: m(
    'No resistor in series with {part}: it will burn. Put a {expected} resistor between {from} and {to}.',
    'لا توجد مقاومة على التوالي مع {part}: ستحترق. ضع مقاومة {expected} بين {from} و {to}.',
  ),
  missingInChain: m('{what}: {part} is not in the path between {from} and {to}.', '{what}: {part} ليست في المسار بين {from} و {to}.'),
  notFrom: m('{what}: nothing is connected to {from}.', '{what}: لا شيء موصول بـ {from}.'),
  notTo: m('{what}: the path does not reach {to}.', '{what}: المسار لا يصل إلى {to}.'),
  partsNotOn: m('{what}: its parts are not connected to {term}.', '{what}: قطعها غير موصولة بـ {term}.'),
  broken: m('{what}: the parts between {from} and {to} are not connected in series.', '{what}: القطع بين {from} و {to} غير موصولة على التوالي.'),
  legOnPin: m('{what}: {leg} must connect to {pin}.', '{what}: {leg} يجب أن توصل بـ {pin}.'),
  switchShorted: m(
    'The button is shorted: both sides are on the same strip. Place it across the centre gap of the breadboard.',
    'الزر مقصور: طرفاه على نفس الخط. ضعه فوق الفجوة الوسطى للوحة التجارب.',
  ),
  switchA: m('One side of the button must connect to {a}.', 'يجب توصيل أحد طرفي الزر بـ {a}.'),
  switchB: m('The other side of the button must connect to {b}.', 'الطرف الآخر للزر يجب أن يوصل بـ {b}.'),
  switchSameSide: m('{a} and {b} are on the same side of the button; they must be on opposite sides.', '{a} و {b} على نفس طرف الزر؛ يجب أن يكونا على طرفين متقابلين.'),
  potEnds: m('The potentiometer ends must go to 5V and GND.', 'طرفا المقاومة المتغيرة يجب أن يوصلا بـ 5V و GND.'),
  potWiper: m('The middle leg (wiper) of the potentiometer must go to {wiper}.', 'الرجل الوسطى للمقاومة المتغيرة يجب أن توصل بـ {wiper}.'),
  potWiperOnEnd: m('The potentiometer is wired with an end leg where the middle leg should be.', 'المقاومة المتغيرة موصولة من رجل طرفية بدل الرجل الوسطى.'),
  polarReversed: m('{part} polarity is reversed: + goes to {plus}, − to {minus}.', 'قطبية {part} معكوسة: الموجب إلى {plus} والسالب إلى {minus}.'),
  polarPlus: m('{part}: the + leg must connect to {plus}.', '{part}: الرجل الموجبة يجب أن توصل بـ {plus}.'),
  polarMinus: m('{part}: the − leg must connect to {minus}.', '{part}: الرجل السالبة يجب أن توصل بـ {minus}.'),
  ok: m('Wiring is correct.', 'التوصيل صحيح.'),
};

export const OK_MESSAGE: Msg = T.ok;

const colorName: Record<LedColor, Msg> = {
  red: m('red', 'أحمر'),
  green: m('green', 'أخضر'),
  yellow: m('yellow', 'أصفر'),
  blue: m('blue', 'أزرق'),
};

export function partLabel(p: Part): Msg {
  switch (p.kind) {
    case 'resistor':
      return m(`${resistorLabel(p.params.value ?? 0)} resistor`, `مقاومة ${resistorLabel(p.params.value ?? 0)}`);
    case 'led':
      return m(`${p.params.color ?? 'red'} LED`, `ليد ${colorName[p.params.color ?? 'red'].ar}`);
    case 'button':
      return m('push button', 'الزر');
    case 'pot':
      return m('potentiometer', 'المقاومة المتغيرة');
    case 'buzzer':
      return m('buzzer', 'البازر');
    case 'ldr':
      return m('LDR', 'المقاومة الضوئية LDR');
  }
}

// ---------------------------------------------------------------- matching
function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  const out: T[][] = [];
  items.forEach((x, i) => {
    for (const rest of permutations([...items.slice(0, i), ...items.slice(i + 1)])) out.push([x, ...rest]);
  });
  return out;
}

/** all ways to assign expected parts of one kind to student parts of that kind (injective, partial) */
function assignmentsForKind(expected: ExpectedPart[], students: Part[]): Map<string, Part | null>[] {
  const results: Map<string, Part | null>[] = [];
  const current = new Map<string, Part | null>();
  const used = new Set<string>();
  const rec = (i: number): void => {
    if (i === expected.length) {
      results.push(new Map(current));
      return;
    }
    const key = expected[i]!.key;
    for (const s of students) {
      if (used.has(s.id)) continue;
      used.add(s.id);
      current.set(key, s);
      rec(i + 1);
      used.delete(s.id);
    }
    current.set(key, null);
    rec(i + 1);
  };
  rec(0);
  // prefer assignments that use the most student parts
  results.sort((a, b) => [...b.values()].filter(Boolean).length - [...a.values()].filter(Boolean).length);
  return results;
}

function cartesian(groups: Map<string, Part | null>[][]): Map<string, Part | null>[] {
  let acc: Map<string, Part | null>[] = [new Map()];
  for (const g of groups) {
    const next: Map<string, Part | null>[] = [];
    for (const a of acc) for (const b of g) next.push(new Map([...a, ...b]));
    acc = next;
  }
  return acc;
}

interface Ctx {
  nl: Netlist;
  assign: Map<string, Part | null>;
  expected: Map<string, ExpectedPart>;
}

function termNet(ctx: Ctx, term: Term): number | null {
  if (term.startsWith('pin:')) return ctx.nl.netOfPin(term.slice(4));
  const [key, leg] = term.split('.');
  const p = ctx.assign.get(key!);
  if (!p || !leg) return null;
  const n = ctx.nl.netOfLeg(p.id, leg);
  return n < 0 ? null : n;
}

function termLabel(ctx: Ctx, term: Term): Msg {
  if (term.startsWith('pin:')) return PIN_LABEL(term);
  const [key, leg] = term.split('.');
  const e = ctx.expected.get(key!);
  const legName = leg === '+' ? m('+ leg', 'الرجل +') : leg === '-' ? m('− leg', 'الرجل −') : leg === 'wiper' ? m('middle leg', 'الرجل الوسطى') : m(`leg ${leg}`, `الرجل ${leg}`);
  return m(`${e?.label.en ?? key} ${legName.en}`, `${legName.ar} لـ${e?.label.ar ?? key}`);
}

/** DFS: is there a chain from net `from` to net `to` using exactly `parts` (each once), honouring polarity? */
function chainExists(
  ctx: Ctx,
  from: number,
  to: number,
  parts: { key: string; from?: string; to?: string }[],
  polarity: boolean,
): boolean {
  const legsOf = (p: Part): string[] =>
    p.kind === 'pot' ? ['end1', 'end2'] : p.kind === 'button' ? ['1a', '2a'] : p.kind === 'led' ? ['anode', 'cathode'] : p.kind === 'buzzer' ? ['+', '-'] : ['1', '2'];
  const walk = (net: number, remaining: typeof parts): boolean => {
    if (remaining.length === 0) return net === to;
    for (let i = 0; i < remaining.length; i++) {
      const spec = remaining[i]!;
      const p = ctx.assign.get(spec.key);
      if (!p) continue;
      const legs = legsOf(p);
      for (const inLeg of legs) {
        if (ctx.nl.netOfLeg(p.id, inLeg) !== net) continue;
        const outLeg = legs.find((l) => l !== inLeg)!;
        if (polarity && spec.from && spec.to && (inLeg !== spec.from || outLeg !== spec.to)) continue;
        const next = ctx.nl.netOfLeg(p.id, outLeg);
        if (next < 0) continue;
        if (walk(next, [...remaining.slice(0, i), ...remaining.slice(i + 1)])) return true;
      }
    }
    return false;
  };
  return walk(from, parts);
}

function checkSeries(ctx: Ctx, c: Extract<Constraint, { type: 'series' }>): CheckIssue[] {
  const from = termNet(ctx, c.from);
  const to = termNet(ctx, c.to);
  const present = c.parts.filter((p) => ctx.assign.get(p.key));
  const ids = present.map((p) => ctx.assign.get(p.key)!.id);
  const vars = { what: c.what, from: termLabel(ctx, c.from), to: termLabel(ctx, c.to) };
  if (from === null || from < 0) return [{ code: 'not-from', msg: fmt(T.notFrom, vars), partIds: ids }];
  if (to === null || to < 0) return [{ code: 'not-to', msg: fmt(T.notTo, vars), partIds: ids }];
  if (from === to) return [{ code: 'shorted', msg: fmt(T.shorted, vars), partIds: ids }];
  if (present.length < c.parts.length) {
    // Parts are missing (reported separately) — but if what is there already
    // closes the path, say so: an LED straight on the pin is the classic burn.
    const missing = c.parts.filter((p) => !ctx.assign.get(p.key));
    if (present.length && missing.length === 1 && chainExists(ctx, from, to, present, false)) {
      const exp = ctx.expected.get(missing[0]!.key)!;
      const led = present.map((p) => ctx.assign.get(p.key)!).find((p) => p.kind === 'led');
      if (exp.kind === 'resistor' && led) {
        return [
          {
            code: 'no-resistor',
            key: exp.key,
            msg: fmt(T.noResistor, { ...vars, part: partLabel(led), expected: resistorLabel(exp.values?.[0] ?? 220) }),
            partIds: [led.id],
          },
        ];
      }
    }
    return [];
  }
  if (chainExists(ctx, from, to, c.parts, true)) return [];
  if (chainExists(ctx, from, to, c.parts, false)) {
    const polar = c.parts.find((p) => p.from && p.to)!;
    const part = ctx.assign.get(polar.key)!;
    return [{ code: 'reversed', msg: fmt(T.reversed, { ...vars, part: partLabel(part) }), partIds: [part.id] }];
  }
  // a chain missing one part?
  for (let i = 0; i < c.parts.length; i++) {
    const subset = [...c.parts.slice(0, i), ...c.parts.slice(i + 1)];
    if (subset.length && chainExists(ctx, from, to, subset, false)) {
      const missing = c.parts[i]!;
      const mp = ctx.assign.get(missing.key)!;
      const exp = ctx.expected.get(missing.key)!;
      const others = subset.map((s) => ctx.assign.get(s.key)!);
      if (mp.kind === 'resistor' && others.some((o) => o.kind === 'led')) {
        const led = others.find((o) => o.kind === 'led')!;
        return [
          {
            code: 'no-resistor',
            msg: fmt(T.noResistor, { ...vars, part: partLabel(led), expected: resistorLabel(exp.values?.[0] ?? 220) }),
            partIds: [led.id, mp.id],
          },
        ];
      }
      return [{ code: 'missing-in-chain', key: missing.key, msg: fmt(T.missingInChain, { ...vars, part: partLabel(mp) }), partIds: [mp.id] }];
    }
  }
  const touchesFrom = present.some((p) => legsNets(ctx, p.key).includes(from));
  const touchesTo = present.some((p) => legsNets(ctx, p.key).includes(to));
  if (!touchesFrom) return [{ code: 'parts-not-on-from', msg: fmt(T.partsNotOn, { ...vars, term: vars.from }), partIds: ids }];
  if (!touchesTo) return [{ code: 'parts-not-on-to', msg: fmt(T.partsNotOn, { ...vars, term: vars.to }), partIds: ids }];
  return [{ code: 'broken', msg: fmt(T.broken, vars), partIds: ids }];
}

function legsNets(ctx: Ctx, key: string): number[] {
  const p = ctx.assign.get(key);
  if (!p) return [];
  return ctx.nl.nets.flatMap((n) => (n.legs.some((l) => l.part.id === p.id) ? [n.id] : []));
}

function checkSwitch(ctx: Ctx, c: Extract<Constraint, { type: 'switch' }>): CheckIssue[] {
  const p = ctx.assign.get(c.key);
  if (!p) return [];
  const s1 = ctx.nl.netOfLeg(p.id, '1a');
  const s2 = ctx.nl.netOfLeg(p.id, '2a');
  if (s1 >= 0 && s1 === s2) return [{ code: 'switch-shorted', msg: T.switchShorted, partIds: [p.id] }];
  const a = termNet(ctx, c.a);
  const bNets = c.b.map((t) => termNet(ctx, t));
  const aLabel = termLabel(ctx, c.a);
  const bLabel = m(c.b.map((t) => termLabel(ctx, t).en).join(' and '), c.b.map((t) => termLabel(ctx, t).ar).join(' و '));
  const sideOfA = a !== null && a >= 0 ? (s1 === a ? 1 : s2 === a ? 2 : 0) : 0;
  if (sideOfA === 0) return [{ code: 'switch-a', msg: fmt(T.switchA, { a: aLabel }), partIds: [p.id] }];
  const other = sideOfA === 1 ? s2 : s1;
  const issues: CheckIssue[] = [];
  c.b.forEach((t, i) => {
    const n = bNets[i] ?? null;
    if (n === null || n < 0 || n !== other) {
      if (n !== null && n >= 0 && n === a) {
        issues.push({ code: 'switch-same-side', msg: fmt(T.switchSameSide, { a: aLabel, b: termLabel(ctx, t) }), partIds: [p.id] });
      } else {
        issues.push({ code: 'switch-b', msg: fmt(T.switchB, { b: bLabel }), partIds: [p.id] });
      }
    }
  });
  // dedupe identical messages
  return issues.filter((x, i) => issues.findIndex((y) => y.msg.en === x.msg.en) === i);
}

function checkPot(ctx: Ctx, c: Extract<Constraint, { type: 'pot' }>): CheckIssue[] {
  const p = ctx.assign.get(c.key);
  if (!p) return [];
  const e1 = ctx.nl.netOfLeg(p.id, 'end1');
  const e2 = ctx.nl.netOfLeg(p.id, 'end2');
  const w = ctx.nl.netOfLeg(p.id, 'wiper');
  const [ta, tb] = c.ends.map((t) => termNet(ctx, t));
  const wiperNet = termNet(ctx, c.wiper);
  const issues: CheckIssue[] = [];
  const endsOk = (e1 === ta && e2 === tb) || (e1 === tb && e2 === ta);
  if (!endsOk) {
    // wiper used as an end?
    if ((w === ta && (e1 === tb || e2 === tb)) || (w === tb && (e1 === ta || e2 === ta))) {
      issues.push({ code: 'pot-wiper-on-end', msg: T.potWiperOnEnd, partIds: [p.id] });
    } else {
      issues.push({ code: 'pot-ends', msg: T.potEnds, partIds: [p.id] });
    }
  }
  if (wiperNet === null || wiperNet < 0 || w !== wiperNet) {
    if (!issues.some((i) => i.code === 'pot-wiper-on-end')) {
      issues.push({ code: 'pot-wiper', msg: fmt(T.potWiper, { wiper: termLabel(ctx, c.wiper) }), partIds: [p.id] });
    }
  }
  return issues;
}

function checkPolar(ctx: Ctx, c: Extract<Constraint, { type: 'polar' }>): CheckIssue[] {
  const p = ctx.assign.get(c.key);
  if (!p) return [];
  const plus = ctx.nl.netOfLeg(p.id, c.plusLeg);
  const minus = ctx.nl.netOfLeg(p.id, c.minusLeg);
  const tp = termNet(ctx, c.plus);
  const tm = termNet(ctx, c.minus);
  const vars = { part: partLabel(p), plus: termLabel(ctx, c.plus), minus: termLabel(ctx, c.minus) };
  if (plus === tp && minus === tm) return [];
  if (plus === tm && minus === tp) return [{ code: 'polar-reversed', msg: fmt(T.polarReversed, vars), partIds: [p.id] }];
  const issues: CheckIssue[] = [];
  if (plus !== tp) issues.push({ code: 'polar-plus', msg: fmt(T.polarPlus, vars), partIds: [p.id] });
  if (minus !== tm) issues.push({ code: 'polar-minus', msg: fmt(T.polarMinus, vars), partIds: [p.id] });
  return issues;
}

function checkLegOnPin(ctx: Ctx, c: Extract<Constraint, { type: 'leg-on-pin' }>): CheckIssue[] {
  const a = termNet(ctx, c.leg);
  const b = termNet(ctx, c.pin);
  const [key] = c.leg.split('.');
  const p = ctx.assign.get(key!);
  if (!p) return [];
  if (a !== null && a >= 0 && a === b) return [];
  return [{ code: 'leg-on-pin', msg: fmt(T.legOnPin, { what: c.what, leg: termLabel(ctx, c.leg), pin: termLabel(ctx, c.pin) }), partIds: [p.id] }];
}

function evaluate(ctx: Ctx, spec: ExpectedCircuit, circuit: Circuit): CheckIssue[] {
  const issues: CheckIssue[] = [];
  for (const e of spec.parts) {
    const p = ctx.assign.get(e.key);
    if (!p) {
      issues.push({ code: 'missing', key: e.key, msg: fmt(T.missing, { part: e.label }), partIds: [] });
      continue;
    }
    if (e.values && p.kind === 'resistor' && !e.values.includes(p.params.value ?? 0)) {
      issues.push({
        code: 'wrong-value',
        msg: fmt(T.wrongValue, { part: e.label, expected: e.values.map(resistorLabel).join(' / '), found: resistorLabel(p.params.value ?? 0) }),
        partIds: [p.id],
      });
    }
    if (e.color && p.kind === 'led' && p.params.color !== e.color) {
      issues.push({
        code: 'wrong-color',
        msg: fmt(T.wrongColor, { part: e.label, expected: colorName[e.color], found: colorName[p.params.color ?? 'red'] }),
        partIds: [p.id],
      });
    }
  }
  const used = new Set([...ctx.assign.values()].filter(Boolean).map((p) => p!.id));
  for (const p of circuit.parts) {
    if (!used.has(p.id)) issues.push({ code: 'extra', msg: fmt(T.extra, { part: partLabel(p) }), partIds: [p.id] });
  }
  for (const c of spec.constraints) {
    switch (c.type) {
      case 'series':
        issues.push(...checkSeries(ctx, c));
        break;
      case 'leg-on-pin':
        issues.push(...checkLegOnPin(ctx, c));
        break;
      case 'switch':
        issues.push(...checkSwitch(ctx, c));
        break;
      case 'pot':
        issues.push(...checkPot(ctx, c));
        break;
      case 'polar':
        issues.push(...checkPolar(ctx, c));
        break;
    }
  }
  // a specific "no resistor → burn" message replaces the generic "missing" one
  const specific = new Set(issues.filter((i) => i.code === 'no-resistor' && i.key).map((i) => i.key));
  return issues.filter((i) => !(i.code === 'missing' && i.key && specific.has(i.key)));
}

export function checkWiring(circuit: Circuit, spec: ExpectedCircuit): CheckReport {
  const nl = new Netlist(circuit);
  const kinds = [...new Set(spec.parts.map((p) => p.kind))];
  const groups = kinds.map((k) =>
    assignmentsForKind(
      spec.parts.filter((p) => p.kind === k),
      circuit.parts.filter((p) => p.kind === k),
    ),
  );
  const expected = new Map(spec.parts.map((p) => [p.key, p]));
  let best: { issues: CheckIssue[]; assign: Map<string, Part | null> } | null = null;
  for (const assign of cartesian(groups)) {
    const issues = evaluate({ nl, assign, expected }, spec, circuit);
    if (!best || issues.length < best.issues.length) best = { issues, assign };
    if (issues.length === 0) break;
  }
  const assignment: Record<string, string> = {};
  for (const [k, v] of best!.assign) if (v) assignment[k] = v.id;
  return { ok: best!.issues.length === 0, issues: best!.issues, assignment };
}
