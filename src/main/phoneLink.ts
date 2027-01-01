/**
 * Phone link, PC side. Two ways in, one byte stream out:
 *  - Bluetooth: the *incoming* serial port of this computer (Windows:
 *    "Standard Serial over Bluetooth link", added once in the Bluetooth
 *    COM-port settings). A phone paired with the PC opens an RFCOMM/SPP
 *    connection to it.
 *  - WiFi: a TCP server on the local network (`wifiLink.ts`); the phone app
 *    connects to this PC's address.
 * The renderer feeds the bytes into the simulated HC-05 / ESP-01 on the bench
 * and writes the sketch's answers back. Only one link is open at a time and
 * only the window that opened it receives data.
 */
import { ipcMain, shell, type WebContents } from 'electron';
import { spawn } from 'node:child_process';
import { SerialPort } from 'serialport';
import type { BleScanner } from './bleScan';
import { IPC, type PhoneLinkState, type PhonePort, type PhoneScanState } from '../shared/ipc';
import { WIFI_PATH, WIFI_PORT, WifiLink } from './wifiLink';

let port: SerialPort | null = null;
const wifi = new WifiLink();
let owner: WebContents | null = null;
let state: PhoneLinkState = { open: false, path: null, error: null };

function setState(next: PhoneLinkState): void {
  state = next;
  if (owner && !owner.isDestroyed()) owner.send(IPC.phoneState, state);
}

export async function listPhonePorts(): Promise<PhonePort[]> {
  const all = await SerialPort.list();
  const ports: PhonePort[] = all.map((p) => {
    const info = `${p.friendlyName ?? ''} ${p.pnpId ?? ''} ${p.manufacturer ?? ''}`;
    const bluetooth = /bluetooth|BTHENUM/i.test(info);
    // Windows names the incoming port's PnP instance with an all-zero remote address
    const incoming = bluetooth && /&000000000000_/i.test(p.pnpId ?? '');
    return { path: p.path, name: p.friendlyName ?? p.path, incoming, bluetooth };
  });
  ports.sort((a, b) => Number(b.incoming) - Number(a.incoming) || Number(b.bluetooth) - Number(a.bluetooth) || a.path.localeCompare(b.path));
  // the WiFi link is always on offer, after the real ports
  ports.push({ path: WIFI_PATH, name: 'WiFi', incoming: false, bluetooth: false, wifi: true });
  return ports;
}

export async function closePhonePort(): Promise<void> {
  const p = port;
  port = null;
  if (p && p.isOpen) await new Promise<void>((res) => p.close(() => res()));
  await wifi.stop();
  setState({ open: false, path: null, error: null });
}

async function openWifi(wc: WebContents): Promise<PhoneLinkState> {
  await closePhonePort();
  owner = wc;
  try {
    const info = await wifi.start({
      onData: (bytes) => {
        if (owner && !owner.isDestroyed()) owner.send(IPC.phoneData, bytes);
      },
      onChange: (info) => setState({ open: true, path: WIFI_PATH, error: null, wifi: info }),
    }, WIFI_PORT);
    setState({ open: true, path: WIFI_PATH, error: null, wifi: info });
  } catch (err) {
    setState({ open: false, path: null, error: (err as Error).message });
  }
  return state;
}

async function openPhonePort(path: string, wc: WebContents): Promise<PhoneLinkState> {
  if (path === WIFI_PATH) return openWifi(wc);
  await closePhonePort();
  owner = wc;
  const p = new SerialPort({ path, baudRate: 9600, autoOpen: false });
  port = p;
  await new Promise<void>((res, rej) => p.open((err) => (err ? rej(err) : res()))).catch((err: Error) => {
    port = null;
    setState({ open: false, path: null, error: err.message });
  });
  if (port !== p) return state;
  p.on('data', (chunk: Buffer) => {
    if (owner && !owner.isDestroyed()) owner.send(IPC.phoneData, Array.from(chunk));
  });
  p.on('close', () => {
    if (port === p) {
      port = null;
      setState({ open: false, path: null, error: null });
    }
  });
  p.on('error', (err: Error) => {
    if (port === p) setState({ open: p.isOpen, path, error: err.message });
  });
  setState({ open: true, path, error: null });
  return state;
}

export function registerPhoneLinkIpc(cancelPick: () => void, scanner: BleScanner): void {
  ipcMain.handle(IPC.phoneScan, (e, on: unknown) => {
    if (!on) {
      scanner.stop();
      return { running: false, error: null } satisfies PhoneScanState;
    }
    const wc = e.sender;
    return scanner.start({
      onRssi: (r) => {
        if (!wc.isDestroyed()) wc.send(IPC.phoneRssi, r);
      },
      onEnd: (s) => {
        if (!wc.isDestroyed()) wc.send(IPC.phoneScanEnd, s);
      },
    });
  });
  ipcMain.handle(IPC.phonePorts, () => listPhonePorts());
  ipcMain.handle(IPC.phoneOpen, (e, path: unknown) => {
    if (typeof path !== 'string' || !/^(COM\d{1,3}|\/dev\/[\w.-]+|wifi:)$/.test(path)) throw new TypeError('phone: bad port');
    return openPhonePort(path, e.sender);
  });
  ipcMain.handle(IPC.phoneClose, () => closePhonePort());
  ipcMain.handle(IPC.phoneWrite, (_e, bytes: unknown) => {
    if (!Array.isArray(bytes) || bytes.length > 4096) throw new TypeError('phone: bad data');
    if (wifi.listening) {
      wifi.write(bytes as number[]);
      return;
    }
    const p = port;
    if (!p || !p.isOpen) return;
    p.write(Buffer.from(bytes.map((b) => Number(b) & 0xff)));
  });
  ipcMain.handle(IPC.phoneBluetoothSettings, async () => {
    if (process.platform === 'win32') {
      // the classic Bluetooth control panel (COM Ports tab lives there)
      const child = spawn('rundll32.exe', ['shell32.dll,Control_RunDLL', 'bthprops.cpl'], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else {
      await shell.openExternal('https://github.com/Aali205/mpmc-arduino-lab#phone-link');
    }
  });
  ipcMain.handle(IPC.phoneCancelPick, () => cancelPick());
}
