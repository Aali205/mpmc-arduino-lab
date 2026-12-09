/**
 * Workbench controller: turns mouse/keyboard events on the SVG canvas into
 * store mutations (place / move / rotate / delete parts, draw wires) and
 * live bench inputs (press a button, turn a pot). Rendering is a full
 * re-draw of the dynamic layers on each change; LED brightness is patched
 * in place because it changes 20 times a second.
 */
import { BB_COLS, BB_ROWS, BOARD, PITCH, VIEW, holeXY, type BbRow, type Endpoint } from '../../circuit/geometry';
import { DEFAULT_BENCH, type BenchState, type LedColor, type Part, type PartKind, type Rotation, type WireColor } from '../../circuit/parts';
import { el, endpointOfElement, renderGhostWire, renderPart, renderStatic, renderWire } from './draw';
import type { WorkbenchStore } from './store';

type Mode =
  | { type: 'idle' }
  | { type: 'place'; part: Omit<Part, 'id'>; ok: boolean; visible: boolean }
  | { type: 'wire'; from: Endpoint; to: { x: number; y: number } }
  | { type: 'drag'; partId: string; dCol: number; dRow: number; moved: boolean }
  | { type: 'pot'; partId: string; startY: number; startPos: number }
  | { type: 'press'; partId: string };

export interface WorkbenchEvents {
  onBench(bench: BenchState): void;
  onMode(mode: string): void;
}

export class Workbench {
  readonly svg: SVGSVGElement;
  private staticLayer = el('g', { class: 'layer-static' });
  private wireLayer = el('g', { class: 'layer-wires' });
  private partLayer = el('g', { class: 'layer-parts' });
  private ghostLayer = el('g', { class: 'layer-ghost' });
  private mode: Mode = { type: 'idle' };
  bench: BenchState = { ...DEFAULT_BENCH, pressed: [], potPosition: {} };
  wireColor: WireColor = 'red';
  private brightness = new Map<string, number>();
  private issues = new Set<string>();

  constructor(
    svg: SVGSVGElement,
    readonly store: WorkbenchStore,
    private readonly events: WorkbenchEvents,
  ) {
    this.svg = svg;
    svg.setAttribute('viewBox', `0 0 ${VIEW.width} ${VIEW.height}`);
    svg.append(this.staticLayer, this.wireLayer, this.partLayer, this.ghostLayer);
    renderStatic(this.staticLayer);
    store.onChange(() => this.render());
    this.bind();
    this.render();
  }

  // ---------------------------------------------------------------- public
  beginPlace(kind: PartKind, params: { value?: number; color?: LedColor } = {}): void {
    const p: Omit<Part, 'id'> = { kind, col: 1, row: kind === 'button' ? 'e' : 'c', rotation: 0, params: { ...params } };
    this.mode = { type: 'place', part: p, ok: false, visible: false };
    this.store.select(null);
    this.renderGhost();
    this.events.onMode('place');
  }

  cancel(): void {
    if (this.mode.type === 'press') this.release(this.mode.partId);
    this.mode = { type: 'idle' };
    this.renderGhost();
    this.events.onMode('idle');
  }

  /** LED id → brightness; patched in place */
  setBrightness(map: Record<string, number>): void {
    for (const [id, b] of Object.entries(map)) {
      this.brightness.set(id, b);
      const g = this.partLayer.querySelector(`[data-part="${id}"]`);
      if (!g) continue;
      const glow = g.querySelector<SVGCircleElement>('.led-glow');
      const body = g.querySelector<SVGPathElement>('.led-body');
      const bb = Math.max(0, Math.min(1, b));
      if (glow) glow.style.opacity = (0.75 * bb).toFixed(3);
      if (body) body.style.fillOpacity = (0.35 + 0.65 * bb).toFixed(3);
    }
  }

  setIssues(ids: string[]): void {
    this.issues = new Set(ids);
    this.render();
  }

  /** press / release the first button on the board (keyboard shortcut) */
  pressAnyButton(down: boolean): void {
    const btn = this.store.circuit.parts.find((p) => p.kind === 'button');
    if (!btn) return;
    if (down) this.press(btn.id);
    else this.release(btn.id);
  }

  setRoomLight(v: number): void {
    this.bench = { ...this.bench, roomLight: Math.max(0, Math.min(1, v)) };
    this.events.onBench(this.bench);
  }

  // ---------------------------------------------------------------- rendering
  render(): void {
    const sel = this.store.selection;
    this.wireLayer.replaceChildren(...this.store.circuit.wires.map((w) => renderWire(w, sel?.kind === 'wire' && sel.id === w.id)));
    const pressed = new Set(this.bench.pressed);
    this.partLayer.replaceChildren(
      ...this.store.circuit.parts.map((p) =>
        renderPart(p, {
          selected: sel?.kind === 'part' && sel.id === p.id,
          pressed: pressed.has(p.id),
          potPos: this.bench.potPosition[p.id] ?? 0.5,
          brightness: this.brightness.get(p.id) ?? 0,
          issue: this.issues.has(p.id),
        }),
      ),
    );
    this.renderGhost();
  }

  private renderGhost(): void {
    this.ghostLayer.replaceChildren();
    const m = this.mode;
    if (m.type === 'place' && m.visible) {
      this.ghostLayer.append(renderPart({ ...m.part, id: 'ghost' }, { ghost: m.ok ? 'ok' : 'bad' }));
    } else if (m.type === 'wire') {
      this.ghostLayer.append(renderGhostWire(m.from, m.to, this.wireColor));
    }
  }

  // ---------------------------------------------------------------- helpers
  private svgPoint(ev: MouseEvent): { x: number; y: number } {
    const ctm = this.svg.getScreenCTM();
    if (!ctm) return { x: 0, y: 0 };
    const pt = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(ctm.inverse());
    return { x: pt.x, y: pt.y };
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

  private press(partId: string): void {
    if (this.bench.pressed.includes(partId)) return;
    this.bench = { ...this.bench, pressed: [...this.bench.pressed, partId] };
    this.events.onBench(this.bench);
    this.render();
  }

  private release(partId: string): void {
    if (!this.bench.pressed.includes(partId)) return;
    this.bench = { ...this.bench, pressed: this.bench.pressed.filter((id) => id !== partId) };
    this.events.onBench(this.bench);
    this.render();
  }

  private setPot(partId: string, pos: number): void {
    const v = Math.max(0, Math.min(1, pos));
    this.bench = { ...this.bench, potPosition: { ...this.bench.potPosition, [partId]: v } };
    this.events.onBench(this.bench);
    this.render();
  }

  // ---------------------------------------------------------------- events
  private bind(): void {
    const svg = this.svg;
    svg.addEventListener('contextmenu', (e) => e.preventDefault());
    svg.addEventListener('mousemove', (e) => this.onMove(e));
    svg.addEventListener('mousedown', (e) => this.onDown(e));
    window.addEventListener('mouseup', (e) => this.onUp(e));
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
      default:
        break;
    }
  }

  private onDown(e: MouseEvent): void {
    if (e.button !== 0) {
      if (this.mode.type !== 'idle') this.cancel();
      return;
    }
    const target = e.target as Element;
    const pt = this.svgPoint(e);
    const m = this.mode;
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
      const role = target.closest('[data-role]')?.getAttribute('data-role');
      if (role === 'cap' && p.kind === 'button') {
        this.press(partId);
        this.mode = { type: 'press', partId };
        return;
      }
      if (role === 'knob' && p.kind === 'pot') {
        this.mode = { type: 'pot', partId, startY: e.clientY, startPos: this.bench.potPosition[partId] ?? 0.5 };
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
    this.store.select(null);
  }

  private onUp(_e: MouseEvent): void {
    const m = this.mode;
    if (m.type === 'press') {
      this.release(m.partId);
      this.mode = { type: 'idle' };
    } else if (m.type === 'drag') {
      this.store.endTxn();
      this.mode = { type: 'idle' };
    } else if (m.type === 'pot') {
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
