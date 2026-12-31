/**
 * Parts picker (the bin, grouped by category with a search box) and the
 * inspector panel (controls of the selected part: sliders, toggles, the
 * HC-05 phone terminal).
 */
import { CATALOG, CATEGORY_LABELS } from '../circuit/catalog';
import { PART_DEFS, type Part, type PartCategory, type PartDef, type PartParams } from '../circuit/parts';
import { getLang, onLangChange, t, tm } from './i18n';
import { LED_CSS, el, renderPart, renderStatic } from './workbench/draw';
import { boardRect } from '../circuit/geometry';
import type { BoardKind } from '../circuit/boards';
import { askText, choose, type ChoiceItem } from './chooser';
import { legEndpoints } from '../circuit/parts';
import { endpointXY } from '../circuit/geometry';
import type { Workbench } from './workbench/workbench';
import type { WorkbenchStore } from './workbench/store';

const CATEGORIES: PartCategory[] = ['basic', 'input', 'sensor', 'output', 'display', 'motor', 'comm', 'logic'];

export interface PartsUiHost {
  beginPlace(kind: string, params: PartParams): void;
  sendEvent(partId: string, key: string, value: number): void;
}

/** a small SVG picture of a part, drawn with the same code as the bench */
export function partThumbnail(def: PartDef, params: PartParams = {}): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'thumb');
  const fake: Part = { id: 'thumb', kind: def.kind, col: 20, row: def.defaultRow ?? 'c', rotation: 0, params: { value: 220, color: 'red', ...params } };
  const g = renderPart(fake, {}, 'mega');
  g.querySelector('title')?.remove();
  g.removeAttribute('data-part');
  g.classList.add('thumb-part');
  svg.appendChild(g);
  // fit the view to what was drawn (legs included)
  const legs = legEndpoints(fake)
    .map((l) => (l.endpoint ? endpointXY(l.endpoint, 'mega') : null))
    .filter((q): q is { x: number; y: number } => q !== null);
  let x0 = Math.min(...legs.map((q) => q.x)) - 10;
  let x1 = Math.max(...legs.map((q) => q.x)) + 10;
  let y0 = Math.min(...legs.map((q) => q.y)) - 10;
  let y1 = Math.max(...legs.map((q) => q.y)) + 10;
  const body = g.querySelector<SVGRectElement>('.mod-body');
  if (body) {
    x0 = Math.min(x0, Number(body.getAttribute('x')) - 2);
    x1 = Math.max(x1, Number(body.getAttribute('x')) + Number(body.getAttribute('width')) + 2);
    y0 = Math.min(y0, Number(body.getAttribute('y')) - 2);
    y1 = Math.max(y1, Number(body.getAttribute('y')) + Number(body.getAttribute('height')) + 2);
  } else {
    y0 -= 22; // classic parts draw their body above the legs
  }
  svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
  return svg;
}

const RECENT_KEY = 'mpmc.recentParts';
const allDefs = (): PartDef[] => [...['resistor', 'led', 'button', 'pot', 'buzzer', 'ldr'].map((k) => PART_DEFS[k]!), ...CATALOG];

function recentKinds(): string[] {
  try {
    const r = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(r) ? r.filter((k): k is string => typeof k === 'string' && !!PART_DEFS[k]) : [];
  } catch {
    return [];
  }
}

function rememberKind(kind: string): void {
  const list = [kind, ...recentKinds().filter((k) => k !== kind)].slice(0, 10);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}

/** ask for each option of a part (resistor value, LED colour …) with a full-screen chooser */
async function askOptions(def: PartDef): Promise<PartParams | null> {
  const params: PartParams = {};
  for (const o of def.options ?? []) {
    if (o.text) {
      const v = await askText({ title: `${tm(def.label)} — ${tm(o.label)}`, value: o.text.default, maxLength: o.text.maxLength, hint: tm(o.text.hint) });
      if (v === null) return null;
      params[o.key] = v.trim() || o.text.default;
      continue;
    }
    const v = await choose<string | number>({
      title: `${tm(def.label)} — ${tm(o.label)}`,
      items: o.values.map((x) => ({
        value: x.value,
        label: x.label,
        ...(o.key === 'color' ? { swatch: LED_CSS[x.value as keyof typeof LED_CSS] } : {}),
        ...(o.key === 'value' ? { picture: partThumbnail(def, { value: Number(x.value) }) } : {}),
      })),
      ...(o.key === 'value' ? { current: 220 } : {}),
    });
    if (v === null) return null;
    params[o.key] = v;
  }
  return params;
}

/** a picture of an Arduino board for the board chooser */
export function boardThumbnail(kind: BoardKind): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'thumb board-thumb');
  const layer = el('g');
  svg.appendChild(layer);
  renderStatic(layer, kind);
  layer.querySelector('.breadboard')?.remove();
  layer.querySelector('.rail-power')?.remove();
  const r = boardRect(kind);
  svg.setAttribute('viewBox', `${r.x - 16} ${r.y - 6} ${r.width + 32} ${r.height + 12}`);
  return svg;
}

/** the full-screen parts gallery: pictures, categories, search */
export async function openGallery(): Promise<{ kind: string; params: PartParams } | null> {
  let category: PartCategory | 'all' = 'all';
  let query = '';
  const toItems = (): ChoiceItem<string>[] => {
    const q = query.trim().toLowerCase();
    return allDefs()
      .filter((d) => (category === 'all' || d.category === category) && (!q || d.label.en.toLowerCase().includes(q) || d.label.ar.includes(q) || d.kind.includes(q)))
      .map((d) => ({ value: d.kind, label: tm(d.label), sub: d.label[getLang() === 'ar' ? 'en' : 'ar'], picture: partThumbnail(d) }));
  };
  const kind = await choose<string>({
    title: t('addPart'),
    large: true,
    items: toItems(),
    header: (rerender) => {
      const wrap = document.createElement('div');
      wrap.className = 'chooser-tools';
      const tabs = document.createElement('div');
      tabs.className = 'picker-tabs';
      const drawTabs = (): void => {
        tabs.replaceChildren(
          ...(['all', ...CATEGORIES] as const).map((c) => {
            const b = document.createElement('button');
            b.className = 'tab' + (c === category ? ' active' : '');
            b.textContent = c === 'all' ? t('allParts') : tm(CATEGORY_LABELS[c]!);
            b.addEventListener('click', () => {
              category = c;
              drawTabs();
              rerender(toItems());
            });
            return b;
          }),
        );
      };
      drawTabs();
      const search = document.createElement('input');
      search.type = 'search';
      search.className = 'picker-search';
      search.placeholder = t('searchParts');
      search.addEventListener('input', () => {
        query = search.value;
        rerender(toItems());
      });
      wrap.append(tabs, search);
      return wrap;
    },
  });
  if (kind === null) return null;
  const def = PART_DEFS[kind]!;
  const params = await askOptions(def);
  if (params === null) return null;
  rememberKind(kind);
  return { kind, params };
}

/** the bin strip: an "add part" button and the recently used parts */
export function setupPicker(root: HTMLElement, host: PartsUiHost): void {
  const render = (): void => {
    const add = document.createElement('button');
    add.className = 'bin-item card-item add-part';
    add.id = 'btn-add-part';
    const plus = document.createElement('span');
    plus.className = 'plus';
    plus.textContent = '+';
    const cap = document.createElement('span');
    cap.className = 'cap';
    cap.textContent = t('addPart');
    add.append(plus, cap);
    add.addEventListener('click', () => {
      void openGallery().then((r) => {
        if (r) {
          host.beginPlace(r.kind, r.params);
          render();
        }
      });
    });
    const recents = recentKinds().map((k) => {
      const d = PART_DEFS[k]!;
      const b = document.createElement('button');
      b.className = 'bin-item card-item';
      b.dataset['kind'] = k;
      b.title = `${tm(d.label)} · ${d.label[getLang() === 'ar' ? 'en' : 'ar']}`;
      const cap2 = document.createElement('span');
      cap2.className = 'cap';
      cap2.textContent = tm(d.label);
      b.append(partThumbnail(d), cap2);
      b.addEventListener('click', () => {
        void askOptions(d).then((params) => {
          if (params) {
            rememberKind(k);
            host.beginPlace(k, params);
            render();
          }
        });
      });
      return b;
    });
    const label = document.createElement('span');
    label.className = 'hint recent-label';
    label.textContent = recents.length ? t('recentParts') : '';
    root.replaceChildren(add, label, ...recents);
  };
  onLangChange(render);
  render();
}

export function setupInspector(root: HTMLElement, store: WorkbenchStore, wb: Workbench, host: PartsUiHost): { refresh(): void; appendTerminal(partId: string, bytes: number[]): void } {
  let shownId: string | null = null;
  const terminals = new Map<string, string>();

  const render = (): void => {
    const sel = store.selection;
    const p = sel?.kind === 'part' ? store.part(sel.id) : undefined;
    const def = p ? PART_DEFS[p.kind] : undefined;
    const controls = def?.module?.controls ?? [];
    const isBt = p?.kind === 'hc-05' || p?.kind === 'esp-01'; // serial bridges to the phone: terminal row
    if (!p || !def || (controls.length === 0 && !isBt)) {
      shownId = null;
      root.hidden = true;
      root.replaceChildren();
      return;
    }
    root.hidden = false;
    shownId = p.id;
    const head = document.createElement('div');
    head.className = 'card-head';
    head.textContent = `${tm(def.label)} · ${p.id}`;
    const body = document.createElement('div');
    body.className = 'inspector-body';
    for (const c of controls) {
      const row = document.createElement('label');
      row.className = 'ctl';
      const name = document.createElement('span');
      name.textContent = tm(c.label);
      const value = document.createElement('b');
      const cur = wb.control(p.id, c.key);
      if (c.toggle) {
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = cur >= 0.5;
        cb.addEventListener('change', () => {
          wb.setControl(p.id, c.key, cb.checked ? 1 : 0);
        });
        row.append(cb, name);
      } else {
        const input = document.createElement('input');
        input.type = 'range';
        input.min = String(c.min);
        input.max = String(c.max);
        input.step = String(c.step);
        input.value = String(cur);
        value.textContent = `${cur}${c.unit ? ' ' + c.unit : ''}`;
        input.addEventListener('input', () => {
          const v = Number(input.value);
          value.textContent = `${v}${c.unit ? ' ' + c.unit : ''}`;
          wb.setControl(p.id, c.key, v);
        });
        row.append(name, input, value);
      }
      body.appendChild(row);
    }
    if (isBt) {
      body.appendChild(nameRow(p, def));
      body.appendChild(terminal(p));
    }
    root.replaceChildren(head, body);
  };

  /** the HC-05's Bluetooth name: what the phone app shows; editable any time */
  const nameRow = (p: Part, def: PartDef): HTMLElement => {
    const o = def.options?.find((x) => x.text);
    const row = document.createElement('label');
    row.className = 'ctl ctl-text';
    const name = document.createElement('span');
    name.textContent = o ? tm(o.label) : 'name';
    const input = document.createElement('input');
    input.type = 'text';
    input.dir = 'auto';
    input.maxLength = o?.text?.maxLength ?? 24;
    input.value = String(p.params['name'] ?? o?.text?.default ?? '');
    input.title = o?.text ? tm(o.text.hint) : '';
    const apply = (): void => {
      const v = input.value.trim() || o?.text?.default || '';
      if (v !== input.value) input.value = v;
      if (v !== String(p.params['name'] ?? '')) store.setParam(p.id, 'name', v);
    };
    input.addEventListener('change', apply);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        apply();
        input.blur();
      }
    });
    const hint = document.createElement('b');
    hint.textContent = '📱';
    row.append(name, input, hint);
    return row;
  };

  const terminal = (p: Part): HTMLElement => {
    const box = document.createElement('div');
    box.className = 'phone';
    const title = document.createElement('div');
    title.className = 'phone-title';
    title.textContent = t('phoneTerminal');
    const log = document.createElement('pre');
    log.className = 'phone-log';
    log.dir = 'ltr';
    log.textContent = terminals.get(p.id) ?? '';
    const row = document.createElement('div');
    row.className = 'phone-row';
    const input = document.createElement('input');
    input.type = 'text';
    input.dir = 'ltr';
    input.placeholder = t('phoneSend');
    const sendBtn = document.createElement('button');
    sendBtn.className = 'small teal';
    sendBtn.textContent = t('send');
    const sendText = (): void => {
      const text = input.value;
      if (!text) return;
      for (const ch of text + '\n') host.sendEvent(p.id, 'byte', ch.charCodeAt(0) & 0xff);
      terminals.set(p.id, (terminals.get(p.id) ?? '') + `> ${text}\n`);
      log.textContent = terminals.get(p.id)!;
      log.scrollTop = log.scrollHeight;
      input.value = '';
    };
    sendBtn.addEventListener('click', sendText);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        sendText();
      }
    });
    const connect = document.createElement('label');
    connect.className = 'check-label';
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = !!wb.report(p.id)?.['connected'];
    cb.addEventListener('change', () => host.sendEvent(p.id, 'connect', cb.checked ? 1 : 0));
    connect.append(cb, document.createTextNode(' ' + t('phoneConnected')));
    row.append(input, sendBtn);
    box.append(title, connect, log, row);
    return box;
  };

  store.onChange(render);
  onLangChange(render);
  render();
  return {
    refresh: render,
    appendTerminal(partId, bytes) {
      const text = String.fromCharCode(...bytes);
      terminals.set(partId, ((terminals.get(partId) ?? '') + text).slice(-4000));
      if (shownId === partId) {
        const log = root.querySelector<HTMLPreElement>('.phone-log');
        if (log) {
          log.textContent = terminals.get(partId)!;
          log.scrollTop = log.scrollHeight;
        }
      }
    },
  };
}
