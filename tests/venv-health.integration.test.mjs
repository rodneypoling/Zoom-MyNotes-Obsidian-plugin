// Real-process check of src/venvHealth.ts on the current OS: no mocks.
// Builds venvs in a temp dir whose name contains a space, strips/breaks them,
// and verifies ensureVenvPip() restores a venv where `python -m pip` works.
//   node tests/venv-health.integration.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawnSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zoomsync-vh-int "));
const out = path.join(tmp, "venvHealth.cjs");
await esbuild.build({
  entryPoints: ["src/venvHealth.ts"], bundle: true, platform: "node",
  format: "cjs", outfile: out, logLevel: "silent",
});
const { ensureVenvPip, findVenvPython, venvDirFor } = createRequire(import.meta.url)(out);

const osName = process.platform === "win32" ? "win32" : process.platform === "darwin" ? "darwin" : "linux";
const candidates = osName === "win32" ? ["python", "py", "python3"] : ["python3", "python"];
// Deploy only builds the venv on Python 3.10–3.13 (pythonIsSupported), so neither do we.
const probe = "import sys, venv, ensurepip; assert (3, 10) <= sys.version_info[:2] <= (3, 13)";
const base = candidates.find((c) => spawnSync(c, ["-c", probe], { shell: false }).status === 0);
if (!base) {
  console.log("SKIP: no Python 3.10–3.13 with venv+ensurepip on PATH");
  process.exit(0);
}

const run = (command, args, opts) =>
  new Promise((resolve, reject) => {
    const c = spawn(command, args, { cwd: opts.cwd, shell: false, windowsHide: true });
    let stdout = "", stderr = "";
    c.stdout.on("data", (d) => (stdout += d));
    c.stderr.on("data", (d) => (stderr += d));
    c.on("error", reject);
    c.on("close", (code) => resolve({ code, stdout, stderr }));
  });
const pipWorks = (py) => spawnSync(py, ["-m", "pip", "--version"], { shell: false }).status === 0;
const mkRoot = (name) => {
  const r = path.join(tmp, name, "Obsidian Vault", "backend");
  fs.mkdirSync(r, { recursive: true });
  return r;
};
const common = { os: osName, run, getBasePython: async () => base, log: () => {} };
let passed = 0;

{ // venv created without pip (what `uv venv` / --without-pip produce)
  const root = mkRoot("nopip");
  const venv = venvDirFor(root, osName);
  assert.equal(spawnSync(base, ["-m", "venv", "--without-pip", venv]).status, 0);
  const py = findVenvPython(venv, osName);
  assert.ok(py && !pipWorks(py), "precondition: venv has no pip");
  const r = await ensureVenvPip({ root, ...common });
  assert.equal(r.outcome, "repaired");
  assert.ok(pipWorks(r.venvPython));
  passed++; console.log("  ok  --without-pip venv repaired via ensurepip");
}

{ // healthy venv: no changes
  const root = mkRoot("healthy");
  const venv = venvDirFor(root, osName);
  assert.equal(spawnSync(base, ["-m", "venv", venv]).status, 0);
  const r = await ensureVenvPip({ root, ...common });
  assert.equal(r.outcome, "ok");
  passed++; console.log("  ok  healthy venv left alone");
}

{ // missing venv: built from scratch
  const root = mkRoot("fresh");
  const r = await ensureVenvPip({ root, ...common });
  assert.equal(r.outcome, "recreated");
  assert.ok(pipWorks(r.venvPython));
  passed++; console.log("  ok  fresh install builds a working venv");
}

if (osName !== "win32") { // interpreter symlink dangling (OS/Python upgrade, venv copied between machines)
  const root = mkRoot("broken");
  const venv = venvDirFor(root, osName);
  fs.mkdirSync(path.join(venv, "bin"), { recursive: true });
  fs.symlinkSync("/nonexistent/python3", path.join(venv, "bin", "python3"));
  fs.writeFileSync(path.join(venv, "marker.txt"), "old");
  // findVenvPython uses existsSync, which is false for a dangling link -> treated as no venv,
  // and the stale directory must be moved aside rather than built into.
  const r = await ensureVenvPip({ root, ...common, now: () => new Date(2026, 11, 6, 7, 5, 9) });
  assert.equal(r.outcome, "recreated");
  assert.ok(pipWorks(r.venvPython));
  assert.equal(r.backupDir, `${venv}.bak-20261206-070509`);
  assert.equal(fs.readFileSync(path.join(r.backupDir, "marker.txt"), "utf8"), "old");
  passed++; console.log("  ok  dangling-interpreter venv moved to .bak and rebuilt");
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`venv pip self-heal (real processes, ${osName}, base=${base}): ${passed} passed`);
