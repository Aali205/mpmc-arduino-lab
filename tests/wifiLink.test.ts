/**
 * The WiFi phone link (src/main/wifiLink.ts): a TCP server on this PC. A
 * phone-like client connects, bytes go both ways, a second phone replaces the
 * first, and stop() closes everything.
 */
import { connect, type Socket } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { lanAddresses, WifiLink } from '../src/main/wifiLink';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const open = (port: number): Promise<Socket> =>
  new Promise((res, rej) => {
    const s = connect({ host: '127.0.0.1', port }, () => res(s));
    s.once('error', rej);
  });
const until = async (cond: () => boolean, ms = 2000): Promise<void> => {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) throw new Error('timed out');
    await sleep(10);
  }
};

describe('WiFi phone link', () => {
  const link = new WifiLink();
  const sockets: Socket[] = [];
  afterEach(async () => {
    for (const s of sockets) s.destroy();
    sockets.length = 0;
    await link.stop();
  });

  it('listens, passes bytes both ways and reports the phone', async () => {
    const got: number[] = [];
    const changes: (string | null)[] = [];
    const info = await link.start({ onData: (b) => got.push(...b), onChange: (i) => changes.push(i.client) }, 0);
    expect(info.client).toBeNull();
    const port = (link as unknown as { server: { address(): { port: number } } }).server.address().port;
    const phone = await open(port);
    sockets.push(phone);
    await until(() => changes.length === 1);
    expect(changes[0]).toMatch(/^127\.0\.0\.1:\d+$/);
    expect(link.info().client).toBe(changes[0]);
    phone.write('@hello S24 1.0\n');
    await until(() => got.length === 15);
    expect(String.fromCharCode(...got)).toBe('@hello S24 1.0\n');
    let back = '';
    phone.on('data', (d: Buffer) => (back += d.toString()));
    link.write(Array.from(Buffer.from('@name Lab\n')));
    await until(() => back.length === 10);
    expect(back).toBe('@name Lab\n');
    phone.destroy();
    await until(() => changes.length === 2);
    expect(changes[1]).toBeNull();
  });

  it('a second phone replaces the first; stop() ends the link', async () => {
    const clients: (string | null)[] = [];
    await link.start({ onData: () => undefined, onChange: (i) => clients.push(i.client) }, 0);
    const port = (link as unknown as { server: { address(): { port: number } } }).server.address().port;
    const first = await open(port);
    sockets.push(first);
    await until(() => clients.length === 1);
    let firstClosed = false;
    first.on('close', () => (firstClosed = true));
    const second = await open(port);
    sockets.push(second);
    await until(() => firstClosed);
    expect(link.info().client).toBe(clients.at(-1));
    expect(link.listening).toBe(true);
    let secondClosed = false;
    second.on('close', () => (secondClosed = true));
    await link.stop();
    await until(() => secondClosed);
    expect(link.listening).toBe(false);
    await expect(open(port)).rejects.toBeTruthy();
  });

  it('the port must be free', async () => {
    await link.start({ onData: () => undefined, onChange: () => undefined }, 0);
    const port = (link as unknown as { server: { address(): { port: number } } }).server.address().port;
    const other = new WifiLink();
    await expect(other.start({ onData: () => undefined, onChange: () => undefined }, port)).rejects.toThrow(/EADDRINUSE/);
    expect(other.listening).toBe(false);
  });

  it('lists only IPv4 LAN addresses', () => {
    for (const a of lanAddresses()) expect(a).toMatch(/^\d+\.\d+\.\d+\.\d+$/);
  });
});
