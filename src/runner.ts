import { spawnSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import type { TraceEvent } from "./types.js";

const PRELOAD_PATH = path.join(__dirname, "tracer-preload.js");
const TRACE_TIMEOUT_MS = 10_000;

export interface RunResult {
  events: TraceEvent[];
  timedOut: boolean;
  exitCode: number | null;
  stderr: string;
}

export function runWithTracer(mainPath: string, tmpDir: string): RunResult {
  if (!fs.existsSync(mainPath)) {
    return { events: [], timedOut: false, exitCode: null, stderr: `main not found: ${mainPath}` };
  }

  const logFile = path.join(os.tmpdir(), `witpad-trace-${Date.now()}.json`);

  const result = spawnSync(
    process.execPath,
    [
      "--require", PRELOAD_PATH,
      "-e", `require(${JSON.stringify(mainPath)})`,
    ],
    {
      env: {
        ...process.env,
        TRACE_LOG_FILE: logFile,
        NODE_PATH: path.join(tmpDir, "node_modules"),
      },
      timeout: TRACE_TIMEOUT_MS,
      encoding: "utf8",
      cwd: tmpDir,
    }
  );

  const timedOut = result.signal === "SIGTERM" || result.error?.message?.includes("ETIMEDOUT") || false;
  const events = readTraceLog(logFile);

  try { fs.unlinkSync(logFile); } catch { /* best-effort */ }

  return {
    events,
    timedOut,
    exitCode: result.status,
    stderr: result.stderr?.trim() ?? "",
  };
}

function readTraceLog(logFile: string): TraceEvent[] {
  try {
    if (!fs.existsSync(logFile)) return [];
    const raw = fs.readFileSync(logFile, "utf8");
    return JSON.parse(raw) as TraceEvent[];
  } catch {
    return [];
  }
}
