/**
 * Parts picker (the bin, grouped by category with a search box) and the
 * inspector panel (controls of the selected part: sliders, toggles, the
 * HC-05 phone terminal).
 */
import { CATALOG, CATEGORY_LABELS } from '../circuit/catalog';
import { PART_DEFS, type Part, type PartCategory, type PartDef, type PartParams } from '../circuit/parts';
import { getLang, onLangChange, t, tm } from './i18n';
import { renderPart } from './workbench/draw';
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

export function setupPicker(root: HTMLElement, host: PartsUiHost): void {
  let category: PartCategory | 'all' = 'basic';
  let query = '';
  const tabs = document.createElement('div');
  tabs.className = 'picker-tabs';
  const search = document.createElement('input');
  search.type = 'search';
  search.className = 'picker-search';
  const grid = document.createElement('div');
  grid.className = 'picker-grid';
  root.replaceChildren(tabs, search, grid);

  const allDefs = (): PartDef[] => [...['resistor', 'led', 'button', 'pot', 'buzzer', 'ldr'].map((k) => PART_DEFS[k]!), ...CATALOG];

  const render = (): void => {
    search.placeholder = t('searchParts');
    tabs.replaceChildren(
      ...(['all', ...CATEGORIES] as const).map((c) => {
        const b = document.createElement('button');
        b.className = 'tab small' + (c === category ? ' active' : '');
        b.textContent = c === 'all' ? t('allParts') : tm(CATEGORY_LABELS[c]!);
        b.addEventListener('click', () => {
          category = c;
          render();
        });
        return b;
      }),
    );
    const q = query.trim().toLowerCase();
    const defs = allDefs().filter((d) => (category === 'all' || d.category === category) && (!q || d.label.en.toLowerCase().includes(q) || d.label.ar.includes(q) || d.kind.includes(q)));
    grid.replaceChildren(
      ...defs.map((d) => {
        const item = document.createElement('div');
        item.className = 'picker-item';
        const b = document.createElement('button');
        b.className = 'bin-item card-item';
        b.dataset['kind'] = d.kind;
        b.title = `${tm(d.label)} · ${d.label[getLang() === 'ar' ? 'en' : 'ar']}${d.hint ? `\n${tm(d.hint)}` : ''}`;
        const pic = partThumbnail(d);
        const cap = document.createElement('span');
        cap.className = 'cap';
        cap.textContent = tm(d.label);
        b.append(pic, cap);
        const selects: HTMLSelectElement[] = [];
        for (const o of d.options ?? []) {
          const s = document.createElement('select');
          s.title = tm(o.label);
          s.dataset['key'] = o.key;
          for (const v of o.values) {
            const opt = document.createElement('option');
            opt.value = String(v.value);
            opt.textContent = v.label;
            s.appendChild(opt);
          }
          if (o.key === 'value') s.value = '220';
          selects.push(s);
        }
        b.addEventListener('click', () => {
          const params: PartParams = {};
          for (const s of selects) {
            const raw = s.value;
            params[s.dataset['key']!] = /^\d+$/.test(raw) ? Number(raw) : raw;
          }
          host.beginPlace(d.kind, params);
        });
        item.append(b, ...selects);
        return item;
      }),
    );
  };
  search.addEventListener('input', () => {
    query = search.value;
    render();
  });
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
    const isBt = p?.kind === 'hc-05';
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
    if (isBt) body.appendChild(terminal(p));
    root.replaceChildren(head, body);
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
