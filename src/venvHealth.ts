/**
 * Make sure the backend's .venv can actually run `python -m pip`.
 *
 * A venv can exist without pip: it was made by `uv venv` or `--without-pip`,
 * Debian/Ubuntu's python3-venv (ensurepip) is missing, or the interpreter it
 * points at is gone after an OS/Python upgrade. Setup used to reuse any venv it
 * found and then die with "No module named pip". This module is deliberately
 * free of Obsidian/Electron imports and takes its process runner and file
 * operations as parameters so the decision logic can be unit-tested.
 */
import * as fs from "fs";
import * as path from "path";

export type VenvOs = "win32" | "darwin" | "linux" | "other";

export interface ProcResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Run an executable with an argument array (never through a shell). */
export type RunFn = (
  command: string,
  args: string[],
  opts: { cwd: string; timeoutMs: number }
) => Promise<ProcResult>;

export interface VenvFs {
  exists(p: string): boolean;
  rename(from: string, to: string): void;
  /** Recursive, forgiving delete (used only for a half-built new venv). */
  removeDir(p: string): void;
}

export const nodeVenvFs: VenvFs = {
  exists: (p) => {
    try {
      return !!p && fs.existsSync(p);
    } catch {
      return false;
    }
  },
  rename: (from, to) => fs.renameSync(from, to),
  removeDir: (p) => fs.rmSync(p, { recursive: true, force: true }),
};

export type VenvPipOutcome =
  | "ok" // pip already worked
  | "repaired" // `ensurepip --upgrade` fixed the existing venv
  | "recreated"; // old venv moved aside, new venv built

export interface VenvPipResult {
  outcome: VenvPipOutcome;
  venvPython: string;
  /** Where the previous venv was moved to (only when outcome is "recreated"). */
  backupDir?: string;
  /** Human-readable summary for the setup step UI. */
  detail: string;
}

export class VenvPipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "VenvPipError";
  }
}

export interface EnsureVenvPipOptions {
  /** Backend root; the venv lives in <root>/.venv. */
  root: string;
  os: VenvOs;
  run: RunFn;
  /**
   * Resolve a base (non-venv) interpreter, used only if the venv must be
   * rebuilt. Called lazily so the common path does no extra work.
   */
  getBasePython: () => Promise<string>;
  fs?: VenvFs;
  now?: () => Date;
  log?: (line: string) => void;
  /** Progress text for the setup step UI. */
  onStatus?: (text: string) => void;
}

const PROBE_TIMEOUT_MS = 60_000;
const ENSUREPIP_TIMEOUT_MS = 5 * 60_000;
const VENV_TIMEOUT_MS = 5 * 60_000;
const UPGRADE_TIMEOUT_MS = 3 * 60_000;

function osPath(os: VenvOs): typeof path.posix {
  return os === "win32" ? path.win32 : path.posix;
}

export function venvDirFor(root: string, os: VenvOs): string {
  return osPath(os).join(root, ".venv");
}

/**
 * Interpreter locations inside a venv for one OS, in preference order.
 * Windows: Scripts\python.exe. macOS/Linux: bin/python3 then bin/python.
 */
export function venvPythonPathsFor(venvDir: string, os: VenvOs): string[] {
  const p = osPath(os);
  return os === "win32"
    ? [p.join(venvDir, "Scripts", "python.exe")]
    : [p.join(venvDir, "bin", "python3"), p.join(venvDir, "bin", "python")];
}

export function findVenvPython(
  venvDir: string,
  os: VenvOs,
  vfs: VenvFs = nodeVenvFs
): string | null {
  for (const c of venvPythonPathsFor(venvDir, os)) {
    if (vfs.exists(c)) return c;
  }
  return null;
}

/** YYYYMMDD-HHMMSS in local time; safe in a file name on every OS. */
export function backupStamp(d: Date): string {
  const z = (n: number, w = 2) => String(n).padStart(w, "0");
  return (
    `${z(d.getFullYear(), 4)}${z(d.getMonth() + 1)}${z(d.getDate())}` +
    `-${z(d.getHours())}${z(d.getMinutes())}${z(d.getSeconds())}`
  );
}

/**
 * Playwright 1.65.2 installs on >=3.10, but its driver fails to start on
 * Python 3.14 (the sync API dies in out_of_process.py before any browser
 * launches). Stay on 3.10–3.13; the portable runtime is 3.12.
 */
export const MIN_PYTHON_MAJOR = 3;
export const MIN_PYTHON_MINOR = 10;
export const MAX_PYTHON_MINOR = 13;

function pythonParts(version: string): { major: number; minor: number } | null {
  const m = /^(\d+)\.(\d+)/.exec((version || "").trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) };
}

/** True for 3.10 and newer. Unparseable input is not new enough. */
export function pythonMeetsMinimum(version: string): boolean {
  const parts = pythonParts(version);
  if (!parts) return false;
  if (parts.major > MIN_PYTHON_MAJOR) return true;
  return parts.major === MIN_PYTHON_MAJOR && parts.minor >= MIN_PYTHON_MINOR;
}

/** True for Python 3.10 through 3.13, the range this Playwright build can drive. */
export function pythonIsSupported(version: string): boolean {
  const parts = pythonParts(version);
  if (!parts || parts.major !== MIN_PYTHON_MAJOR) return false;
  return parts.minor >= MIN_PYTHON_MINOR && parts.minor <= MAX_PYTHON_MINOR;
}

/**
 * `pip --version` looks like `pip 21.2.4 from /x/pip (python 3.9)`.
 * Returns the `3.9` or null when the line has no Python version.
 */
export function pythonFromPipStdout(stdout: string): string | null {
  const m = /\(python\s+(\d+\.\d+)/i.exec(stdout || "");
  return m ? m[1] : null;
}

/** True when pip's version line names a Python outside 3.10–3.13. */
export function pythonFromPipIsTooOld(stdout: string): boolean {
  const version = pythonFromPipStdout(stdout);
  if (!version) return false;
  return !pythonIsSupported(version);
}

/** OS-specific advice for a Python that cannot provide pip inside a venv. */
export function pipFixHint(os: VenvOs): string {
  switch (os) {
    case "win32":
      return (
        "Install Python from https://www.python.org/downloads/windows/ with the " +
        "official installer (it includes pip; keep “pip” ticked under Optional " +
        "Features), then run Deploy again."
      );
    case "darwin":
      return (
        "Install Python 3.10 or newer from https://www.python.org/downloads/macos/ " +
        "or with `brew install python` (macOS's built-in python3 is often 3.9, " +
        "which cannot install Playwright), then run Deploy again."
      );
    case "linux":
      return (
        "Debian/Ubuntu: `sudo apt install python3-venv python3-pip` (for a " +
        "versioned Python use e.g. python3.12-venv). Fedora/RHEL: " +
        "`sudo dnf install python3-pip`. Then run Deploy again."
      );
    default:
      return (
        "Install a Python 3.11+ build that includes pip and the venv module, " +
        "then run Deploy again."
      );
  }
}

function tail(r: ProcResult, max = 300): string {
  const t = (r.stderr || r.stdout || "").trim();
  return t.length > max ? t.slice(-max) : t;
}

async function safeRun(
  run: RunFn,
  command: string,
  args: string[],
  opts: { cwd: string; timeoutMs: number }
): Promise<ProcResult> {
  try {
    return await run(command, args, opts);
  } catch (e) {
    // Spawn failures (ENOENT, EACCES, broken symlink) count as "did not work".
    return {
      code: null,
      stdout: "",
      stderr: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Probe pip in the venv; repair it in place with ensurepip; rebuild the venv
 * (keeping the old one as .venv.bak-<timestamp>) as a last resort. Throws
 * VenvPipError, naming the OS-specific fix, if pip still isn't available.
 * On a failed rebuild the original venv is put back.
 */
export async function ensureVenvPip(
  o: EnsureVenvPipOptions
): Promise<VenvPipResult> {
  const vfs = o.fs ?? nodeVenvFs;
  const log = o.log ?? (() => {});
  const status = o.onStatus ?? (() => {});
  const venvDir = venvDirFor(o.root, o.os);
  const cwd = o.root;

  const probe = async (py: string): Promise<ProcResult> =>
    safeRun(o.run, py, ["-m", "pip", "--version"], {
      cwd,
      timeoutMs: PROBE_TIMEOUT_MS,
    });

  const existing = findVenvPython(venvDir, o.os, vfs);
  if (existing) {
    status("Checking pip in .venv…");
    const first = await probe(existing);
    if (first.code === 0 && !pythonFromPipIsTooOld(first.stdout)) {
      return {
        outcome: "ok",
        venvPython: existing,
        detail: `pip OK: ${first.stdout.trim().split(/\r?\n/)[0] ?? ""}`.trim(),
      };
    }
    if (first.code === 0) {
      const pyVer = pythonFromPipStdout(first.stdout) ?? "unknown";
      log(
        `Python ${pyVer} cannot run Playwright 1.65.2 ` +
          `(need ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR}–${MIN_PYTHON_MAJOR}.${MAX_PYTHON_MINOR}). ` +
          `Recreating .venv.`
      );
      status(
        `Python ${pyVer} cannot run Playwright — recreating .venv…`
      );
    } else {
    log(`pip probe failed (${tail(first) || `exit ${first.code}`})`);

    status("pip missing in .venv — running ensurepip…");
    const ep = await safeRun(
      o.run,
      existing,
      ["-m", "ensurepip", "--upgrade"],
      { cwd, timeoutMs: ENSUREPIP_TIMEOUT_MS }
    );
    if (ep.code === 0) {
      const again = await probe(existing);
      if (again.code === 0) {
        const up = await upgradePip(o, existing, cwd);
        return {
          outcome: "repaired",
          venvPython: existing,
          detail:
            `Repaired existing .venv with ensurepip. ${up}`.trim(),
        };
      }
      log(`pip still missing after ensurepip (${tail(again)})`);
    } else {
      log(`ensurepip failed (${tail(ep) || `exit ${ep.code}`})`);
    }
    }
  } else {
    log("No interpreter found in .venv; building a fresh one.");
  }

  // Rebuild. Resolve the base interpreter first so we don't move the old venv
  // aside when there is nothing to rebuild it with.
  status("Recreating .venv with system Python…");
  let base: string;
  try {
    base = await o.getBasePython();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const tls = /certificate|issuer|CERT_|SSL|TLS/i.test(msg);
    throw new VenvPipError(
      tls
        ? `Could not download a portable Python because TLS certificate ` +
            `verification failed (${msg}). Install Python 3.10–3.13 and run ` +
            `Deploy again. ${pipFixHint(o.os)}`
        : `.venv has no working pip and no base Python was found to rebuild it ` +
            `(${msg}). ${pipFixHint(o.os)}`
    );
  }

  let backupDir: string | undefined;
  if (vfs.exists(venvDir)) {
    backupDir = `${venvDir}.bak-${backupStamp((o.now ?? (() => new Date()))())}`;
    try {
      vfs.rename(venvDir, backupDir);
    } catch (e) {
      throw new VenvPipError(
        `Could not move the broken .venv aside (${
          e instanceof Error ? e.message : String(e)
        }). Close anything using ${venvDir} and run Deploy again.`
      );
    }
    log(`Moved old .venv to ${backupDir}`);
  }

  const restore = (): string => {
    try {
      if (vfs.exists(venvDir)) vfs.removeDir(venvDir);
      if (backupDir) vfs.rename(backupDir, venvDir);
      return backupDir ? " The previous .venv was restored." : "";
    } catch (e) {
      return ` Could not restore the previous .venv from ${backupDir}: ${
        e instanceof Error ? e.message : String(e)
      }.`;
    }
  };

  const created = await safeRun(o.run, base, ["-m", "venv", venvDir], {
    cwd,
    timeoutMs: VENV_TIMEOUT_MS,
  });
  const newPy =
    created.code === 0 ? findVenvPython(venvDir, o.os, vfs) : null;
  if (!newPy) {
    const why =
      created.code === 0
        ? `venv created but no interpreter found inside ${venvDir}`
        : `\`${base} -m venv\` failed: ${tail(created) || `exit ${created.code}`}`;
    throw new VenvPipError(
      `Could not rebuild .venv. ${why}. ${pipFixHint(o.os)}${restore()}`
    );
  }

  let check = await probe(newPy);
  if (check.code !== 0) {
    status("New .venv has no pip — running ensurepip…");
    await safeRun(o.run, newPy, ["-m", "ensurepip", "--upgrade"], {
      cwd,
      timeoutMs: ENSUREPIP_TIMEOUT_MS,
    });
    check = await probe(newPy);
  }
  if (check.code !== 0) {
    throw new VenvPipError(
      `A rebuilt .venv still has no pip (${tail(check) || `exit ${check.code}`}). ` +
        `${pipFixHint(o.os)}${restore()}`
    );
  }

  const up = await upgradePip(o, newPy, cwd);
  const rebuilt = await probe(newPy);
  if (pythonFromPipIsTooOld(rebuilt.stdout)) {
    const pyVer = pythonFromPipStdout(rebuilt.stdout) ?? "unknown";
    throw new VenvPipError(
      `Playwright 1.65.2 needs Python ${MIN_PYTHON_MAJOR}.${MIN_PYTHON_MINOR}` +
        `–${MIN_PYTHON_MAJOR}.${MAX_PYTHON_MINOR}, but the rebuilt .venv is still ` +
        `Python ${pyVer}. ${pipFixHint(o.os)}${restore()}`
    );
  }
  return {
    outcome: "recreated",
    venvPython: newPy,
    backupDir,
    detail:
      `Recreated .venv with ${base}.` +
      (backupDir ? ` Old venv kept at ${backupDir}.` : "") +
      ` ${up}`,
  };
}

/** Best-effort `pip install --upgrade pip`; never fatal (may be offline). */
async function upgradePip(
  o: EnsureVenvPipOptions,
  py: string,
  cwd: string
): Promise<string> {
  o.onStatus?.("Upgrading pip…");
  const r = await safeRun(
    o.run,
    py,
    ["-m", "pip", "install", "--upgrade", "pip"],
    { cwd, timeoutMs: UPGRADE_TIMEOUT_MS }
  );
  if (r.code === 0) return "pip upgraded.";
  o.log?.(`pip self-upgrade skipped (${tail(r) || `exit ${r.code}`})`);
  return "pip upgrade skipped (continuing).";
}
