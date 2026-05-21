import { chromium } from "playwright";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "docs", "screenshots");
const distDir = path.join(root, "dist");

if (!fs.existsSync(path.join(distDir, "index.html"))) {
  console.error("Run npm run build first.");
  process.exit(1);
}

fs.mkdirSync(outDir, { recursive: true });

function startPreview() {
  return new Promise((resolve, reject) => {
    const proc = spawn("npx", ["vite", "preview", "--port", "4173", "--strictPort", "--host", "127.0.0.1"], {
      cwd: root,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    const done = () => resolve(proc);
    proc.stdout?.on("data", (chunk) => {
      if (chunk.toString().includes("4173")) done();
    });
    proc.stderr?.on("data", (chunk) => {
      if (chunk.toString().includes("4173")) done();
    });
    proc.on("error", reject);
    setTimeout(done, 4000);
  });
}

const preview = await startPreview();
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1120, height: 740 } });

try {
  await page.goto("http://127.0.0.1:4173", { waitUntil: "networkidle" });
  await page.waitForTimeout(800);

  const tabs = [
    ["run", "Run"],
    ["builds", "Builds"],
    ["models", "Models"],
    ["presets", "Presets"],
    ["settings", "Settings"]
  ];

  for (const [name, label] of tabs) {
    await page.locator("aside .nav", { hasText: label }).click();
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(outDir, `${name}.png`) });
    console.log(`Saved ${name}.png`);
  }
} finally {
  await browser.close();
  preview.kill();
}
