// Checks the macOS 12 Playwright pin applied when Deploy writes requirements.txt.
//   node tests/provision.test.mjs
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import esbuild from "esbuild";

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "zoomsync-")), "provision.cjs");
await esbuild.build({
  entryPoints: ["src/provision.ts"],
  bundle: true,
  platform: "node",
  format: "cjs",
  outfile: out,
  logLevel: "silent",
});
const { bundledFileContent, MACOS12_PLAYWRIGHT } = createRequire(import.meta.url)(out);

const req = "playwright==1.65.2\n";
// macOS 12 Monterey = Darwin 21: pinned.
assert.equal(bundledFileContent("requirements.txt", req, "darwin", "21.6.0"), `${MACOS12_PLAYWRIGHT}\n`);
// macOS 13+ (Darwin 22+), Windows, Linux: unchanged.
assert.equal(bundledFileContent("requirements.txt", req, "darwin", "22.1.0"), req);
assert.equal(bundledFileContent("requirements.txt", req, "darwin", "25.0.0"), req);
assert.equal(bundledFileContent("requirements.txt", req, "win32", "10.0.22631"), req);
assert.equal(bundledFileContent("requirements.txt", req, "linux", "6.8.0"), req);
// Other packages and other files are left alone.
assert.equal(
  bundledFileContent("requirements.txt", "playwright==1.65.2\nrequests==2.32.0\n", "darwin", "21.6.0"),
  `${MACOS12_PLAYWRIGHT}\nrequests==2.32.0\n`
);
assert.equal(bundledFileContent("sync.py", "playwright==1.65.2\n", "darwin", "21.6.0"), "playwright==1.65.2\n");
console.log("provision: macOS 12 Playwright pin ok");
