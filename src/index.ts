import { analyze } from "./analyzer.js";
import { cleanup, installPackage } from "./installer.js";
import { renderError, renderFindings, renderHeader, renderInstalling, renderRunning, renderSummary } from "./renderer.js";
import { runWithTracer } from "./runner.js";

const packageSpec = process.argv[2];

if (!packageSpec) {
  console.error("Usage: what-is-this-package-actually-doing <package-name[@version]>");
  console.error("Example: what-is-this-package-actually-doing lodash");
  process.exit(1);
}

let tmpDir: string | null = null;

try {
  renderInstalling(packageSpec);

  const { tmpDir: dir, packageInfo, mainPath } = installPackage(packageSpec);
  tmpDir = dir;

  renderHeader(packageInfo);
  renderRunning();

  const { events, timedOut, stderr } = runWithTracer(mainPath, tmpDir);

  if (stderr) {
    // Non-fatal — some packages log to stderr legitimately
  }

  const findings = analyze(events, packageInfo);
  renderFindings(findings);
  renderSummary(findings, timedOut);

  process.exit(findings.some((f) => f.severity === "error") ? 1 : 0);
} catch (err) {
  renderError((err as Error).message);
  process.exit(2);
} finally {
  if (tmpDir) cleanup(tmpDir);
}
