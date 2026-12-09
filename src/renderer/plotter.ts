/**
 * Pin plotter: the last 6 seconds of each watched pin as 0..255 (duty × 255
 * for outputs, volts / 5 × 255 for inputs), drawn on a canvas.
 */
export interface PlotSeries {
  pin: number;
  label: string;
  color: string;
}

const WINDOW_S = 6;

export class PinPlotter {
  private ctx: CanvasRenderingContext2D;
  private data = new Map<number, { t: number; v: number }[]>();
  private series: PlotSeries[] = [];
  private raf = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
    new ResizeObserver(() => this.draw()).observe(canvas);
  }

  setSeries(series: PlotSeries[]): void {
    this.series = series;
    this.data = new Map(series.map((s) => [s.pin, []]));
    this.draw();
  }

  clear(): void {
    for (const d of this.data.values()) d.length = 0;
    this.draw();
  }

  /** append samples at simulated time t (seconds) */
  push(t: number, values: Map<number, number>): void {
    for (const s of this.series) {
      const v = values.get(s.pin);
      if (v === undefined) continue;
      const arr = this.data.get(s.pin)!;
      arr.push({ t, v });
      while (arr.length && arr[0]!.t < t - WINDOW_S - 1) arr.shift();
    }
    if (!this.raf) this.raf = requestAnimationFrame(() => this.draw());
  }

  private draw(): void {
    this.raf = 0;
    const { canvas, ctx } = this;
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const padL = 30;
    const padR = 8;
    const padT = 8;
    const padB = 18;
    const pw = w - padL - padR;
    const ph = h - padT - padB;
    // grid
    ctx.strokeStyle = 'rgba(143,163,192,0.18)';
    ctx.fillStyle = 'rgba(143,163,192,0.8)';
    ctx.font = '10px system-ui, sans-serif';
    ctx.lineWidth = 1;
    for (const yv of [0, 64, 128, 192, 255]) {
      const y = padT + ph - (yv / 255) * ph;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + pw, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(String(yv), padL - 4, y + 3);
    }
    let tNow = 0;
    for (const arr of this.data.values()) if (arr.length) tNow = Math.max(tNow, arr[arr.length - 1]!.t);
    for (let s = 0; s <= WINDOW_S; s++) {
      const x = padL + pw - (s / WINDOW_S) * pw;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + ph);
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillText(s === 0 ? 'now' : `-${s}s`, x, h - 5);
    }
    // series
    for (const s of this.series) {
      const arr = this.data.get(s.pin) ?? [];
      if (!arr.length) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      let started = false;
      for (const p of arr) {
        const x = padL + pw - ((tNow - p.t) / WINDOW_S) * pw;
        const y = padT + ph - (Math.max(0, Math.min(255, p.v)) / 255) * ph;
        if (x < padL) continue;
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    // legend
    let lx = padL + 6;
    ctx.textAlign = 'left';
    for (const s of this.series) {
      ctx.fillStyle = s.color;
      ctx.fillRect(lx, padT + 2, 10, 3);
      ctx.fillStyle = 'rgba(230,237,247,0.9)';
      ctx.fillText(s.label, lx + 13, padT + 7);
      lx += 13 + ctx.measureText(s.label).width + 12;
    }
  }
}
