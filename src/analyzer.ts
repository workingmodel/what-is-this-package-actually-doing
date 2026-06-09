import type { Finding, PackageInfo, TraceEvent } from "./types.js";

// Known telemetry/tracking hostnames
const TELEMETRY_HOSTS = new Set([
  "sentry.io",
  "o.sentry.io",
  "ingest.sentry.io",
  "api.segment.io",
  "api.mixpanel.com",
  "api.amplitude.com",
  "api2.amplitude.com",
  "cdn.heapanalytics.com",
  "api.heapanalytics.com",
  "dc.services.visualstudio.com",
  "telemetry.next.js.org",
  "telemetry.nextjs.org",
  "input.telemetry.samsung.com",
  "api.rollbar.com",
  "bugsnag.com",
  "notify.bugsnag.com",
]);

// Commands that are immediately suspicious
const DANGEROUS_CMD_PATTERNS = [
  /\brm\s+-rf?\b/,
  /\bcurl\b.*\|\s*(ba)?sh/,
  /\bwget\b.*\|\s*(ba)?sh/,
  /\bsudo\b/,
  /\bchmod\b/,
  /\bchown\b/,
  /\beval\b/,
  /\bbase64\b/,
  /\bpython\b.*-c/,
  /\bnode\b.*-e/,
];

function extractHostname(url: string): string {
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname;
  } catch {
    return url.split("/")[0] ?? url;
  }
}

function isTelemetryHost(hostname: string): boolean {
  return TELEMETRY_HOSTS.has(hostname) || hostname.includes("telemetry") || hostname.includes("analytics") || hostname.includes("tracking");
}

export function analyze(events: TraceEvent[], packageInfo: PackageInfo): Finding[] {
  const findings: Finding[] = [];

  checkInstallScripts(packageInfo, findings);
  checkNetworkCalls(events, findings);
  checkFileWrites(events, findings);
  checkSensitiveReads(events, findings);
  checkChildProcesses(events, findings);

  if (findings.length === 0 && events.length === 0) {
    findings.push({
      severity: "info",
      category: "Runtime",
      message: "No suspicious activity detected on require.",
      detail: "No network calls, file writes, child processes, or sensitive reads were observed.",
    });
  }

  return findings;
}

function checkInstallScripts(info: PackageInfo, findings: Finding[]): void {
  if (info.hasInstallScript) {
    findings.push({
      severity: "warning",
      category: "Install Script",
      message: `${info.name} runs a script on install (preinstall/install/postinstall).`,
      detail: "Install scripts execute arbitrary code during npm install — before you've reviewed anything. This is a common supply-chain attack vector.",
    });
  }
}

function checkNetworkCalls(events: TraceEvent[], findings: Finding[]): void {
  const networkEvents = events.filter((e) => e.type === "http" || e.type === "https");
  if (networkEvents.length === 0) return;

  const telemetry = networkEvents.filter((e) => isTelemetryHost(extractHostname(e.detail)));
  const other = networkEvents.filter((e) => !isTelemetryHost(extractHostname(e.detail)));

  if (telemetry.length > 0) {
    const hosts = [...new Set(telemetry.map((e) => extractHostname(e.detail)))].join(", ");
    findings.push({
      severity: "error",
      category: "Telemetry",
      message: `Makes outbound calls to known telemetry/tracking services on require: ${hosts}`,
      detail: "This package phones home when imported — before you do anything with it.",
    });
  }

  if (other.length > 0) {
    const hosts = [...new Set(other.map((e) => extractHostname(e.detail)))].join(", ");
    findings.push({
      severity: "warning",
      category: "Network",
      message: `Makes ${other.length} outbound network request(s) on require: ${hosts}`,
      detail: "Network calls at require-time are unusual. Most packages shouldn't need the internet just to be imported.",
    });
  }
}

function checkFileWrites(events: TraceEvent[], findings: Finding[]): void {
  const writes = events.filter((e) => e.type === "fs_write");
  if (writes.length === 0) return;

  const home = process.env["HOME"] ?? "";
  const sensitive = writes.filter((e) => {
    const p = e.detail;
    return (
      p.includes("/.ssh") ||
      p.includes("/.aws") ||
      p.includes("/.gnupg") ||
      (home && p.startsWith(home) && !p.includes("/tmp") && !p.includes("node_modules"))
    );
  });

  if (sensitive.length > 0) {
    const paths = [...new Set(sensitive.map((e) => e.detail))].join(", ");
    findings.push({
      severity: "error",
      category: "File Write",
      message: `Writes to sensitive paths on require: ${paths}`,
      detail: "Writing outside the package directory at require-time is a strong indicator of malicious behavior.",
    });
  }

  const other = writes.filter((e) => !sensitive.includes(e));
  if (other.length > 0) {
    const paths = [...new Set(other.map((e) => e.detail))].slice(0, 3).join(", ");
    findings.push({
      severity: "warning",
      category: "File Write",
      message: `Writes ${writes.length} file(s) on require: ${paths}${writes.length > 3 ? " …" : ""}`,
      detail: "File writes at require-time are unusual for a library. This may be caching, but worth knowing about.",
    });
  }
}

function checkSensitiveReads(events: TraceEvent[], findings: Finding[]): void {
  const reads = events.filter((e) => e.type === "fs_read");
  if (reads.length === 0) return;

  const paths = [...new Set(reads.map((e) => e.detail))].join(", ");
  findings.push({
    severity: "error",
    category: "Sensitive File Read",
    message: `Reads sensitive files on require: ${paths}`,
    detail: "Reading SSH keys, AWS credentials, .env files, or .npmrc on require is a serious red flag.",
  });
}

function checkChildProcesses(events: TraceEvent[], findings: Finding[]): void {
  const procs = events.filter((e) => e.type === "child_process");
  if (procs.length === 0) return;

  const dangerous = procs.filter((e) => DANGEROUS_CMD_PATTERNS.some((re) => re.test(e.detail)));
  const other = procs.filter((e) => !DANGEROUS_CMD_PATTERNS.some((re) => re.test(e.detail)));

  if (dangerous.length > 0) {
    const cmds = [...new Set(dangerous.map((e) => e.detail))].join(" | ");
    findings.push({
      severity: "error",
      category: "Dangerous Command",
      message: `Spawns dangerous command(s) on require: ${cmds}`,
      detail: "This is a major red flag. Packages should not run shell commands with rm -rf, curl|sh, sudo, etc. at require-time.",
    });
  }

  if (other.length > 0) {
    const cmds = [...new Set(other.map((e) => e.detail))].slice(0, 3).join(" | ");
    findings.push({
      severity: "warning",
      category: "Child Process",
      message: `Spawns ${procs.length} child process(es) on require: ${cmds}${procs.length > 3 ? " …" : ""}`,
      detail: "Spawning processes at require-time is unusual. Check what these commands do.",
    });
  }
}
