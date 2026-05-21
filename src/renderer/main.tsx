import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { ChevronDown, Copy, ExternalLink, FolderOpen, Pencil, Play, Plus, RefreshCcw, Save, Square, Trash2, X } from "lucide-react";
import type {
  AppConfig,
  AppSnapshot,
  AppUpdateInfo,
  GithubRelease,
  LaunchPreset,
  LlamaBuild,
  ModelFolder,
  PresetArg,
  StoragePaths
} from "../shared/types";
import "./styles.css";

const emptySnapshot: AppSnapshot = {
  config: { builds: [], modelFolders: [], models: [], presets: [], releaseSources: [], defaultBuildTarget: "win cuda cu12", autoInstallMainUpdates: false, openAtLogin: false, selectedPresetId: undefined },
  activeRun: { id: "none", status: "stopped", command: "" },
  telemetry: { gpuName: "Loading", gpuUsage: "-", vramUsage: "-" },
  runLogs: [],
  activityLogs: [],
  storagePaths: {
    userData: "…/LlamaDeck",
    configFile: "…/LlamaDeck/config.json",
    buildsDir: "…/LlamaDeck/builds",
    downloadsDir: "…/LlamaDeck/downloads"
  },
  platform: { os: "win32", defaultAccelerator: "cuda", defaultAssetSearch: "win cuda cu12" }
};

const api = window.llamaDeck ?? createBrowserPreviewApi();

function App(): React.ReactElement {
  const [snapshot, setSnapshot] = useState<AppSnapshot>(emptySnapshot);
  const [tab, setTab] = useState("Run");
  const [command, setCommand] = useState("");
  const [runLogs, setRunLogs] = useState<string[]>([]);
  const [activityLogs, setActivityLogs] = useState<string[]>([]);
  const [releases, setReleases] = useState<GithubRelease[]>([]);
  const [appVersion, setAppVersion] = useState("…");
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo>({ state: "idle" });
  const config = snapshot.config;

  useEffect(() => {
    api.getSnapshot().then((next) => {
      setSnapshot(next);
      setRunLogs(next.runLogs);
      setActivityLogs(next.activityLogs);
    });
    api.getAppVersion().then(setAppVersion).catch(() => setAppVersion("dev"));
    api.getAppUpdateStatus().then(setAppUpdate).catch(() => undefined);
    return api.onRunLog((line) => setRunLogs((current) => [...current.slice(-300), line]));
  }, []);

  useEffect(() => api.onActivityLog((line) => setActivityLogs((current) => [...current.slice(-100), line])), []);

  useEffect(() => api.onAppUpdateChanged(setAppUpdate), []);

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
            runLogs={runLogs}
            snapshot={snapshot}
            onConfig={updateConfig}
          />
        )}
        {tab === "Builds" && <BuildsTab snapshot={snapshot} releases={releases} setReleases={setReleases} onSnapshot={setSnapshot} onConfig={updateConfig} onEditTarget={() => setTab("Settings")} />}
        {tab === "Models" && <ModelsTab config={config} onConfig={updateConfig} />}
        {tab === "Presets" && <PresetsTab config={config} onConfig={updateConfig} />}
        {tab === "Settings" && (
          <SettingsTab
            config={config}
            appVersion={appVersion}
            appUpdate={appUpdate}
            activityLogs={activityLogs}
            storagePaths={snapshot.storagePaths}
            onConfig={updateConfig}
            onAppUpdate={setAppUpdate}
          />
        )}
      </main>
      <footer className="statusBar">
        <button className="statusBrand" type="button" title={`Process ${titleCase(snapshot.activeRun.status)}`}>
          <span className={snapshot.activeRun.status === "running" ? "dot live" : "dot"} />
          {titleCase(snapshot.activeRun.status)}
        </button>
        <button
          className={appUpdate.state === "available" || appUpdate.state === "ready" ? "updateLink hasUpdate" : "updateLink"}
          type="button"
          onClick={() => {
            if (appUpdate.state === "ready") {
              void api.installAppUpdate();
              return;
            }
            setTab("Settings");
          }}
          title={statusBarUpdateTitle(appVersion, appUpdate)}
        >
          {statusBarUpdateLabel(appVersion, appUpdate)}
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
  runLogs: string[];
  snapshot: AppSnapshot;
  onConfig: (config: AppConfig) => void;
}): React.ReactElement {
  const { config, command, runLogs, snapshot, onConfig } = props;
  const canRun = Boolean(config.selectedBuildId && config.selectedPresetId);

  return (
    <section>
      <h1>Run</h1>
      <div className="runGrid">
        <div className="runMain">
          <Panel>
            <Field label="Build">
              <select value={config.selectedBuildId ?? ""} onChange={(event) => onConfig({ ...config, selectedBuildId: event.target.value })}>
                <option value="">Choose a build…</option>
                {config.builds.map((build) => (
                  <option key={build.id} value={build.id}>
                    {buildLabel(build)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Model">
              <select value={config.selectedModelId ?? ""} onChange={(event) => onConfig({ ...config, selectedModelId: event.target.value })}>
                <option value="">Optional, no model</option>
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
              <button disabled={!command} onClick={() => api.copyText(command)}>
                <Copy size={15} /> Copy command
              </button>
            </div>
            <details className="commandDetails">
              <summary>Generated command</summary>
              <textarea value={command} readOnly rows={4} className="mono" placeholder="Select a build and preset to preview the command." />
            </details>
          </Panel>
          <h2>Logs</h2>
          <pre className="logs">{runLogs.length ? runLogs.join("") : "Process output will appear here when a run is active."}</pre>
        </div>
        <StatsPanel snapshot={snapshot} />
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
          Download a llama.cpp build
        </button>
        <p className="helperText">Pull a release binary from GitHub or a custom source. Set your preferred platform and accelerator in Settings.</p>
        {downloadOpen && (
          <div className="accordionBody">
        <div className="releaseHeader">
          <div>
            <h2>Release binary</h2>
            <p>Official ggml-org/llama.cpp releases, or add your own GitHub releases or direct download URL.</p>
          </div>
              <div className="row">
                <button onClick={refreshReleases}><RefreshCcw size={15} /> Refresh source</button>
                <button onClick={() => setSourceModalOpen(true)}><Plus size={15} /> Add source</button>
              </div>
            </div>
            <div className="targetInline">
              <span className="targetInlineLabel">Target</span>
              <div className="targetSummary compact">
                {targetParts(defaultTarget).map((part) => <span key={part}>{part}</span>)}
              </div>
              <button className="iconButton" title="Edit default target in Settings" onClick={onEditTarget}>
                <Pencil size={15} />
              </button>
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
          Install as Main (replaces the current Main build only)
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
              <h2>{buildLabel(selected)}</h2>
              <button className="dangerButton" onClick={deleteSelected}><Trash2 size={15} /> Remove</button>
            </div>
            <BuildPolicyBadge policy={selected.updatePolicy} />
            <Field label="Version"><input value={selected.version ?? ""} onChange={(event) => update({ ...selected, version: event.target.value })} placeholder="e.g. b1234 or v1.2.3" /></Field>
            {selected.updatePolicy !== "managed-main" && (
              <Field label="Display name"><input value={selected.name} onChange={(event) => update({ ...selected, name: event.target.value })} /></Field>
            )}
            <Field label="Directory">
              <PathInput value={selected.directory} onChange={(directory) => update({ ...selected, ...pathsForBuildDirectory(directory) })} />
            </Field>
          </Panel>
        ) : (
          <Panel>
            <div className="emptyState">
              <h2>No builds yet</h2>
              <p>Add a local llama.cpp folder, or download a release above.</p>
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
        <button onClick={scan}><RefreshCcw size={15} /> Rescan folders</button>
      </Panel>
      {config.models.length === 0 ? (
        <p className="helperText emptyHint">No models found. Add a folder above and rescan.</p>
      ) : (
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
      )}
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
              <textarea value={importCommand} onChange={(event) => setImportCommand(event.target.value)} rows={3} className="mono" placeholder="Paste a llama-server command or just its flags" />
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

function SettingsTab(props: {
  config: AppConfig;
  appVersion: string;
  appUpdate: AppUpdateInfo;
  activityLogs: string[];
  storagePaths: StoragePaths;
  onConfig: (config: AppConfig) => void;
  onAppUpdate: (info: AppUpdateInfo) => void;
}): React.ReactElement {
  const { config, appVersion, appUpdate, activityLogs, storagePaths, onConfig, onAppUpdate } = props;
  const mainBuild = config.builds.find((build) => build.updatePolicy === "managed-main");
  const otherBuildCount = config.builds.filter((build) => build.updatePolicy !== "managed-main").length;
  const [backupStatus, setBackupStatus] = useState("");
  const detectedTarget = targetFromSearch(config.defaultBuildTarget);
  const [targetOs, setTargetOs] = useState(detectedTarget.os);
  const [targetAccel, setTargetAccel] = useState(detectedTarget.accelerator);
  const [targetCuda, setTargetCuda] = useState(detectedTarget.cuda);
  const defaultTarget = targetSearch(targetOs, targetAccel, targetCuda);

  const saveTarget = (os: string, accel: string, cuda: string): void => {
    onConfig({ ...config, defaultBuildTarget: targetSearch(os, accel, cuda) });
  };

  const exportConfig = async (): Promise<void> => {
    const filePath = await api.exportConfig();
    if (filePath) setBackupStatus(`Saved to ${filePath}`);
  };
  const importConfig = async (): Promise<void> => {
    const imported = await api.importConfig();
    if (imported) {
      onConfig(imported);
      setBackupStatus("Config imported.");
    }
  };
  const checkMainUpdate = async (): Promise<void> => {
    const next = await api.checkMainUpdate();
    onConfig(next);
  };
  const checkAppUpdate = async (): Promise<void> => {
    onAppUpdate(await api.checkAppUpdate());
  };
  const downloadAppUpdate = async (): Promise<void> => {
    onAppUpdate(await api.downloadAppUpdate());
  };

  return (
    <section className="settingsPage">
      <h1>Settings</h1>

      <SettingsSection title="LlamaDeck updates" description="Check for new app releases. Updates apply when you restart.">
        <Metric label="Version" value={`v${appVersion}`} />
        <Metric label="Status" value={appUpdateLabel(appUpdate)} />
        <div className="row">
          <button onClick={checkAppUpdate} disabled={appUpdate.state === "checking" || appUpdate.state === "downloading"}>
            <RefreshCcw size={15} /> Check for updates
          </button>
          {appUpdate.state === "available" && (
            <button onClick={downloadAppUpdate}>Download update</button>
          )}
          {appUpdate.state === "ready" && (
            <button onClick={() => api.installAppUpdate()}>Restart to install</button>
          )}
        </div>
        {appUpdate.message && <p className="helperText">{appUpdate.message}</p>}
      </SettingsSection>

      <SettingsSection title="Tray" description="Closing the window keeps LlamaDeck running in the tray. That is always on.">
        <label className="checkRow">
          <input
            type="checkbox"
            checked={config.openAtLogin}
            onChange={(event) => onConfig({ ...config, openAtLogin: event.target.checked })}
          />
          Open LlamaDeck at login (tray only)
        </label>
      </SettingsSection>

      <SettingsSection title="Main build" description="LlamaDeck keeps one managed llama.cpp build called Main. Auto-updates replace Main only. Any other builds you add are left alone.">
        <div className="settingsFacts">
          <div className="settingsFact">
            <span>Installed</span>
            <strong>{mainBuild ? buildLabel(mainBuild) : "Not installed"}</strong>
          </div>
          <div className="settingsFact">
            <span>Last checked</span>
            <strong>{config.lastMainUpdateCheckAt ? new Date(config.lastMainUpdateCheckAt).toLocaleString() : "Never"}</strong>
          </div>
          {otherBuildCount > 0 && (
            <div className="settingsFact">
              <span>Other builds</span>
              <strong>{otherBuildCount}</strong>
            </div>
          )}
        </div>
        {config.lastMainUpdateStatus && <p className="helperText settingsStatus">{config.lastMainUpdateStatus}</p>}
        <label className="checkRow">
          <input
            type="checkbox"
            checked={config.autoInstallMainUpdates}
            onChange={(event) => onConfig({ ...config, autoInstallMainUpdates: event.target.checked })}
          />
          Check for Main updates every 4 hours and install automatically
        </label>
        <div className="row">
          <button onClick={checkMainUpdate}><RefreshCcw size={15} /> Check now</button>
        </div>
        {activityLogs.length > 0 && (
          <details className="activityLogBox" open>
            <summary>Update activity</summary>
            <pre className="activityLog">{activityLogs.join("")}</pre>
          </details>
        )}
      </SettingsSection>

      <SettingsSection title="Default download target" description="Used when sorting release binaries and selecting assets for Main auto-updates.">
        <div className="targetGrid">
          <Field label="Platform">
            <select value={targetOs} onChange={(event) => { setTargetOs(event.target.value); saveTarget(event.target.value, targetAccel, targetCuda); }}>
              <option value="win">Windows</option>
              <option value="macos">macOS</option>
              <option value="linux">Linux</option>
            </select>
          </Field>
          <Field label="Accelerator">
            <select value={targetAccel} onChange={(event) => { setTargetAccel(event.target.value); saveTarget(targetOs, event.target.value, targetCuda); }}>
              <option value="cuda">CUDA</option>
              <option value="vulkan">Vulkan</option>
              <option value="metal">Metal</option>
              <option value="cpu">CPU</option>
            </select>
          </Field>
          {targetAccel === "cuda" && (
            <Field label="CUDA version">
              <select value={targetCuda} onChange={(event) => { setTargetCuda(event.target.value); saveTarget(targetOs, targetAccel, event.target.value); }}>
                <option value="cu12">CUDA 12</option>
                <option value="cu13">CUDA 13</option>
              </select>
            </Field>
          )}
        </div>
        <div className="targetSummary">
          {targetParts(defaultTarget).map((part) => <span key={part}>{part}</span>)}
        </div>
      </SettingsSection>

      <SettingsSection title="Storage" description="LlamaDeck keeps config and downloaded builds here. Model folders are referenced by path. GGUF files stay where they are.">
        <StoragePathRow label="Config" path={storagePaths.configFile} onOpen={() => api.openStoragePath("config")} />
        <StoragePathRow label="Builds" path={storagePaths.buildsDir} onOpen={() => api.openStoragePath("builds")} />
        <StoragePathRow label="Downloads" path={storagePaths.downloadsDir} onOpen={() => api.openStoragePath("downloads")} />
      </SettingsSection>

      <SettingsSection title="Backup" description="Export or import presets, build paths, model folders, and release sources. Does not include downloaded binaries or model files.">
        <div className="row">
          <button onClick={exportConfig}>Export config</button>
          <button onClick={importConfig}>Import config</button>
        </div>
        {backupStatus && <p className="helperText">{backupStatus}</p>}
      </SettingsSection>

      <SettingsSection title="About">
        <Metric label="App" value={`LlamaDeck v${appVersion}`} />
        <p className="helperText aboutCredit">
          Made by{" "}
          <button className="textLink" type="button" onClick={() => api.openExternal("https://pranavkarthik.com")}>
            Pranav
          </button>
          .
        </p>
      </SettingsSection>
    </section>
  );
}

function SettingsSection(props: { title: string; description?: string; children: React.ReactNode }): React.ReactElement {
  return (
    <section className="settingsSection">
      <div className="settingsSectionHead">
        <h2>{props.title}</h2>
        {props.description && <p className="helperText">{props.description}</p>}
      </div>
      <div className="settingsSectionBody">{props.children}</div>
    </section>
  );
}

function StatsPanel({ snapshot }: { snapshot: AppSnapshot }): React.ReactElement {
  const { activeRun, telemetry } = snapshot;
  const gpuUnavailable = telemetry.gpuName.toLowerCase().includes("unavailable");

  return (
    <Panel className="statsPanel">
      <h2 className="statsTitle">Live stats</h2>
      <Metric label="Session" value={runStatusLabel(activeRun.status)} />
      {activeRun.exitCode !== undefined && activeRun.status === "exited" && (
        <Metric label="Exit code" value={String(activeRun.exitCode)} />
      )}
      <Metric label="GPU" value={telemetry.gpuName} />
      <Metric label="GPU load" value={telemetry.gpuUsage} />
      <Metric label="VRAM" value={telemetry.vramUsage} />
      {gpuUnavailable && (
        <p className="helperText statsHint">Install NVIDIA drivers and ensure nvidia-smi is on your PATH for GPU telemetry.</p>
      )}
    </Panel>
  );
}

function BuildPolicyBadge({ policy }: { policy: LlamaBuild["updatePolicy"] }): React.ReactElement {
  if (policy === "managed-main") {
    return (
      <div className="policyBadge main">
        <span className="policyTag">Main</span>
        <span className="policyText">LlamaDeck manages this build. Updates replace Main only.</span>
      </div>
    );
  }
  return (
    <div className="policyBadge pinned">
      <span className="policyTag">Pinned</span>
      <span className="policyText">You manage this build. Updates never change it.</span>
    </div>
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

function StoragePathRow(props: { label: string; path: string; onOpen: () => void }): React.ReactElement {
  return (
    <div className="storagePathRow">
      <div className="storagePathMeta">
        <span>{props.label}</span>
        <strong title={props.path}>{formatStoragePath(props.path)}</strong>
      </div>
      <button className="iconButton" type="button" title={`Open ${props.label.toLowerCase()} folder`} onClick={props.onOpen}>
        <FolderOpen size={15} />
      </button>
    </div>
  );
}

function formatStoragePath(fullPath: string): string {
  const parts = fullPath.split(/[/\\]/).filter(Boolean);
  if (parts.length <= 2) return fullPath;
  return `…/${parts.slice(-2).join("/")}`;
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
  return { id: crypto.randomUUID(), name: "New preset", args: [newArg()] };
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
  const version = build.version ? shortVersion(build.version) : "";
  if (build.updatePolicy === "managed-main") {
    return version ? `Main (${version})` : "Main";
  }
  return version ? `${build.name} (${version})` : build.name;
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

function runStatusLabel(status: string): string {
  switch (status) {
    case "running": return "Running";
    case "starting": return "Starting…";
    case "stopped": return "Idle";
    case "exited": return "Exited";
    case "failed": return "Failed";
    default: return titleCase(status);
  }
}

function statusBarUpdateLabel(appVersion: string, info: AppUpdateInfo): string {
  switch (info.state) {
    case "checking": return "Checking for updates…";
    case "available": return info.version ? `Update available: v${info.version}` : "Update available";
    case "downloading": return info.progress !== undefined ? `Downloading… ${info.progress}%` : "Downloading update…";
    case "ready": return info.version ? `Restart to install v${info.version}` : "Restart to install";
    default: return `v${appVersion}`;
  }
}

function statusBarUpdateTitle(appVersion: string, info: AppUpdateInfo): string {
  if (info.state === "ready") return "Restart now to install the update";
  if (info.state === "available") return "Open Settings to download the update";
  if (info.state === "checking") return "Checking GitHub Releases for updates";
  return `LlamaDeck v${appVersion}`;
}

function appUpdateLabel(info: AppUpdateInfo): string {
  switch (info.state) {
    case "checking": return "Checking…";
    case "available": return info.version ? `v${info.version} available` : "Update available";
    case "downloading": return info.progress !== undefined ? `Downloading… ${info.progress}%` : "Downloading…";
    case "ready": return info.version ? `v${info.version} ready` : "Ready to install";
    case "error": return "Check failed";
    default: return info.message ?? "Up to date";
  }
}

function pathsForBuildDirectory(directory: string): Pick<LlamaBuild, "directory" | "serverPath"> {
  const sep = directory.includes("\\") ? "\\" : "/";
  const serverExe = navigator.userAgent.includes("Windows") ? "llama-server.exe" : "llama-server";
  return {
    directory,
    serverPath: directory ? `${directory}${sep}${serverExe}` : undefined
  };
}

function folderName(directory: string): string {
  return directory.split(/[\\/]/).filter(Boolean).pop() || "Local llama.cpp";
}

function createPreviewSnapshot(): AppSnapshot {
  const presetId = "preview-preset";
  const mainBuildId = "preview-main";
  const modelId = "preview-model";
  const preset: LaunchPreset = {
    id: presetId,
    name: "Default server",
    args: [
      { id: "a1", enabled: true, label: "Host", value: "--host 127.0.0.1" },
      { id: "a2", enabled: true, label: "Port", value: "--port 8080" },
      { id: "a3", enabled: true, label: "Context", value: "-c 8192" },
      { id: "a4", enabled: true, label: "GPU layers", value: "-ngl 999" },
      { id: "a5", enabled: true, label: "Flash attention", value: "-fa" }
    ]
  };
  const builds: LlamaBuild[] = [
    {
      id: mainBuildId,
      name: "Main",
      version: "b4897",
      source: "downloaded",
      updatePolicy: "managed-main",
      accelerator: "cuda",
      directory: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck\\builds\\main",
      serverPath: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck\\builds\\main\\llama-server.exe"
    },
    {
      id: "preview-pinned",
      name: "Custom CUDA build",
      version: "b4500",
      source: "manual",
      updatePolicy: "pinned",
      accelerator: "cuda",
      directory: "D:\\Tools\\llama-cpp",
      serverPath: "D:\\Tools\\llama-cpp\\llama-server.exe"
    }
  ];
  const models = [
    {
      id: modelId,
      name: "Llama-3.1-8B",
      path: "D:\\Models\\llama-3.1-8b.Q4_K_M.gguf",
      folderPath: "D:\\Models",
      filename: "llama-3.1-8b.Q4_K_M.gguf",
      sizeBytes: 4_920_000_000,
      quant: "Q4_K_M"
    }
  ];
  return {
    config: {
      builds,
      modelFolders: [{ id: "f1", path: "D:\\Models", enabled: true }],
      models,
      presets: [preset],
      releaseSources: [
        {
          id: "llamacpp",
          name: "llama.cpp official",
          kind: "github",
          url: "https://api.github.com/repos/ggml-org/llama.cpp/releases"
        }
      ],
      defaultBuildTarget: "win cuda cu12",
      autoInstallMainUpdates: false,
      openAtLogin: false,
      selectedBuildId: mainBuildId,
      selectedModelId: modelId,
      selectedPresetId: presetId
    },
    activeRun: { id: "none", status: "stopped", command: "" },
    telemetry: { gpuName: "NVIDIA GeForce RTX 4070", gpuUsage: "12%", vramUsage: "6240 / 12288 MB" },
    runLogs: [],
    activityLogs: ["[10:32:01 AM] Main is current at b4897.\n"],
    storagePaths: {
      userData: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck",
      configFile: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck\\config.json",
      buildsDir: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck\\builds",
      downloadsDir: "C:\\Users\\You\\AppData\\Roaming\\LlamaDeck\\downloads"
    },
    platform: { os: "win32", defaultAccelerator: "cuda", defaultAssetSearch: "win cuda cu12" }
  };
}

function createBrowserPreviewApi(): Window["llamaDeck"] {
  let previewConfig = createPreviewSnapshot().config;
  const previewSnapshot = createPreviewSnapshot();
  return {
    getSnapshot: async () => ({ ...previewSnapshot, config: previewConfig }),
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
      const exe = build?.serverPath ?? "llama-server.exe";
      const args = [
        model ? `-m "${model.path}"` : "",
        ...(preset?.args.filter((arg) => arg.enabled).map((arg) => arg.value) ?? [])
      ].filter(Boolean);
      return `"${exe}" ${args.join(" ")}`.trim();
    },
    copyText: async (text) => navigator.clipboard?.writeText(text),
    startRun: async (_buildId, _modelId, _presetId) => ({ id: "preview", status: "running", command: "Preview mode" }),
    stopRun: async () => ({ id: "preview", status: "stopped", command: "" }),
    getReleases: async () => [],
    downloadBuild: async () => previewConfig,
    checkMainUpdate: async () => previewConfig,
    getAppVersion: async () => "0.1.0",
    getAppUpdateStatus: async () => ({ state: "idle", message: "Updates are checked in installed builds only." }),
    checkAppUpdate: async () => ({ state: "idle", message: "Updates are checked in installed builds only." }),
    downloadAppUpdate: async () => ({ state: "idle" }),
    installAppUpdate: async () => undefined,
    openExternal: async (url) => {
      window.open(url, "_blank", "noopener,noreferrer");
    },
    openStoragePath: async () => undefined,
    exportConfig: async () => undefined,
    importConfig: async () => undefined,
    onRunLog: () => () => undefined,
    onActivityLog: () => () => undefined,
    onRunChanged: () => () => undefined,
    onAppUpdateChanged: () => () => undefined
  };
}

createRoot(document.getElementById("root")!).render(<App />);
