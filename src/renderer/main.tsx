import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronDown, Copy, ExternalLink, FolderOpen, Play, Plus, RefreshCcw, Save, Square, Trash2, X } from "lucide-react";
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
  config: { builds: [], modelFolders: [], models: [], presets: [], releaseSources: [], defaultBuildTarget: "win cuda cu12", autoInstallMainUpdates: false, selectedPresetId: undefined },
  activeRun: { id: "none", status: "stopped", command: "" },
  telemetry: { gpuName: "Loading", gpuUsage: "-", vramUsage: "-" },
  logs: [],
  platform: { os: "win32", defaultAccelerator: "cuda", defaultAssetSearch: "win cuda cu12" }
};

const api = window.llamaDeck ?? createBrowserPreviewApi();
const appVersion = "v0.1.0";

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
  useEffect(() => {
    const timer = window.setInterval(() => {
      api.getSnapshot().then((next) => {
        setSnapshot((current) => ({ ...current, activeRun: next.activeRun, telemetry: next.telemetry }));
      });
    }, 2000);
    return () => window.clearInterval(timer);
  }, []);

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
        {["Run", "Builds", "Models", "Presets", "Settings"].map((item) => (
          <button key={item} className={tab === item ? "nav active" : "nav"} onClick={() => setTab(item)}>
            {item}
          </button>
        ))}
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
        {tab === "Builds" && <BuildsTab snapshot={snapshot} releases={releases} setReleases={setReleases} onSnapshot={setSnapshot} onConfig={updateConfig} onEditTarget={() => setTab("Settings")} />}
        {tab === "Models" && <ModelsTab config={config} onConfig={updateConfig} />}
        {tab === "Presets" && <PresetsTab config={config} onConfig={updateConfig} />}
        {tab === "Settings" && <SettingsTab config={config} onConfig={updateConfig} />}
      </main>
      <footer className="statusBar">
        <button className="statusBrand" type="button" title={`Process ${titleCase(snapshot.activeRun.status)}`}>
          <span className={snapshot.activeRun.status === "running" ? "dot live" : "dot"} />
          {titleCase(snapshot.activeRun.status)}
        </button>
        <button className="updateLink" type="button" onClick={() => setTab("Settings")}>
          Check for updates - {appVersion}
        </button>
      </footer>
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
            <details className="commandDetails">
              <summary>Command preview</summary>
              <textarea value={command} readOnly rows={4} className="mono" />
            </details>
          </Panel>
          <h2>Logs</h2>
          <pre className="logs">{logs.join("")}</pre>
        </div>
        <Panel>
          <h2>Stats</h2>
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
  onEditTarget: () => void;
}): React.ReactElement {
  const { snapshot, releases, setReleases, onSnapshot, onConfig, onEditTarget } = props;
  const config = snapshot.config;
  const sortedBuilds = sortBuilds(config.builds);
  const selected = config.builds.find((item) => item.id === config.selectedBuildId) ?? sortedBuilds[0];
  const [selectedReleaseId, setSelectedReleaseId] = useState<number | undefined>();
  const [selectedAssetName, setSelectedAssetName] = useState("");
  const [sourceId, setSourceId] = useState(config.releaseSources[0]?.id ?? "");
  const [deleteOlder, setDeleteOlder] = useState(false);
  const [downloadStatus, setDownloadStatus] = useState("");
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [sourceName, setSourceName] = useState("Custom build source");
  const [sourceUrl, setSourceUrl] = useState("");
  const [sourceKind, setSourceKind] = useState<"github" | "direct">("github");
  const [sourceModalOpen, setSourceModalOpen] = useState(false);
  const defaultTarget = config.defaultBuildTarget || snapshot.platform.defaultAssetSearch;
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
  const sortedAssets = [...(selectedRelease?.assets ?? [])].sort((a, b) => scoreAsset(b.name, defaultTarget) - scoreAsset(a.name, defaultTarget));

  const refreshReleases = async (): Promise<void> => {
    setDownloadStatus("Checking releases...");
    const next = await api.getReleases(sourceId || config.releaseSources[0]?.id);
    setReleases(next);
    setSelectedReleaseId(next[0]?.id);
    const best = [...(next[0]?.assets ?? [])].sort((a, b) => scoreAsset(b.name, defaultTarget) - scoreAsset(a.name, defaultTarget))[0];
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
  const addSource = (): void => {
    if (!sourceUrl.trim()) return;
    const source = { id: crypto.randomUUID(), name: sourceName, kind: sourceKind, url: sourceUrl.trim() };
    onConfig({ ...config, releaseSources: [...config.releaseSources, source] });
    setSourceId(source.id);
    setSourceUrl("");
    setSourceModalOpen(false);
  };

  return (
    <section>
      <Header title="Builds" actionLabel="Add build" onAction={addBuildFromDirectory} />
      <Panel className="downloadPanel">
        <button className="accordionToggle" onClick={() => setDownloadOpen((open) => !open)}>
          <ChevronDown className={downloadOpen ? "chevron open" : "chevron"} size={16} />
          Download llama.cpp build
        </button>
        <p className="helperText">Choose a default target inside the download panel.</p>
        {downloadOpen && (
          <div className="accordionBody">
        <div className="releaseHeader">
          <div>
            <h2>Release binary</h2>
            <p>Use the official llama.cpp source or add a GitHub releases/direct download URL below.</p>
          </div>
              <div className="row">
                <button onClick={refreshReleases}><RefreshCcw size={15} /> Refresh source</button>
                <button onClick={() => setSourceModalOpen(true)}><Plus size={15} /> Add source</button>
              </div>
            </div>
            <div className="targetBox">
              <h2>Default target</h2>
              <div className="row between">
                <div className="targetSummary">
                  {targetParts(defaultTarget).map((part) => <span key={part}>{part}</span>)}
                </div>
                <button onClick={onEditTarget}>Edit in Settings</button>
              </div>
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
                  const best = [...(release?.assets ?? [])].sort((a, b) => scoreAsset(b.name, defaultTarget) - scoreAsset(a.name, defaultTarget))[0];
              setSelectedAssetName(best?.name ?? "");
            }}>
              <option value="">No releases loaded</option>
              {releases.map((release) => <option key={release.id} value={release.id}>{release.name} ({release.tagName})</option>)}
            </select>
          </Field>
          <Field label="Binary">
            <select value={selectedAssetName} onChange={(event) => setSelectedAssetName(event.target.value)}>
              <option value="">Select binary</option>
              {sortedAssets.map((asset) => <option key={asset.name} value={asset.name}>{asset.name} {asset.size ? `(${formatBytes(asset.size)})` : ""}</option>)}
            </select>
          </Field>
        </div>
        <label className="checkRow">
          <input type="checkbox" checked={deleteOlder} onChange={(event) => setDeleteOlder(event.target.checked)} />
          Install as Main and replace the previous Main build only
        </label>
            <div className="row">
              <button disabled={!selectedRelease || !selectedAssetName} onClick={installSelected}>Download selected binary</button>
              <span className="statusText">{downloadStatus}</span>
            </div>
            <div className="releaseFooter">
              <button className="iconButton" title="View release on GitHub" disabled={!selectedRelease?.htmlUrl} onClick={() => selectedRelease?.htmlUrl && api.openExternal(selectedRelease.htmlUrl)}>
                <ExternalLink size={15} />
              </button>
            </div>
          </div>
        )}
      </Panel>
      {sourceModalOpen && (
        <div className="modalBackdrop">
          <div className="modal">
            <div className="cardHeader">
              <h2>Add build source</h2>
              <button onClick={() => setSourceModalOpen(false)}><X size={15} /></button>
            </div>
            <Field label="Name"><input value={sourceName} onChange={(event) => setSourceName(event.target.value)} /></Field>
            <Field label="Type">
              <select value={sourceKind} onChange={(event) => setSourceKind(event.target.value as "github" | "direct")}>
                <option value="github">GitHub releases API</option>
                <option value="direct">Direct binary URL</option>
              </select>
            </Field>
            <Field label="URL">
              <input value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="https://api.github.com/repos/owner/repo/releases" />
            </Field>
            <div className="row">
              <button disabled={!sourceUrl.trim()} onClick={addSource}>Add source</button>
              <button onClick={() => setSourceModalOpen(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="split">
        <List items={sortedBuilds} selectedId={selected?.id} label={buildLabel} onSelect={(id) => onConfig({ ...config, selectedBuildId: id })} />
        {selected ? (
          <Panel>
            <div className="cardHeader">
              <h2>Selected build</h2>
              <button className="dangerButton" onClick={deleteSelected}><Trash2 size={15} /> Delete build</button>
            </div>
            <div className="inlineNotice">
              {selected.updatePolicy === "managed-main" ? "Managed Main build. Auto/install updates may replace this slot." : "Pinned build. Updates will leave this build untouched."}
            </div>
            <Field label="Commit / version"><input value={selected.version ?? ""} onChange={(event) => update({ ...selected, version: event.target.value })} /></Field>
            <Field label="Name"><input value={selected.name} onChange={(event) => update({ ...selected, name: event.target.value })} /></Field>
            <Field label="Directory">
              <PathInput value={selected.directory} onChange={(directory) => update({ ...selected, ...pathsForBuildDirectory(directory) })} />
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
  const [importCommand, setImportCommand] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const update = (preset: LaunchPreset): void =>
    onConfig({ ...config, presets: config.presets.map((item) => (item.id === preset.id ? preset : item)), selectedPresetId: preset.id });
  const deleteSelected = (): void => {
    if (!selected) return;
    const presets = config.presets.filter((item) => item.id !== selected.id);
    onConfig({ ...config, presets, selectedPresetId: presets[0]?.id });
  };

  const argsText = useMemo(() => selected?.args.filter((arg) => arg.enabled).map((arg) => arg.value).join(" ") ?? "", [selected]);
  const copyPresetCommand = async (): Promise<void> => {
    if (!selected || !config.selectedBuildId) {
      await api.copyText(argsText);
      setCopyStatus("Copied args");
      return;
    }
    const command = await api.buildCommand(config.selectedBuildId, config.selectedModelId, selected.id);
    await api.copyText(command);
    setCopyStatus("Copied command");
  };
  const importIntoPreset = (): void => {
    if (!selected || !importCommand.trim()) return;
    const args = commandToPresetArgs(importCommand);
    update({ ...selected, args });
    setImportCommand("");
  };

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
              <div className="row">
                <button onClick={() => setSaveStatus("Saved")}><Save size={15} /> Save preset</button>
                <button className="dangerButton" onClick={deleteSelected}><Trash2 size={15} /> Delete preset</button>
              </div>
            </div>
            {saveStatus && <div className="inlineNotice">{saveStatus}</div>}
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
            <div className="argHelp">
              {COMMON_ARGS.map((arg) => (
                <button key={arg.value} onClick={() => update({ ...selected, args: [...selected.args, { ...newArg(), value: arg.value }] })}>
                  {arg.label}
                </button>
              ))}
            </div>
            {selected.args.map((arg) => (
              <ArgRow
                key={arg.id}
                arg={arg}
                onChange={(next) => update({ ...selected, args: selected.args.map((item) => item.id === arg.id ? next : item) })}
                onDelete={() => update({ ...selected, args: selected.args.filter((item) => item.id !== arg.id) })}
              />
            ))}
            <div className="row">
              <button onClick={() => api.copyText(argsText)}><Copy size={15} /> Copy preset args</button>
              <button onClick={copyPresetCommand}><Copy size={15} /> Copy command</button>
              <span className="statusText">{copyStatus}</span>
            </div>
            <details className="importBox">
              <summary>Import command</summary>
              <textarea value={importCommand} onChange={(event) => setImportCommand(event.target.value)} rows={3} className="mono" placeholder="Paste a llama-server or llama-cli command" />
              <button disabled={!importCommand.trim()} onClick={importIntoPreset}>Populate args</button>
            </details>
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

function SettingsTab(props: { config: AppConfig; onConfig: (config: AppConfig) => void }): React.ReactElement {
  const { config, onConfig } = props;
  const mainBuild = config.builds.find((build) => build.updatePolicy === "managed-main");
  const [backupStatus, setBackupStatus] = useState("");
  const detectedTarget = targetFromSearch(config.defaultBuildTarget);
  const [targetOs, setTargetOs] = useState(detectedTarget.os);
  const [targetAccel, setTargetAccel] = useState(detectedTarget.accelerator);
  const [targetCuda, setTargetCuda] = useState(detectedTarget.cuda);
  const defaultTarget = targetSearch(targetOs, targetAccel, targetCuda);
  useEffect(() => {
    onConfig({ ...config, defaultBuildTarget: defaultTarget });
  }, [defaultTarget]);
  const exportConfig = async (): Promise<void> => {
    const filePath = await api.exportConfig();
    if (filePath) setBackupStatus(`Exported to ${filePath}`);
  };
  const importConfig = async (): Promise<void> => {
    const imported = await api.importConfig();
    if (imported) {
      onConfig(imported);
      setBackupStatus("Imported config");
    }
  };
  const checkMainUpdate = async (): Promise<void> => {
    const next = await api.checkMainUpdate();
    onConfig(next);
  };
  return (
    <section>
      <h1>Settings</h1>
      <div className="settingsGrid">
        <Panel>
          <h2>Runtime Updates</h2>
          <Metric label="Managed build" value={mainBuild ? buildLabel(mainBuild) : "Not installed"} />
          <Metric label="Pinned builds" value={String(config.builds.filter((build) => build.updatePolicy !== "managed-main").length)} />
          <Metric label="Last check" value={config.lastMainUpdateCheckAt ? new Date(config.lastMainUpdateCheckAt).toLocaleString() : "Never"} />
          <p className="helperText">Main is the only build slot LlamaDeck will replace during update/install flows. Pinned builds stay untouched.</p>
          <label className="checkRow">
            <input
              type="checkbox"
              checked={config.autoInstallMainUpdates}
              onChange={(event) => onConfig({ ...config, autoInstallMainUpdates: event.target.checked })}
            />
            Auto-install Main updates in the tray
          </label>
          <button onClick={checkMainUpdate}><RefreshCcw size={15} /> Check Main now</button>
          {config.lastMainUpdateStatus && <p className="helperText">{config.lastMainUpdateStatus}</p>}
        </Panel>
        <Panel>
          <h2>Default Target</h2>
          <div className="targetGrid">
            <Field label="Platform">
              <select value={targetOs} onChange={(event) => setTargetOs(event.target.value)}>
                <option value="win">Windows</option>
                <option value="macos">macOS</option>
                <option value="linux">Linux</option>
              </select>
            </Field>
            <Field label="Runtime">
              <select value={targetAccel} onChange={(event) => setTargetAccel(event.target.value)}>
                <option value="cuda">CUDA</option>
                <option value="vulkan">Vulkan</option>
                <option value="metal">Metal</option>
                <option value="cpu">CPU</option>
              </select>
            </Field>
            {targetAccel === "cuda" && (
              <Field label="CUDA">
                <select value={targetCuda} onChange={(event) => setTargetCuda(event.target.value)}>
                  <option value="cu12">CUDA 12</option>
                  <option value="cu13">CUDA 13</option>
                </select>
              </Field>
            )}
          </div>
          <div className="targetSummary">
            {targetParts(defaultTarget).map((part) => <span key={part}>{part}</span>)}
          </div>
          <p className="helperText">Used for manual binary sorting and tray auto-install asset selection.</p>
        </Panel>
        <Panel>
          <h2>Storage</h2>
          <Metric label="Config" value="AppData/Roaming/LlamaDeck/config.json" />
          <Metric label="Builds" value="AppData/Roaming/LlamaDeck/builds" />
          <Metric label="Downloads" value="AppData/Roaming/LlamaDeck/downloads" />
          <p className="helperText">Model scans store paths only. GGUF files are not copied into app storage.</p>
        </Panel>
        <Panel>
          <h2>Backup</h2>
          <p className="helperText">Export/import saves presets, build references, model folders, and release sources. It does not copy downloaded builds or GGUF files.</p>
          <div className="row">
            <button onClick={exportConfig}>Export config</button>
            <button onClick={importConfig}>Import config</button>
          </div>
          {backupStatus && <p className="helperText">{backupStatus}</p>}
        </Panel>
        <Panel>
          <h2>About</h2>
          <Metric label="App" value={`LlamaDeck ${appVersion}`} />
          <Metric label="Runtime manager" value="llama.cpp builds, models, presets" />
        </Panel>
      </div>
    </section>
  );
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }): React.ReactElement {
  return <div className={`panel ${className}`.trim()}>{children}</div>;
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

function ArgRow({ arg, onChange, onDelete }: { arg: PresetArg; onChange: (arg: PresetArg) => void; onDelete: () => void }): React.ReactElement {
  return (
    <div className="argRow">
      <input type="checkbox" checked={arg.enabled} onChange={(event) => onChange({ ...arg, enabled: event.target.checked })} />
      <input value={arg.value} onChange={(event) => onChange({ ...arg, label: event.target.value || "Arg", value: event.target.value })} placeholder="--ctx-size 8192" />
      <button className="iconButton dangerButton" title="Delete arg" onClick={onDelete}><Trash2 size={14} /></button>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }): React.ReactElement {
  return <div className="metric"><span>{label}</span><strong>{value}</strong></div>;
}

function newBuild(directory = ""): LlamaBuild {
  return {
    id: crypto.randomUUID(),
    name: directory ? folderName(directory) : "Local llama.cpp",
    source: "manual",
    updatePolicy: "pinned",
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

const COMMON_ARGS: Array<{ label: string; value: string }> = [
  { label: "Port", value: "--port 8080" },
  { label: "Context", value: "-c 8192" },
  { label: "GPU layers", value: "-ngl 999" },
  { label: "Flash attention", value: "-fa" },
  { label: "Threads", value: "-t 8" },
  { label: "Host", value: "--host 127.0.0.1" }
];

function commandToPresetArgs(command: string): PresetArg[] {
  const tokens = splitCommand(command).filter((token) => token && !token.toLowerCase().includes("llama-server") && !token.toLowerCase().includes("llama-cli"));
  const args: PresetArg[] = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token === "-m" || token === "--model") {
      index += 1;
      continue;
    }

    if (token.startsWith("-")) {
      const next = tokens[index + 1];
      const value = next && !next.startsWith("-") ? `${token} ${next}` : token;
      args.push({ id: crypto.randomUUID(), enabled: true, label: value, value });
      if (next && !next.startsWith("-")) index += 1;
    }
  }
  return args.length ? args : [newArg()];
}

function splitCommand(input: string): string[] {
  return input.match(/"([^"]*)"|'([^']*)'|[^\s]+/g)?.map((part) => part.replace(/^["']|["']$/g, "")) ?? [];
}

function formatBytes(bytes: number): string {
  if (!bytes) return "-";
  const gb = bytes / 1024 / 1024 / 1024;
  return gb >= 1 ? `${gb.toFixed(2)} GB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function sortBuilds(builds: LlamaBuild[]): LlamaBuild[] {
  return [...builds].sort((a, b) => {
    if (a.updatePolicy === "managed-main" && b.updatePolicy !== "managed-main") return -1;
    if (b.updatePolicy === "managed-main" && a.updatePolicy !== "managed-main") return 1;
    return a.name.localeCompare(b.name);
  });
}

function buildLabel(build: LlamaBuild): string {
  const version = build.version ? ` ${shortVersion(build.version)}` : "";
  return build.updatePolicy === "managed-main" ? `Main${version}` : `${build.name}${version ? ` (${shortVersion(build.version!)})` : ""}`;
}

function shortVersion(version: string): string {
  return version.length > 12 ? version.slice(0, 12) : version;
}

function scoreAsset(name: string, preferred: string): number {
  const lower = name.toLowerCase();
  let score = preferred.toLowerCase().split(/\s+/).reduce((total, word) => total + (lower.includes(word) ? 10 : 0), 0);
  if (lower.startsWith("llama")) score += 100;
  if (lower.startsWith("cudart")) score -= 1000;
  if (lower.includes("server")) score += 5;
  return score;
}

function targetParts(target: string): string[] {
  return target.split(/\s+/).map((part) => part.trim()).filter(Boolean);
}

function targetSearch(os: string, accelerator: string, cuda: string): string {
  return [os, accelerator, accelerator === "cuda" ? cuda : ""].filter(Boolean).join(" ");
}

function targetFromSearch(search: string): { os: string; accelerator: string; cuda: string } {
  const lower = search.toLowerCase();
  return {
    os: lower.includes("linux") ? "linux" : lower.includes("mac") ? "macos" : "win",
    accelerator: lower.includes("metal") ? "metal" : lower.includes("vulkan") ? "vulkan" : lower.includes("cpu") ? "cpu" : "cuda",
    cuda: lower.includes("cu13") || lower.includes("cuda 13") ? "cu13" : "cu12"
  };
}

function platformName(platform: NodeJS.Platform): string {
  if (platform === "win32") return "Windows";
  if (platform === "darwin") return "macOS";
  if (platform === "linux") return "Linux";
  return platform;
}

function titleCase(value: string): string {
  return value ? `${value[0].toUpperCase()}${value.slice(1)}` : value;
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
    checkMainUpdate: async () => previewConfig,
    openExternal: async (url) => {
      window.open(url, "_blank", "noopener,noreferrer");
    },
    exportConfig: async () => undefined,
    importConfig: async () => undefined,
    onLog: () => () => undefined,
    onRunChanged: () => () => undefined
  };
}

createRoot(document.getElementById("root")!).render(<App />);
