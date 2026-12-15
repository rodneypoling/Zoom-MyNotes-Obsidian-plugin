import * as fs from "fs";
import * as path from "path";
import {
  defaultBrowserChannel,
  playwrightInstallTargets,
  hostPlatform,
  platformLabel,
  schedulerLabel,
  venvPythonCandidates,
} from "./platform";
import {
  isDir,
  isFile,
  looksLikeSyncRoot,
  pathExists,
  resolvePython,
  resolveTranscriptsDir,
} from "./paths";
import {
  ensureBundledBackend,
  ensurePython,
} from "./provision";
import { runRegisterSchedule, writeLocalEnvFiles } from "./schedule";
import type { ZoomSyncSettings } from "./settings";
import {
  runPipInstall,
  runProcess,
  runSetupVenv,
  type RunResult,
} from "./runner";
import { ensureVenvPip, pipFixHint } from "./venvHealth";

export type StepId =
  | "root"
  | "python"
  | "venv"
  | "pip"
  | "deps"
  | "playwright"
  | "output"
  | "auth"
  | "task"
  | "plugin";

export type StepStatus = "pending" | "ok" | "fail" | "skip" | "running";

export interface DeployStep {
  id: StepId;
  title: string;
  status: StepStatus;
  detail: string;
}

export interface DeployContext {
  settings: ZoomSyncSettings;
  vaultPath: string;
  /** Obsidian config folder name from Vault#configDir. */
  configDir: string;
  pluginDir: string;
  onUpdate: (steps: DeployStep[]) => void;
  onLog?: (line: string) => void;
}

function step(
  id: StepId,
  title: string,
  status: StepStatus = "pending",
  detail = ""
): DeployStep {
  return { id, title, status, detail };
}

export function initialSteps(): DeployStep[] {
  return [
    step("root", "Install Python backend"),
    step("python", "Locate or download Python"),
    step("venv", "Create .venv"),
    step("pip", "Check pip in .venv (repair if missing)"),
    step("deps", "Install Python packages"),
    step("playwright", `Install Playwright browser (${platformLabel()})`),
    step("output", "Prepare transcripts folder"),
    step("auth", "Check Zoom login state"),
    step("task", `Register ${schedulerLabel()} job`),
    step("plugin", "Install plugin into this vault"),
  ];
}

function summarizeResult(r: RunResult): string {
  const combined = [r.stderr, r.stdout].filter(Boolean).join("\n").trim();
  const line = combined
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /Error|Exception|Executable|failed|Traceback/i.test(l));
  const tail = combined.slice(-240);
  const detail = line && !tail.includes(line) ? `${line} ${tail}` : tail;
  return `exit=${r.code} ${detail}`.trim();
}

function resolveVenvPython(root: string): string | null {
  for (const c of venvPythonCandidates(root)) {
    if (isFile(c) || pathExists(c)) return c;
  }
  return null;
}

export async function runFullDeploy(ctx: DeployContext): Promise<DeployStep[]> {
  const steps = initialSteps();
  const set = (id: StepId, status: StepStatus, detail: string) => {
    const s = steps.find((x) => x.id === id);
    if (s) {
      s.status = status;
      s.detail = detail;
    }
    ctx.onUpdate([...steps]);
  };
  const log = (line: string) => ctx.onLog?.(line);

  const configDir = (ctx.configDir || "").trim();
  if (!configDir) {
    set(
      "root",
      "fail",
      "Missing vault config directory (Vault.configDir is empty)."
    );
    return steps;
  }

  // 1. Provision bundled backend (no manual clone / path required)
  set("root", "running", "Writing bundled backend…");
  let root = "";
  try {
    const provisioned = ensureBundledBackend(
      ctx.vaultPath,
      configDir,
      ctx.settings
    );
    root = provisioned.root;
    if (!looksLikeSyncRoot(root)) {
      set(
        "root",
        "fail",
        `Backend incomplete at ${root} (need sync.py, config.py, requirements.txt)`
      );
      return steps;
    }
    set(
      "root",
      "ok",
      provisioned.reused
        ? `Using existing backend:\n${root}`
        : `Installed backend (${provisioned.wrote.length} files):\n${root}`
    );
  } catch (e) {
    set("root", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  // 2. System Python or portable download
  set("python", "running", "Searching for Python (download if missing)…");
  let bootstrapPy = "";
  try {
    const found = await ensurePython(root, ctx.settings, ctx.vaultPath, log);
    bootstrapPy = found.python;
    set(
      "python",
      "ok",
      `${found.source}: ${bootstrapPy}`
    );
  } catch (e) {
    set("python", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  // 3. Venv
  set("venv", "running", "Creating .venv if needed…");
  let venvPy = resolveVenvPython(root);
  if (venvPy) {
    set("venv", "ok", `Exists: ${venvPy}`);
  } else {
    try {
      const r = await runSetupVenv(
        ctx.settings,
        ctx.vaultPath,
        bootstrapPy,
        log
      );
      venvPy = resolveVenvPython(root);
      if (r.code !== 0 || !venvPy) {
        const why = summarizeResult(r);
        set(
          "venv",
          "fail",
          /ensurepip|python3-venv/i.test(`${r.stdout}\n${r.stderr}`)
            ? `${why}\n${pipFixHint(hostPlatform())}`
            : why
        );
        return steps;
      }
      set("venv", "ok", venvPy);
    } catch (e) {
      set("venv", "fail", e instanceof Error ? e.message : String(e));
      return steps;
    }
  }

  ctx.settings.syncRoot = root;

  // 3b. pip health. An existing .venv (older install, uv/--without-pip, or a
  // Debian python3 without ensurepip) may have no pip; repair or rebuild it
  // before we try to install packages.
  set("pip", "running", "Checking pip in .venv…");
  try {
    const health = await ensureVenvPip({
      root,
      os: hostPlatform(),
      log,
      onStatus: (text) => set("pip", "running", text),
      getBasePython: async () =>
        (
          await ensurePython(root, ctx.settings, ctx.vaultPath, log, {
            skipVenv: true,
          })
        ).python,
      run: async (command, args, opts) => {
        const r = await runProcess({
          kind: "custom",
          settings: ctx.settings,
          vaultPath: ctx.vaultPath,
          command,
          args,
          cwd: opts.cwd,
          timeoutMs: opts.timeoutMs,
          onLine: log,
        });
        return { code: r.code, stdout: r.stdout, stderr: r.stderr };
      },
    });
    venvPy = health.venvPython;
    set("pip", "ok", health.detail);
  } catch (e) {
    set("pip", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  ctx.settings.pythonPath = venvPy;

  // 4. pip install
  set("deps", "running", "pip install -r requirements.txt…");
  try {
    const r = await runPipInstall(ctx.settings, ctx.vaultPath, log);
    if (r.code !== 0) {
      set("deps", "fail", summarizeResult(r));
      return steps;
    }
    set("deps", "ok", "requirements installed");
  } catch (e) {
    set("deps", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  // 5. Playwright + browser bits
  const channel = defaultBrowserChannel();
  set("playwright", "running", `import playwright + ensure ${channel || "chromium"}…`);
  try {
    const py = resolvePython(ctx.settings);
    const r = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: py,
      args: ["-c", "import playwright; print('playwright ok')"],
      cwd: root,
      timeoutMs: 30_000,
      onLine: log,
    });
    if (r.code !== 0) {
      set("playwright", "fail", summarizeResult(r));
      return steps;
    }

    // chrome/msedge refer to an installed browser. Always install bundled
    // Chromium too, and do not stop after the first success — otherwise a
    // successful `playwright install chrome` skips Chromium and the fallback
    // launch has no browser.
    const installTargets = playwrightInstallTargets(channel);
    const installNotes: string[] = [];
    for (const target of installTargets) {
      const ir = await runProcess({
        kind: "custom",
        settings: ctx.settings,
        vaultPath: ctx.vaultPath,
        command: py,
        args: ["-m", "playwright", "install", target],
        cwd: root,
        timeoutMs: 15 * 60 * 1000,
        onLine: log,
      });
      installNotes.push(`${target}=${ir.code ?? 1}`);
    }
    // Smoke-test launch with the configured channel; fall back to bundled Chromium.
    const smoke = await runProcess({
      kind: "custom",
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      command: py,
      args: [
        "-c",
        "from playwright.sync_api import sync_playwright\n"
        + "import os, sys\n"
        + "ch=(os.environ.get('ZOOM_BROWSER_CHANNEL') or '').strip()\n"
        + "def launch(channel):\n"
        + "    p=sync_playwright().start()\n"
        + "    try:\n"
        + "        kw={'headless':True}\n"
        + "        if channel: kw['channel']=channel\n"
        + "        b=p.chromium.launch(**kw); b.close()\n"
        + "    finally:\n"
        + "        p.stop()\n"
        + "try:\n"
        + "    launch(ch)\n"
        + "    print('launch ok', ch or 'chromium')\n"
        + "except Exception as e:\n"
        + "    print('channel failed:', type(e).__name__, e, file=sys.stderr)\n"
        + "    if not ch:\n"
        + "        raise\n"
        + "    try:\n"
        + "        launch('')\n"
        + "        print('fallback chromium ok')\n"
        + "    except Exception as e2:\n"
        + "        print('fallback chromium failed:', type(e2).__name__, e2, file=sys.stderr)\n"
        + "        raise\n",
      ],
      cwd: root,
      timeoutMs: 120_000,
      onLine: log,
    });
    if (smoke.code !== 0) {
      const hint =
        channel === "chrome"
          ? "Google Chrome did not launch and bundled Chromium did not either. Install Google Chrome or re-run deploy."
          : "Re-run deploy.";
      set(
        "playwright",
        "fail",
        `Browser launch failed (channel=${channel || "chromium"}). ${hint} ${summarizeResult(smoke)}`
      );
      return steps;
    }
    const smokeOut = (smoke.stdout || "").trim();
    const usedFallback = /fallback chromium ok/.test(smokeOut);
    set(
      "playwright",
      "ok",
      usedFallback
        ? `Google Chrome did not launch; bundled Chromium is ready. install ${installNotes.join(", ")} (${platformLabel()})`
        : `${smokeOut || "ok"}; install ${installNotes.join(", ")} (${platformLabel()})`
    );
  } catch (e) {
    set("playwright", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  // 6. Output folder + portable env/run scripts
  set("output", "running", "Creating transcripts folder…");
  try {
    const out = resolveTranscriptsDir(ctx.settings, ctx.vaultPath);
    fs.mkdirSync(out, { recursive: true });
    const files = writeLocalEnvFiles(ctx.settings, ctx.vaultPath);
    set(
      "output",
      "ok",
      `${out}\n(wrote ${path.basename(files.envSh)}, ${path.basename(
        files.envPs1
      )}, ${path.basename(files.runSh)}, ${path.basename(files.runPs1)})`
    );
  } catch (e) {
    set("output", "fail", e instanceof Error ? e.message : String(e));
    return steps;
  }

  // 7. Auth state
  set("auth", "running", "Checking storage_state.json…");
  const state = path.join(root, "storage_state.json");
  if (isFile(state)) {
    set("auth", "ok", `Session present: ${state}`);
  } else {
    set(
      "auth",
      "skip",
      "No login yet — run command “Login (interactive SSO)” once after deploy."
    );
  }

  // 8. Background schedule
  set("task", "running", `Registering ${schedulerLabel()}…`);
  try {
    const { result, detail } = await runRegisterSchedule({
      settings: ctx.settings,
      vaultPath: ctx.vaultPath,
      onLine: log,
    });
    if (hostPlatform() === "other") {
      set("task", "skip", detail);
    } else if (result.code !== 0) {
      set("task", "fail", `${detail}\n${summarizeResult(result)}`);
    } else {
      set("task", "ok", detail);
    }
  } catch (e) {
    set("task", "fail", e instanceof Error ? e.message : String(e));
  }

  // 9. Ensure plugin files present in vault
  set("plugin", "running", `Copying plugin into ${configDir}/plugins…`);
  try {
    const dest = path.join(
      ctx.vaultPath,
      configDir,
      "plugins",
      "zoom-mynotes-sync"
    );
    fs.mkdirSync(dest, { recursive: true });
    const files = ["main.js", "manifest.json", "styles.css"];
    const srcDir = ctx.pluginDir;
    const copied: string[] = [];
    for (const f of files) {
      const from = path.join(srcDir, f);
      if (!pathExists(from)) {
        // Already running from vault install — treat as ok
        if (pathExists(path.join(dest, f))) {
          copied.push(`${f} (present)`);
          continue;
        }
        throw new Error(`Missing build artifact: ${from}`);
      }
      fs.copyFileSync(from, path.join(dest, f));
      copied.push(f);
    }
    const community = path.join(
      ctx.vaultPath,
      configDir,
      "community-plugins.json"
    );
    let list: string[] = [];
    if (isFile(community)) {
      try {
        list = JSON.parse(fs.readFileSync(community, "utf8")) as string[];
        if (!Array.isArray(list)) list = [];
      } catch {
        list = [];
      }
    }
    if (!list.includes("zoom-mynotes-sync")) {
      list.push("zoom-mynotes-sync");
      fs.writeFileSync(community, JSON.stringify(list, null, 2) + "\n", "utf8");
    }
    set(
      "plugin",
      "ok",
      `Plugin ready at ${dest} (${copied.join(", ")}).`
    );
  } catch (e) {
    set("plugin", "fail", e instanceof Error ? e.message : String(e));
  }

  return steps;
}

export function detectDefaultSyncRoot(pluginDir: string): string {
  const candidates = [
    path.resolve(pluginDir, ".."),
    path.resolve(pluginDir, "..", ".."),
    path.resolve(pluginDir, "..", "..", ".."),
  ];
  for (const c of candidates) {
    if (looksLikeSyncRoot(c)) return c;
  }
  return "";
}

export function deploySummary(steps: DeployStep[]): string {
  const fail = steps.filter((s) => s.status === "fail");
  const ok = steps.filter((s) => s.status === "ok");
  const skip = steps.filter((s) => s.status === "skip");
  if (fail.length)
    return `Deploy incomplete: ${fail.map((f) => f.id).join(", ")} failed`;
  return `Deploy OK (${ok.length} ok, ${skip.length} skipped)`;
}

export function ensureDir(p: string): void {
  if (!isDir(p)) fs.mkdirSync(p, { recursive: true });
}
