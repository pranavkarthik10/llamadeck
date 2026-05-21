import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import type { ModelFolder, ModelRef } from "../shared/types";

export async function scanModelFolders(folders: ModelFolder[]): Promise<ModelRef[]> {
  const models: ModelRef[] = [];

  for (const folder of folders.filter((item) => item.enabled)) {
    const entries = await walk(folder.path).catch(() => []);
    for (const filePath of entries.filter((entry) => entry.toLowerCase().endsWith(".gguf"))) {
      const stat = await fs.stat(filePath).catch(() => undefined);
      if (!stat?.isFile()) continue;

      const filename = path.basename(filePath);
      models.push({
        id: nanoid(),
        name: filename.replace(/\.gguf$/i, ""),
        path: filePath,
        folderPath: folder.path,
        filename,
        sizeBytes: stat.size,
        quant: guessQuant(filename)
      });
    }
  }

  return models.sort((a, b) => a.filename.localeCompare(b.filename));
}

async function walk(root: string): Promise<string[]> {
  const out: string[] = [];
  const entries = await fs.readdir(root, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(full)));
    } else {
      out.push(full);
    }
  }
  return out;
}

function guessQuant(filename: string): string | undefined {
  return filename.match(/\b(IQ[1-4]_[A-Z0-9]+|Q[2-8]_K_[A-Z]+|Q[2-8]_[A-Z]+|F32|F16|BF16)\b/i)?.[0]?.toUpperCase();
}
