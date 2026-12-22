/**
 * HX711 24-bit load-cell ADC. Two wires: DT (data out, driven by the module)
 * and SCK (clock from the MCU). DT is low while a conversion is ready; the
 * MCU clocks 24 bits out MSB-first on SCK rising edges (two's complement),
 * then 1-3 extra pulses select the gain (ignored). After the 24th bit DT goes
 * high (busy) until the next conversion ~100 ms later (10 Hz rate).
 * raw = weight_g × 420 (0 g → 0), a plausible uncalibrated scale.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

const COUNTS_PER_GRAM = 420;
const CONVERSION_US = 100_000;

export function hx711(ctx: ModuleContext): ModuleBehaviour {
  let ready = true;
  let bit = 0; // bits already clocked out
  let value = 0; // the 24-bit two's complement sample being shifted out
  let cancel: (() => void) | null = null;

  const sample = (): number => {
    const raw = Math.max(-8_388_608, Math.min(8_388_607, Math.round(ctx.control('weight') * COUNTS_PER_GRAM)));
    return raw & 0xffffff;
  };

  const apply = (): void => {
    if (!ctx.powered()) {
      ctx.drive('DT', 'z');
      return;
    }
    if (!ready) ctx.drive('DT', 'high');
    else if (bit === 0) ctx.drive('DT', 'low');
    // while shifting, DT carries the current bit (set on the SCK edge)
  };

  const finish = (): void => {
    ready = false;
    bit = 0;
    ctx.drive('DT', 'high');
    cancel?.();
    cancel = ctx.after(CONVERSION_US * ctx.cyclesPerUs, () => {
      cancel = null;
      ready = true;
      bit = 0;
      apply();
    });
  };

  return {
    onLevel(leg, high) {
      if (!ctx.powered()) {
        apply();
        return;
      }
      if (leg !== 'SCK') return;
      if (!ready) return; // gain pulses / clocks while busy are ignored
      if (high) {
        if (bit === 0) value = sample();
        if (bit < 24) {
          const b = (value >> (23 - bit)) & 1;
          ctx.drive('DT', b ? 'high' : 'low');
          bit++;
        }
      } else if (bit >= 24) {
        finish();
      }
    },
    tick: () => apply(),
    dispose() {
      cancel?.();
    },
  };
}
