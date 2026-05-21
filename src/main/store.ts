import { app } from "electron";
import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import type { AppConfig, LaunchPreset } from "../shared/types";

const configPath = () => path.join(app.getPath("userData"), "config.json");

const defaultPreset = (): LaunchPreset => ({
  id: nanoid(),
  name: "Default server",
  args: [
    { id: nanoid(), enabled: true, label: "Host", value: "--host 127.0.0.1" },
    { id: nanoid(), enabled: true, label: "Port", value: "--port 8080" },
    { id: nanoid(), enabled: true, label: "Context", value: "-c 8192" },
    { id: nanoid(), enabled: true, label: "GPU layers", value: "-ngl 999" },
    { id: nanoid(), enabled: true, label: "Flash attention", value: "-fa" }
  ]
});

export function createDefaultConfig(): AppConfig {
  const preset = defaultPreset();
  return {
    builds: [],
    modelFolders: [],
    models: [],
    presets: [preset],
    releaseSources: [
      {
        id: "llamacpp",
        name: "llama.cpp official",
        kind: "github",
        url: "https://api.github.com/repos/ggml-org/llama.cpp/releases"
      }
    ],
    defaultBuildTarget: defaultBuildTarget(),
    autoInstallMainUpdates: false,
    openAtLogin: false,
    selectedPresetId: preset.id
  };
}

export async function loadConfig(): Promise<AppConfig> {
  try {
    const raw = await fs.readFile(configPath(), "utf8");
    const config = { ...createDefaultConfig(), ...JSON.parse(raw) } as AppConfig;
    config.builds = config.builds.map((build) => ({ ...build, updatePolicy: build.updatePolicy ?? "pinned" }));
    config.defaultBuildTarget = config.defaultBuildTarget || defaultBuildTarget();
    config.autoInstallMainUpdates = Boolean(config.autoInstallMainUpdates);
    config.openAtLogin = Boolean(config.openAtLogin);
    return config;
  } catch {
    const config = createDefaultConfig();
    await saveConfig(config);
    return config;
  }
}

export async function saveConfig(config: AppConfig): Promise<AppConfig> {
  await fs.mkdir(app.getPath("userData"), { recursive: true });
  await fs.writeFile(configPath(), JSON.stringify(config, null, 2));
  return config;
}

export function appDataPath(...parts: string[]): string {
  return path.join(app.getPath("userData"), ...parts);
}

export function getStoragePaths(): {
  userData: string;
  configFile: string;
  buildsDir: string;
  downloadsDir: string;
} {
  return {
    userData: app.getPath("userData"),
    configFile: configPath(),
    buildsDir: appDataPath("builds"),
    downloadsDir: appDataPath("downloads")
  };
}

function defaultBuildTarget(): string {
  if (process.platform === "darwin") return "macos metal arm64";
  if (process.platform === "linux") return "linux cuda cu12";
  return "win cuda cu12";
}
