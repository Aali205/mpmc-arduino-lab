/**
 * Workbench controller: turns mouse/keyboard events on the SVG canvas into
 * store mutations (place / move / rotate / delete parts, draw wires), live
 * bench inputs (press a button, turn a pot, flip a switch, tap a keypad) and
 * view changes (zoom with the wheel or buttons, pan by dragging the
 * background). Rendering is a full re-draw of the dynamic layers on each
 * change; LED brightness and module faces are patched in place because they
 * change 20 times a second.
 */
import type { BoardKind } from '../../circuit/boards';
import { BB_COLS, BB_ROWS, BOARD, PITCH, VIEW, holeXY, type BbRow, type Endpoint } from '../../circuit/geometry';
import { DEFAULT_BENCH, PART_DEFS, type BenchState, type Part, type PartKind, type PartParams, type Rotation, type WireColor } from '../../circuit/parts';
import { el, endpointOfElement, patchPart, renderGhostWire, renderPart, renderStatic, renderWire, type PartVisual } from './draw';
import type { WorkbenchStore } from './store';

type Mode =
  | { type: 'idle' }
  | { type: 'place'; part: Omit<Part, 'id'>; ok: boolean; visible: boolean }
  | { type: 'wire'; from: Endpoint; to: { x: number; y: number } }
  | { type: 'drag'; partId: string; dCol: number; dRow: number; moved: boolean }
  | { type: 'pot'; partId: string; startY: number; startPos: number }
  | { type: 'slide'; partId: string; key: string; startX: number; startPos: number; width: number }
  | { type: 'joy'; partId: string; cx: number; cy: number; moved: boolean }
  | { type: 'press'; partId: string; key: string }
  | { type: 'pan'; startX: number; startY: number; viewX: number; viewY: number; moved: boolean };

export interface WorkbenchEvents {
  onBench(bench: BenchState): void;
  onMode(mode: string): void;
  /** a one-shot event for a module (remote button …) */
  onEvent(partId: string, key: string, value: number): void;
  onView?(zoom: number): void;
}

export const MIN_ZOOM = 0.9;
export const MAX_ZOOM = 6;

export class Workbench {
  readonly svg: SVGSVGElement;
  private staticLayer = el('g', { class: 'layer-static' });
  private wireLayer = el('g', { class: 'layer-wires' });
  private partLayer = el('g', { class: 'layer-parts' });
  private ghostLayer = el('g', { class: 'layer-ghost' });
  private mode: Mode = { type: 'idle' };
  bench: BenchState = { ...DEFAULT_BENCH, pressed: [], potPosition: {}, module: {} };
  wireColor: WireColor = 'red';
  board: BoardKind = 'mega';
  private brightness = new Map<string, number>();
  private reports = new Map<string, Record<string, unknown>>();
  private issues = new Set<string>();
  private view = { x: 0, y: 0, w: VIEW.width, h: VIEW.height };
  private spaceDown = false;

  constructor(
    svg: SVGSVGElement,
    readonly store: WorkbenchStore,
    private readonly events: WorkbenchEvents,
  ) {
    this.svg = svg;
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.append(this.staticLayer, this.wireLayer, this.partLayer, this.ghostLayer);
    this.board = store.circuit.board ?? 'mega';
    renderStatic(this.staticLayer, this.board);
    this.applyView();
    store.onChange(() => {
      const b = store.circuit.board ?? 'mega';
      if (b !== this.board) {
        this.board = b;
        renderStatic(this.staticLayer, b);
      }
      this.render();
    });
    this.bind();
    this.render();
  }

  // ---------------------------------------------------------------- public
  beginPlace(kind: PartKind, params: PartParams = {}): void {
    const def = PART_DEFS[kind];
    const p: Omit<Part, 'id'> = { kind, col: 1, row: def?.defaultRow ?? 'c', rotation: 0, params: { ...params } };
    this.mode = { type: 'place', part: p, ok: false, visible: false };
    this.store.select(null);
    this.renderGhost();
    this.events.onMode('place');
  }

  cancel(): void {
    if (this.mode.type === 'press') this.release(this.mode.partId, this.mode.key);
    this.mode = { type: 'idle' };
    this.renderGhost();
    this.events.onMode('idle');
  }

  /** LED id (or "<partId>/<element>") → brightness; patched in place */
  setBrightness(map: Record<string, number>): void {
    const packages = new Set<string>();
    for (const [id, b] of Object.entries(map)) {
      this.brightness.set(id, b);
      if (id.includes('/')) {
        packages.add(id.split('/')[0]!);
        continue;
      }
      const g = this.partLayer.querySelector(`[data-part="${id}"]`);
      if (!g) continue;
      const glow = g.querySelector<SVGCircleElement>('.led-glow');
      const body = g.querySelector<SVGPathElement>('.led-body');
      const bb = Math.max(0, Math.min(1, b));
      if (glow) glow.style.opacity = (0.75 * bb).toFixed(3);
      if (body) body.style.fillOpacity = (0.35 + 0.65 * bb).toFixed(3);
    }
    for (const id of packages) this.patch(id);
  }

  /** module reports from the worker; faces patched in place */
  setReports(reports: Record<string, Record<string, unknown>>): void {
    for (const [id, r] of Object.entries(reports)) {
      const prev = this.reports.get(id);
      this.reports.set(id, r);
      if (prev !== r) this.patch(id);
    }
  }

  report(id: string): Record<string, unknown> | undefined {
    return this.reports.get(id);
  }

  private patch(id: string): void {
    const p = this.store.part(id);
    const g = this.partLayer.querySelector<SVGGElement>(`[data-part="${id}"]`);
    if (!p || !g) return;
    patchPart(g, p, this.visual(p));
  }

  setIssues(ids: string[]): void {
    this.issues = new Set(ids);
    this.render();
  }

  /** press / release the first button on the board (keyboard shortcut) */
  pressAnyButton(down: boolean): void {
    const btn = this.store.circuit.parts.find((p) => p.kind === 'button');
    if (!btn) return;
    if (down) this.press(btn.id, '');
    else this.release(btn.id, '');
  }

  setRoomLight(v: number): void {
    this.bench = { ...this.bench, roomLight: Math.max(0, Math.min(1, v)) };
    this.events.onBench(this.bench);
  }

  /** set a module control (inspector sliders) */
  setControl(partId: string, key: string, value: number): void {
    const cur = this.bench.module[partId] ?? {};
    if (cur[key] === value) return;
    this.bench = { ...this.bench, module: { ...this.bench.module, [partId]: { ...cur, [key]: value } } };
    this.events.onBench(this.bench);
    this.patch(partId);
  }

  control(partId: string, key: string): number {
    const v = this.bench.module[partId]?.[key];
    if (v !== undefined) return v;
    const p = this.store.part(partId);
    return PART_DEFS[p?.kind ?? '']?.module?.controls?.find((c) => c.key === key)?.default ?? 0;
  }

  // ---------------------------------------------------------------- view
  get zoom(): number {
    return VIEW.width / this.view.w;
  }

  private applyView(): void {
    const v = this.view;
    this.svg.setAttribute('viewBox', `${v.x.toFixed(1)} ${v.y.toFixed(1)} ${v.w.toFixed(1)} ${v.h.toFixed(1)}`);
    this.events.onView?.(this.zoom);
  }

  /** zoom by a factor around a canvas point (defaults to the centre) */
  zoomBy(factor: number, at?: { x: number; y: number }): void {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, this.zoom * factor));
    const w = VIEW.width / z;
    const h = VIEW.height / z;
    const c = at ?? { x: this.view.x + this.view.w / 2, y: this.view.y + this.view.h / 2 };
    const fx = (c.x - this.view.x) / this.view.w;
    const fy = (c.y - this.view.y) / this.view.h;
    this.view = { x: c.x - fx * w, y: c.y - fy * h, w, h };
    this.clampView();
    this.applyView();
  }

  zoomFit(): void {
    this.view = { x: 0, y: 0, w: VIEW.width, h: VIEW.height };
    this.applyView();
  }

  /** zoom onto the breadboard */
  zoomBoard(): void {
    const z = Math.min(MAX_ZOOM, (VIEW.width / (BOARD.width + 40)) * 0.98);
    const w = VIEW.width / z;
    const h = VIEW.height / z;
    this.view = { x: BOARD.x - 20 - (w - BOARD.width - 40) / 2, y: BOARD.y + BOARD.height / 2 - h / 2, w, h };
    this.clampView();
    this.applyView();
  }

  private clampView(): void {
    const v = this.view;
    const margin = 0.25;
    v.x = Math.max(-v.w * margin, Math.min(VIEW.width - v.w * (1 - margin), v.x));
    v.y = Math.max(-v.h * margin, Math.min(VIEW.height - v.h * (1 - margin), v.y));
  }

  // ---------------------------------------------------------------- rendering
  private visual(p: Part): Partial<PartVisual> {
    const sel = this.store.selection;
    const pressed = new Set(this.bench.pressed);
    const prefix = `${p.id}:`;
    const keys = new Set(this.bench.pressed.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length)));
    const elements: Record<string, number> = {};
    for (const [k, b] of this.brightness) if (k.startsWith(`${p.id}/`)) elements[k.slice(p.id.length + 1)] = b;
    const controls: Record<string, number> = {};
    for (const c of PART_DEFS[p.kind]?.module?.controls ?? []) controls[c.key] = this.control(p.id, c.key);
    return {
      selected: sel?.kind === 'part' && sel.id === p.id,
      pressed: pressed.has(p.id),
      potPos: this.bench.potPosition[p.id] ?? 0.5,
      brightness: this.brightness.get(p.id) ?? 0,
      issue: this.issues.has(p.id),
      keys,
      controls,
      report: this.reports.get(p.id),
      elements,
    };
  }

  render(): void {
    const sel = this.store.selection;
    this.wireLayer.replaceChildren(...this.store.circuit.wires.map((w) => renderWire(w, sel?.kind === 'wire' && sel.id === w.id, this.board)));
    this.partLayer.replaceChildren(...this.store.circuit.parts.map((p) => renderPart(p, this.visual(p), this.board)));
    this.renderGhost();
  }

  private renderGhost(): void {
    this.ghostLayer.replaceChildren();
    const m = this.mode;
    if (m.type === 'place' && m.visible) {
      this.ghostLayer.append(renderPart({ ...m.part, id: 'ghost' }, { ghost: m.ok ? 'ok' : 'bad' }, this.board));
    } else if (m.type === 'wire') {
      this.ghostLayer.append(renderGhostWire(m.from, m.to, this.wireColor, this.board));
    }
  }

  // ---------------------------------------------------------------- helpers
  private svgPoint(ev: MouseEvent): { x: number; y: number } {
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y };
  }

  /** canvas units per screen pixel */
  private unitsPerPixel(): number {
    const ctm = this.svg.getScreenCTM();
    return ctm ? 1 / ctm.a : 1;
  }

  /** nearest terminal-strip hole to a canvas point, or null when far from the board */
  private nearestHole(pt: { x: number; y: number }): { col: number; row: BbRow } | null {
    const origin = holeXY(1, 'a');
    const col = Math.round((pt.x - origin.x) / PITCH) + 1;
    let best: BbRow | null = null;
    let bestD = Infinity;
    for (const row of BB_ROWS) {
      const d = Math.abs(holeXY(1, row).y - pt.y);
      if (d < bestD) {
        bestD = d;
        best = row;
      }
    }
    if (!best || bestD > PITCH * 1.5) return null;
    if (col < 1 - 2 || col > BB_COLS + 2) return null;
    return { col: Math.max(1, Math.min(BB_COLS, col)), row: best };
  }

  private keyOf(partId: string, key: string): string {
    return key ? `${partId}:${key}` : partId;
  }

  private press(partId: string, key: string): void {
    const k = this.keyOf(partId, key);
    if (this.bench.pressed.includes(k)) return;
    this.bench = { ...this.bench, pressed: [...this.bench.pressed, k] };
    this.events.onBench(this.bench);
    if (key) this.patch(partId);
    else this.render();
  }

  private release(partId: string, key: string): void {
    const k = this.keyOf(partId, key);
    if (!this.bench.pressed.includes(k)) return;
    this.bench = { ...this.bench, pressed: this.bench.pressed.filter((id) => id !== k) };
    this.events.onBench(this.bench);
    if (key) this.patch(partId);
    else this.render();
  }

  private setPot(partId: string, pos: number): void {
    const v = Math.max(0, Math.min(1, pos));
    this.bench = { ...this.bench, potPosition: { ...this.bench.potPosition, [partId]: v } };
    this.events.onBench(this.bench);
    this.render();
  }

  private clampControl(partId: string, key: string, value: number): number {
    const p = this.store.part(partId);
    const c = PART_DEFS[p?.kind ?? '']?.module?.controls?.find((x) => x.key === key);
    if (!c) return value;
    const v = Math.round(value / c.step) * c.step;
    return Math.max(c.min, Math.min(c.max, Number(v.toFixed(6))));
  }

  // ---------------------------------------------------------------- events
  private bind(): void {
    const svg = this.svg;
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('mousemove', (e) => this.onMove(e));
    svg.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
    svg.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const pt = this.svgPoint(e);
        this.zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15, pt);
      },
      { passive: false },
    );
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) this.spaceDown = true;
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') this.spaceDown = false;
    });
    svg.addEventListener('dblclick', (e) => {
      const g = (e.target as Element).closest('[data-part]');
      const id = g?.getAttribute('data-part');
      if (id && this.store.part(id)?.burned) this.store.replaceBurned(id);
    });
    svg.addEventListener('mouseleave', () => {
      if (this.mode.type === 'place') {
        this.mode.visible = false;
        this.renderGhost();
      }
    });
  }

  private onMove(e: MouseEvent): void {
    const pt = this.svgPoint(e);
    const m = this.mode;
    switch (m.type) {
      case 'place': {
        const h = this.nearestHole(pt);
        if (h) {
          m.part.col = h.col;
          m.part.row = h.row;
          m.ok = this.store.canPlace({ ...m.part, id: 'ghost' });
          m.visible = true;
        } else {
          m.visible = false;
        }
        this.renderGhost();
        break;
      }
      case 'wire':
        m.to = pt;
        this.renderGhost();
        break;
      case 'drag': {
        const h = this.nearestHole(pt);
        if (!h) break;
        const ri = BB_ROWS.indexOf(h.row) - m.dRow;
        const row = BB_ROWS[Math.max(0, Math.min(BB_ROWS.length - 1, ri))]!;
        const col = h.col - m.dCol;
        const p = this.store.part(m.partId);
        if (p && (p.col !== col || p.row !== row)) {
          if (this.store.movePart(m.partId, col, row)) m.moved = true;
        }
        break;
      }
      case 'pot': {
        const dy = m.startY - e.clientY;
        this.setPot(m.partId, m.startPos + dy / 120);
        break;
      }
      case 'slide': {
        const dx = (e.clientX - m.startX) * this.unitsPerPixel();
        this.setControl(m.partId, m.key, this.clampControl(m.partId, m.key, m.startPos + dx / m.width));
        break;
      }
      case 'joy': {
        const dx = (pt.x - m.cx) / 16;
        const dy = (m.cy - pt.y) / 16;
        m.moved = true;
        this.setControl(m.partId, 'x', this.clampControl(m.partId, 'x', dx));
        this.setControl(m.partId, 'y', this.clampControl(m.partId, 'y', dy));
        break;
      }
      case 'pan': {
        const k = this.unitsPerPixel();
        const nx = m.viewX - (e.clientX - m.startX) * k;
        const ny = m.viewY - (e.clientY - m.startY) * k;
        if (Math.abs(e.clientX - m.startX) + Math.abs(e.clientY - m.startY) > 3) m.moved = true;
        this.view.x = nx;
        this.view.y = ny;
        this.clampView();
        this.applyView();
        break;
      }
      default:
        break;
    }
  }

  private onDown(e: MouseEvent): void {
    const target = e.target as Element;
    const pt = this.svgPoint(e);
    const m = this.mode;
    if (e.button === 1 || (e.button === 0 && this.spaceDown)) {
      e.preventDefault();
      this.mode = { type: 'pan', startX: e.clientX, startY: e.clientY, viewX: this.view.x, viewY: this.view.y, moved: false };
      return;
    }
    if (e.button !== 0) {
      if (m.type !== 'idle') this.cancel();
      return;
    }
    if (m.type === 'place') {
      if (m.visible && m.ok) {
        this.store.addPart(m.part);
        this.mode = { type: 'idle' };
        this.events.onMode('idle');
      }
      this.renderGhost();
      return;
    }
    if (m.type === 'wire') {
      const ep = endpointOfElement(target);
      if (ep && this.store.canWire(m.from, ep)) {
        this.store.addWire(m.from, ep, this.wireColor);
      }
      this.mode = { type: 'idle' };
      this.renderGhost();
      this.events.onMode('idle');
      return;
    }
    // idle
    const partEl = target.closest('[data-part]');
    const partId = partEl?.getAttribute('data-part');
    if (partId) {
      const p = this.store.part(partId);
      if (!p) return;
      const role = target.closest('[data-role]')?.getAttribute('data-role') ?? '';
      if (role === 'cap' && p.kind === 'button') {
        this.press(partId, '');
        this.mode = { type: 'press', partId, key: '' };
        return;
      }
      if (role === 'knob' && p.kind === 'pot') {
        this.mode = { type: 'pot', partId, startY: e.clientY, startPos: this.bench.potPosition[partId] ?? 0.5 };
        return;
      }
      if (role.startsWith('press:')) {
        const key = role.slice(6);
        this.press(partId, key);
        this.mode = { type: 'press', partId, key };
        return;
      }
      if (role.startsWith('toggle:')) {
        const key = role.slice(7);
        this.setControl(partId, key, this.control(partId, key) >= 0.5 ? 0 : 1);
        return;
      }
      if (role.startsWith('bit:')) {
        const [, key, bit] = role.split(':');
        this.setControl(partId, key!, Number(this.control(partId, key!)) ^ (1 << Number(bit)));
        return;
      }
      if (role.startsWith('step:')) {
        const [, key, delta] = role.split(':');
        this.setControl(partId, key!, this.clampControl(partId, key!, this.control(partId, key!) + Number(delta)));
        return;
      }
      if (role.startsWith('slide:')) {
        const key = role.slice(6);
        const track = (target.closest('[data-part]') as SVGGElement).querySelector<SVGRectElement>('.mod-body');
        const width = track ? Number(track.getAttribute('width')) - 18 : 60;
        this.mode = { type: 'slide', partId, key, startX: e.clientX, startPos: this.control(partId, key), width };
        return;
      }
      if (role === 'joy') {
        const base = (target.closest('[data-part]') as SVGGElement).querySelector<SVGCircleElement>('circle[data-role="joy"]');
        this.mode = { type: 'joy', partId, cx: Number(base?.getAttribute('cx')), cy: Number(base?.getAttribute('cy')), moved: false };
        return;
      }
      if (role.startsWith('event:')) {
        const [, key, value] = role.split(':');
        this.events.onEvent(partId, key!, Number(value));
        this.flash(partEl as SVGGElement);
        return;
      }
      this.store.select({ kind: 'part', id: partId });
      const h = this.nearestHole(pt) ?? { col: p.col, row: p.row };
      this.store.beginTxn();
      this.mode = { type: 'drag', partId, dCol: h.col - p.col, dRow: BB_ROWS.indexOf(h.row) - BB_ROWS.indexOf(p.row), moved: false };
      return;
    }
    const wireId = target.closest('[data-wire]')?.getAttribute('data-wire');
    if (wireId) {
      this.store.select({ kind: 'wire', id: wireId });
      return;
    }
    const ep = endpointOfElement(target);
    if (ep) {
      const occ = this.store.occupant(ep);
      if (occ?.kind === 'wire') {
        this.store.select({ kind: 'wire', id: occ.wireId });
        return;
      }
      if (occ?.kind === 'leg') {
        this.store.select({ kind: 'part', id: occ.partId });
        return;
      }
      this.store.select(null);
      this.mode = { type: 'wire', from: ep, to: pt };
      this.renderGhost();
      this.events.onMode('wire');
      return;
    }
    // background: pan (a click without movement deselects)
    this.mode = { type: 'pan', startX: e.clientX, startY: e.clientY, viewX: this.view.x, viewY: this.view.y, moved: false };
  }

  private flash(g: SVGGElement): void {
    g.classList.add('flash');
    setTimeout(() => g.classList.remove('flash'), 150);
  }

  private onUp(_e: MouseEvent): void {
    const m = this.mode;
    if (m.type === 'press') {
      this.release(m.partId, m.key);
      this.mode = { type: 'idle' };
    } else if (m.type === 'drag') {
      this.store.endTxn();
      this.mode = { type: 'idle' };
    } else if (m.type === 'pot' || m.type === 'slide') {
      this.mode = { type: 'idle' };
    } else if (m.type === 'joy') {
      if (!m.moved) {
        // a click on the stick presses its switch briefly
        this.press(m.partId, 'sw');
        setTimeout(() => this.release(m.partId, 'sw'), 150);
      }
      this.setControl(m.partId, 'x', 0);
      this.setControl(m.partId, 'y', 0);
      this.mode = { type: 'idle' };
    } else if (m.type === 'pan') {
      if (!m.moved) this.store.select(null);
      this.mode = { type: 'idle' };
    }
  }

  /** keyboard shortcuts; the host decides when focus allows them */
  onKey(e: KeyboardEvent): boolean {
    const m = this.mode;
    if (e.key === 'Escape') {
      if (m.type !== 'idle') this.cancel();
      else this.store.select(null);
      return true;
    }
    if (e.key === '+' || e.key === '=') {
      this.zoomBy(1.2);
      return true;
    }
    if (e.key === '-' || e.key === '_') {
      this.zoomBy(1 / 1.2);
      return true;
    }
    if (e.key === '0') {
      this.zoomFit();
      return true;
    }
    if (e.key === 'r' || e.key === 'R') {
      if (m.type === 'place') {
        m.part.rotation = ((m.part.rotation + 90) % 360) as Rotation;
        m.ok = this.store.canPlace({ ...m.part, id: 'ghost' });
        this.renderGhost();
        return true;
      }
      if (this.store.selection?.kind === 'part') {
        this.store.rotatePart(this.store.selection.id);
        return true;
      }
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (this.store.selection) {
        this.store.deleteSelected();
        return true;
      }
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) {
      if (e.shiftKey) this.store.redo();
      else this.store.undo();
      return true;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || e.key === 'Y')) {
      this.store.redo();
      return true;
    }
    return false;
  }
}
