/**
 * Student/teacher-made experiments ("تجربة جديدة"). They live next to the 10
 * built-in ones in the sidebar, with their own sketch and circuit storage.
 * Pure helpers here; the renderer persists the list in localStorage.
 */
import type { Circuit } from '../circuit/parts';
import type { Experiment, ExperimentPin } from './catalog';
import type { SchematicDoc } from '../circuit/schematicDoc';

/** ids below this are the built-in course experiments */
export const CUSTOM_ID_BASE = 101;

export interface CustomExperiment extends Experiment {
  custom: true;
  /** breadboard layout saved by the author; loaded by Auto-wire */
  referenceCircuit?: Circuit;
  /** sketch saved by the author; shown by the Solution button (teacher unlocked) */
  solution?: string;
  /** circuit diagram drawn by the author in the schematic editor */
  schematic?: SchematicDoc;
  createdAt: string;
}

/** What the form collects. Empty translations fall back to the other language. */
export interface CustomExperimentInput {
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  parts: string;
  pins: string;
  wiring: string;
}

export const isCustom = (e: Experiment): e is CustomExperiment => (e as CustomExperiment).custom === true;

const either = (a: string, b: string): { en: string; ar: string } => ({ ar: a.trim() || b.trim(), en: b.trim() || a.trim() });

/** "13 LED, 8 button, A0 pot" → pins with roles; bad tokens are skipped */
export function parsePins(text: string): ExperimentPin[] {
  const out: ExperimentPin[] = [];
  const seen = new Set<number>();
  for (const raw of text.split(/[,\n;،؛]+/)) {
    const token = raw.trim();
    if (!token) continue;
    const m = /^(?:pin\s*)?(A|D)?\s*(\d{1,2})\b\s*(.*)$/i.exec(token);
    if (!m) continue;
    const prefix = (m[1] ?? '').toUpperCase();
    const n = Number(m[2]);
    const role = m[3]!.trim();
    let pin: number;
    if (prefix === 'A') {
      if (n > 15) continue;
      pin = 54 + n;
    } else {
      if (n > 69) continue;
      pin = n;
    }
    if (seen.has(pin)) continue;
    seen.add(pin);
    const p: ExperimentPin = { pin, role: role || (pin >= 54 ? 'analog' : 'I/O') };
    if (pin >= 54) p.analogChannel = pin - 54;
    const r = role.toLowerCase();
    if (/button|btn|switch|زر|مفتاح/.test(r)) p.input = true;
    if (/pwm|fade|سطوع|تدريج/.test(r)) p.pwm = true;
    out.push(p);
  }
  return out;
}

export function nextCustomId(existing: readonly Experiment[]): number {
  return Math.max(CUSTOM_ID_BASE - 1, ...existing.map((e) => e.id)) + 1;
}

const slugOf = (title: string, id: number): string => {
  const s = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  return s ? `${s}-${id}` : `custom-${id}`;
};

/** Build a new experiment from the form. Throws when both titles are empty. */
export function buildCustomExperiment(input: CustomExperimentInput, id: number, now = new Date()): CustomExperiment {
  const title = either(input.titleAr, input.titleEn);
  if (!title.en && !title.ar) throw new Error('title required');
  const desc = either(input.descAr, input.descEn);
  const partsList = { en: input.parts.trim(), ar: input.parts.trim() };
  const wiring = { en: input.wiring.trim(), ar: input.wiring.trim() };
  return {
    custom: true,
    id,
    slug: slugOf(title.en, id),
    title,
    description: desc,
    wiring,
    partsList,
    parts: [],
    pins: parsePins(input.pins),
    solutionFile: '',
    createdAt: now.toISOString(),
  };
}

/** Form values for editing an existing custom experiment */
export function toInput(e: CustomExperiment): CustomExperimentInput {
  return {
    titleAr: e.title.ar,
    titleEn: e.title.en,
    descAr: e.description.ar,
    descEn: e.description.en,
    parts: e.partsList.ar || e.partsList.en,
    pins: e.pins.map((p) => `${p.pin >= 54 ? `A${p.pin - 54}` : p.pin} ${p.role}`.trim()).join(', '),
    wiring: e.wiring.ar || e.wiring.en,
  };
}

/** Parse the persisted list, dropping anything malformed. */
export function parseCustomList(json: string | null): CustomExperiment[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter(
      (x): x is CustomExperiment =>
        typeof x === 'object' && x !== null && (x as CustomExperiment).custom === true && Number.isInteger((x as CustomExperiment).id) && typeof (x as CustomExperiment).title?.en === 'string',
    );
  } catch {
    return [];
  }
}
