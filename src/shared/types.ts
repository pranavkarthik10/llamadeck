export type RuntimeKind = "server" | "cli";
export type Accelerator = "cpu" | "cuda" | "vulkan" | "metal" | "rocm" | "unknown";
export type ReleaseSourceKind = "default" | "github" | "direct";
export type RunStatus = "stopped" | "starting" | "running" | "exited" | "failed";

export type LlamaBuild = {
  id: string;
  name: string;
  version?: string;
  source: "downloaded" | "manual";
  updatePolicy: "managed-main" | "pinned";
  accelerator: Accelerator;
  directory: string;
  serverPath?: string;
  cliPath?: string;
};

export type ModelFolder = {
  id: string;
  path: string;
  enabled: boolean;
};

export type ModelRef = {
  id: string;
  name: string;
  path: string;
  folderPath: string;
  filename: string;
  sizeBytes: number;
  quant?: string;
};

export type PresetArg = {
  id: string;
  enabled: boolean;
  label: string;
  value: string;
};

export type LaunchPreset = {
  id: string;
  name: string;
  runtime: RuntimeKind;
  args: PresetArg[];
};

export type ReleaseSource = {
  id: string;
  name: string;
  kind: ReleaseSourceKind;
  url: string;
};

export type AppConfig = {
  builds: LlamaBuild[];
  modelFolders: ModelFolder[];
  models: ModelRef[];
  presets: LaunchPreset[];
  releaseSources: ReleaseSource[];
  defaultBuildTarget: string;
  autoInstallMainUpdates: boolean;
  lastMainUpdateCheckAt?: string;
  lastMainUpdateStatus?: string;
  selectedBuildId?: string;
  selectedModelId?: string;
  selectedPresetId?: string;
};

export type RunSession = {
  id: string;
  status: RunStatus;
  command: string;
  startedAt?: string;
  exitCode?: number;
};

export type TelemetrySnapshot = {
  gpuName: string;
  gpuUsage: string;
  vramUsage: string;
};

export type GithubRelease = {
  id: number;
  name: string;
  tagName: string;
  htmlUrl: string;
  assets: Array<{
    name: string;
    browserDownloadUrl: string;
    size: number;
  }>;
};

export type AppSnapshot = {
  config: AppConfig;
  activeRun: RunSession;
  telemetry: TelemetrySnapshot;
  logs: string[];
  platform: {
    os: NodeJS.Platform;
    defaultAccelerator: Accelerator;
    defaultAssetSearch: string;
  };
};

export type LlamaDeckApi = {
  getSnapshot: () => Promise<AppSnapshot>;
  saveConfig: (config: AppConfig) => Promise<AppConfig>;
  chooseDirectory: () => Promise<string | undefined>;
  scanModels: () => Promise<ModelRef[]>;
  buildCommand: (buildId: string, modelId: string | undefined, presetId: string) => Promise<string>;
  copyText: (text: string) => Promise<void>;
  startRun: (buildId: string, modelId: string | undefined, presetId: string) => Promise<RunSession>;
  stopRun: () => Promise<RunSession>;
  getReleases: (sourceId?: string) => Promise<GithubRelease[]>;
  downloadBuild: (release: GithubRelease, assetName: string, deleteOlder: boolean) => Promise<AppConfig>;
  checkMainUpdate: () => Promise<AppConfig>;
  openExternal: (url: string) => Promise<void>;
  exportConfig: () => Promise<string | undefined>;
  importConfig: () => Promise<AppConfig | undefined>;
  onLog: (callback: (line: string) => void) => () => void;
  onRunChanged: (callback: (run: RunSession) => void) => () => void;
};
