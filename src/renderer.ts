import chalk from "chalk";
import type { Finding, PackageInfo } from "./types.js";

const ICONS: Record<string, string> = { error: "✖", warning: "⚠", info: "✔" };
const COLORS: Record<string, (s: string) => string> = {
  error: chalk.red,
  warning: chalk.yellow,
  info: chalk.green,
};

export function renderHeader(pkg: PackageInfo): void {
  console.log();
  console.log(chalk.bold("what-is-this-package-actually-doing"));
  console.log(chalk.dim(`Package: ${pkg.name}@${pkg.version}`));
  if (pkg.description) console.log(chalk.dim(`Says what it does: ${pkg.description}`));
  console.log();
}

export function renderInstalling(packageSpec: string): void {
  console.log(chalk.dim(`Installing ${packageSpec} in sandbox…`));
}

export function renderRunning(): void {
  console.log(chalk.dim("Running with tracer…"));
  console.log();
}

export function renderFindings(findings: Finding[]): void {
  for (const f of findings) {
    const color = COLORS[f.severity] ?? chalk.white;
    const icon = ICONS[f.severity] ?? "•";
    console.log(color(`${icon} [${f.category}] ${f.message}`));
    if (f.detail) console.log(chalk.dim(`  ${f.detail}`));
    console.log();
  }
}

export function renderSummary(findings: Finding[], timedOut: boolean): void {
  if (timedOut) {
    console.log(chalk.yellow("⚠ Tracer timed out — the package may hang on require, or it's async-heavy."));
    console.log();
  }

  const errors = findings.filter((f) => f.severity === "error").length;
  const warnings = findings.filter((f) => f.severity === "warning").length;

  if (errors === 0 && warnings === 0) return;

  const parts: string[] = [];
  if (errors > 0) parts.push(chalk.red(`${errors} error${errors > 1 ? "s" : ""}`));
  if (warnings > 0) parts.push(chalk.yellow(`${warnings} warning${warnings > 1 ? "s" : ""}`));

  console.log(chalk.bold("Summary: ") + parts.join(", "));
  if (errors > 0) console.log(chalk.red("This package behaves suspiciously. Review before using."));
  console.log();
}

export function renderError(message: string): void {
  console.error(chalk.red(`✖ ${message}`));
  console.error();
}
