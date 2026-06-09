import { execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import type { PackageInfo } from "./types.js";

export interface InstallResult {
  tmpDir: string;
  packageInfo: PackageInfo;
  mainPath: string;
}

export function installPackage(packageSpec: string): InstallResult {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "witpad-"));

  // Minimal package.json so npm install works
  fs.writeFileSync(
    path.join(tmpDir, "package.json"),
    JSON.stringify({ name: "witpad-sandbox", version: "1.0.0", private: true })
  );

  try {
    execSync(`npm install --prefix "${tmpDir}" "${packageSpec}" --no-fund --no-audit --loglevel=error`, {
      encoding: "utf8",
      timeout: 60_000,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (err) {
    cleanup(tmpDir);
    throw new Error(`Failed to install ${packageSpec}: ${(err as Error).message}`);
  }

  // Resolve the installed package name (strip version spec)
  const pkgName = packageSpec.replace(/@[^@/][^/]*$/, "").replace(/@.*$/, "") || packageSpec;
  const installedPkgJsonPath = path.join(tmpDir, "node_modules", pkgName, "package.json");

  if (!fs.existsSync(installedPkgJsonPath)) {
    cleanup(tmpDir);
    throw new Error(`Could not find installed package.json at ${installedPkgJsonPath}`);
  }

  const raw = JSON.parse(fs.readFileSync(installedPkgJsonPath, "utf8")) as Record<string, unknown>;

  const mainRelative = (raw["main"] as string | undefined) ?? "index.js";
  const mainPath = path.join(tmpDir, "node_modules", pkgName, mainRelative);

  const hasInstallScript =
    typeof (raw["scripts"] as Record<string, string> | undefined)?.["install"] === "string" ||
    typeof (raw["scripts"] as Record<string, string> | undefined)?.["postinstall"] === "string" ||
    typeof (raw["scripts"] as Record<string, string> | undefined)?.["preinstall"] === "string";

  const packageInfo: PackageInfo = {
    name: (raw["name"] as string | undefined) ?? pkgName,
    version: (raw["version"] as string | undefined) ?? "unknown",
    description: (raw["description"] as string | undefined) ?? "",
    main: mainRelative,
    hasInstallScript,
  };

  return { tmpDir, packageInfo, mainPath };
}

export function cleanup(tmpDir: string): void {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // best-effort
  }
}
