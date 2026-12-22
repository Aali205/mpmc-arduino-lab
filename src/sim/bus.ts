/**
 * The digital/analog bus between the emulated MCU and the module behaviours.
 *
 * Nets that carry a module leg are resolved here, cycle by cycle, instead of
 * by the resistive solver: an MCU output pin or a module drive sets the level,
 * a pull-up (MCU, resistor to 5V, or the module's own) wins when nobody
 * drives, otherwise the net floats. Level changes reach MCU input pins
 * immediately and the modules whose legs share the net.
 *
 * The hardware I2C and SPI peripherals of the MCU are routed to the slaves
 * whose legs are wired to the board's SDA/SCL and SCK/MOSI/MISO pins.
 */
import { PinState } from 'avr8js';
import { analogChannelOf, boardDef } from '../circuit/boards';
import { nodeIdOf, pinNodeId } from '../circuit/geometry';
import type { Netlist } from '../circuit/netlist';
import { PART_DEFS, controlValue, legEndpoints, type BenchState, type Circuit, type Part } from '../circuit/parts';
import type { SimBoard } from '../emulator/simBoard';
import { PASSIVE_KINDS } from './modules/passive';
import { MODULES } from './registry';
import type { Drive, ModuleBehaviour, ModuleContext } from './types';

interface Net {
  id: number;
  mcuPins: number[];
  /** legs on this net: partId → leg names */
  legs: { part: Part; leg: string }[];
  /** static pull from resistors / module pull-ups */
  pull: 'up' | 'down' | null;
  level: boolean;
  floating: boolean;
  /** module drives keyed by "partId/leg" */
  drives: Map<string, Drive>;
  analogVolts: number | null;
}

export interface BusEvent {
  partId: string;
  key: string;
  value: number;
}

export class Bus {
  private nets = new Map<number, Net>();
  private legNet = new Map<string, number>();
  private modules = new Map<string, { part: Part; beh: ModuleBehaviour; ctx: ModuleContext }>();
  private unsub: (() => void)[] = [];
  private reports = new Map<string, Record<string, unknown>>();
  /** per part: key → values queued by sendToUi, attached to the next takeReports() */
  private outbox = new Map<string, Record<string, number[]>>();
  private pending = new Map<string, BusEvent[]>();
  /** pins whose level the bus owns (the solver's answer for them is ignored) */
  readonly ownedPins = new Set<number>();
  private disposed = false;

  constructor(
    private readonly board: SimBoard,
    private readonly netlist: Netlist,
    private readonly circuit: Circuit,
    private bench: BenchState,
  ) {
    const kind = netlist.board;
    const vccNet = netlist.netOfPin('5V');
    const v33Net = netlist.netOfPin('3V3');
    const gndNet = netlist.netOfPin('GND');
    // 1. nets with module legs
    for (const p of circuit.parts) {
      if (!MODULES[p.kind] || PASSIVE_KINDS.has(p.kind)) continue;
      const passiveLegs = PART_DEFS[p.kind]?.module?.passiveLegs ?? [];
      for (const l of legEndpoints(p)) {
        if (!l.endpoint || passiveLegs.includes(l.name)) continue;
        const id = netlist.netOf(nodeIdOf(l.endpoint, kind));
        if (id < 0) continue;
        this.legNet.set(`${p.id}/${l.name}`, id);
        let net = this.nets.get(id);
        if (!net) {
          net = { id, mcuPins: netlist.arduinoPinsOn(id), legs: [], pull: null, level: false, floating: true, drives: new Map(), analogVolts: null };
          this.nets.set(id, net);
        }
        net.legs.push({ part: p, leg: l.name });
      }
    }
    // 2. static pulls: resistor to 5V / GND, module internal pull-ups, power nets
    for (const net of this.nets.values()) {
      if (net.id === vccNet || net.id === v33Net) net.pull = 'up';
      else if (net.id === gndNet) net.pull = 'down';
      for (const p of circuit.parts) {
        if (p.kind !== 'resistor') continue;
        const a = netlist.netOfLeg(p.id, '1');
        const b = netlist.netOfLeg(p.id, '2');
        const other = a === net.id ? b : b === net.id ? a : -1;
        if (other < 0) continue;
        if (other === vccNet || other === v33Net) net.pull = net.pull ?? 'up';
        else if (other === gndNet) net.pull = net.pull ?? 'down';
      }
      for (const { part, leg } of net.legs) {
        if (PART_DEFS[part.kind]?.module?.pullup?.includes(leg)) net.pull = net.pull ?? 'up';
      }
      for (const pin of net.mcuPins) this.ownedPins.add(pin);
    }
    // 3. module instances
    for (const p of circuit.parts) {
      const factory = MODULES[p.kind];
      if (!factory || PASSIVE_KINDS.has(p.kind)) continue;
      const ctx = this.makeContext(p);
      const beh = factory(ctx);
      this.modules.set(p.id, { part: p, beh, ctx });
    }
    // 4. MCU pin listeners
    for (const net of this.nets.values()) {
      for (const pin of net.mcuPins) {
        try {
          this.unsub.push(board.onPinChange(pin, () => this.resolve(net.id, true)));
        } catch {
          /* pin not on this board */
        }
      }
      this.resolve(net.id, false);
    }
    this.installI2c();
    this.installSpi();
    this.installUart();
    // initial levels to every module
    for (const net of this.nets.values()) this.notify(net, null);
  }

  // ---------------------------------------------------------------- public
  setBench(bench: BenchState): void {
    this.bench = bench;
  }

  /** queue a UI event (remote button, card tap) for a part */
  pushEvent(ev: BusEvent): void {
    const list = this.pending.get(ev.partId) ?? [];
    list.push(ev);
    this.pending.set(ev.partId, list);
  }

  /** every bench interval */
  tick(): void {
    for (const m of this.modules.values()) m.beh.tick?.();
  }

  /** the latest module reports without draining the UI outbox */
  peekReports(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [id, r] of this.reports) out[id] = r;
    return out;
  }

  /** what the UI should show for each module part (replaced wholesale each time) */
  takeReports(): Record<string, Record<string, unknown>> {
    const out: Record<string, Record<string, unknown>> = {};
    for (const [id, r] of this.reports) out[id] = r;
    for (const [id, q] of this.outbox) out[id] = { ...(out[id] ?? {}), ...q };
    this.outbox.clear();
    return out;
  }

  /** level / analog volts the MCU input pin sees (for the pin cards) */
  inputOf(pin: number): { volts: number; floating: boolean } | null {
    for (const net of this.nets.values()) {
      if (!net.mcuPins.includes(pin)) continue;
      if (net.analogVolts !== null) return { volts: net.analogVolts, floating: false };
      return { volts: net.level ? 5 : 0, floating: net.floating };
    }
    return null;
  }

  /** modules whose power legs are not wired to 5V/GND */
  unpowered(): string[] {
    return [...this.modules.values()].filter((m) => !m.ctx.powered()).map((m) => m.part.id);
  }

  dispose(): void {
    this.disposed = true;
    for (const u of this.unsub) u();
    for (const m of this.modules.values()) m.beh.dispose?.();
    this.modules.clear();
  }

  // ---------------------------------------------------------------- resolution
  private netOfLeg(partId: string, leg: string): Net | undefined {
    const id = this.legNet.get(`${partId}/${leg}`);
    return id === undefined ? undefined : this.nets.get(id);
  }

  /** recompute a net's level; push it to MCU inputs and modules when it changed */
  private resolve(netId: number, notifyModules: boolean): void {
    const net = this.nets.get(netId);
    if (!net || this.disposed) return;
    let level: boolean | null = null;
    let anyLow = false;
    let anyHigh = false;
    let mcuPullup = false;
    for (const pin of net.mcuPins) {
      let st: PinState;
      try {
        st = this.board.pinState(pin);
      } catch {
        continue;
      }
      if (st === PinState.Low) anyLow = true;
      else if (st === PinState.High) anyHigh = true;
      else if (st === PinState.InputPullUp) mcuPullup = true;
    }
    for (const d of net.drives.values()) {
      if (d === 'low') anyLow = true;
      else if (d === 'high') anyHigh = true;
    }
    let floating = false;
    if (anyLow) level = false;
    else if (anyHigh) level = true;
    else if (net.analogVolts !== null) level = net.analogVolts > 2.5;
    else if (mcuPullup || net.pull === 'up') level = true;
    else if (net.pull === 'down') level = false;
    else {
      level = net.level;
      floating = true;
    }
    const changed = level !== net.level || floating !== net.floating;
    net.level = level;
    net.floating = floating;
    for (const pin of net.mcuPins) {
      try {
        const st = this.board.pinState(pin);
        if (st === PinState.Input || st === PinState.InputPullUp) this.board.setPinInput(pin, level);
      } catch {
        /* ignore */
      }
    }
    if (changed && notifyModules) this.notify(net, null);
  }

  private notify(net: Net, except: string | null): void {
    const cycles = this.board.cpu.cycles;
    for (const { part, leg } of net.legs) {
      if (part.id === except) continue;
      this.modules.get(part.id)?.beh.onLevel?.(leg, net.level, cycles);
    }
  }

  // ---------------------------------------------------------------- context
  private makeContext(part: Part): ModuleContext {
    const def = PART_DEFS[part.kind]!;
    const spec = def.module ?? {};
    const netlist = this.netlist;
    const kind = netlist.board;
    const vccNet = netlist.netOfPin('5V');
    const v33Net = netlist.netOfPin('3V3');
    const gndNet = netlist.netOfPin('GND');
    const legNetId = (leg: string): number => this.legNet.get(`${part.id}/${leg}`) ?? -1;
    const ctx: ModuleContext = {
      part,
      cyclesPerUs: this.board.clockHz / 1e6,
      now: () => this.board.cpu.cycles,
      mcuPin: (leg) => this.nets.get(legNetId(leg))?.mcuPins[0] ?? null,
      powered: () => {
        if (!spec.vcc && !spec.gnd) return true;
        const v = spec.vcc ? legNetId(spec.vcc) : -1;
        const g = spec.gnd ? legNetId(spec.gnd) : -1;
        const vOk = !spec.vcc || v === vccNet || (spec.allow3v3 === true && v === v33Net);
        const gOk = !spec.gnd || g === gndNet;
        return vOk && gOk;
      },
      level: (leg) => this.nets.get(legNetId(leg))?.level ?? false,
      floating: (leg) => this.nets.get(legNetId(leg))?.floating ?? true,
      drive: (leg, d) => {
        const net = this.nets.get(legNetId(leg));
        if (!net) return;
        const key = `${part.id}/${leg}`;
        if ((net.drives.get(key) ?? 'z') === d) return;
        if (d === 'z') net.drives.delete(key);
        else net.drives.set(key, d);
        const before = net.level;
        this.resolve(net.id, false);
        if (net.level !== before) this.notify(net, part.id);
      },
      analogOut: (leg, volts) => {
        const net = this.nets.get(legNetId(leg));
        if (!net) return;
        net.analogVolts = volts;
        for (const pin of net.mcuPins) {
          const ch = analogChannelOf(pin, kind);
          if (ch !== null) {
            try {
              this.board.setAnalogVoltage(ch, Math.max(0, Math.min(5, volts)));
            } catch {
              /* channel not on this board */
            }
          }
        }
        this.resolve(net.id, true);
      },
      after: (cycles, cb) => {
        const ev = this.board.cpu.addClockEvent(cb, Math.max(1, Math.round(cycles)));
        return () => this.board.cpu.clearClockEvent(ev);
      },
      control: (key) => controlValue(this.bench, part, key),
      option: <T extends string | number>(key: string, fallback: T): T => (part.params[key] as T | undefined) ?? fallback,
      pressed: (key) => this.bench.pressed.includes(`${part.id}:${key}`),
      report: (data) => {
        this.reports.set(part.id, data);
      },
      uartSend: (byte) => this.uartFromModule(part.id, byte),
      sendToUi: (key, values) => {
        if (!values.length) return;
        const q = this.outbox.get(part.id) ?? {};
        q[key] = [...(q[key] ?? []), ...values];
        this.outbox.set(part.id, q);
      },
      takeEvent: () => {
        const list = this.pending.get(part.id);
        const ev = list?.shift();
        return ev ? { key: ev.key, value: ev.value } : null;
      },
    };
    return ctx;
  }

  // ---------------------------------------------------------------- I2C
  private installI2c(): void {
    const b = boardDef(this.netlist.board);
    const sdaNet = this.netlist.netOfPin(b.aliases['SDA'] ?? 'SDA');
    const sclNet = this.netlist.netOfPin(b.aliases['SCL'] ?? 'SCL');
    const slaves = [...this.modules.values()].filter((m) => {
      const s = m.beh.i2c;
      return s && this.legNet.get(`${m.part.id}/${s.sdaLeg}`) === sdaNet && this.legNet.get(`${m.part.id}/${s.sclLeg}`) === sclNet && sdaNet >= 0 && sclNet >= 0;
    });
    const twi = this.board.twi;
    let active: (typeof slaves)[number] | null = null;
    const bus = this;
    twi.eventHandler = {
      start() {
        twi.completeStart();
      },
      stop() {
        active?.beh.i2c!.stop();
        active = null;
        twi.completeStop();
      },
      connectToSlave(addr, write) {
        active = slaves.find((s) => s.ctx.powered() && s.beh.i2c!.address() === addr) ?? null;
        twi.completeConnect(active ? active.beh.i2c!.start(write) : false);
      },
      writeByte(value) {
        twi.completeWrite(active ? active.beh.i2c!.write(value) : false);
      },
      readByte() {
        twi.completeRead(active ? active.beh.i2c!.read() : 0xff);
      },
    };
    this.unsub.push(() => {
      if (!bus.disposed) return;
    });
  }

  // ---------------------------------------------------------------- SPI
  private installSpi(): void {
    const b = boardDef(this.netlist.board);
    const sck = this.netlist.netOfPin(`D${b.spi.sck}`);
    const mosi = this.netlist.netOfPin(`D${b.spi.mosi}`);
    const slaves = [...this.modules.values()].filter((m) => {
      const s = m.beh.spi;
      return s && sck >= 0 && this.legNet.get(`${m.part.id}/${s.sckLeg}`) === sck && (mosi < 0 || this.legNet.get(`${m.part.id}/${s.mosiLeg}`) === mosi || s.mosiLeg === '');
    });
    const spi = this.board.spi;
    spi.onByte = (value) => {
      let reply = 0xff;
      for (const s of slaves) {
        if (!s.ctx.powered()) continue;
        if (s.ctx.level(s.beh.spi!.csLeg)) continue; // not selected (CS is active-low)
        reply &= s.beh.spi!.transfer(value);
      }
      spi.completeTransfer(reply);
    };
    // select / deselect edges
    for (const s of slaves) {
      const net = this.netOfLeg(s.part.id, s.beh.spi!.csLeg);
      if (!net) continue;
      const orig = s.beh.onLevel?.bind(s.beh);
      let lastCs = net.level;
      s.beh.onLevel = (leg, high, cycles) => {
        if (leg === s.beh.spi!.csLeg && high !== lastCs) {
          lastCs = high;
          if (high) s.beh.spi!.deselect?.();
          else s.beh.spi!.select?.();
        }
        orig?.(leg, high, cycles);
      };
    }
  }

  // ---------------------------------------------------------------- UART (hardware Serial1)
  private hwUart = new Map<string, { write: (b: number) => void }>();

  private installUart(): void {
    const b = boardDef(this.netlist.board);
    if (!b.serial1 || !this.board.usart1) return;
    const txNet = this.netlist.netOfPin(`D${b.serial1.tx}`);
    for (const m of this.modules.values()) {
      const u = m.beh.uart;
      if (!u) continue;
      if (this.legNet.get(`${m.part.id}/${u.rxLeg}`) === txNet && txNet >= 0) {
        const usart = this.board.usart1;
        usart.onByteTransmit = (byte) => u.onByte(byte);
        this.hwUart.set(m.part.id, { write: (byte) => usart.writeByte(byte) });
        this.unsub.push(() => {
          usart.onByteTransmit = null;
        });
      }
    }
  }

  private uartFromModule(partId: string, byte: number): void {
    const hw = this.hwUart.get(partId);
    if (hw) hw.write(byte);
    // software UART: the module itself bit-bangs its TX leg (see modules/softUart.ts)
  }
}
