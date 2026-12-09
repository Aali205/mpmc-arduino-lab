/**
 * Buzzer sound through Web Audio: one square-wave oscillator per sounding
 * buzzer, started/stopped as the worker reports tone frequencies.
 */
export class BuzzerAudio {
  private ctx: AudioContext | null = null;
  private voices = new Map<string, { osc: OscillatorNode; gain: GainNode; hz: number }>();
  private _enabled = true;

  get enabled(): boolean {
    return this._enabled;
  }

  setEnabled(on: boolean): void {
    this._enabled = on;
    if (!on) this.silenceAll();
  }

  /** Apply the latest buzzer id → Hz report. */
  update(tones: Record<string, number>): void {
    if (!this._enabled) return;
    for (const [id, hz] of Object.entries(tones)) {
      const v = this.voices.get(id);
      if (hz > 0) {
        if (!v) this.startVoice(id, hz);
        else if (Math.abs(v.hz - hz) > 1) {
          v.osc.frequency.setValueAtTime(hz, this.ctx!.currentTime);
          v.hz = hz;
        }
      } else if (v) {
        this.stopVoice(id);
      }
    }
    for (const id of [...this.voices.keys()]) if (!(id in tones)) this.stopVoice(id);
  }

  silenceAll(): void {
    for (const id of [...this.voices.keys()]) this.stopVoice(id);
  }

  private startVoice(id: string, hz: number): void {
    this.ctx ??= new AudioContext();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = hz;
    const gain = this.ctx.createGain();
    gain.gain.value = 0.0001;
    gain.gain.exponentialRampToValueAtTime(0.08, this.ctx.currentTime + 0.01);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start();
    this.voices.set(id, { osc, gain, hz });
  }

  private stopVoice(id: string): void {
    const v = this.voices.get(id);
    if (!v || !this.ctx) return;
    const t = this.ctx.currentTime;
    v.gain.gain.cancelScheduledValues(t);
    v.gain.gain.setValueAtTime(v.gain.gain.value, t);
    v.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
    v.osc.stop(t + 0.03);
    this.voices.delete(id);
  }
}
