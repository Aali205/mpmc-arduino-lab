import { contextBridge, ipcRenderer } from 'electron';
import { IPC, type MpmcBridge } from '../shared/ipc';

const bridge: MpmcBridge = {
  compile: (source) => ipcRenderer.invoke(IPC.compile, source),
  toolchainInfo: () => ipcRenderer.invoke(IPC.toolchainInfo),
  examGetConfig: () => ipcRenderer.invoke(IPC.examGetConfig),
  examSetConfig: (c) => ipcRenderer.invoke(IPC.examSetConfig, c),
  examSave: (r) => ipcRenderer.invoke(IPC.examSave, r),
  examList: () => ipcRenderer.invoke(IPC.examList),
  examOpenFolder: () => ipcRenderer.invoke(IPC.examOpenFolder),
};

contextBridge.exposeInMainWorld('mpmc', bridge);
