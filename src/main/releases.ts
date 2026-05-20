import type { GithubRelease, ReleaseSource } from "../shared/types";

type GithubApiRelease = {
  id: number;
  name: string | null;
  tag_name: string;
  html_url: string;
  assets: Array<{ name: string; browser_download_url: string; size: number }>;
};

export async function getReleases(source: ReleaseSource): Promise<GithubRelease[]> {
  if (source.kind === "direct") {
    return [
      {
        id: Date.now(),
        name: source.name,
        tagName: "direct",
        htmlUrl: source.url,
        assets: [{ name: source.url.split("/").pop() || "download", browserDownloadUrl: source.url, size: 0 }]
      }
    ];
  }

  const response = await fetch(source.url, {
    headers: {
      "User-Agent": "LlamaDeck"
    }
  });
  if (!response.ok) throw new Error(`Release request failed: ${response.status}`);
  const releases = (await response.json()) as GithubApiRelease[];
  return releases.map((release) => ({
    id: release.id,
    name: release.name || release.tag_name,
    tagName: release.tag_name,
    htmlUrl: release.html_url,
    assets: release.assets.map((asset) => ({
      name: asset.name,
      browserDownloadUrl: asset.browser_download_url,
      size: asset.size
    }))
  }));
}
