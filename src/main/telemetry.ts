import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { TelemetrySnapshot } from "../shared/types";

const execFileAsync = promisify(execFile);

export async function readTelemetry(): Promise<TelemetrySnapshot> {
  if (process.platform === "darwin") {
    return { gpuName: "Apple GPU", gpuUsage: "Unavailable", vramUsage: "Unified memory" };
  }

  try {
    const { stdout } = await execFileAsync("nvidia-smi", [
      "--query-gpu=name,utilization.gpu,memory.used,memory.total",
      "--format=csv,noheader,nounits"
    ]);
    const [name, usage, used, total] = stdout.split(/\r?\n/)[0]?.split(",").map((part) => part.trim()) ?? [];
    return {
      gpuName: name || "NVIDIA GPU",
      gpuUsage: usage ? `${usage}%` : "Unavailable",
      vramUsage: used && total ? `${used} / ${total} MB` : "Unavailable"
    };
  } catch {
    return { gpuName: "GPU telemetry unavailable", gpuUsage: "-", vramUsage: "-" };
  }
}
