/**
 * Hobby servo: measures the HIGH pulse on the PWM leg (544–2400 µs = 0–180°, the Arduino Servo library's default range)
 * and moves the horn towards the target at ~0.17 s / 60°.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export function servo(ctx: ModuleContext): ModuleBehaviour {
  const us = ctx.cyclesPerUs;
  let rise = -1;
  let target = 90;
  let angle = 90;
  let lastPulseCycles = -1;
  let lastTick = ctx.now();
  return {
    onLevel(leg, high, cycles) {
      if (leg !== 'PWM') return;
      if (high) {
        rise = cycles;
        return;
      }
      if (rise < 0) return;
      const w = (cycles - rise) / us;
      rise = -1;
      if (w < 400 || w > 2700) return;
      target = Math.max(0, Math.min(180, ((w - 544) / 1856) * 180));
      lastPulseCycles = cycles;
    },
    tick() {
      const now = ctx.now();
      const dt = Math.max(0, (now - lastTick) / (ctx.cyclesPerUs * 1e6));
      lastTick = now;
      const powered = ctx.powered();
      const live = powered && lastPulseCycles >= 0 && now - lastPulseCycles < 100_000 * us;
      if (live) {
        const maxStep = (60 / 0.17) * dt; // deg per tick
        const d = target - angle;
        angle += Math.abs(d) <= maxStep ? d : Math.sign(d) * maxStep;
      }
      ctx.report({ angle: Math.round(angle * 10) / 10, target: Math.round(target), live, powered });
    },
  };
}
