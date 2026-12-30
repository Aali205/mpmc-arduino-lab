/**
 * The workbench's circuit state: parts, wires, hole occupancy, undo/redo.
 * Pure data; the canvas renders it and the worker simulates it.
 */
import type { BoardKind } from '../../circuit/boards';
import { endpointKey, isValidHole, type Endpoint } from '../../circuit/geometry';
import { legEndpoints, partFits, type Circuit, type Part, type Rotation, type Wire, type WireColor } from '../../circuit/parts';

export type Occupant = { kind: 'leg'; partId: string; leg: string } | { kind: 'wire'; wireId: string };

export type Selection = { kind: 'part'; id: string } | { kind: 'wire'; id: string } | null;

const MAX_HISTORY = 100;

export class WorkbenchStore {
  circuit: Circuit = { parts: [], wires: [] };
  selection: Selection = null;
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners = new Set<() => void>();
  private nextId = 1;
  /** snapshot taken at the start of a drag; pushed once at the end if anything changed */
  private txn: string | null = null;

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  newId(prefix: string): string {
    // keep ids unique even after loading a circuit with its own ids
    let id: string;
    do id = `${prefix}${this.nextId++}`;
    while (this.circuit.parts.some((p) => p.id === id) || this.circuit.wires.some((w) => w.id === id));
    return id;
  }

  // ---------------------------------------------------------------- history
  private push(): void {
    if (this.txn !== null) return; // inside a drag: one history entry at endTxn()
    this.undoStack.push(JSON.stringify(this.circuit));
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  beginTxn(): void {
    this.txn = JSON.stringify(this.circuit);
  }

  endTxn(): void {
    const before = this.txn;
    this.txn = null;
    if (before !== null && before !== JSON.stringify(this.circuit)) {
      this.undoStack.push(before);
      if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
      this.redoStack = [];
    }
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  undo(): void {
    const s = this.undoStack.pop();
    if (s === undefined) return;
    this.redoStack.push(JSON.stringify(this.circuit));
    this.circuit = JSON.parse(s) as Circuit;
    this.selection = null;
    this.emit();
  }

  redo(): void {
    const s = this.redoStack.pop();
    if (s === undefined) return;
    this.undoStack.push(JSON.stringify(this.circuit));
    this.circuit = JSON.parse(s) as Circuit;
    this.selection = null;
    this.emit();
  }

  // ---------------------------------------------------------------- queries
  occupancy(ignore?: { partId?: string; wireId?: string }): Map<string, Occupant> {
    const m = new Map<string, Occupant>();
    for (const p of this.circuit.parts) {
      if (p.id === ignore?.partId) continue;
      for (const l of legEndpoints(p)) if (l.endpoint) m.set(endpointKey(l.endpoint), { kind: 'leg', partId: p.id, leg: l.name });
    }
    for (const w of this.circuit.wires) {
      if (w.id === ignore?.wireId) continue;
      m.set(endpointKey(w.from), { kind: 'wire', wireId: w.id });
      m.set(endpointKey(w.to), { kind: 'wire', wireId: w.id });
    }
    return m;
  }

  occupant(e: Endpoint): Occupant | null {
    return this.occupancy().get(endpointKey(e)) ?? null;
  }

  /** Can this part sit here: all legs on the board and on free holes? */
  canPlace(part: Part): boolean {
    if (!isValidHole(part.col, part.row) || !partFits(part)) return false;
    const occ = this.occupancy({ partId: part.id });
    return legEndpoints(part).every((l) => l.endpoint && !occ.has(endpointKey(l.endpoint)));
  }

  canWire(from: Endpoint, to: Endpoint, ignoreWireId?: string): boolean {
    if (endpointKey(from) === endpointKey(to)) return false;
    const occ = this.occupancy(ignoreWireId ? { wireId: ignoreWireId } : undefined);
    return !occ.has(endpointKey(from)) && !occ.has(endpointKey(to));
  }

  part(id: string): Part | undefined {
    return this.circuit.parts.find((p) => p.id === id);
  }

  wire(id: string): Wire | undefined {
    return this.circuit.wires.find((w) => w.id === id);
  }

  // ---------------------------------------------------------------- mutations
  addPart(part: Omit<Part, 'id'>): Part | null {
    const p: Part = { ...part, id: this.newId(part.kind) };
    if (!this.canPlace(p)) return null;
    this.push();
    this.circuit.parts.push(p);
    this.selection = { kind: 'part', id: p.id };
    this.emit();
    return p;
  }

  movePart(id: string, col: number, row: Part['row'], rotation?: Rotation): boolean {
    const p = this.part(id);
    if (!p) return false;
    const moved: Part = { ...p, col, row, rotation: rotation ?? p.rotation };
    if (!this.canPlace(moved)) return false;
    if (moved.col === p.col && moved.row === p.row && moved.rotation === p.rotation) return true;
    this.push();
    Object.assign(p, moved);
    this.emit();
    return true;
  }

  rotatePart(id: string): boolean {
    const p = this.part(id);
    if (!p) return false;
    const next = (((p.rotation + 90) % 360) as Rotation);
    // try the rotation in place, then nudged so it still fits on the board
    for (const [dc, dr] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const rows = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'] as const;
      const ri = rows.indexOf(p.row) + dr;
      const row = rows[ri];
      if (!row) continue;
      if (this.movePart(id, p.col + dc, row, next)) return true;
    }
    return false;
  }

  /** change one option of a placed part (HC-05 name …) */
  setParam(id: string, key: string, value: string | number): boolean {
    const p = this.part(id);
    if (!p || p.params[key] === value) return false;
    this.push();
    p.params[key] = value;
    this.emit();
    return true;
  }

  removePart(id: string): void {
    if (!this.part(id)) return;
    this.push();
    this.circuit.parts = this.circuit.parts.filter((p) => p.id !== id);
    if (this.selection?.kind === 'part' && this.selection.id === id) this.selection = null;
    this.emit();
  }

  setBurned(ids: string[]): void {
    let changed = false;
    for (const p of this.circuit.parts) {
      if (ids.includes(p.id) && !p.burned) {
        p.burned = true;
        changed = true;
      }
    }
    if (changed) this.emit();
  }

  /** Replace a burned LED with a fresh one of the same colour. */
  replaceBurned(id: string): void {
    const p = this.part(id);
    if (!p?.burned) return;
    this.push();
    delete p.burned;
    this.emit();
  }

  addWire(from: Endpoint, to: Endpoint, color: WireColor): Wire | null {
    if (!this.canWire(from, to)) return null;
    this.push();
    const w: Wire = { id: this.newId('w'), from, to, color };
    this.circuit.wires.push(w);
    this.selection = { kind: 'wire', id: w.id };
    this.emit();
    return w;
  }

  removeWire(id: string): void {
    if (!this.wire(id)) return;
    this.push();
    this.circuit.wires = this.circuit.wires.filter((w) => w.id !== id);
    if (this.selection?.kind === 'wire' && this.selection.id === id) this.selection = null;
    this.emit();
  }

  recolorWire(id: string, color: WireColor): void {
    const w = this.wire(id);
    if (!w || w.color === color) return;
    this.push();
    w.color = color;
    this.emit();
  }

  select(sel: Selection): void {
    if (JSON.stringify(sel) === JSON.stringify(this.selection)) return;
    this.selection = sel;
    this.emit();
  }

  deleteSelected(): void {
    if (!this.selection) return;
    if (this.selection.kind === 'part') this.removePart(this.selection.id);
    else this.removeWire(this.selection.id);
  }

  clear(): void {
    if (!this.circuit.parts.length && !this.circuit.wires.length) return;
    this.push();
    this.circuit = { parts: [], wires: [], ...(this.circuit.board ? { board: this.circuit.board } : {}) };
    this.selection = null;
    this.emit();
  }

  /** change the Arduino on the bench; wires to pins that do not exist on the new board are dropped */
  setBoard(board: BoardKind, keepsPin: (name: string) => boolean): void {
    if ((this.circuit.board ?? 'mega') === board) return;
    this.push();
    this.circuit.board = board;
    this.circuit.wires = this.circuit.wires.filter((w) => (w.from.type !== 'pin' || keepsPin(w.from.name)) && (w.to.type !== 'pin' || keepsPin(w.to.name)));
    this.selection = null;
    this.emit();
  }

  replace(circuit: Circuit): void {
    this.push();
    this.circuit = JSON.parse(JSON.stringify(circuit)) as Circuit;
    this.selection = null;
    this.emit();
  }
}
