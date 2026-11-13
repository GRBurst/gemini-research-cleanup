// Shared by the test files: run the CLI as a child process.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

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
