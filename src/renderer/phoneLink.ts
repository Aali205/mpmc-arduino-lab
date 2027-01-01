/**
 * Phone link panel: a real phone talks to the bench over this PC's Bluetooth
 * or over the local WiFi network.
 *
 *  phone ──Bluetooth serial──▶ PC incoming COM port ──▶ simulated HC-05 on the bench ──▶ sketch
 *  phone ──WiFi (TCP)────────▶ PC WiFi link ──────────▶ simulated ESP-01 on the bench ──▶ sketch
 *  sketch ──module TXD──▶ this panel ──▶ phone
 *
 * Lines from the phone that start with '@' are control lines for the lab
 * (hello / heartbeat / sensor values / distance), everything else is raw text
 * for the sketch. The phone's Bluetooth LE advertisement gives a signal
 * strength (RSSI) from which an *approximate* distance is estimated and fed
 * to an HC-SR04 on the bench. Protocol: android/README.md.
 */
import type { Experiment } from '../experiments/catalog';
import type { PhoneLinkState, PhonePort } from '../shared/ipc';
import { type PhoneControl, cleanHc05Name, nameLine, phoneSplitter } from '../shared/phoneProtocol';
import { qrEncode, qrSvg } from '../shared/qr';
import { onLangChange, t } from './i18n';
import type { PartsUiHost } from './partsUi';
import { WEB_DEMO } from './webBridge';
import type { WorkbenchStore } from './workbench/store';
import type { Workbench } from './workbench/workbench';

/** service UUID the phone app advertises (see android/) */
const PHONE_SERVICE = '4d504d43-4c61-4b00-8000-000000000001';
const APK_URL = 'https://github.com/Aali205/mpmc-arduino-lab/releases/latest';
const HB_TIMEOUT_MS = 6000;
/** the port dropdown entry that is the WiFi link (see src/main/wifiLink.ts) */
const WIFI_PATH = 'wifi:';
const RSSI_KEY = 'mpmc.phone.rssi1m';
/** no advertisement for this long → the beacon is gone */
const BEACON_TIMEOUT_MS = 5000;

// --- the slice of Web Bluetooth we use (Chromium, behind the experimental flag) ---
interface BtAdvertisementEvent extends Event {
  rssi?: number;
  txPower?: number;
}
interface BtDevice extends EventTarget {
  name?: string;
  watchingAdvertisements?: boolean;
  watchAdvertisements(): Promise<void>;
  unwatchAdvertisements?(): void;
}
interface BtNavigator {
  bluetooth?: { requestDevice(opts: { filters: { services: string[] }[] }): Promise<BtDevice> };
}

export interface PhoneLinkDeps {
  store: WorkbenchStore;
  wb: Workbench;
  host: PartsUiHost;
  appendTerminal(partId: string, bytes: number[]): void;
  setRoomLight(v: number): void;
}

export interface PhoneLink {
  /** bytes the sketch sent out of an HC-05 (module report 'rx') */
  onModuleRx(partId: string, bytes: number[]): void;
  /** true while the phone's bytes are routed into this part */
  linksPart(partId: string): boolean;
  /**
   * The experiment on screen changed. One that asks for `phoneDistance: 'signal'`
   * switches the HC-SR04 distance to the phone's signal strength and explains the
   * two phone-side steps; leaving it goes back to the phone slider (unless the
   * student picked the signal source by hand).
   */
  setExperiment(e: Experiment): void;
}

type DistanceSource = 'off' | 'slider' | 'signal';

export function setupPhoneLink(root: HTMLElement, deps: PhoneLinkDeps): PhoneLink {
  const bridge = window.mpmc;
  let link: PhoneLinkState = { open: false, path: null, error: null };
  let ports: PhonePort[] = [];
  let phoneName = '';
  let lastSeen = 0;
  let sensors = true;
  let distanceSource: DistanceSource = 'slider';
  /** the signal source was chosen by the experiment, not by the student */
  let autoSignal = false;
  let rssi1m = Number(localStorage.getItem(RSSI_KEY) ?? -62);
  let rssi: number | null = null;
  let metres: number | null = null;
  /** the PC's own beacon scanner (src/main/bleScan.ts): 'fallback' = not on this platform, use Web Bluetooth */
  let scan: 'off' | 'starting' | 'on' | 'fallback' = 'off';
  let scanError: string | null = null;
  let lastRssiAt = 0;
  let beaconName = '';
  let device: BtDevice | null = null;
  let picking = false;
  let lastSens = 0;

  // ------------------------------------------------------------ bench targets
  const partsOf = (kind: string): string[] => deps.store.circuit.parts.filter((p) => p.kind === kind).map((p) => p.id);
  /** the bench module the phone's bytes go to: the ESP-01 over WiFi, the HC-05 over Bluetooth (the other one when only it is there) */
  const hc05 = (): string | null => {
    const bt = partsOf('hc-05')[0] ?? null;
    const wf = partsOf('esp-01')[0] ?? null;
    return link.wifi ? (wf ?? bt) : (bt ?? wf);
  };
  const targetKind = (): string => (deps.store.circuit.parts.find((p) => p.id === hc05())?.kind === 'esp-01' ? 'ESP-01' : 'HC-05');
  const phoneConnected = (): boolean => link.open && Date.now() - lastSeen < HB_TIMEOUT_MS;

  // ------------------------------------------------------------ incoming bytes
  const splitter = phoneSplitter();
  const onBytes = (bytes: number[]): void => {
    const target = hc05();
    splitter.push(
      bytes,
      (data) => {
        if (!target) return;
        for (const b of data) deps.host.sendEvent(target, 'byte', b);
        deps.appendTerminal(target, data); // echo what the phone typed in the HC-05 terminal
      },
      handleControl,
    );
    if (bytes.length) lastSeen = Date.now();
  };

  const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const handleControl = (c: PhoneControl): void => {
    switch (c.kind) {
      case 'hello':
        phoneName = c.name;
        sendName();
        render();
        break;
      case 'sens': {
        if (!sensors) break;
        const now = performance.now();
        if (now - lastSens < 80) break; // the bench does not need more than ~12 updates/s
        lastSens = now;
        for (const id of partsOf('mpu6050')) {
          deps.wb.setControl(id, 'ax', clamp(c.ax, -2, 2));
          deps.wb.setControl(id, 'ay', clamp(c.ay, -2, 2));
          deps.wb.setControl(id, 'az', clamp(c.az, -2, 2));
          deps.wb.setControl(id, 'gx', clamp(c.gx, -250, 250));
          deps.wb.setControl(id, 'gy', clamp(c.gy, -250, 250));
          deps.wb.setControl(id, 'gz', clamp(c.gz, -250, 250));
        }
        for (const id of partsOf('sound-sensor')) deps.wb.setControl(id, 'level', Math.round(clamp(c.db, 0, 100)));
        // room light for the LDRs: 0 lux dark … 400 lux and more fully lit
        deps.setRoomLight(clamp(c.lux / 400, 0, 1));
        break;
      }
      case 'dist':
        if (distanceSource === 'slider') setDistance(c.metres);
        break;
      default:
        break;
    }
  };
  // ------------------------------------------------------------ the module's name → phone
  const hc05Name = (): string => {
    const id = hc05();
    const p = id ? deps.store.circuit.parts.find((x) => x.id === id) : undefined;
    return cleanHc05Name(p?.params['name']);
  };
  let sentName = '';
  const sendName = (force = true): void => {
    if (!link.open) return;
    const name = hc05Name();
    if (!force && name === sentName) return;
    sentName = name;
    const line = nameLine(name);
    void bridge.phoneWrite(Array.from(new TextEncoder().encode(line))); // UTF-8: Arabic names travel intact
  };
  const setDistance = (m: number): void => {
    for (const id of partsOf('hc-sr04')) deps.wb.setControl(id, 'dist', Math.round(clamp(m * 100, 2, 400)));
  };

  // ------------------------------------------------------------ RSSI → distance
  const applyRssi = (r: number): void => {
    rssi = rssi === null ? r : rssi * 0.7 + r * 0.3; // smooth the jumpy readings
    // log-distance path loss, exponent 2.2 for a room
    metres = Math.pow(10, (rssi1m - rssi) / 22);
    if (distanceSource === 'signal') setDistance(metres);
    renderSignal();
  };
  /** The PC's scanner follows the distance source: on while it is 'signal', off otherwise. */
  const syncScan = (): void => {
    if (WEB_DEMO) return;
    if (distanceSource === 'signal') {
      if (scan !== 'off') return;
      scan = 'starting';
      scanError = null;
      void bridge.phoneScan(true).then((st) => {
        if (st.running) scan = 'on';
        else if (st.error === 'unavailable') scan = 'fallback';
        else {
          scan = 'off';
          scanError = st.error;
        }
        render();
      });
      return;
    }
    if (scan === 'on' || scan === 'starting') void bridge.phoneScan(false);
    scan = 'off';
    rssi = null;
    metres = null;
    beaconName = '';
    if (device) stopSignal();
  };
  // Web Bluetooth (the fallback where the scanner tool is not available)
  const onAdvert = (ev: Event): void => {
    const r = (ev as BtAdvertisementEvent).rssi;
    if (typeof r === 'number') applyRssi(r);
  };
  const startSignal = async (): Promise<void> => {
    const bt = (navigator as unknown as BtNavigator).bluetooth;
    if (!bt) {
      signalMsg.textContent = t('phoneNoWebBluetooth');
      return;
    }
    picking = true;
    render();
    try {
      const d = await bt.requestDevice({ filters: [{ services: [PHONE_SERVICE] }] });
      device = d;
      d.addEventListener('advertisementreceived', onAdvert);
      await d.watchAdvertisements();
      rssi = null;
      metres = null;
    } catch (e) {
      signalMsg.textContent = `${t('phoneSignalFailed')}: ${(e as Error).message}`;
      device = null;
    } finally {
      picking = false;
      render();
    }
  };
  const stopSignal = (): void => {
    device?.unwatchAdvertisements?.();
    device?.removeEventListener('advertisementreceived', onAdvert);
    device = null;
    rssi = null;
    metres = null;
    render();
  };

  // ------------------------------------------------------------ UI
  root.className = 'card phone-card';
  const head = document.createElement('div');
  head.className = 'card-head';
  const headTitle = document.createElement('span');
  const status = document.createElement('span');
  status.className = 'badge';
  head.append(headTitle, status);
  const body = document.createElement('div');
  body.className = 'phone-body';
  root.append(head, body);

  // row 1: port + connect
  const portRow = document.createElement('div');
  portRow.className = 'phone-ctl-row';
  const portLabel = document.createElement('span');
  const portSel = document.createElement('select');
  portSel.className = 'phone-select';
  const btnRefresh = document.createElement('button');
  btnRefresh.className = 'small';
  const btnLink = document.createElement('button');
  btnLink.className = 'small teal';
  const btnSettings = document.createElement('button');
  btnSettings.className = 'small';
  portRow.append(portLabel, portSel, btnRefresh, btnLink, btnSettings);

  const target = document.createElement('div');
  target.className = 'hint';
  const linkMsg = document.createElement('div');
  linkMsg.className = 'hint phone-msg';
  // the WiFi link: where the phone app must connect, as text and as a QR code to scan
  const wifiBox = document.createElement('div');
  wifiBox.className = 'phone-wifi';
  wifiBox.hidden = true;
  const wifiText = document.createElement('div');
  wifiText.className = 'phone-wifi-text';
  const wifiQr = document.createElement('div');
  wifiQr.className = 'phone-wifi-qr';
  wifiBox.append(wifiQr, wifiText);

  // row 2: sensors
  const sensRow = document.createElement('label');
  sensRow.className = 'check-label';
  const sensCb = document.createElement('input');
  sensCb.type = 'checkbox';
  sensCb.checked = sensors;
  sensCb.addEventListener('change', () => (sensors = sensCb.checked));
  const sensText = document.createElement('span');
  sensRow.append(sensCb, sensText);

  // row 3: distance source
  const distRow = document.createElement('div');
  distRow.className = 'phone-ctl-row';
  const distLabel = document.createElement('span');
  const distSel = document.createElement('select');
  distSel.className = 'phone-select';
  for (const v of ['off', 'slider', 'signal'] as DistanceSource[]) {
    const o = document.createElement('option');
    o.value = v;
    distSel.append(o);
  }
  distSel.value = distanceSource;
  distSel.addEventListener('change', () => {
    distanceSource = distSel.value as DistanceSource;
    autoSignal = false;
    signalMsg.textContent = '';
    syncScan();
    render();
  });
  const setExperiment = (e: Experiment): void => {
    if (e.phoneDistance === 'signal') {
      if (distanceSource !== 'signal') {
        distanceSource = 'signal';
        autoSignal = true;
      }
      if (autoSignal) signalMsg.textContent = t('phoneSignalAuto');
    } else if (autoSignal) {
      distanceSource = 'slider';
      autoSignal = false;
      signalMsg.textContent = '';
    }
    distSel.value = distanceSource;
    syncScan();
    render();
  };
  const btnSignal = document.createElement('button');
  btnSignal.className = 'small';
  const btnCal = document.createElement('button');
  btnCal.className = 'small';
  const signal = document.createElement('b');
  signal.className = 'phone-signal';
  distRow.append(distLabel, distSel, btnSignal, btnCal, signal);
  const signalMsg = document.createElement('div');
  signalMsg.className = 'hint phone-msg';

  const help = document.createElement('div');
  help.className = 'hint phone-help';

  body.append(portRow, target, linkMsg, wifiBox, sensRow, distRow, signalMsg, help);

  const renderPorts = (): void => {
    const cur = portSel.value;
    portSel.replaceChildren();
    for (const p of ports) {
      const o = document.createElement('option');
      o.value = p.path;
      o.textContent = p.wifi ? t('phoneWifiPort') : `${p.path} · ${p.incoming ? t('phonePortIncoming') : p.bluetooth ? 'Bluetooth' : p.name}`;
      portSel.append(o);
    }
    if (!ports.length) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = t('phoneNoPorts');
      portSel.append(o);
    }
    if (ports.some((p) => p.path === cur)) portSel.value = cur;
    else if (ports[0]) portSel.value = ports[0].path;
  };
  const refreshPorts = async (): Promise<void> => {
    ports = await bridge.phonePorts();
    renderPorts();
    render();
  };

  let wifiQrFor = '';
  const renderWifi = (): void => {
    const w = link.open ? link.wifi : undefined;
    wifiBox.hidden = !w;
    if (!w) {
      wifiQrFor = '';
      return;
    }
    const first = w.addresses[0];
    const lines = [
      first ? `${t('phoneWifiAddress')}: ${w.addresses.map((a) => `${a}:${w.port}`).join('  ·  ')}` : t('phoneWifiNoNetwork'),
      w.client ? `${t('phoneWifiClient')}: ${w.client}` : t('phoneWifiHint'),
    ];
    wifiText.textContent = lines.join('\n');
    const payload = first ? `mpmc-lab://${first}:${w.port}` : '';
    if (payload !== wifiQrFor) {
      wifiQrFor = payload;
      wifiQr.innerHTML = payload ? qrSvg(qrEncode(payload)) : '';
    }
  };
  const renderSignal = (): void => {
    signal.hidden = distanceSource !== 'signal';
    let text = '';
    if (rssi !== null) text = `${Math.round(rssi)} dBm ≈ ${metres!.toFixed(1)} m${beaconName ? ` · ${beaconName}` : ''}`;
    else if (scan === 'starting') text = t('phoneScanStarting');
    else if (scan === 'on') text = lastRssiAt ? t('phoneBeaconLost') : t('phoneListening');
    else if (scan === 'off' && scanError) text = `${t('phoneScanFailed')}: ${scanError}`;
    signal.textContent = text;
    signal.classList.toggle('dim', rssi === null);
  };

  const render = (): void => {
    headTitle.textContent = t('phoneLink');
    portLabel.textContent = t('phonePort');
    btnRefresh.textContent = t('phoneRefresh');
    btnLink.textContent = link.open ? t('phoneUnlink') : t('phoneLinkBtn');
    btnLink.disabled = WEB_DEMO || (!link.open && !portSel.value);
    btnSettings.textContent = t('phoneBtSettings');
    btnSettings.disabled = WEB_DEMO;
    sensText.textContent = ' ' + t('phoneSensors');
    distLabel.textContent = t('phoneDistance');
    const names: Record<DistanceSource, string> = { off: t('phoneDistOff'), slider: t('phoneDistSlider'), signal: t('phoneDistSignal') };
    for (const o of distSel.options) o.textContent = names[o.value as DistanceSource];
    btnSignal.textContent = picking ? t('phoneSignalPicking') : device ? t('phoneSignalStop') : t('phoneSignalStart');
    btnSignal.disabled = WEB_DEMO || picking;
    btnCal.textContent = t('phoneCalibrate');
    btnCal.disabled = rssi === null;
    btnCal.hidden = distanceSource !== 'signal';
    btnSignal.hidden = distanceSource !== 'signal' || scan !== 'fallback';
    const id = hc05();
    target.textContent = id ? `${t('phoneTarget')}: ${targetKind()} (${id})` : t('phoneNoHc05');
    renderWifi();
    const connected = phoneConnected();
    status.textContent = WEB_DEMO ? t('phoneWebDemo') : !link.open ? t('phoneIdle') : connected ? `${t('phoneConnectedTo')} ${phoneName || t('phonePhone')}` : t('phoneWaiting');
    status.classList.toggle('on', connected);
    linkMsg.textContent = link.error ? `${t('phoneError')}: ${link.error}` : '';
    help.textContent = t('phoneHelp');
    renderSignal();
  };

  btnRefresh.addEventListener('click', () => void refreshPorts());
  portSel.addEventListener('change', render);
  btnLink.addEventListener('click', () => {
    if (link.open) void bridge.phoneClose();
    else if (portSel.value) void bridge.phoneOpen(portSel.value).then((s) => ((link = s), render()));
  });
  btnSettings.addEventListener('click', () => void bridge.phoneBluetoothSettings());
  btnSignal.addEventListener('click', () => (device ? stopSignal() : void startSignal()));
  btnCal.addEventListener('click', () => {
    if (rssi === null) return;
    rssi1m = rssi;
    localStorage.setItem(RSSI_KEY, String(rssi1m));
    signalMsg.textContent = t('phoneCalibrated');
  });

  bridge.onPhoneData(onBytes);
  bridge.onPhoneState((s) => {
    link = s;
    if (!s.open) phoneName = '';
    render();
  });
  bridge.onPhoneRssi((r) => {
    if (scan !== 'on') return;
    lastRssiAt = Date.now();
    if (r.name) beaconName = r.name;
    applyRssi(r.rssi);
  });
  bridge.onPhoneScanEnd((st) => {
    scan = 'off';
    scanError = st.error;
    rssi = null;
    metres = null;
    render();
  });
  // STATE pin of the HC-05 follows the phone; also refresh the status badge as heartbeats come and go
  let wasConnected = false;
  setInterval(() => {
    const c = phoneConnected();
    if (c !== wasConnected) {
      wasConnected = c;
      const id = hc05();
      if (id) deps.host.sendEvent(id, 'connect', c ? 1 : 0);
      render();
    }
    // the beacon went quiet (phone app closed, advertising switched off): say so instead of freezing the last distance
    if (scan === 'on' && rssi !== null && Date.now() - lastRssiAt > BEACON_TIMEOUT_MS) {
      rssi = null;
      metres = null;
      renderSignal();
      btnCal.disabled = true;
    }
  }, 1000);
  deps.store.onChange(() => {
    if (phoneConnected()) sendName(false); // renamed while the phone is on: tell it at once
    render();
  });
  onLangChange(render);
  render();
  if (!WEB_DEMO) void refreshPorts();

  return {
    onModuleRx(partId, bytes) {
      if (link.open && partId === hc05()) void bridge.phoneWrite(bytes);
    },
    linksPart: (partId) => link.open && partId === hc05(),
    setExperiment,
  };
}
