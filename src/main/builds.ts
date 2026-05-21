import fs from "node:fs/promises";
import path from "node:path";
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import extract from "extract-zip";
import { nanoid } from "nanoid";
import type { Accelerator, AppConfig, GithubRelease, LlamaBuild } from "../shared/types";
import { appDataPath } from "./store";

export function detectPlatformDefaults(): { os: NodeJS.Platform; defaultAccelerator: Accelerator; defaultAssetSearch: string } {
  if (process.platform === "win32") {
    return { os: process.platform, defaultAccelerator: "cuda", defaultAssetSearch: "win cuda cu12" };
  }
  if (process.platform === "darwin") {
    return { os: process.platform, defaultAccelerator: "metal", defaultAssetSearch: "macos metal arm64" };
  }
  if (process.platform === "linux") {
    return { os: process.platform, defaultAccelerator: "cuda", defaultAssetSearch: "linux cuda cu12" };
  }
  return { os: process.platform, defaultAccelerator: "unknown", defaultAssetSearch: "" };
}

export function scoreAssetForCurrentPlatform(name: string): number {
  const lower = name.toLowerCase();
  const defaults = detectPlatformDefaults();
  let score = 0;

  if (defaults.os === "win32" && (lower.includes("win") || lower.includes("windows"))) score += 5;
  if (defaults.os === "darwin" && (lower.includes("macos") || lower.includes("osx") || lower.includes("darwin"))) score += 5;
  if (defaults.os === "linux" && lower.includes("linux")) score += 5;

  if (defaults.defaultAccelerator === "cuda" && (lower.includes("cuda") || lower.includes("cu12"))) score += 4;
  if (defaults.defaultAccelerator === "metal" && lower.includes("metal")) score += 4;
  if (lower.includes("x64") || lower.includes("x86_64") || lower.includes("arm64")) score += 1;
  if (lower.endsWith(".zip")) score += 1;
  return score;
}

export function bestAssetNameForTarget(release: GithubRelease, target: string): string | undefined {
  return [...release.assets]
    .filter((asset) => asset.name.toLowerCase().endsWith(".zip"))
    .sort((a, b) => scoreAssetForTarget(b.name, target) - scoreAssetForTarget(a.name, target))[0]?.name;
}

function scoreAssetForTarget(name: string, target: string): number {
  const lower = name.toLowerCase();
  let score = target.toLowerCase().split(/\s+/).reduce((total, word) => total + (lower.includes(word) ? 10 : 0), 0);
  if (lower.startsWith("llama")) score += 100;
  if (lower.startsWith("cudart")) score -= 1000;
  if (lower.includes("server")) score += 5;
  if (lower.endsWith(".zip")) score += 1;
  return score;
}

export async function downloadAndInstallBuild(config: AppConfig, release: GithubRelease, assetName: string, deleteOlder: boolean): Promise<AppConfig> {
  const asset = release.assets.find((item) => item.name === assetName);
  if (!asset) throw new Error("Select a release asset first.");

  const buildsRoot = appDataPath("builds");
  const downloadsRoot = appDataPath("downloads");
  await fs.mkdir(buildsRoot, { recursive: true });
  await fs.mkdir(downloadsRoot, { recursive: true });

  const cleanName = asset.name.replace(/[^a-z0-9_.-]/gi, "_");
  const downloadPath = path.join(downloadsRoot, cleanName);
  const installDir = deleteOlder
    ? path.join(buildsRoot, "main")
    : path.join(buildsRoot, `${release.tagName}-${cleanName.replace(/\.(zip|7z|tar\.gz)$/i, "")}`);

  const response = await fetch(asset.browserDownloadUrl);
  if (!response.ok || !response.body) throw new Error(`Download failed: ${response.status}`);
  await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream<Uint8Array>), createWriteStream(downloadPath));

  await fs.rm(installDir, { recursive: true, force: true });
  await fs.mkdir(installDir, { recursive: true });

  if (downloadPath.toLowerCase().endsWith(".zip")) {
    await extract(downloadPath, { dir: installDir });
  } else {
    throw new Error("Only .zip build assets are supported right now.");
  }

  const serverPath = await findExecutable(installDir, executableName("llama-server"));
  const cliPath = await findExecutable(installDir, executableName("llama-cli"));
  const build: LlamaBuild = {
    id: nanoid(),
    name: deleteOlder ? "Main" : `${release.tagName} - ${asset.name}`,
    version: release.tagName,
    source: "downloaded",
    updatePolicy: deleteOlder ? "managed-main" : "pinned",
    accelerator: inferAccelerator(asset.name),
    directory: serverPath ? path.dirname(serverPath) : installDir,
    serverPath,
    cliPath
  };

  const nextBuilds = deleteOlder
    ? [...config.builds.filter((item) => item.updatePolicy !== "managed-main"), build]
    : [...config.builds, build];
  return { ...config, builds: nextBuilds, selectedBuildId: build.id };
}

async function findExecutable(root: string, fileName: string): Promise<string | undefined> {
  const entries = await fs.readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      const found = await findExecutable(full, fileName);
      if (found) return found;
    } else if (entry.name.toLowerCase() === fileName.toLowerCase()) {
      return full;
    }
  }
  return undefined;
}

function executableName(base: string): string {
  return process.platform === "win32" ? `${base}.exe` : base;
}

function inferAccelerator(name: string): Accelerator {
  const lower = name.toLowerCase();
  if (lower.includes("cuda") || lower.includes("cu12") || lower.includes("cu11")) return "cuda";
  if (lower.includes("vulkan")) return "vulkan";
  if (lower.includes("metal")) return "metal";
  if (lower.includes("rocm")) return "rocm";
  if (lower.includes("cpu")) return "cpu";
  return "unknown";
}
