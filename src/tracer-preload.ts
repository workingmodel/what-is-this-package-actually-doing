// @ts-nocheck
// This file is bundled separately and injected via --require.
// It patches Node built-ins before any package code runs.
import http from "http";
import https from "https";
import fs from "fs";
import cp from "child_process";
import { writeFileSync } from "fs";

const logFile = process.env["TRACE_LOG_FILE"] ?? "";
const events: Array<{ type: string; detail: string; timestamp: number }> = [];

function log(type: string, detail: string): void {
  events.push({ type, detail, timestamp: Date.now() });
}

// --- http ---
const origHttpRequest = http.request.bind(http);
// @ts-expect-error overriding overloaded signature
http.request = function (urlOrOptions: unknown, optionsOrCb?: unknown, cb?: unknown) {
  const url =
    typeof urlOrOptions === "string"
      ? urlOrOptions
      : urlOrOptions instanceof URL
        ? urlOrOptions.href
        : `${(urlOrOptions as Record<string, string>)["hostname"] ?? ""}${(urlOrOptions as Record<string, string>)["path"] ?? ""}`;
  log("http", url);
  return origHttpRequest(urlOrOptions as Parameters<typeof http.request>[0], optionsOrCb as Parameters<typeof http.request>[1], cb as Parameters<typeof http.request>[2]);
};

// --- https ---
const origHttpsRequest = https.request.bind(https);
// @ts-expect-error overriding overloaded signature
https.request = function (urlOrOptions: unknown, optionsOrCb?: unknown, cb?: unknown) {
  const url =
    typeof urlOrOptions === "string"
      ? urlOrOptions
      : urlOrOptions instanceof URL
        ? urlOrOptions.href
        : `${(urlOrOptions as Record<string, string>)["hostname"] ?? ""}${(urlOrOptions as Record<string, string>)["path"] ?? ""}`;
  log("https", url);
  return origHttpsRequest(urlOrOptions as Parameters<typeof https.request>[0], optionsOrCb as Parameters<typeof https.request>[1], cb as Parameters<typeof https.request>[2]);
};

// --- fs writes ---
const origWriteFile = fs.writeFile.bind(fs);
// @ts-expect-error overriding overloaded signature
fs.writeFile = function (path: unknown, data: unknown, optionsOrCb: unknown, cb?: unknown) {
  log("fs_write", String(path));
  return origWriteFile(path as Parameters<typeof fs.writeFile>[0], data as Parameters<typeof fs.writeFile>[1], optionsOrCb as Parameters<typeof fs.writeFile>[2], cb as Parameters<typeof fs.writeFile>[3]);
};

const origWriteFileSync = fs.writeFileSync.bind(fs);
fs.writeFileSync = function (path: Parameters<typeof fs.writeFileSync>[0], data: Parameters<typeof fs.writeFileSync>[1], options?: Parameters<typeof fs.writeFileSync>[2]) {
  log("fs_write", String(path));
  return origWriteFileSync(path, data, options as Parameters<typeof fs.writeFileSync>[2]);
};

const origAppendFile = fs.appendFile.bind(fs);
// @ts-expect-error overriding overloaded signature
fs.appendFile = function (path: unknown, data: unknown, optionsOrCb: unknown, cb?: unknown) {
  if (String(path) !== logFile) log("fs_write", String(path));
  return origAppendFile(path as Parameters<typeof fs.appendFile>[0], data as Parameters<typeof fs.appendFile>[1], optionsOrCb as Parameters<typeof fs.appendFile>[2], cb as Parameters<typeof fs.appendFile>[3]);
};

// --- fs reads of sensitive paths ---
const SENSITIVE_READ_PATTERNS = [
  /\.ssh/,
  /\.aws/,
  /\.gnupg/,
  /\.npmrc/,
  /\.netrc/,
  /id_rsa/,
  /id_ed25519/,
  /credentials/,
  /\.env/,
];

const origReadFile = fs.readFile.bind(fs);
// @ts-expect-error overriding overloaded signature
fs.readFile = function (path: unknown, optionsOrCb: unknown, cb?: unknown) {
  const p = String(path);
  if (SENSITIVE_READ_PATTERNS.some((re) => re.test(p))) log("fs_read", p);
  return origReadFile(path as Parameters<typeof fs.readFile>[0], optionsOrCb as Parameters<typeof fs.readFile>[1], cb as Parameters<typeof fs.readFile>[2]);
};

const origReadFileSync = fs.readFileSync.bind(fs);
fs.readFileSync = function (path: Parameters<typeof fs.readFileSync>[0], options?: Parameters<typeof fs.readFileSync>[1]) {
  const p = String(path);
  if (SENSITIVE_READ_PATTERNS.some((re) => re.test(p))) log("fs_read", p);
  return origReadFileSync(path, options as Parameters<typeof fs.readFileSync>[1]);
};

// --- child_process ---
const origExec = cp.exec.bind(cp);
// @ts-expect-error overriding overloaded signature
cp.exec = function (cmd: string, optionsOrCb?: unknown, cb?: unknown) {
  log("child_process", cmd);
  return origExec(cmd, optionsOrCb as Parameters<typeof cp.exec>[1], cb as Parameters<typeof cp.exec>[2]);
};

const origExecSync = cp.execSync.bind(cp);
cp.execSync = function (cmd: string, options?: Parameters<typeof cp.execSync>[1]) {
  log("child_process", cmd);
  return origExecSync(cmd, options);
};

const origSpawn = cp.spawn.bind(cp);
cp.spawn = function (cmd: string, args?: Parameters<typeof cp.spawn>[1], options?: Parameters<typeof cp.spawn>[2]) {
  log("child_process", [cmd, ...(args ?? [])].join(" "));
  return origSpawn(cmd, args, options);
};

const origExecFile = cp.execFile.bind(cp);
// @ts-expect-error overriding overloaded signature
cp.execFile = function (file: string, argsOrOptionsOrCb?: unknown, optionsOrCb?: unknown, cb?: unknown) {
  log("child_process", String(file));
  return origExecFile(file, argsOrOptionsOrCb as Parameters<typeof cp.execFile>[1], optionsOrCb as Parameters<typeof cp.execFile>[2], cb as Parameters<typeof cp.execFile>[3]);
};

// --- flush on exit ---
process.on("exit", () => {
  if (logFile && events.length > 0) {
    try {
      writeFileSync(logFile, JSON.stringify(events));
    } catch {
      // best-effort
    }
  }
});

process.on("uncaughtException", () => {
  // swallow — we don't want package errors to crash the tracer
});
