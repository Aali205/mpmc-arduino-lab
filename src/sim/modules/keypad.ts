/**
 * 4×4 membrane keypad: a pressed key shorts its row line to its column line.
 * The Keypad library drives columns (or rows) low one at a time and reads the
 * other side with pull-ups, so for every pressed key we copy the driven
 * level across to the other line.
 */
import type { ModuleBehaviour, ModuleContext } from '../types';

export const KEYPAD_KEYS = [
  ['1', '2', '3', 'A'],
  ['4', '5', '6', 'B'],
  ['7', '8', '9', 'C'],
  ['*', '0', '#', 'D'],
];

export function keypad(ctx: ModuleContext): ModuleBehaviour {
  const rows = ['R1', 'R2', 'R3', 'R4'];
  const cols = ['C1', 'C2', 'C3', 'C4'];
  const apply = (): void => {
    const pressed: [number, number][] = [];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) if (ctx.pressed(`${r}${c}`)) pressed.push([r, c]);
    // release everything, then re-drive from the MCU-driven side of each pressed key
    for (const l of [...rows, ...cols]) ctx.drive(l, 'z');
    for (const [r, c] of pressed) {
      const rowPin = ctx.mcuPin(rows[r]!);
      const colPin = ctx.mcuPin(cols[c]!);
      // the side the MCU drives as an output is the source; the other side gets its level
      const rowLow = rowPin !== null && !ctx.level(rows[r]!) && !ctx.floating(rows[r]!);
      const colLow = colPin !== null && !ctx.level(cols[c]!) && !ctx.floating(cols[c]!);
      if (rowLow) ctx.drive(cols[c]!, 'low');
      else if (colLow) ctx.drive(rows[r]!, 'low');
    }
    ctx.report({ pressed: pressed.map(([r, c]) => KEYPAD_KEYS[r]![c]) });
  };
  return {
    onLevel: () => apply(),
    tick: () => apply(),
  };
}
