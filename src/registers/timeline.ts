/**
 * The timeline of a program run: every executed instruction is kept as a
 * StepRecord, so the student can step back and forward, jump to any step and
 * play at a chosen pace. Stepping back restores the registers and undoes the
 * memory/port writes of the record; stepping forward over a known record
 * re-applies it without executing again, so the history is exact.
 */
import { assemble, type Program } from './assembler';
import { Cpu, cloneRegs, type Regs, type StepRecord } from './cpu';

/** safety net for programs that never halt */
export const MAX_STEPS = 20_000;

export interface TimelineState {
  regs: Regs;
  /** number of records applied (0 = freshly loaded) */
  cursor: number;
  /** total records executed so far */
  length: number;
  /** the record that produced the current state (undefined at cursor 0) */
  last?: StepRecord;
  /** the instruction that will run next (undefined when halted or unloaded) */
  next?: { pc: number; text: string; line?: number };
  halted: boolean;
  loaded: boolean;
  /** hit MAX_STEPS */
  overflow: boolean;
  tstates: number;
}

export class Timeline {
  readonly cpu = new Cpu();
  program: Program | null = null;
  records: StepRecord[] = [];
  cursor = 0;
  overflow = false;
  /** memory the user preloaded (experiment data) so a reload keeps it */
  preload: { addr: number; bytes: number[] }[] = [];
  private listeners: (() => void)[] = [];

  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  /** assemble and load; returns the program (with errors if any). Memory outside the program is cleared. */
  load(source: string, startPc?: number): Program {
    const p = assemble(source);
    this.stop();
    this.cpu.mem.fill(0);
    this.cpu.ports.fill(0);
    this.cpu.reset();
    this.records = [];
    this.cursor = 0;
    this.overflow = false;
    this.program = p;
    this.cpu.labelAt = (a) => p.labelAt.get(a);
    for (const blk of this.preload) blk.bytes.forEach((b, i) => (this.cpu.mem[(blk.addr + i) & 0xffff] = b));
    if (!p.errors.length) {
      for (const blk of p.image) blk.bytes.forEach((b, i) => (this.cpu.mem[(blk.addr + i) & 0xffff] = b));
      this.cpu.r.pc = startPc ?? p.entry;
    }
    this.emit();
    return p;
  }

  /** memory the user set by hand (keeps it across reloads) */
  setPreload(blocks: { addr: number; bytes: number[] }[]): void {
    this.preload = blocks;
  }

  get loaded(): boolean {
    return this.program !== null && this.program.errors.length === 0;
  }

  private apply(rec: StepRecord): void {
    this.cpu.r = cloneRegs(rec.after);
    for (const w of rec.mem) this.cpu.mem[w.addr] = w.after;
    for (const w of rec.ports) this.cpu.ports[w.port] = w.after;
  }

  private revert(rec: StepRecord): void {
    this.cpu.r = cloneRegs(rec.before);
    for (let i = rec.mem.length - 1; i >= 0; i--) {
      const w = rec.mem[i]!;
      this.cpu.mem[w.addr] = w.before;
    }
    for (let i = rec.ports.length - 1; i >= 0; i--) {
      const w = rec.ports[i]!;
      this.cpu.ports[w.port] = w.before;
    }
  }

  /** one step forward; false when nothing can run */
  stepForward(silent = false): boolean {
    if (!this.loaded) return false;
    if (this.cursor < this.records.length) {
      this.apply(this.records[this.cursor]!);
      this.cursor++;
      if (!silent) this.emit();
      return true;
    }
    if (this.cpu.r.halted || this.overflow) return false;
    if (this.records.length >= MAX_STEPS) {
      this.overflow = true;
      this.stop();
      if (!silent) this.emit();
      return false;
    }
    const rec = this.cpu.step();
    this.records.push(rec);
    this.cursor++;
    if (!silent) this.emit();
    return true;
  }

  stepBack(silent = false): boolean {
    if (this.cursor === 0) return false;
    this.cursor--;
    this.revert(this.records[this.cursor]!);
    if (!silent) this.emit();
    return true;
  }

  /** jump to step n; steps past the recorded history are executed on the way */
  goTo(n: number): void {
    n = Math.max(0, Math.min(n, MAX_STEPS));
    while (this.cursor > n) this.stepBack(true);
    while (this.cursor < n && this.stepForward(true)) {
      /* run */
    }
    this.emit();
  }

  /** run until HLT (or the step cap) */
  runToEnd(): void {
    this.stop();
    let guard = MAX_STEPS + 1;
    while (guard-- > 0 && this.stepForward(true)) {
      /* run */
    }
    this.emit();
  }

  // ---- play
  private timer: ReturnType<typeof setInterval> | null = null;
  intervalMs = 1000;

  get playing(): boolean {
    return this.timer !== null;
  }

  play(): void {
    if (this.timer) return;
    if (!this.stepForward()) return;
    this.timer = setInterval(() => {
      if (!this.stepForward()) this.stop();
    }, this.intervalMs);
    this.emit();
  }

  setInterval(ms: number): void {
    this.intervalMs = ms;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        if (!this.stepForward()) this.stop();
      }, this.intervalMs);
    }
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
    this.emit();
  }

  /** a memory or port edit at the current cursor; the redo history no longer holds */
  truncate(): void {
    this.records.length = this.cursor;
    this.overflow = false;
    this.cpu.r.halted = false;
    this.emit();
  }

  state(): TimelineState {
    const r = this.cpu.r;
    const st: TimelineState = {
      regs: cloneRegs(r),
      cursor: this.cursor,
      length: this.records.length,
      halted: r.halted,
      loaded: this.loaded,
      overflow: this.overflow,
      tstates: this.records.slice(0, this.cursor).reduce((s, x) => s + x.tstates, 0),
    };
    if (this.cursor > 0) st.last = this.records[this.cursor - 1]!;
    if (this.loaded && !r.halted) {
      const next = this.records[this.cursor];
      const pc = r.pc;
      const line = this.program?.lineAt.get(pc);
      const nx: TimelineState['next'] = { pc, text: next ? next.text : this.peekText(pc) };
      if (line !== undefined) nx.line = line;
      st.next = nx;
    }
    return st;
  }

  private peekText(pc: number): string {
    const l = this.program?.listing.find((x) => x.addr === pc && x.op);
    if (l?.op) return l.text.replace(/;.*$/, '').replace(/^[A-Za-z?@_][A-Za-z0-9?@_]*:\s*/, '').trim();
    return '';
  }
}
