import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, shell, Tray } from "electron";
import { is } from "@electron-toolkit/utils";
import fs from "node:fs/promises";
import path from "node:path";
import { detectPlatformDefaults, downloadAndInstallBuild } from "./builds";
import { scanModelFolders } from "./models";
import { getReleases } from "./releases";
import { Runner } from "./runner";
import { loadConfig, saveConfig } from "./store";
import { readTelemetry } from "./telemetry";
import type { AppConfig } from "../shared/types";

let mainWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let config: AppConfig;
let isQuitting = false;
const runner = new Runner();
const logs: string[] = [];

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 740,
    minWidth: 980,
    minHeight: 620,
    title: "LlamaDeck",
    show: false,
    backgroundColor: "#242321",
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.mjs"),
      sandbox: false,
      contextIsolation: true
    }
  });

  mainWindow.on("ready-to-show", () => mainWindow?.show());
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

function createTray(): void {
  const icon = nativeImage.createFromDataURL(
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAJklEQVR4AWP4z8Dwn4ECwESJ5lEDRg0YgWgGohmIZiA1gCIAAHBfAxFJiR7QAAAAAElFTkSuQmCC"
  );
  tray = new Tray(icon);
  tray.setToolTip("LlamaDeck");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Show LlamaDeck", click: () => mainWindow?.show() },
      { label: "Stop active run", click: () => runner.stop() },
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
  tray.on("click", () => mainWindow?.show());
}

function wireIpc(): void {
  ipcMain.handle("get-snapshot", async () => ({
    config,
    activeRun: runner.activeRun,
    telemetry: await readTelemetry(),
    logs,
    platform: detectPlatformDefaults()
  }));

  ipcMain.handle("save-config", async (_event, nextConfig: AppConfig) => {
    config = await saveConfig(nextConfig);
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
  ipcMain.handle("open-external", async (_event, url: string) => {
    await shell.openExternal(url);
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

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  config = await loadConfig();
  wireIpc();
  createWindow();
  createTray();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    mainWindow?.hide();
  }
});

app.on("before-quit", () => {
  isQuitting = true;
});
