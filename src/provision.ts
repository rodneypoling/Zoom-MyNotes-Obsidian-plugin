import { spawn } from "child_process";
import * as fs from "fs";
import * as http from "http";
import * as https from "https";
import * as os from "os";
import * as path from "path";
import { BACKEND_FILES } from "./backendBundle.generated";
import { pythonIsSupported } from "./venvHealth";
import { hostPlatform, portableDownloadPlan, venvPythonCandidates } from "./platform";
import { isFile, looksLikeSyncRoot, pathExists } from "./paths";
import { runProcess } from "./runner";
import type { ZoomSyncSettings } from "./settings";

/** Runtime backend lives under the vault config dir so plugin updates don't wipe it. */
export function defaultBackendRoot(
  vaultPath: string,
  configDir: string
): string {
  return path.join(vaultPath, configDir, "zoom-mynotes-backend");
}

/**
 * Playwright >=1.65 ships a Node driver built for macOS 13+; on macOS 12
 * (Darwin 21) it crashes before any browser starts. Pin 1.64.1 there.
 */
export const MACOS12_PLAYWRIGHT = "playwright==1.64.1";

export function bundledFileContent(
  rel: string,
  content: string,
  platform: string = process.platform,
  release: string = os.release()
): string {
  if (rel === "requirements.txt" && platform === "darwin" && parseInt(release, 10) < 22) {
    return content.replace(/^playwright==.*$/m, MACOS12_PLAYWRIGHT);
  }
  return content;
}

export function writeBundledBackend(destRoot: string): string[] {
  const written: string[] = [];
  fs.mkdirSync(destRoot, { recursive: true });
  for (const [rel, content] of Object.entries(BACKEND_FILES)) {
    const full = path.join(destRoot, ...rel.split("/"));
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, bundledFileContent(rel, content), "utf8");
    written.push(rel);
  }
  return written;
}

export function ensureBundledBackend(
  vaultPath: string,
  configDir: string,
  settings: ZoomSyncSettings
): { root: string; wrote: string[]; reused: boolean } {
  // Prefer an existing user-configured root if it already looks valid; still
  // refresh bundled source files so plugin updates ship scraper fixes.
  const preferred =
    settings.syncRoot && looksLikeSyncRoot(settings.syncRoot)
      ? settings.syncRoot
      : defaultBackendRoot(vaultPath, configDir);
  const wrote = writeBundledBackend(preferred);
  settings.syncRoot = preferred;
  return {
    root: preferred,
    wrote,
    reused: looksLikeSyncRoot(preferred),
  };
}

function emptySettings(): ZoomSyncSettings {
  return {
    syncRoot: "",
    pythonPath: "",
    outputFolder: "mynotes",
    autoSyncMinutes: 0,
    headless: true,
    logTitles: false,
    taskName: "ZoomNotesSync",
    lastSyncAt: "",
    lastExitCode: null,
    lastStatus: "",
  };
}

async function tryPythonCmd(
  cmd: string,
  onLog?: (s: string) => void
): Promise<string | null> {
  try {
    const result = await runProcess({
      kind: "custom",
      settings: emptySettings(),
      vaultPath: process.cwd(),
      command: cmd,
      args: [
        "-c",
        "import sys; print('%d.%d' % sys.version_info[:2]); print(sys.executable)",
      ],
      cwd: process.cwd(),
      timeoutMs: 15_000,
      onLine: onLog ? (l) => onLog(l) : undefined,
    });
    const lines = (result.stdout || "")
      .trim()
      .split(/\r?\n/)
      .filter(Boolean);
    if (result.code !== 0 || lines.length < 2) return null;
    const version = lines[0];
    const exe = lines[lines.length - 1];
    // Playwright 1.65.2 needs 3.10–3.13. macOS python3 may be 3.9 (no
    // matching Playwright package) or 3.14 (driver dies before launch).
    if (!pythonIsSupported(version)) {
      onLog?.(
        `Skipping ${exe} (Python ${version}; Playwright 1.65.2 needs Python 3.10–3.13).`
      );
      return null;
    }
    return exe;
  } catch {
    /* next */
  }
  return null;
}

/**
 * Pythons to try, in order. Obsidian started from the Dock or Finder gets
 * PATH=/usr/bin:/bin:/usr/sbin:/sbin, not the user's shell PATH, so bare
 * "python3" is macOS's 3.9 even when pyenv or python.org Python is installed:
 * those are tried by full path too.
 */
export function systemPythonCandidates(
  platform: string = hostPlatform(),
  home: string = os.homedir()
): string[] {
  if (platform === "win32") return ["py", "python", "python3"];
  return [
    "python3",
    "python",
    "python3.13",
    "python3.12",
    "python3.11",
    "python3.10",
    "/opt/homebrew/bin/python3",
    "/usr/local/bin/python3",
    path.join(home, ".pyenv", "shims", "python3"),
    "/Library/Frameworks/Python.framework/Versions/Current/bin/python3",
    "/usr/bin/python3",
  ];
}

/** Find a system / package-manager Python that can run Playwright (3.10–3.13). */
export async function findSystemPython(
  onLog?: (s: string) => void
): Promise<string | null> {
  for (const cmd of systemPythonCandidates()) {
    const found = await tryPythonCmd(cmd, onLog);
    if (found) return found;
  }
  return null;
}

function isInsideDir(child: string, dir: string): boolean {
  const rel = path.relative(path.resolve(dir), path.resolve(child));
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function portablePythonBinary(pythonRoot: string): string | null {
  const candidates =
    hostPlatform() === "win32"
      ? [
          path.join(pythonRoot, "python.exe"),
          path.join(pythonRoot, "python", "python.exe"),
        ]
      : [
          path.join(pythonRoot, "bin", "python3"),
          path.join(pythonRoot, "python", "bin", "python3"),
          path.join(pythonRoot, "bin", "python"),
        ];
  for (const c of candidates) {
    if (isFile(c) || pathExists(c)) return c;
  }
  return null;
}

/** python-build-standalone install_only asset for this OS/arch. */
export function portablePythonAsset(): {
  tag: string;
  name: string;
  url: string;
} | null {
  const tag = "20260718";
  const ver = "3.12.13";
  const plat = hostPlatform();
  const arch = process.arch; // 'arm64' | 'x64' | ...

  let triple: string | null = null;
  if (plat === "darwin" && arch === "arm64") {
    triple = "aarch64-apple-darwin";
  } else if (plat === "darwin" && arch === "x64") {
    triple = "x86_64-apple-darwin";
  } else if (plat === "linux" && arch === "arm64") {
    triple = "aarch64-unknown-linux-gnu";
  } else if (plat === "linux" && arch === "x64") {
    triple = "x86_64-unknown-linux-gnu";
  } else if (plat === "win32" && arch === "arm64") {
    triple = "aarch64-pc-windows-msvc";
  } else if (plat === "win32" && (arch === "x64" || arch === "ia32")) {
    triple = "x86_64-pc-windows-msvc";
  }

  if (!triple) return null;
  const name = `cpython-${ver}+${tag}-${triple}-install_only.tar.gz`;
  const url = `https://github.com/astral-sh/python-build-standalone/releases/download/${tag}/${name}`;
  return { tag, name, url };
}

function curlBinary(): string {
  // Apple's curl uses the Keychain, so a corporate TLS inspection cert that
  // Node's bundled CA list rejects is still trusted. Homebrew curl is often
  // OpenSSL and would hit the same "unable to get local issuer certificate".
  if (hostPlatform() === "darwin" && fs.existsSync("/usr/bin/curl")) {
    return "/usr/bin/curl";
  }
  return hostPlatform() === "win32" ? "curl.exe" : "curl";
}

function downloadWithCurl(url: string, dest: string): Promise<void> {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  return new Promise((resolve, reject) => {
    const child = spawn(
      curlBinary(),
      ["-fsSL", "--retry", "3", "--retry-delay", "1", "-o", dest, url],
      { windowsHide: true }
    );
    let err = "";
    child.stderr?.on("data", (chunk) => {
      err += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error((err || `curl exit ${code}`).trim()));
    });
  });
}

function downloadWithNode(url: string, dest: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const maxRedirects = 5;
    const go = (current: string, left: number) => {
      const lib = current.startsWith("http://") ? http : https;
      const req = lib.get(current, (res) => {
        const code = res.statusCode || 0;
        if (code >= 300 && code < 400 && res.headers.location && left > 0) {
          res.resume();
          go(res.headers.location, left - 1);
          return;
        }
        if (code !== 200) {
          res.resume();
          reject(new Error(`Download failed HTTP ${code} for ${current}`));
          return;
        }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const out = fs.createWriteStream(dest);
        res.pipe(out);
        out.on("finish", () => out.close(() => resolve()));
        out.on("error", reject);
      });
      req.on("error", reject);
    };
    go(url, maxRedirects);
  });
}

/**
 * Regular download uses Node. On macOS, a failure (typically
 * "unable to get local issuer certificate" behind a corporate proxy)
 * is retried with /usr/bin/curl, which trusts the Keychain.
 */
async function downloadToFile(
  url: string,
  dest: string,
  onLog?: (s: string) => void
): Promise<void> {
  const plan = portableDownloadPlan(hostPlatform());
  let nodeErr: unknown;
  for (const method of plan) {
    try {
      if (method === "curl") {
        onLog?.(
          "Node could not download portable Python on macOS. " +
            "Retrying with /usr/bin/curl…"
        );
        await downloadWithCurl(url, dest);
      } else {
        await downloadWithNode(url, dest);
      }
      return;
    } catch (e) {
      try {
        fs.rmSync(dest, { force: true });
      } catch {
        /* partial file */
      }
      if (method === "node") {
        nodeErr = e;
        continue;
      }
      const nodeMsg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
      const curlMsg = e instanceof Error ? e.message : String(e);
      throw new Error(
        `Could not download portable Python. node: ${nodeMsg}. curl: ${curlMsg}`
      );
    }
  }
  const nodeMsg = nodeErr instanceof Error ? nodeErr.message : String(nodeErr);
  throw new Error(nodeMsg || "Could not download portable Python");
}

async function extractTarGz(
  archive: string,
  destDir: string,
  settings: ZoomSyncSettings,
  vaultPath: string,
  onLog?: (s: string) => void
): Promise<void> {
  fs.mkdirSync(destDir, { recursive: true });
  const tar = hostPlatform() === "win32" ? "tar.exe" : "tar";
  const result = await runProcess({
    kind: "custom",
    settings,
    vaultPath,
    command: tar,
    args: ["-xzf", archive, "-C", destDir],
    cwd: destDir,
    timeoutMs: 5 * 60 * 1000,
    onLine: onLog ? (l) => onLog(l) : undefined,
  });
  if (result.code !== 0) {
    throw new Error(
      `Failed to extract Python archive (exit ${result.code}): ${
        result.stderr || result.stdout
      }`
    );
  }
}

/**
 * Ensure a Python interpreter exists: system first, else download portable CPython
 * into <backendRoot>/.python
 */
export async function ensurePython(
  backendRoot: string,
  settings: ZoomSyncSettings,
  vaultPath: string,
  onLog?: (s: string) => void,
  opts: { skipVenv?: boolean } = {}
): Promise<{ python: string; source: "system" | "venv" | "portable" }> {
  // Existing venv under backend. Skipped when the caller needs a *base*
  // interpreter (e.g. to rebuild a broken venv).
  if (!opts.skipVenv) {
    for (const c of venvPythonCandidates(backendRoot)) {
      if (isFile(c) || pathExists(c)) {
        return { python: c, source: "venv" };
      }
    }
  }

  // Explicit setting (ignored in skipVenv mode when it points inside the venv,
  // which is where Deploy stores it).
  if (
    settings.pythonPath &&
    pathExists(settings.pythonPath) &&
    !(opts.skipVenv && isInsideDir(settings.pythonPath, path.join(backendRoot, ".venv"))) &&
    (await tryPythonCmd(settings.pythonPath, onLog))
  ) {
    return { python: settings.pythonPath, source: "system" };
  }

  const system = await findSystemPython(onLog);
  if (system) return { python: system, source: "system" };

  // Portable already extracted?
  const portableRoot = path.join(backendRoot, ".python");
  const existing = portablePythonBinary(portableRoot);
  if (existing) return { python: existing, source: "portable" };

  const asset = portablePythonAsset();
  if (!asset) {
    throw new Error(
      `No system Python found and no portable build for ${process.platform}/${process.arch}. Install Python 3.11+ and retry.`
    );
  }

  onLog?.(`Downloading portable Python: ${asset.name}`);
  const archive = path.join(backendRoot, ".cache", asset.name);
  await downloadToFile(asset.url, archive, onLog);
  onLog?.("Extracting portable Python…");
  // Clear previous extract
  fs.rmSync(portableRoot, { recursive: true, force: true });
  fs.mkdirSync(portableRoot, { recursive: true });
  await extractTarGz(archive, portableRoot, settings, vaultPath, onLog);

  const bin = portablePythonBinary(portableRoot);
  if (!bin) {
    throw new Error(
      `Portable Python extracted but interpreter not found under ${portableRoot}`
    );
  }
  return { python: bin, source: "portable" };
}
