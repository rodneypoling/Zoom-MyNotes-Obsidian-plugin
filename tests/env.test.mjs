// Checks buildEnv() ZOOM_* forwarding on the current OS.
//   node tests/env.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zoomsync-")), "runner.cjs");
await esbuild.build({
  entryPoints: ["src/runner.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "silent",
});
const { buildEnv } = createRequire(import.meta.url)(out);

const platOut = path.join(path.dirname(out), "platform.cjs");
await esbuild.build({
  entryPoints: ["src/platform.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: platOut,
  logLevel: "silent",
});
const { playwrightInstallTargets, portableDownloadPlan } = createRequire(import.meta.url)(platOut);
assert.deepEqual(playwrightInstallTargets("chrome"), ["chromium", "chrome"]);
assert.deepEqual(playwrightInstallTargets("msedge"), ["chromium", "msedge"]);
assert.deepEqual(playwrightInstallTargets(""), ["chromium"]);
assert.deepEqual(portableDownloadPlan("darwin"), ["node", "curl"]);
assert.deepEqual(portableDownloadPlan("win32"), ["node"]);
assert.deepEqual(portableDownloadPlan("linux"), ["node"]);

const settings = {
  syncRoot: "",
  pythonPath: "",
  outputFolder: "mynotes",
  autoSyncMinutes: 0,
  headless: true,
  logTitles: false,
  includeShared: false,
  taskName: "ZoomNotesSync",
  lastSyncAt: "",
  lastExitCode: null,
  lastStatus: "",
};

process.env.ZOOM_MAX_SCROLL_STEPS = "200";
process.env.ZOOM_STOP_AFTER_KNOWN = "100";
process.env.ZOOM_HEADLESS = "0"; // plugin setting must win
process.env.ZOOM_SYNC_RUN_TOKEN = "parent-token"; // internal, must not leak
process.env.UNRELATED_SECRET = "x";

let env = buildEnv(settings, path.resolve("vault"));
assert.equal(env.ZOOM_MAX_SCROLL_STEPS, "200");
assert.equal(env.ZOOM_STOP_AFTER_KNOWN, "100");
assert.equal(env.ZOOM_HEADLESS, "1");
assert.equal(env.ZOOM_SYNC_RUN_TOKEN, undefined);
assert.equal(env.UNRELATED_SECRET, undefined);
assert.equal(env.ZOOM_TRANSCRIPTS_DIR, path.join(path.resolve("vault"), "mynotes"));
assert.equal(env.ZOOM_INCLUDE_SHARED, "0", "shared sync is off by default");
assert.equal(
  buildEnv({ ...settings, includeShared: true }, path.resolve("vault")).ZOOM_INCLUDE_SHARED,
  "1"
);

const expectChannel = { win32: "msedge", darwin: "chrome" }[process.platform];
assert.equal(env.ZOOM_BROWSER_CHANNEL, expectChannel);
process.env.ZOOM_BROWSER_CHANNEL = "chromium";
env = buildEnv(settings, path.resolve("vault"));
assert.equal(env.ZOOM_BROWSER_CHANNEL, "chromium", "user channel override must win");

// Extra env from the caller (e.g. login's ZOOM_HEADLESS=0) still overrides.
env = buildEnv(settings, path.resolve("vault"), { ZOOM_HEADLESS: "0" });
assert.equal(env.ZOOM_HEADLESS, "0");

console.log(`env forwarding ok on ${process.platform}`);
