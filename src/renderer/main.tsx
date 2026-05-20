import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Copy, FolderOpen, Play, Plus, RefreshCcw, Square, Trash2 } from "lucide-react";
import type {
  AppConfig,
  AppSnapshot,
  GithubRelease,
  LaunchPreset,
  LlamaBuild,
  ModelFolder,
  PresetArg
} from "../shared/types";
import "./styles.css";

const emptySnapshot: AppSnapshot = {
  config: { builds: [], modelFolders: [], models: [], presets: [], releaseSources: [], selectedPresetId: undefined },
  activeRun: { id: "none", status: "stopped", command: "" },
  telemetry: { gpuName: "Loading", gpuUsage: "-", vramUsage: "-" },
  logs: [],
  platform: { os: "win32", defaultAccelerator: "cuda", defaultAssetSearch: "win cuda cu12" }
};

const api = window.llamaDeck ?? createBrowserPreviewApi();

function App(): React.ReactElement {
  const [snapshot, setSnapshot] = useState<AppSnapshot>(emptySnapshot);
  const [tab, setTab] = useState("Run");
  const [command, setCommand] = useState("");
  const [logs, setLogs] = useState<string[]>([]);
  const [releases, setReleases] = useState<GithubRelease[]>([]);
  const config = snapshot.config;

  useEffect(() => {
    api.getSnapshot().then((next) => {
      setSnapshot(next);
      setLogs(next.logs);
    });
    return api.onLog((line) => setLogs((current) => [...current.slice(-300), line]));
  }, []);

  useEffect(() => api.onRunChanged((activeRun) => setSnapshot((current) => ({ ...current, activeRun }))), []);

  const selectedBuild = config.builds.find((item) => item.id === config.selectedBuildId);
  const selectedModel = config.models.find((item) => item.id === config.selectedModelId);
  const selectedPreset = config.presets.find((item) => item.id === config.selectedPresetId);

  useEffect(() => {
    if (!config.selectedBuildId || !config.selectedPresetId) {
      setCommand("");
      return;
    }
    api
      .buildCommand(config.selectedBuildId, config.selectedModelId, config.selectedPresetId)
      .then(setCommand)
      .catch((error) => setCommand(error.message));
  }, [config.selectedBuildId, config.selectedModelId, config.selectedPresetId, selectedPreset?.args]);

  const saveConfig = async (next: AppConfig): Promise<void> => {
    const saved = await api.saveConfig(next);
    setSnapshot((current) => ({ ...current, config: saved }));
  };

  const updateConfig = (next: AppConfig): void => {
    setSnapshot((current) => ({ ...current, config: next }));
    void saveConfig(next);
  };

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">LlamaDeck</div>
        {["Run", "Builds", "Models", "Presets", "Updates"].map((item) => (
          <button key={item} className={tab === item ? "nav active" : "nav"} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
        <div className="sidebarFoot">
          <span className={snapshot.activeRun.status === "running" ? "dot live" : "dot"} />
          Active run: {snapshot.activeRun.status}
        </div>
      </aside>

      <main className="content">
        {tab === "Run" && (
          <RunTab
            config={config}
            selectedBuild={selectedBuild}
            selectedModel={selectedModel}
            selectedPreset={selectedPreset}
            command={command}
            logs={logs}
            snapshot={snapshot}
            onConfig={updateConfig}
          />
        )}
        {tab === "Builds" && <BuildsTab snapshot={snapshot} releases={releases} setReleases={setReleases} onSnapshot={setSnapshot} onConfig={updateConfig} />}
        {tab === "Models" && <ModelsTab config={config} onConfig={updateConfig} />}
        {tab === "Presets" && <PresetsTab config={config} onConfig={updateConfig} />}
        {tab === "Updates" && <UpdatesTab config={config} releases={releases} setReleases={setReleases} onConfig={updateConfig} />}
      </main>
    </div>
  );
}

function RunTab(props: {
  config: AppConfig;
  selectedBuild?: LlamaBuild;
  selectedModel?: { id: string };
  selectedPreset?: LaunchPreset;
  command: string;
  logs: string[];
  snapshot: AppSnapshot;
  onConfig: (config: AppConfig) => void;
}): React.ReactElement {
  const { config, command, logs, snapshot, onConfig } = props;
  const canRun = Boolean(config.selectedBuildId && config.selectedPresetId);

  return (
    <section>
      <h1>Run</h1>
      <div className="runGrid">
        <div>
          <Panel>
            <Field label="Build">
              <select value={config.selectedBuildId ?? ""} onChange={(event) => onConfig({ ...config, selectedBuildId: event.target.value })}>
                <option value="">Select build</option>
                {config.builds.map((build) => (
                  <option key={build.id} value={build.id}>
                    {build.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Model">
              <select value={config.selectedModelId ?? ""} onChange={(event) => onConfig({ ...config, selectedModelId: event.target.value })}>
                <option value="">No model</option>
                {config.models.map((model) => (
                  <option key={model.id} value={model.id}>
                    {model.filename} ({formatBytes(model.sizeBytes)})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Preset">
              <select value={config.selectedPresetId ?? ""} onChange={(event) => onConfig({ ...config, selectedPresetId: event.target.value })}>
                {config.presets.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Command">
              <textarea value={command} readOnly rows={4} className="mono" />
            </Field>
            <div className="row">
              <button disabled={!canRun} onClick={() => api.startRun(config.selectedBuildId!, config.selectedModelId, config.selectedPresetId!)}>
                <Play size={15} /> Run
              </button>
              <button onClick={() => api.stopRun()}>
                <Square size={15} /> Stop
              </button>
              <button onClick={() => api.copyText(command)}>
                <Copy size={15} /> Copy command
              </button>
            </div>
          </Panel>
          <h2>Logs</h2>
          <pre className="logs">{logs.join("")}</pre>
        </div>
        <Panel>
          <h2>Telemetry</h2>
          <Metric label="Process" value={snapshot.activeRun.status} />
          <Metric label="GPU" value={snapshot.telemetry.gpuName} />
          <Metric label="GPU usage" value={snapshot.telemetry.gpuUsage} />
          <Metric label="VRAM" value={snapshot.telemetry.vramUsage} />
        </Panel>
      </div>
    </section>
  );
}

function BuildsTab(props: {
  snapshot: AppSnapshot;
  releases: GithubRelease[];
  setReleases: (items: GithubRelease[]) => void;
  onSnapshot: React.Dispatch<React.SetStateAction<AppSnapshot>>;
  onConfig: (config: AppConfig) => void;
}): React.ReactElement {
  const { snapshot, releases, setReleases, onSnapshot, onConfig } = props;
  const config = snapshot.config;
  const selected = config.builds.find((item) => item.id === config.selectedBuildId) ?? config.builds[0];
  const [selectedReleaseId, setSelectedReleaseId] = useState<number | undefined>();
  const [selectedAssetName, setSelectedAssetName] = useState("");
  const [sourceId, setSourceId] = useState(config.releaseSources[0]?.id ?? "");
  const [deleteOlder, setDeleteOlder] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState("");
  const update = (build: LlamaBuild): void =>
    onConfig({ ...config, builds: config.builds.map((item) => (item.id === build.id ? build : item)), selectedBuildId: build.id });
  const deleteSelected = (): void => {
    if (!selected) return;
    const builds = config.builds.filter((item) => item.id !== selected.id);
    onConfig({ ...config, builds, selectedBuildId: builds[0]?.id });
  };
  const addBuildFromDirectory = async (): Promise<void> => {
    const directory = await api.chooseDirectory();
    if (!directory) return;
    const build = newBuild(directory);
    onConfig({ ...config, builds: [...config.builds, build], selectedBuildId: build.id });
  };

  const selectedRelease = releases.find((item) => item.id === selectedReleaseId) ?? releases[0];
  const sortedAssets = [...(selectedRelease?.assets ?? [])].sort((a, b) => scoreAsset(b.name, snapshot.platform.defaultAssetSearch) - scoreAsset(a.name, snapshot.platform.defaultAssetSearch));

  const refreshReleases = async (): Promise<void> => {
    setDownloadStatus("Checking releases...");
    const next = await api.getReleases(sourceId || config.releaseSources[0]?.id);
    setReleases(next);
    setSelectedReleaseId(next[0]?.id);
    const best = [...(next[0]?.assets ?? [])].sort((a, b) => scoreAsset(b.name, snapshot.platform.defaultAssetSearch) - scoreAsset(a.name, snapshot.platform.defaultAssetSearch))[0];
    setSelectedAssetName(best?.name ?? "");
    setDownloadStatus(`${next.length} releases found`);
  };

  const installSelected = async (): Promise<void> => {
    if (!selectedRelease || !selectedAssetName) return;
    setDownloadStatus("Downloading and extracting...");
    const nextConfig = await api.downloadBuild(selectedRelease, selectedAssetName, deleteOlder);
    onSnapshot((current) => ({ ...current, config: nextConfig }));
    setDownloadStatus("Build installed");
  };

  return (
    <section>
      <Header title="Builds" actionLabel="Add build" onAction={addBuildFromDirectory} />
      <Panel>
        <div className="releaseHeader">
          <div>
            <h2>Download llama.cpp</h2>
            <p>Detected {platformName(snapshot.platform.os)}. Default target: {snapshot.platform.defaultAccelerator}; best match prefers “{snapshot.platform.defaultAssetSearch}”.</p>
          </div>
          <button onClick={refreshReleases}><RefreshCcw size={15} /> Check releases</button>
        </div>
        <Field label="Source">
          <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
            {config.releaseSources.map((source) => <option key={source.id} value={source.id}>{source.name}</option>)}
          </select>
        </Field>
        <div className="downloadGrid">
          <Field label="Release">
            <select value={selectedRelease?.id ?? ""} onChange={(event) => {
              const id = Number(event.target.value);
              setSelectedReleaseId(id);
              const release = releases.find((item) => item.id === id);
              const best = [...(release?.assets ?? [])].sort((a, b) => scoreAsset(b.name, snapshot.platform.defaultAssetSearch) - scoreAsset(a.name, snapshot.platform.defaultAssetSearch))[0];
              setSelectedAssetName(best?.name ?? "");
            }}>
              <option value="">No releases loaded</option>
              {releases.map((release) => <option key={release.id} value={release.id}>{release.name} ({release.tagName})</option>)}
            </select>
          </Field>
          <Field label="Asset">
            <select value={selectedAssetName} onChange={(event) => setSelectedAssetName(event.target.value)}>
              <option value="">Select asset</option>
              {sortedAssets.map((asset) => <option key={asset.name} value={asset.name}>{asset.name} {asset.size ? `(${formatBytes(asset.size)})` : ""}</option>)}
            </select>
          </Field>
        </div>
        <label className="checkRow">
          <input type="checkbox" checked={deleteOlder} onChange={(event) => setDeleteOlder(event.target.checked)} />
          Delete older downloaded builds before installing
        </label>
        <div className="row">
          <button disabled={!selectedRelease || !selectedAssetName} onClick={installSelected}>Download selected build</button>
          <span className="statusText">{downloadStatus}</span>
        </div>
      </Panel>
      <div className="split">
        <List items={config.builds} selectedId={selected?.id} label={(item) => item.name} onSelect={(id) => onConfig({ ...config, selectedBuildId: id })} />
        {selected ? (
          <Panel>
            <div className="cardHeader">
              <h2>Selected build</h2>
              <button className="dangerButton" onClick={deleteSelected}><Trash2 size={15} /> Delete build</button>
            </div>
            <Field label="Name"><input value={selected.name} onChange={(event) => update({ ...selected, name: event.target.value })} /></Field>
            <Field label="Directory">
              <PathInput value={selected.directory} onChange={(directory) => update({ ...selected, ...pathsForBuildDirectory(directory) })} />
            </Field>
            <Field label="Version"><input value={selected.version ?? ""} onChange={(event) => update({ ...selected, version: event.target.value })} /></Field>
            <Field label="Accelerator">
              <select value={selected.accelerator} onChange={(event) => update({ ...selected, accelerator: event.target.value as LlamaBuild["accelerator"] })}>
                {["unknown", "cpu", "cuda", "vulkan", "metal", "rocm"].map((item) => <option key={item}>{item}</option>)}
              </select>
            </Field>
          </Panel>
        ) : (
          <Panel>
            <div className="emptyState">
              <h2>No build selected</h2>
              <p>Add a local llama.cpp folder or download a release above.</p>
            </div>
          </Panel>
        )}
      </div>
    </section>
  );
}

function ModelsTab({ config, onConfig }: { config: AppConfig; onConfig: (config: AppConfig) => void }): React.ReactElement {
  const addFolder = async (): Promise<void> => {
    const folder = await api.chooseDirectory();
    if (!folder) return;
    onConfig({ ...config, modelFolders: [...config.modelFolders, { id: crypto.randomUUID(), path: folder, enabled: true }] });
  };

  const scan = async (): Promise<void> => {
    const models = await api.scanModels();
    onConfig({ ...config, models, selectedModelId: models[0]?.id });
  };

  return (
    <section>
      <Header title="Models" actionLabel="Add folder" onAction={addFolder} />
      <Panel>
        {config.modelFolders.map((folder) => (
          <label className="checkRow" key={folder.id}>
            <input
              type="checkbox"
              checked={folder.enabled}
              onChange={(event) => onConfig({ ...config, modelFolders: config.modelFolders.map((item) => item.id === folder.id ? { ...item, enabled: event.target.checked } : item) })}
            />
            {folder.path}
          </label>
        ))}
        <button onClick={scan}><RefreshCcw size={15} /> Scan GGUFs</button>
      </Panel>
      <table>
        <thead><tr><th>Name</th><th>Quant</th><th>Size</th><th>Folder</th></tr></thead>
        <tbody>
          {config.models.map((model) => (
            <tr key={model.id} className={config.selectedModelId === model.id ? "selected" : ""} onClick={() => onConfig({ ...config, selectedModelId: model.id })}>
              <td>{model.filename}</td><td>{model.quant ?? "-"}</td><td>{formatBytes(model.sizeBytes)}</td><td>{model.folderPath}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function PresetsTab({ config, onConfig }: { config: AppConfig; onConfig: (config: AppConfig) => void }): React.ReactElement {
  const selected = config.presets.find((item) => item.id === config.selectedPresetId) ?? config.presets[0];
  const update = (preset: LaunchPreset): void =>
    onConfig({ ...config, presets: config.presets.map((item) => (item.id === preset.id ? preset : item)), selectedPresetId: preset.id });
  const deleteSelected = (): void => {
    if (!selected) return;
    const presets = config.presets.filter((item) => item.id !== selected.id);
    onConfig({ ...config, presets, selectedPresetId: presets[0]?.id });
  };

  const argsText = useMemo(() => selected?.args.filter((arg) => arg.enabled).map((arg) => arg.value).join(" ") ?? "", [selected]);

  return (
    <section>
      <Header
        title="Presets"
        actionLabel="Add preset"
        onAction={() => {
          const preset = newPreset();
          onConfig({ ...config, presets: [...config.presets, preset], selectedPresetId: preset.id });
        }}
      />
      <div className="split">
        <List items={config.presets} selectedId={selected?.id} label={(item) => item.name} onSelect={(id) => onConfig({ ...config, selectedPresetId: id })} />
        {selected ? (
          <Panel>
            <div className="cardHeader">
              <h2>Selected preset</h2>
              <button className="dangerButton" onClick={deleteSelected}><Trash2 size={15} /> Delete preset</button>
            </div>
            <Field label="Name"><input value={selected.name} onChange={(event) => update({ ...selected, name: event.target.value })} /></Field>
            <Field label="Runtime">
              <select value={selected.runtime} onChange={(event) => update({ ...selected, runtime: event.target.value as LaunchPreset["runtime"] })}>
                <option value="server">server</option>
                <option value="cli">cli</option>
              </select>
            </Field>
            <div className="row between">
              <h2>Arguments</h2>
              <button onClick={() => update({ ...selected, args: [...selected.args, newArg()] })}><Plus size={15} /> Add arg</button>
            </div>
            {selected.args.map((arg) => (
              <ArgRow key={arg.id} arg={arg} onChange={(next) => update({ ...selected, args: selected.args.map((item) => item.id === arg.id ? next : item) })} />
            ))}
            <div className="row">
              <button onClick={() => api.copyText(argsText)}><Copy size={15} /> Copy preset args</button>
            </div>
          </Panel>
        ) : (
          <Panel>
            <div className="emptyState">
              <h2>No preset selected</h2>
              <p>Create a preset to define toggleable llama.cpp arguments.</p>
            </div>
          </Panel>
        )}
      </div>
    </section>
  );
}

function UpdatesTab(props: { config: AppConfig; releases: GithubRelease[]; setReleases: (items: GithubRelease[]) => void; onConfig: (config: AppConfig) => void }): React.ReactElement {
  const { config, releases, setReleases, onConfig } = props;
  const [name, setName] = useState("Custom build source");
  const [url, setUrl] = useState("");
  const [kind, setKind] = useState<"github" | "direct">("github");
  return (
    <section>
      <h1>Updates</h1>
      <Panel>
        <button onClick={async () => setReleases(await api.getReleases(config.releaseSources[0]?.id))}>
          <RefreshCcw size={15} /> Check llama.cpp releases
        </button>
      </Panel>
      <Panel>
        <h2>Sources</h2>
        <div className="downloadGrid">
          <Field label="Name"><input value={name} onChange={(event) => setName(event.target.value)} /></Field>
          <Field label="Type">
            <select value={kind} onChange={(event) => setKind(event.target.value as "github" | "direct")}>
              <option value="github">GitHub releases API</option>
              <option value="direct">Direct asset URL</option>
            </select>
          </Field>
        </div>
        <Field label="URL">
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://api.github.com/repos/owner/repo/releases" />
        </Field>
        <button disabled={!url.trim()} onClick={() => {
          onConfig({ ...config, releaseSources: [...config.releaseSources, { id: crypto.randomUUID(), name, kind, url }] });
          setUrl("");
        }}>Add source</button>
        <div className="sourceList">
          {config.releaseSources.map((source) => <div key={source.id}>{source.name}<span>{source.kind}</span></div>)}
        </div>
      </Panel>
      <table>
        <thead><tr><th>Release</th><th>Tag</th><th>Assets</th></tr></thead>
        <tbody>
          {releases.map((release) => (
            <tr key={release.id}><td>{release.name}</td><td>{release.tagName}</td><td>{release.assets.length}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Panel({ children }: { children: React.ReactNode }): React.ReactElement {
  return <div className="panel">{children}</div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }): React.ReactElement {
  return <label className="field"><span>{label}</span>{children}</label>;
}

function Header({ title, actionLabel, onAction }: {
  title: string;
  actionLabel: string;
  onAction: () => void;
}): React.ReactElement {
  return (
    <div className="header">
      <h1>{title}</h1>
      <button onClick={onAction}><Plus size={15} /> {actionLabel}</button>
    </div>
  );
}

function List<T extends { id: string }>({ items, selectedId, label, onSelect }: { items: T[]; selectedId?: string; label: (item: T) => string; onSelect: (id: string) => void }): React.ReactElement {
  return <div className="list">{items.map((item) => <button key={item.id} className={item.id === selectedId ? "selected" : ""} onClick={() => onSelect(item.id)}>{label(item)}</button>)}</div>;
}

function PathInput({ value, onChange }: { value: string; onChange: (value: string) => void }): React.ReactElement {
  return <div className="pathInput"><input value={value} onChange={(event) => onChange(event.target.value)} /><button onClick={async () => { const dir = await api.chooseDirectory(); if (dir) onChange(dir); }}><FolderOpen size={15} /></button></div>;
}

function ArgRow({ arg, onChange }: { arg: PresetArg; onChange: (arg: PresetArg) => void }): React.ReactElement {
  return <div className="argRow"><input type="checkbox" checked={arg.enabled} onChange={(event) => onChange({ ...arg, enabled: event.target.checked })} /><input value={arg.label} onChange={(event) => onChange({ ...arg, label: event.target.value })} /><input value={arg.value} onChange={(event) => onChange({ ...arg, value: event.target.value })} /></div>;
}

function Metric({ label, value }: { label: string; value: string }): React.ReactElement {
  return <div className="metric"><span>{label}</span><strong>{value}</strong></div>;
}

function newBuild(directory = ""): LlamaBuild {
  return {
    id: crypto.randomUUID(),
    name: directory ? folderName(directory) : "Local llama.cpp",
    source: "manual",
    accelerator: "unknown",
    ...pathsForBuildDirectory(directory)
  };
}

function newPreset(): LaunchPreset {
  return { id: crypto.randomUUID(), name: "New preset", runtime: "server", args: [newArg()] };
}

function newArg(): PresetArg {
  return { id: crypto.randomUUID(), enabled: true, label: "Arg", value: "" };
}

function formatBytes(bytes: number): string {
  if (!bytes) return "-";
  const gb = bytes / 1024 / 1024 / 1024;
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function scoreAsset(name: string, preferred: string): number {
  const lower = name.toLowerCase();
  return preferred.toLowerCase().split(/\s+/).reduce((score, word) => score + (lower.includes(word) ? 1 : 0), 0);
}

function platformName(platform: NodeJS.Platform): string {
  if (platform === "win32") return "Windows";
  if (platform === "darwin") return "macOS";
  if (platform === "linux") return "Linux";
  return platform;
}

function pathsForBuildDirectory(directory: string): Pick<LlamaBuild, "directory" | "serverPath" | "cliPath"> {
  const sep = directory.includes("\\") ? "\\" : "/";
  const serverExe = navigator.userAgent.includes("Windows") ? "llama-server.exe" : "llama-server";
  const cliExe = navigator.userAgent.includes("Windows") ? "llama-cli.exe" : "llama-cli";
  return {
    directory,
    serverPath: directory ? `${directory}${sep}${serverExe}` : undefined,
    cliPath: directory ? `${directory}${sep}${cliExe}` : undefined
  };
}

function folderName(directory: string): string {
  return directory.split(/[\\/]/).filter(Boolean).pop() || "Local llama.cpp";
}

function createBrowserPreviewApi(): Window["llamaDeck"] {
  let previewConfig = emptySnapshot.config;
  return {
    getSnapshot: async () => emptySnapshot,
    saveConfig: async (config) => {
      previewConfig = config;
      return previewConfig;
    },
    chooseDirectory: async () => undefined,
    scanModels: async () => previewConfig.models,
    buildCommand: async (buildId, modelId, presetId) => {
      const build = previewConfig.builds.find((item) => item.id === buildId);
      const model = previewConfig.models.find((item) => item.id === modelId);
      const preset = previewConfig.presets.find((item) => item.id === presetId);
      const exe = preset?.runtime === "cli" ? "llama-cli" : "llama-server";
      const args = [model ? `-m \"${model.path}\"` : "", ...(preset?.args.filter((arg) => arg.enabled).map((arg) => arg.value) ?? [])].filter(Boolean);
      return `"${build?.directory ? `${build.directory}/${exe}` : exe}" ${args.join(" ")}`.trim();
    },
    copyText: async (text) => navigator.clipboard?.writeText(text),
    startRun: async (_buildId, _modelId, _presetId) => ({ id: "preview", status: "running", command: "Preview mode" }),
    stopRun: async () => ({ id: "preview", status: "stopped", command: "" }),
    getReleases: async () => [],
    downloadBuild: async () => previewConfig,
    onLog: () => () => undefined,
    onRunChanged: () => () => undefined
  };
}

createRoot(document.getElementById("root")!).render(<App />);
