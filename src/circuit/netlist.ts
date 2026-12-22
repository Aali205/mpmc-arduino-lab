/**
 * Netlist: union-find over electrical nodes (breadboard strips, rails,
 * Arduino pins). Wires and internal part shorts merge nodes; part legs
 * attach to nodes. The power rails are tied to the Arduino 5V/GND by the
 * bench itself (fixed wires drawn on the canvas).
 */
import { DEFAULT_BOARD, type BoardKind } from './boards';
import { arduinoPinNumber, nodeIdOf, pinNodeId } from './geometry';
import { legEndpoints, PART_DEFS, type Circuit, type Part } from './parts';

/** rails are wired to the board by the bench */
export const RAIL_POWER: [string, string][] = [
  ['rail:T+', 'pin:5V'],
  ['rail:B+', 'pin:5V'],
  ['rail:T-', 'pin:GND'],
  ['rail:B-', 'pin:GND'],
];

export interface LegRef {
  part: Part;
  leg: string;
}

export interface Net {
  id: number;
  nodes: string[];
  /** Arduino pins on this net ('D13', 'A0', '5V', 'GND', ...) */
  pins: string[];
  legs: LegRef[];
}

export class Netlist {
  private parent = new Map<string, string>();
  readonly nets: Net[] = [];
  private netOfNode = new Map<string, number>();
  private legNet = new Map<string, number>();

  readonly board: BoardKind;

  constructor(readonly circuit: Circuit) {
    this.board = circuit.board ?? DEFAULT_BOARD;
    const board = this.board;
    for (const [a, b] of RAIL_POWER) this.union(a, b);
    for (const w of circuit.wires) this.union(nodeIdOf(w.from, board), nodeIdOf(w.to, board));
    for (const p of circuit.parts) {
      const legs = legEndpoints(p);
      const nodeOfLeg = new Map<string, string>();
      for (const l of legs) {
        if (!l.endpoint) continue;
        const n = nodeIdOf(l.endpoint, board);
        this.find(n);
        nodeOfLeg.set(l.name, n);
      }
      for (const [x, y] of PART_DEFS[p.kind]?.internalShorts ?? []) {
        const nx = nodeOfLeg.get(x);
        const ny = nodeOfLeg.get(y);
        if (nx && ny) this.union(nx, ny);
      }
    }
    // Build the net table.
    const byRoot = new Map<string, Net>();
    for (const node of this.parent.keys()) {
      const root = this.find(node);
      let net = byRoot.get(root);
      if (!net) {
        net = { id: this.nets.length, nodes: [], pins: [], legs: [] };
        this.nets.push(net);
        byRoot.set(root, net);
      }
      net.nodes.push(node);
      this.netOfNode.set(node, net.id);
      if (node.startsWith('pin:')) net.pins.push(node.slice(4));
    }
    for (const p of circuit.parts) {
      for (const l of legEndpoints(p)) {
        if (!l.endpoint) continue;
        const id = this.netOfNode.get(nodeIdOf(l.endpoint, board))!;
        this.nets[id]!.legs.push({ part: p, leg: l.name });
        this.legNet.set(`${p.id}/${l.name}`, id);
      }
    }
  }

  private find(x: string): string {
    let p = this.parent.get(x);
    if (p === undefined) {
      this.parent.set(x, x);
      return x;
    }
    while (p !== x) {
      const gp: string = this.parent.get(p) ?? p;
      this.parent.set(x, gp);
      x = p;
      p = gp;
    }
    return x;
  }

  private union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }

  /** Net id of an electrical node, or -1 if nothing touches it. */
  netOf(nodeId: string): number {
    return this.netOfNode.get(nodeId) ?? -1;
  }

  netOfPin(pinName: string): number {
    return this.netOf(pinNodeId(pinName, this.board));
  }

  netOfLeg(partId: string, leg: string): number {
    return this.legNet.get(`${partId}/${leg}`) ?? -1;
  }

  net(id: number): Net {
    const n = this.nets[id];
    if (!n) throw new Error(`no net ${id}`);
    return n;
  }

  isGround(netId: number): boolean {
    return netId >= 0 && this.net(netId).pins.includes('GND');
  }

  is5V(netId: number): boolean {
    return netId >= 0 && this.net(netId).pins.includes('5V');
  }

  /** Arduino pin numbers (0..69) on a net */
  arduinoPinsOn(netId: number): number[] {
    if (netId < 0) return [];
    return this.net(netId)
      .pins.map((p) => arduinoPinNumber(p, this.board))
      .filter((n): n is number => n !== null);
  }
}
