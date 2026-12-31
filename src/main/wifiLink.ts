/**
 * Phone link over WiFi: a TCP server on this PC's local network. The phone app
 * (WiFi front) connects to <this PC's address>:<port> and the byte stream is
 * the same as over the Bluetooth COM port: '@' control lines for the lab,
 * everything else for the simulated WiFi serial module (ESP-01) on the bench.
 * One phone at a time; a new connection replaces the old one (the phone
 * reconnecting after a drop). No Electron here, so it is unit-tested as is.
 */
import { createServer, type Server, type Socket } from 'node:net';
import { networkInterfaces } from 'node:os';

/** the port the phone app offers by default; the QR code in the panel carries it */
export const WIFI_PORT = 7331;
/** the port dropdown entry that stands for the WiFi link */
export const WIFI_PATH = 'wifi:';

export interface WifiInfo {
  port: number;
  /** this PC's IPv4 addresses on the local networks, most likely one first */
  addresses: string[];
  /** address of the phone currently connected, if any */
  client: string | null;
}

export interface WifiEvents {
  onData(bytes: number[]): void;
  /** a phone connected or left */
  onChange(info: WifiInfo): void;
}

/** IPv4 addresses of this PC that a phone on the same WiFi can reach */
export function lanAddresses(): string[] {
  const out: string[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      if (/vmware|virtualbox|vethernet|docker|wsl|loopback/i.test(name)) continue; // virtual adapters: a phone cannot reach them
      out.push(a.address);
    }
  }
  // private ranges first (home/lab WiFi), 192.168 before 10. before 172.
  const rank = (ip: string): number => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : ip.startsWith('169.254.') ? 9 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

export class WifiLink {
  private server: Server | null = null;
  private client: Socket | null = null;
  private port = WIFI_PORT;
  private events: WifiEvents | null = null;

  get listening(): boolean {
    return this.server !== null;
  }

  info(): WifiInfo {
    return { port: this.port, addresses: lanAddresses(), client: this.client ? `${this.client.remoteAddress ?? '?'}:${this.client.remotePort ?? ''}` : null };
  }

  /** Start listening; rejects when the port is taken. */
  async start(events: WifiEvents, port = WIFI_PORT): Promise<WifiInfo> {
    await this.stop();
    this.events = events;
    this.port = port;
    const server = createServer((sock) => this.accept(sock));
    this.server = server;
    await new Promise<void>((res, rej) => {
      const onError = (err: Error): void => {
        server.removeListener('listening', onListening);
        rej(err);
      };
      const onListening = (): void => {
        server.removeListener('error', onError);
        res();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, '0.0.0.0');
    }).catch((err: Error) => {
      this.server = null;
      this.events = null;
      throw err;
    });
    server.on('error', () => {
      /* a late error on a listening server: the client sockets carry their own */
    });
    return this.info();
  }

  private accept(sock: Socket): void {
    const old = this.client;
    this.client = sock;
    if (old) old.destroy(); // one phone at a time: the newest wins
    sock.setNoDelay(true);
    sock.setKeepAlive(true, 5000);
    sock.on('data', (chunk: Buffer) => {
      if (this.client === sock) this.events?.onData(Array.from(chunk));
    });
    const gone = (): void => {
      if (this.client === sock) {
        this.client = null;
        this.events?.onChange(this.info());
      }
    };
    sock.on('close', gone);
    sock.on('error', () => sock.destroy());
    this.events?.onChange(this.info());
  }

  write(bytes: number[]): void {
    const c = this.client;
    if (!c || c.destroyed) return;
    c.write(Buffer.from(bytes.map((b) => Number(b) & 0xff)));
  }

  async stop(): Promise<void> {
    const server = this.server;
    const client = this.client;
    this.server = null;
    this.client = null;
    this.events = null;
    client?.destroy();
    if (server) await new Promise<void>((res) => server.close(() => res()));
  }
}
