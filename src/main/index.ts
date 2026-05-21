import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import { is } from "@electron-toolkit/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { detectPlatformDefaults, downloadAndInstallBuild } from "./builds";
import { scanModelFolders } from "./models";
import { getReleases } from "./releases";
import { initAppUpdater, checkForAppUpdatesOnStartup } from "./appUpdater";
import { checkAndInstallMainUpdate, MAIN_UPDATE_CHECK_INTERVAL_MS } from "./mainUpdater";
import { Runner } from "./runner";
import { loadConfig, saveConfig, getStoragePaths } from "./store";
import { readTelemetry } from "./telemetry";
import type { AppConfig } from "../shared/types";

let mainWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let config: AppConfig;
let isQuitting = false;
let mainUpdateTimer: NodeJS.Timeout | undefined;
let mainUpdateCheckInFlight = false;
const runner = new Runner();
const runLogs: string[] = [];
const activityLogs: string[] = [];

const TRAY_LAUNCH_ARG = "--tray";

if (process.platform === "win32") {
  app.setAppUserModelId("dev.llamadeck.app");
}

function showMainWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function shouldShowOnLaunch(): boolean {
  if (process.argv.includes(TRAY_LAUNCH_ARG)) return false;
  const login = app.getLoginItemSettings();
  if (config?.openAtLogin && login.wasOpenedAtLogin) return false;
  return true;
}

function syncLoginItemSettings(openAtLogin: boolean): void {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({
    openAtLogin,
    openAsHidden: openAtLogin,
    path: process.execPath,
    args: openAtLogin ? [TRAY_LAUNCH_ARG] : []
  });
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 980,
    minHeight: 620,
    title: "LlamaDeck",
    icon: appIconPath(),
    show: false,
    backgroundColor: "#242321",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.mjs"),
      sandbox: false,
      contextIsolation: true
    }
  });

  mainWindow.on("ready-to-show", () => {
    if (shouldShowOnLaunch()) mainWindow?.show();
  });
  mainWindow.webContents.on("did-fail-load", (_event, errorCode, errorDescription, validatedUrl) => {
    console.error("Renderer failed to load", { errorCode, errorDescription, validatedUrl });
  });
  mainWindow.webContents.on("render-process-gone", (_event, details) => {
    console.error("Renderer process gone", details);
  });
  mainWindow.on("close", (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
    mainWindow.webContents.openDevTools({ mode: "detach" });
  } else {
    mainWindow.loadFile(path.join(__dirname, "../../dist/index.html"));
  }
}

function refreshTrayMenu(): void {
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show LlamaDeck", click: () => showMainWindow() },
      {
        label: "Stop active run",
        enabled: runner.isRunning,
        click: () => {
          runner.stop();
          refreshTrayMenu();
        }
      },
      { type: "separator" },
      {
        label: "Quit",
        click: () => {
          isQuitting = true;
          runner.stop();
          app.quit();
        }
      }
    ])
  );
}

function createTray(): void {
  const icon = nativeImage.createFromPath(appIconPath()).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  tray.setToolTip("LlamaDeck");
  refreshTrayMenu();
  tray.on("click", () => showMainWindow());
  tray.on("right-click", () => refreshTrayMenu());
}

function activityLine(line: string): void {
  const entry = `[${new Date().toLocaleTimeString()}] ${line}\n`;
  activityLogs.push(entry);
  if (activityLogs.length > 200) activityLogs.splice(0, activityLogs.length - 200);
  mainWindow?.webContents.send("activity-log", entry);
}

async function runMainUpdateCheck(reason: "manual" | "scheduled"): Promise<AppConfig> {
  if (mainUpdateCheckInFlight) return config;
  mainUpdateCheckInFlight = true;
  try {
    activityLine(`Checking Main build (${reason})…`);
    config = await checkAndInstallMainUpdate(config);
    await saveConfig(config);
    if (config.lastMainUpdateStatus) activityLine(config.lastMainUpdateStatus);
    return config;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = `Update check failed: ${message}`;
    config = {
      ...config,
      lastMainUpdateCheckAt: new Date().toISOString(),
      lastMainUpdateStatus: status
    };
    await saveConfig(config);
    activityLine(status);
    return config;
  } finally {
    mainUpdateCheckInFlight = false;
  }
}

function scheduleMainUpdateChecks(): void {
  if (mainUpdateTimer) clearInterval(mainUpdateTimer);
  mainUpdateTimer = setInterval(() => {
    if (config.autoInstallMainUpdates) void runMainUpdateCheck("scheduled");
  }, MAIN_UPDATE_CHECK_INTERVAL_MS);
}

function appIconPath(): string {
  if (app.isPackaged) {
    if (process.platform === "win32") {
      return path.join(process.resourcesPath, "icon.ico");
    }
    return path.join(process.resourcesPath, "icon.png");
  }
  if (process.platform === "win32") {
    return path.join(__dirname, "../../build/icon.ico");
  }
  return path.join(__dirname, "../../build/icon.png");
}

function wireIpc(): void {
  ipcMain.handle("get-snapshot", async () => ({
    config,
    activeRun: runner.activeRun,
    telemetry: await readTelemetry(),
    runLogs,
    activityLogs,
    storagePaths: getStoragePaths(),
    platform: detectPlatformDefaults()
  }));

  ipcMain.handle("save-config", async (_event, nextConfig: AppConfig) => {
    config = await saveConfig(nextConfig);
    syncLoginItemSettings(config.openAtLogin);
    scheduleMainUpdateChecks();
    return config;
  });

  ipcMain.handle("choose-directory", async () => {
    const result = await dialog.showOpenDialog({ properties: ["openDirectory"] });
    return result.canceled ? undefined : result.filePaths[0];
  });

  ipcMain.handle("scan-models", async () => {
    config.models = await scanModelFolders(config.modelFolders);
    await saveConfig(config);
    return config.models;
  });

  ipcMain.handle("build-command", (_event, buildId: string, modelId: string | undefined, presetId: string) =>
    runner.buildCommand(config, buildId, modelId, presetId)
  );

  ipcMain.handle("copy-text", (_event, text: string) => clipboard.writeText(text));
  ipcMain.handle("start-run", (_event, buildId: string, modelId: string | undefined, presetId: string) =>
    runner.start(config, buildId, modelId, presetId)
  );
  ipcMain.handle("stop-run", () => runner.stop());
  ipcMain.handle("get-releases", async (_event, sourceId?: string) => {
    const source = config.releaseSources.find((item) => item.id === sourceId) ?? config.releaseSources[0];
    return getReleases(source);
  });
  ipcMain.handle("download-build", async (_event, release, assetName: string, deleteOlder: boolean) => {
    config = await downloadAndInstallBuild(config, release, assetName, deleteOlder);
    await saveConfig(config);
    return config;
  });
  ipcMain.handle("check-main-update", async () => runMainUpdateCheck("manual"));
  ipcMain.handle("open-external", async (_event, url: string) => {
    await shell.openExternal(url);
  });
  ipcMain.handle("open-storage-path", async (_event, kind: "config" | "builds" | "downloads") => {
    const paths = getStoragePaths();
    if (kind === "config") {
      await fs.mkdir(path.dirname(paths.configFile), { recursive: true });
      shell.showItemInFolder(paths.configFile);
      return;
    }
    const dir = kind === "builds" ? paths.buildsDir : paths.downloadsDir;
    await fs.mkdir(dir, { recursive: true });
    await shell.openPath(dir);
  });
  ipcMain.handle("export-config", async () => {
    const result = await dialog.showSaveDialog({
      defaultPath: "llamadeck-config.json",
      filters: [{ name: "JSON", extensions: ["json"] }]
    });
    if (result.canceled || !result.filePath) return undefined;
    await fs.writeFile(result.filePath, JSON.stringify(config, null, 2));
    return result.filePath;
  });
  ipcMain.handle("import-config", async () => {
    const result = await dialog.showOpenDialog({
      properties: ["openFile"],
      filters: [{ name: "JSON", extensions: ["json"] }]
    });
    if (result.canceled || !result.filePaths[0]) return undefined;
    const raw = await fs.readFile(result.filePaths[0], "utf8");
    config = JSON.parse(raw) as AppConfig;
    await saveConfig(config);
    return config;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showMainWindow();
  });

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    config = await loadConfig();
    syncLoginItemSettings(config.openAtLogin);
    wireIpc();
    initAppUpdater(() => mainWindow);
    createWindow();
    createTray();
    scheduleMainUpdateChecks();
    void checkForAppUpdatesOnStartup();
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    mainWindow?.hide();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
});
