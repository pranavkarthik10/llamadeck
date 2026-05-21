import { app, BrowserWindow, ipcMain } from "electron";
import { autoUpdater } from "electron-updater";
import type { AppUpdateInfo } from "../shared/types";

let updateStatus: AppUpdateInfo = { state: "idle" };

export function getAppVersion(): string {
  return app.getVersion();
}

export function getUpdateStatus(): AppUpdateInfo {
  return updateStatus;
}

function sendStatus(window: BrowserWindow | undefined): void {
  window?.webContents.send("app-update-changed", updateStatus);
}

export function initAppUpdater(getWindow: () => BrowserWindow | undefined): void {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("checking-for-update", () => {
    updateStatus = { state: "checking" };
    sendStatus(getWindow());
  });

  autoUpdater.on("update-available", (info) => {
    updateStatus = {
      state: "available",
      version: info.version,
      releaseNotes: typeof info.releaseNotes === "string" ? info.releaseNotes : undefined
    };
    sendStatus(getWindow());
  });

  autoUpdater.on("update-not-available", (info) => {
    updateStatus = { state: "idle", version: info.version, message: "You're on the latest version." };
    sendStatus(getWindow());
  });

  autoUpdater.on("error", (error) => {
    updateStatus = { state: "error", message: error.message };
    sendStatus(getWindow());
  });

  autoUpdater.on("download-progress", (progress) => {
    updateStatus = {
      state: "downloading",
      version: updateStatus.version,
      progress: Math.round(progress.percent)
    };
    sendStatus(getWindow());
  });

  autoUpdater.on("update-downloaded", (info) => {
    updateStatus = { state: "ready", version: info.version, message: "Restart to install the update." };
    sendStatus(getWindow());
  });

  ipcMain.handle("get-app-version", () => getAppVersion());
  ipcMain.handle("get-app-update-status", () => getUpdateStatus());
  ipcMain.handle("check-app-update", async () => {
    if (!app.isPackaged) {
      updateStatus = { state: "idle", message: "Updates are checked in installed builds only." };
      return updateStatus;
    }
    await autoUpdater.checkForUpdates();
    return getUpdateStatus();
  });
  ipcMain.handle("download-app-update", async () => {
    if (!app.isPackaged) return getUpdateStatus();
    await autoUpdater.downloadUpdate();
    return getUpdateStatus();
  });
  ipcMain.handle("install-app-update", () => {
    if (!app.isPackaged) return;
    autoUpdater.quitAndInstall();
  });
}

export async function checkForAppUpdatesOnStartup(): Promise<void> {
  if (!app.isPackaged) return;
  try {
    await autoUpdater.checkForUpdates();
  } catch (error) {
    updateStatus = {
      state: "error",
      message: error instanceof Error ? error.message : String(error)
    };
  }
}
