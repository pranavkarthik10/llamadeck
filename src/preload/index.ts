import { contextBridge, ipcRenderer } from "electron";
import type { AppConfig, AppUpdateInfo, LlamaDeckApi, RunSession } from "../shared/types";

const api: LlamaDeckApi = {
  getSnapshot: () => ipcRenderer.invoke("get-snapshot"),
  saveConfig: (config: AppConfig) => ipcRenderer.invoke("save-config", config),
  chooseDirectory: () => ipcRenderer.invoke("choose-directory"),
  scanModels: () => ipcRenderer.invoke("scan-models"),
  buildCommand: (buildId, modelId, presetId) => ipcRenderer.invoke("build-command", buildId, modelId, presetId),
  copyText: (text) => ipcRenderer.invoke("copy-text", text),
  startRun: (buildId, modelId, presetId) => ipcRenderer.invoke("start-run", buildId, modelId, presetId),
  stopRun: () => ipcRenderer.invoke("stop-run"),
  getReleases: (sourceId) => ipcRenderer.invoke("get-releases", sourceId),
  downloadBuild: (release, assetName, deleteOlder) => ipcRenderer.invoke("download-build", release, assetName, deleteOlder),
  checkMainUpdate: () => ipcRenderer.invoke("check-main-update"),
  getAppVersion: () => ipcRenderer.invoke("get-app-version"),
  getAppUpdateStatus: () => ipcRenderer.invoke("get-app-update-status"),
  checkAppUpdate: () => ipcRenderer.invoke("check-app-update"),
  downloadAppUpdate: () => ipcRenderer.invoke("download-app-update"),
  installAppUpdate: () => ipcRenderer.invoke("install-app-update"),
  openExternal: (url) => ipcRenderer.invoke("open-external", url),
  openStoragePath: (kind) => ipcRenderer.invoke("open-storage-path", kind),
  exportConfig: () => ipcRenderer.invoke("export-config"),
  importConfig: () => ipcRenderer.invoke("import-config"),
  onRunLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => callback(line);
    ipcRenderer.on("run-log", listener);
    return () => ipcRenderer.off("run-log", listener);
  },
  onActivityLog: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => callback(line);
    ipcRenderer.on("activity-log", listener);
    return () => ipcRenderer.off("activity-log", listener);
  },
  onRunChanged: (callback: (run: RunSession) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, run: RunSession) => callback(run);
    ipcRenderer.on("run-changed", listener);
    return () => ipcRenderer.off("run-changed", listener);
  },
  onAppUpdateChanged: (callback: (info: AppUpdateInfo) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, info: AppUpdateInfo) => callback(info);
    ipcRenderer.on("app-update-changed", listener);
    return () => ipcRenderer.off("app-update-changed", listener);
  }
};

contextBridge.exposeInMainWorld("llamaDeck", api);
