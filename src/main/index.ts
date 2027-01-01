import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron';
import { join } from 'node:path';
import { compileSketch, toolchainInfo } from '../compiler/arduinoCli';
import { IPC } from '../shared/ipc';
import { registerExamIpc } from './exam';
import { BleScanner } from './bleScan';
import { closePhonePort, registerPhoneLinkIpc } from './phoneLink';

// Web Bluetooth's watchAdvertisements() (the phone-distance estimate reads the
// phone's advertisement signal strength) is still behind Chromium's experimental flag.
app.commandLine.appendSwitch('enable-experimental-web-platform-features');

/** the pending Web Bluetooth device pick of the renderer (requestDevice), if any */
let bluetoothPick: ((deviceId: string) => void) | null = null;
const bleScanner = new BleScanner(process.platform === 'win32' ? bleScanExe() : null);

/** vendor/ sits next to package.json in development and under resources/ when packaged. */
function vendorDir(): string {
  return app.isPackaged ? join(process.resourcesPath, 'vendor') : join(app.getAppPath(), 'vendor');
}

/** the beacon scanner: tools/ble-scan in the repo, vendor/ble-scan in the installed app */
function bleScanExe(): string {
  return app.isPackaged ? join(process.resourcesPath, 'vendor', 'ble-scan', 'ble-scan.exe') : join(app.getAppPath(), 'tools', 'ble-scan', 'ble-scan.exe');
}

function createWindow(): void {
  const win = new BrowserWindow({
    width: 1600,
    height: 950,
    minWidth: 960,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    title: 'MPMC Arduino Lab',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged,
    },
  });

  // the workbench wants the whole screen: open maximised (the user can restore it)
  win.on('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // requestDevice() from the phone-link panel filters on our own service UUID, so the
  // first device Chromium lists is the phone; the pick needs no chooser dialog.
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    bluetoothPick = callback;
    const first = devices[0];
    if (first) {
      bluetoothPick = null;
      callback(first.deviceId);
    }
  });

  // Never navigate away or open external windows from inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  // A reload of the app's own page is fine (Vite's full reload in development); anything else is not.
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) e.preventDefault();
  });

  if (!app.isPackaged && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL']);
  } else {
    void win.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

let compiling: Promise<unknown> | null = null;

function registerIpc(): void {
  ipcMain.handle(IPC.compile, async (_event, source: unknown, fqbn: unknown) => {
    if (typeof source !== 'string') throw new TypeError('compile: source must be a string');
    if (source.length > 512 * 1024) throw new RangeError('compile: sketch too large');
    if (fqbn !== undefined && (typeof fqbn !== 'string' || !/^arduino:avr:[a-z0-9:=]+$/.test(fqbn))) throw new TypeError('compile: bad board');
    // One compile at a time: arduino-cli shares a build cache.
    while (compiling) await compiling.catch(() => undefined);
    const job = compileSketch(source, { vendorDir: vendorDir(), ...(typeof fqbn === 'string' ? { fqbn } : {}) });
    compiling = job;
    try {
      return await job;
    } finally {
      compiling = null;
    }
  });
  ipcMain.handle(IPC.toolchainInfo, () => toolchainInfo(vendorDir()));
  registerExamIpc();
  registerPhoneLinkIpc(() => {
    bluetoothPick?.('');
    bluetoothPick = null;
  }, bleScanner);
}

// Development aid only: `MPMC_REMOTE_DEBUG_PORT=9333 npm run dev` lets scripts/smoke-cdp.mjs
// drive the window over the Chrome DevTools Protocol. Never enabled in the packaged app.
if (!app.isPackaged && process.env['MPMC_REMOTE_DEBUG_PORT']) {
  app.commandLine.appendSwitch('remote-debugging-port', process.env['MPMC_REMOTE_DEBUG_PORT']);
}

app.whenReady().then(() => {
  // No menu in the packaged app: keeps DevTools away from students.
  if (app.isPackaged) Menu.setApplicationMenu(null);
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  bleScanner.stop();
  void closePhonePort();
  if (process.platform !== 'darwin') app.quit();
});
