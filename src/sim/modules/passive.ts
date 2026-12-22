/**
 * Parts that are purely resistive (switches, slide pot, thermistor) but carry
 * UI controls. They are solved by src/circuit/solver.ts; the bus must NOT own
 * their nets, so this behaviour registers nothing. (The bus only owns nets of
 * kinds listed in MODULES — these kinds are listed so the UI shows their
 * controls, hence this empty behaviour, and bus.ts skips passive kinds.)
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export const PASSIVE_KINDS = new Set(['slide-switch', 'tilt-switch', 'dip-switch-8', 'slide-pot', 'ntc']);

export function passiveControlled(_ctx: ModuleContext): ModuleBehaviour {
  return {};
}
