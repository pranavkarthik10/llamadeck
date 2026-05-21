import { BrowserWindow } from "electron";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import type { AppConfig, LlamaBuild, ModelRef, RunSession } from "../shared/types";

export class Runner {
  private child?: ChildProcessWithoutNullStreams;
  private session: RunSession = { id: nanoid(), status: "stopped", command: "" };

  get activeRun(): RunSession {
    return this.session;
  }

  buildCommand(config: AppConfig, buildId: string, modelId: string | undefined, presetId: string): string {
    const build = requireItem(config.builds.find((item) => item.id === buildId), "build");
    const preset = requireItem(config.presets.find((item) => item.id === presetId), "preset");
    const model = modelId ? config.models.find((item) => item.id === modelId) : undefined;
    const executable = resolveExecutable(build, preset.runtime);
    const args = model ? [`-m "${model.path}"`] : [];
    args.push(...preset.args.filter((arg) => arg.enabled && arg.value.trim()).map((arg) => arg.value.trim()));
    return `"${executable}" ${args.join(" ")}`.trim();
  }

  start(config: AppConfig, buildId: string, modelId: string | undefined, presetId: string): RunSession {
    if (this.child && this.child.exitCode === null) {
      throw new Error("Only one active run is supported.");
    }
    this.child = undefined;

    const build = requireItem(config.builds.find((item) => item.id === buildId), "build");
    const preset = requireItem(config.presets.find((item) => item.id === presetId), "preset");
    const model = modelId ? config.models.find((item) => item.id === modelId) : undefined;
    const executable = resolveExecutable(build, preset.runtime);
    const args = buildArgs(model, preset.args);
    if (!fs.existsSync(executable)) {
      this.session = {
        id: nanoid(),
        status: "failed",
        command: `"${executable}" ${args.map(quoteArg).join(" ")}`.trim(),
        startedAt: new Date().toISOString()
      };
      emitLog(`Missing executable: ${executable}`);
      emitRun(this.session);
      return this.session;
    }

    this.session = {
      id: nanoid(),
      status: "starting",
      command: `"${executable}" ${args.map(quoteArg).join(" ")}`.trim(),
      startedAt: new Date().toISOString()
    };
    emitRun(this.session);

    this.child = spawn(executable, args, {
      cwd: build.directory,
      windowsHide: true
    });

    this.child.stdout.on("data", (chunk) => emitLog(chunk.toString()));
    this.child.stderr.on("data", (chunk) => emitLog(chunk.toString()));
    this.child.once("spawn", () => {
      this.session = { ...this.session, status: "running" };
      emitRun(this.session);
    });
    this.child.once("error", (error) => {
      emitLog(error.message);
      this.session = { ...this.session, status: "failed" };
      emitRun(this.session);
      this.child = undefined;
    });
    this.child.once("exit", (code) => {
      const wasStopped = this.session.status === "stopped";
      this.session = { ...this.session, status: wasStopped ? "stopped" : "exited", exitCode: code ?? undefined };
      emitRun(this.session);
      this.child = undefined;
    });

    return this.session;
  }

  stop(): RunSession {
    const child = this.child;
    this.child = undefined;
    if (child && child.exitCode === null) {
      child.kill();
    }

    this.session = { ...this.session, status: "stopped" };
    emitRun(this.session);
    return this.session;
  }
}

function buildArgs(model: ModelRef | undefined, presetArgs: Array<{ enabled: boolean; value: string }>): string[] {
  const args: string[] = [];
  if (model) args.push("-m", model.path);
  for (const arg of presetArgs) {
    if (!arg.enabled || !arg.value.trim()) continue;
    args.push(...splitArgs(arg.value));
  }
  return args;
}

function splitArgs(input: string): string[] {
  return input.match(/"([^"]*)"|'([^']*)'|[^\s]+/g)?.map((part) => part.replace(/^["']|["']$/g, "")) ?? [];
}

function quoteArg(arg: string): string {
  return /\s/.test(arg) ? `"${arg}"` : arg;
}

function resolveExecutable(build: LlamaBuild, runtime: "server" | "cli"): string {
  if (runtime === "server") return build.serverPath || path.join(build.directory, process.platform === "win32" ? "llama-server.exe" : "llama-server");
  return build.cliPath || path.join(build.directory, process.platform === "win32" ? "llama-cli.exe" : "llama-cli");
}

function requireItem<T>(item: T | undefined, name: string): T {
  if (!item) throw new Error(`Select a ${name} first.`);
  return item;
}

function emitLog(line: string): void {
  BrowserWindow.getAllWindows().forEach((window) => window.webContents.send("log", line));
}

function emitRun(run: RunSession): void {
  BrowserWindow.getAllWindows().forEach((window) => window.webContents.send("run-changed", run));
}
