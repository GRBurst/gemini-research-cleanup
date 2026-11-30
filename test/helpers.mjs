// Shared by the test files: run the CLI as a child process.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// amendment 37: apply reads the global config from $XDG_CONFIG_HOME; point it at an empty
// scratch dir so a config installed on the machine (e.g. via the Home Manager module) never
// leaks into the tests.
process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), "gdr-hermetic-"));

export const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const BIN = fileURLToPath(new URL("../bin/gdr-clean.mjs", import.meta.url));

/** Run `gdr-clean args` in `cwd`; returns {status, stdout, stderr}. */
export function runCli(args, { cwd = ROOT, env = {}, input } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], {
    cwd,
    input,
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}
