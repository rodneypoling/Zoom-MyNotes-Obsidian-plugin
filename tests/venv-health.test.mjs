// Unit tests for the .venv pip self-heal decision logic (src/venvHealth.ts).
// A mocked process runner and an in-memory file system stand in for the real
// ones, so Windows, macOS and Linux path layouts are all exercised on any host.
//   node tests/venv-health.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zoomsync-vh-")), "venvHealth.cjs");
await esbuild.build({
  entryPoints: ["src/venvHealth.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "silent",
});
const {
  ensureVenvPip,
  venvPythonPathsFor,
  venvDirFor,
  backupStamp,
  pipFixHint,
  VenvPipError,
  pythonMeetsMinimum,
  pythonIsSupported,
  pythonFromPipStdout,
  pythonFromPipIsTooOld,
} = createRequire(import.meta.url)(out);

const ROOTS = {
  win32: "C:\\Users\\Daemon Behr\\Obsidian Vault\\.obsidian\\zoom-mynotes-backend",
  darwin: "/Users/daemon/Obsidian Vault/.obsidian/zoom-mynotes-backend",
  linux: "/home/lab/Documents/Obsidian Vault/.obsidian/zoom-mynotes-backend",
};
const BASE = { win32: "C:\\Python312\\python.exe", darwin: "/opt/homebrew/bin/python3", linux: "/usr/bin/python3" };
const FIXED_NOW = () => new Date(2026, 11, 6, 7, 5, 9); // local time -> 20261206-070509
const STAMP = "20261206-070509";

/** In-memory fs: a set of paths; rename/remove act on a directory prefix. */
function fakeFs(osName, initial) {
  const sep = osName === "win32" ? "\\" : "/";
  const files = new Set(initial);
  const under = (p, dir) => p === dir || p.startsWith(dir + sep);
  return {
    files,
    // A path "exists" if it is a file or a directory prefix of one (like a real fs).
    exists: (p) => [...files].some((f) => under(f, p)),
    rename(from, to) {
      const moved = [...files].filter((p) => under(p, from));
      if (!moved.length) throw new Error(`ENOENT rename ${from}`);
      for (const p of moved) {
        files.delete(p);
        files.add(to + p.slice(from.length));
      }
    },
    removeDir(p) {
      for (const f of [...files]) if (under(f, p)) files.delete(f);
    },
  };
}

/**
 * Scripted runner. `script(call, state)` returns {code, stdout?, stderr?}.
 * Records every call as {command, args}. `vfs` lets a "venv create" call add files.
 */
function mockRunner(script) {
  const calls = [];
  const run = async (command, args, opts) => {
    calls.push({ command, args: [...args], cwd: opts.cwd });
    const r = await script({ command, args, calls });
    return { code: r.code, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
  };
  return { run, calls };
}

const isPipProbe = (a) => a.length === 3 && a[0] === "-m" && a[1] === "pip" && a[2] === "--version";
const isEnsurepip = (a) => a[0] === "-m" && a[1] === "ensurepip";
const isVenv = (a) => a[0] === "-m" && a[1] === "venv";
const isUpgrade = (a) => a.includes("install") && a.includes("--upgrade") && a.includes("pip");

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    console.error(`FAIL  ${name}\n${e && e.stack ? e.stack : e}`);
    process.exitCode = 1;
  }
}

// ---- path helpers ----------------------------------------------------------
await test("venv interpreter paths per OS", () => {
  assert.deepEqual(venvPythonPathsFor("C:\\v\\.venv", "win32"), ["C:\\v\\.venv\\Scripts\\python.exe"]);
  assert.deepEqual(venvPythonPathsFor("/v/.venv", "darwin"), ["/v/.venv/bin/python3", "/v/.venv/bin/python"]);
  assert.deepEqual(venvPythonPathsFor("/v/.venv", "linux"), ["/v/.venv/bin/python3", "/v/.venv/bin/python"]);
  assert.equal(venvDirFor(ROOTS.win32, "win32"), ROOTS.win32 + "\\.venv");
  assert.equal(venvDirFor(ROOTS.linux, "linux"), ROOTS.linux + "/.venv");
});

await test("backup stamp is filesystem-safe and zero-padded", () => {
  assert.equal(backupStamp(FIXED_NOW()), STAMP);
  assert.equal(backupStamp(new Date(2027, 0, 2, 3, 4, 5)), "20270102-030405");
});

await test("Playwright accepts Python 3.10–3.13 and rejects 3.9 and 3.14", () => {
  assert.equal(pythonMeetsMinimum("3.9"), false);
  assert.equal(pythonMeetsMinimum("3.9.6"), false);
  assert.equal(pythonMeetsMinimum("3.10"), true);
  assert.equal(pythonMeetsMinimum("3.14"), true);
  assert.equal(pythonIsSupported("3.9"), false);
  assert.equal(pythonIsSupported("3.10"), true);
  assert.equal(pythonIsSupported("3.12.13"), true);
  assert.equal(pythonIsSupported("3.13"), true);
  assert.equal(pythonIsSupported("3.14"), false);
  assert.equal(pythonFromPipStdout("pip 21.2.4 from /x/pip (python 3.9)\n"), "3.9");
  assert.equal(pythonFromPipIsTooOld("pip 21.2.4 from /x/pip (python 3.9)"), true);
  assert.equal(pythonFromPipIsTooOld("pip 26.3.1 from /x/pip (python 3.14)"), true);
  assert.equal(pythonFromPipIsTooOld("pip 24.0 from /x/pip (python 3.12)"), false);
  assert.equal(pythonFromPipIsTooOld("pip 24.0"), false);
});

await test("OS hints name the right fix", () => {
  assert.match(pipFixHint("linux"), /python3-venv/);
  assert.match(pipFixHint("win32"), /python\.org/);
  assert.match(pipFixHint("darwin"), /python\.org|brew/);
  assert.match(pipFixHint("other"), /pip/);
});

for (const osName of ["win32", "darwin", "linux"]) {
  const root = ROOTS[osName];
  const venv = venvDirFor(root, osName);
  const [venvPy] = venvPythonPathsFor(venv, osName);

  // ---- 1. pip already present ---------------------------------------------
  await test(`[${osName}] pip present: only one probe, nothing changed`, async () => {
    const vfs = fakeFs(osName, [venvPy]);
    const { run, calls } = mockRunner(({ args }) =>
      isPipProbe(args) ? { code: 0, stdout: "pip 24.0 from /x/pip (python 3.12)\n" } : { code: 99 }
    );
    let baseCalled = false;
    const r = await ensureVenvPip({
      root, os: osName, run, fs: vfs, now: FIXED_NOW,
      getBasePython: async () => { baseCalled = true; return BASE[osName]; },
    });
    assert.equal(r.outcome, "ok");
    assert.equal(r.venvPython, venvPy);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls[0], { command: venvPy, args: ["-m", "pip", "--version"], cwd: root });
    assert.equal(baseCalled, false);
    assert.ok(vfs.exists(venvPy));
  });

  // ---- 2. ensurepip fixes it ----------------------------------------------
  await test(`[${osName}] pip missing, ensurepip repairs in place`, async () => {
    const vfs = fakeFs(osName, [venvPy]);
    let fixed = false;
    const { run, calls } = mockRunner(({ args }) => {
      if (isPipProbe(args)) return fixed ? { code: 0, stdout: "pip 24.0" } : { code: 1, stderr: "No module named pip" };
      if (isEnsurepip(args)) { fixed = true; return { code: 0 }; }
      if (isUpgrade(args)) return { code: 0 };
      return { code: 99 };
    });
    let baseCalled = false;
    const r = await ensureVenvPip({
      root, os: osName, run, fs: vfs, now: FIXED_NOW,
      getBasePython: async () => { baseCalled = true; return BASE[osName]; },
    });
    assert.equal(r.outcome, "repaired");
    assert.equal(r.venvPython, venvPy);
    assert.deepEqual(
      calls.map((c) => c.args.join(" ")),
      ["-m pip --version", "-m ensurepip --upgrade", "-m pip --version", "-m pip install --upgrade pip"]
    );
    assert.ok(calls.every((c) => c.command === venvPy), "all repair steps run with the venv python");
    assert.equal(baseCalled, false, "no rebuild when ensurepip works");
    assert.equal(vfs.files.size, 1, "venv untouched");
  });

  // ---- 3. recreate needed ---------------------------------------------------
  await test(`[${osName}] ensurepip fails, venv rebuilt from system python; old venv kept as .bak`, async () => {
    const vfs = fakeFs(osName, [venvPy, venv + (osName === "win32" ? "\\marker.txt" : "/marker.txt")]);
    let rebuilt = false;
    const { run, calls } = mockRunner(({ command, args }) => {
      if (isPipProbe(args)) return rebuilt ? { code: 0, stdout: "pip 24.0" } : { code: 1, stderr: "No module named pip" };
      if (isEnsurepip(args)) return { code: 1, stderr: "No module named ensurepip" };
      if (isVenv(args)) {
        assert.equal(command, BASE[osName], "rebuild uses the base interpreter, not the venv");
        rebuilt = true;
        vfs.files.add(venvPy);
        return { code: 0 };
      }
      if (isUpgrade(args)) return { code: 0 };
      return { code: 99 };
    });
    const r = await ensureVenvPip({
      root, os: osName, run, fs: vfs, now: FIXED_NOW,
      getBasePython: async () => BASE[osName],
    });
    const backup = `${venv}.bak-${STAMP}`;
    assert.equal(r.outcome, "recreated");
    assert.equal(r.backupDir, backup);
    assert.equal(r.venvPython, venvPy);
    assert.match(r.detail, /\.bak-20261206-070509/);
    const venvCall = calls.find((c) => isVenv(c.args));
    // The venv dir (with a space in its path) is ONE argv element: no shell splitting.
    assert.deepEqual(venvCall.args, ["-m", "venv", venv]);
    assert.ok(venvCall.args[2].includes("Obsidian Vault"));
    // Old contents moved aside, new interpreter in place.
    assert.ok(vfs.exists(backup + (osName === "win32" ? "\\marker.txt" : "/marker.txt")));
    assert.ok(vfs.exists(venvPy));
  });

  // ---- 4. recreate fails ----------------------------------------------------
  await test(`[${osName}] rebuild fails: clear OS-specific error, old venv restored`, async () => {
    const marker = venv + (osName === "win32" ? "\\marker.txt" : "/marker.txt");
    const vfs = fakeFs(osName, [venvPy, marker]);
    const { run } = mockRunner(({ args }) => {
      if (isPipProbe(args)) return { code: 1, stderr: "No module named pip" };
      if (isEnsurepip(args)) return { code: 1, stderr: "No module named ensurepip" };
      if (isVenv(args)) {
        vfs.files.add(venvPy); // half-built new venv
        return { code: 1, stderr: "ensurepip is not available. apt install python3-venv" };
      }
      return { code: 99 };
    });
    await assert.rejects(
      ensureVenvPip({ root, os: osName, run, fs: vfs, now: FIXED_NOW, getBasePython: async () => BASE[osName] }),
      (e) => {
        assert.ok(e instanceof VenvPipError);
        assert.match(e.message, /Could not rebuild \.venv/);
        assert.match(e.message, /ensurepip is not available/);
        assert.ok(e.message.includes(pipFixHint(osName)));
        assert.match(e.message, /restored/);
        return true;
      }
    );
    assert.ok(vfs.exists(marker), "original venv put back");
    assert.ok(![...vfs.files].some((f) => f.includes(".bak-")), "no stray backup left behind");
  });
}

// ---- extra decision cases ---------------------------------------------------
await test("[linux] rebuilt venv still has no pip: error mentions python3-venv, original restored", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", [py, `${venv}/marker.txt`]);
  const { run } = mockRunner(({ args }) => {
    if (isVenv(args)) { vfs.files.add(py); return { code: 0 }; }
    if (isPipProbe(args)) return { code: 1, stderr: "No module named pip" };
    return { code: 1, stderr: "No module named ensurepip" };
  });
  await assert.rejects(
    ensureVenvPip({ root, os: "linux", run, fs: vfs, now: FIXED_NOW, getBasePython: async () => BASE.linux }),
    (e) => e instanceof VenvPipError && /still has no pip/.test(e.message) && /python3-venv/.test(e.message) && /restored/.test(e.message)
  );
  assert.ok(vfs.exists(`${venv}/marker.txt`));
});

await test("[win32] error names the python.org installer", async () => {
  const root = ROOTS.win32, venv = venvDirFor(root, "win32"), py = `${venv}\\Scripts\\python.exe`;
  const vfs = fakeFs("win32", [py]);
  const { run } = mockRunner(({ args }) => (isVenv(args) ? { code: 1, stderr: "boom" } : { code: 1 }));
  await assert.rejects(
    ensureVenvPip({ root, os: "win32", run, fs: vfs, now: FIXED_NOW, getBasePython: async () => BASE.win32 }),
    (e) => /python\.org/.test(e.message) && /pip/.test(e.message)
  );
});

await test("no .venv at all: build one directly, nothing to move aside", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", []);
  let renamed = false;
  const origRename = vfs.rename;
  vfs.rename = (a, b) => { renamed = true; return origRename(a, b); };
  let built = false;
  const { run, calls } = mockRunner(({ args }) => {
    if (isVenv(args)) { built = true; vfs.files.add(py); return { code: 0 }; }
    if (isPipProbe(args)) return built ? { code: 0, stdout: "pip 24" } : { code: 1 };
    if (isUpgrade(args)) return { code: 0 };
    return { code: 99 };
  });
  const r = await ensureVenvPip({ root, os: "linux", run, fs: vfs, now: FIXED_NOW, getBasePython: async () => BASE.linux });
  assert.equal(r.outcome, "recreated");
  assert.equal(r.backupDir, undefined);
  assert.equal(renamed, false);
  assert.equal(calls[0].args[1], "venv");
});

await test("uses bin/python when only that exists (POSIX)", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux");
  const vfs = fakeFs("linux", [`${venv}/bin/python`]);
  const { run, calls } = mockRunner(() => ({ code: 0, stdout: "pip 24" }));
  const r = await ensureVenvPip({ root, os: "linux", run, fs: vfs, getBasePython: async () => BASE.linux });
  assert.equal(r.venvPython, `${venv}/bin/python`);
  assert.equal(calls[0].command, `${venv}/bin/python`);
});

await test("a spawn error (ENOENT / broken symlink) is treated as 'pip missing', not a crash", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", [py]);
  let built = false;
  const run = async (command, args) => {
    if (command === py && !built) throw new Error("spawn ENOENT");
    if (isVenv(args)) { built = true; vfs.files.add(py); return { code: 0, stdout: "", stderr: "" }; }
    return { code: 0, stdout: "pip 24", stderr: "" };
  };
  const r = await ensureVenvPip({ root, os: "linux", run, fs: vfs, now: FIXED_NOW, getBasePython: async () => BASE.linux });
  assert.equal(r.outcome, "recreated");
});

await test("pip self-upgrade failure (offline) is not fatal", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", [py]);
  let fixed = false;
  const { run } = mockRunner(({ args }) => {
    if (isPipProbe(args)) return fixed ? { code: 0, stdout: "pip 24" } : { code: 1 };
    if (isEnsurepip(args)) { fixed = true; return { code: 0 }; }
    if (isUpgrade(args)) return { code: 1, stderr: "network unreachable" };
    return { code: 99 };
  });
  const r = await ensureVenvPip({ root, os: "linux", run, fs: vfs, getBasePython: async () => BASE.linux });
  assert.equal(r.outcome, "repaired");
  assert.match(r.detail, /upgrade skipped/);
});

await test("[darwin] Python 3.9 venv (pip 21.2.4) is recreated instead of installing Playwright", async () => {
  const root = ROOTS.darwin, venv = venvDirFor(root, "darwin"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("darwin", [py]);
  let rebuilt = false;
  const { run, calls } = mockRunner(({ command, args }) => {
    if (isPipProbe(args)) {
      return rebuilt
        ? { code: 0, stdout: "pip 25.0 from /new (python 3.12)" }
        : { code: 0, stdout: "pip 21.2.4 from /old (python 3.9)" };
    }
    if (isVenv(args)) {
      assert.equal(command, BASE.darwin);
      rebuilt = true;
      vfs.files.add(py);
      return { code: 0 };
    }
    if (isUpgrade(args)) return { code: 0 };
    return { code: 99 };
  });
  const r = await ensureVenvPip({
    root, os: "darwin", run, fs: vfs, now: FIXED_NOW,
    getBasePython: async () => BASE.darwin,
  });
  assert.equal(r.outcome, "recreated");
  assert.match(r.backupDir, /\.bak-/);
  assert.ok(calls.some((c) => isVenv(c.args)));
  assert.ok(!calls.some((c) => isEnsurepip(c.args)), "pip exists; do not ensurepip a 3.9 venv");
});

await test("[darwin] Python 3.14 venv is recreated; Playwright's driver does not start", async () => {
  const root = ROOTS.darwin, venv = venvDirFor(root, "darwin"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("darwin", [py]);
  let rebuilt = false;
  const { run, calls } = mockRunner(({ command, args }) => {
    if (isPipProbe(args)) {
      return rebuilt
        ? { code: 0, stdout: "pip 25.0 from /new (python 3.12)" }
        : { code: 0, stdout: "pip 26.3.1 from /old (python 3.14)" };
    }
    if (isVenv(args)) {
      assert.equal(command, BASE.darwin);
      rebuilt = true;
      vfs.files.add(py);
      return { code: 0 };
    }
    if (isUpgrade(args)) return { code: 0 };
    return { code: 99 };
  });
  const r = await ensureVenvPip({
    root, os: "darwin", run, fs: vfs, now: FIXED_NOW,
    getBasePython: async () => BASE.darwin,
  });
  assert.equal(r.outcome, "recreated");
  assert.ok(calls.some((c) => isVenv(c.args)));
});

await test("no base python available: error, existing venv left in place", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", [py]);
  const { run } = mockRunner(() => ({ code: 1, stderr: "No module named pip" }));
  await assert.rejects(
    ensureVenvPip({
      root, os: "linux", run, fs: vfs, now: FIXED_NOW,
      getBasePython: async () => { throw new Error("No system Python found"); },
    }),
    (e) => e instanceof VenvPipError && /No system Python found/.test(e.message) && /python3-venv/.test(e.message)
  );
  assert.ok(vfs.exists(py), "venv not moved");
});

await test("status callback reports each phase (setup-step UI text)", async () => {
  const root = ROOTS.linux, venv = venvDirFor(root, "linux"), py = `${venv}/bin/python3`;
  const vfs = fakeFs("linux", [py]);
  const seen = [];
  let fixed = false;
  const { run } = mockRunner(({ args }) => {
    if (isPipProbe(args)) return fixed ? { code: 0, stdout: "pip 24" } : { code: 1 };
    if (isEnsurepip(args)) { fixed = true; return { code: 0 }; }
    return { code: 0 };
  });
  await ensureVenvPip({ root, os: "linux", run, fs: vfs, onStatus: (t) => seen.push(t), getBasePython: async () => BASE.linux });
  assert.deepEqual(seen, ["Checking pip in .venv…", "pip missing in .venv — running ensurepip…", "Upgrading pip…"]);
});

console.log(`venv pip self-heal: ${passed} passed${process.exitCode ? ", with FAILURES" : ""}`);
