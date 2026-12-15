import * as path from "path";

export type HostPlatform = "win32" | "darwin" | "linux" | "other";

export function hostPlatform(): HostPlatform {
  if (process.platform === "win32") return "win32";
  if (process.platform === "darwin") return "darwin";
  if (process.platform === "linux") return "linux";
  return "other";
}

/** Playwright channel preferred for this OS. Empty = bundled Chromium. */
export function defaultBrowserChannel(): string {
  // Match real desktop browsers where possible — Zoom’s UI is flaky in plain headless Chromium.
  // Windows: Edge. macOS: Chrome (installed). Linux: bundled Chromium.
  if (hostPlatform() === "win32") return "msedge";
  if (hostPlatform() === "darwin") return "chrome";
  return "";
}

/**
 * Browsers `playwright install` must fetch for this channel.
 * Chromium is always included: channel "chrome"/"msedge" uses an installed
 * app and is not a substitute for the bundled browser sync falls back to.
 */
export function playwrightInstallTargets(channel: string): string[] {
  if (channel === "chrome" || channel === "msedge") return ["chromium", channel];
  return ["chromium"];
}

/**
 * How Deploy fetches portable CPython. macOS tries Node first, then
 * /usr/bin/curl so a corporate certificate in the Keychain still works
 * when Node reports "unable to get local issuer certificate".
 */
export function portableDownloadPlan(platform: string): Array<"node" | "curl"> {
  return platform === "darwin" ? ["node", "curl"] : ["node"];
}

export function platformLabel(): string {
  switch (hostPlatform()) {
    case "win32":
      return "Windows";
    case "darwin":
      return "macOS";
    case "linux":
      return "Linux";
    default:
      return process.platform;
  }
}

/** User-facing name for the OS background scheduler. */
export function schedulerLabel(): string {
  switch (hostPlatform()) {
    case "win32":
      return "Task Scheduler";
    case "darwin":
      return "launchd (LaunchAgent)";
    case "linux":
      return "cron";
    default:
      return "background scheduler";
  }
}

/** POSIX single-quote (bash / sh). */
export function shellQuotePosix(value: string): string {
  return `'${value.replace(/'/g, `'"'"'`)}'`;
}

/** PowerShell single-quoted string. */
export function shellQuotePowerShell(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function venvPythonCandidates(root: string): string[] {
  return [
    path.join(root, ".venv", "Scripts", "python.exe"),
    path.join(root, ".venv", "bin", "python3"),
    path.join(root, ".venv", "bin", "python"),
  ];
}

export function sanitizeJobName(name: string): string {
  const cleaned = (name || "ZoomNotesSync").replace(/[^A-Za-z0-9._-]+/g, "-");
  return cleaned || "ZoomNotesSync";
}
