import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type MpmcBridge, type PhoneLinkState, type PhoneRssi, type PhoneScanState } from '../shared/ipc';

const bridge: MpmcBridge = {
  compile: (source, fqbn) => ipcRenderer.invoke(IPC.compile, source, fqbn),
  toolchainInfo: () => ipcRenderer.invoke(IPC.toolchainInfo),
  examGetConfig: () => ipcRenderer.invoke(IPC.examGetConfig),
  examSetConfig: (c) => ipcRenderer.invoke(IPC.examSetConfig, c),
  examSave: (r) => ipcRenderer.invoke(IPC.examSave, r),
  examList: () => ipcRenderer.invoke(IPC.examList),
  examOpenFolder: () => ipcRenderer.invoke(IPC.examOpenFolder),
  phonePorts: () => ipcRenderer.invoke(IPC.phonePorts),
  phoneOpen: (path) => ipcRenderer.invoke(IPC.phoneOpen, path),
  phoneClose: () => ipcRenderer.invoke(IPC.phoneClose),
  phoneWrite: (bytes) => ipcRenderer.invoke(IPC.phoneWrite, bytes),
  onPhoneData: (cb) => {
    const fn = (_e: unknown, bytes: number[]): void => cb(bytes);
    ipcRenderer.on(IPC.phoneData, fn);
    return () => ipcRenderer.off(IPC.phoneData, fn);
  },
  onPhoneState: (cb) => {
    const fn = (_e: unknown, state: PhoneLinkState): void => cb(state);
    ipcRenderer.on(IPC.phoneState, fn);
    return () => ipcRenderer.off(IPC.phoneState, fn);
  },
  phoneBluetoothSettings: () => ipcRenderer.invoke(IPC.phoneBluetoothSettings),
  phoneCancelPick: () => ipcRenderer.invoke(IPC.phoneCancelPick),
  phoneScan: (on) => ipcRenderer.invoke(IPC.phoneScan, on),
  onPhoneRssi: (cb) => {
    const fn = (_e: unknown, r: PhoneRssi): void => cb(r);
    ipcRenderer.on(IPC.phoneRssi, fn);
    return () => ipcRenderer.off(IPC.phoneRssi, fn);
  },
  onPhoneScanEnd: (cb) => {
    const fn = (_e: unknown, s: PhoneScanState): void => cb(s);
    ipcRenderer.on(IPC.phoneScanEnd, fn);
    return () => ipcRenderer.off(IPC.phoneScanEnd, fn);
  },
};

contextBridge.exposeInMainWorld('mpmc', bridge);
