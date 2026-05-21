import { bestAssetNameForTarget, downloadAndInstallBuild } from "./builds";
import { getReleases } from "./releases";
import type { AppConfig } from "../shared/types";

export const MAIN_UPDATE_CHECK_INTERVAL_MS = 4 * 60 * 60 * 1000;

export async function checkAndInstallMainUpdate(config: AppConfig): Promise<AppConfig> {
  const checkedAt = new Date().toISOString();
  const source = config.releaseSources[0];
  if (!source) {
    return { ...config, lastMainUpdateCheckAt: checkedAt, lastMainUpdateStatus: "No release source configured." };
  }

  const releases = await getReleases(source);
  const release = releases[0];
  if (!release) {
    return { ...config, lastMainUpdateCheckAt: checkedAt, lastMainUpdateStatus: "No releases found." };
  }

  const mainBuild = config.builds.find((build) => build.updatePolicy === "managed-main");
  if (mainBuild?.version && !isNewerRelease(release.tagName, mainBuild.version)) {
    return {
      ...config,
      lastMainUpdateCheckAt: checkedAt,
      lastMainUpdateStatus: `Main is current at ${mainBuild.version}.`
    };
  }

  const assetName = bestAssetNameForTarget(release, config.defaultBuildTarget);
  if (!assetName) {
    return {
      ...config,
      lastMainUpdateCheckAt: checkedAt,
      lastMainUpdateStatus: `No compatible zip asset found for ${release.tagName}.`
    };
  }

  const nextConfig = await downloadAndInstallBuild(config, release, assetName, true);
  return {
    ...nextConfig,
    lastMainUpdateCheckAt: checkedAt,
    lastMainUpdateStatus: `Installed Main ${release.tagName} from ${assetName}.`
  };
}

function isNewerRelease(candidate: string, current: string): boolean {
  const candidateParts = versionParts(candidate);
  const currentParts = versionParts(current);
  if (!candidateParts.length || !currentParts.length) return candidate !== current;

  const length = Math.max(candidateParts.length, currentParts.length);
  for (let index = 0; index < length; index += 1) {
    const candidatePart = candidateParts[index] ?? 0;
    const currentPart = currentParts[index] ?? 0;
    if (candidatePart > currentPart) return true;
    if (candidatePart < currentPart) return false;
  }
  return candidate !== current;
}

function versionParts(version: string): number[] {
  return version
    .replace(/^[^\d]*/, "")
    .split(/[^\d]+/)
    .filter(Boolean)
    .map((part) => Number(part))
    .filter((part) => Number.isFinite(part));
}
