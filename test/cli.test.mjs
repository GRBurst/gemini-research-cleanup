import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";

test("cli.usage: no arguments print usage on stderr and exit 2", () => {
  const r = runCli([]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.startsWith("usage: gdr-clean"), r.stderr);
  assert.equal(r.stdout, "");
});

test("cli.unknown: an unknown command exits 2 and names it", () => {
  const r = runCli(["frobnicate"]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("frobnicate"), r.stderr);
  assert.ok(r.stderr.includes("usage: gdr-clean"), r.stderr);
});

test("cli.help: --help prints usage on stdout and exits 0", () => {
  const r = runCli(["--help"]);
  assert.equal(r.status, 0);
  assert.ok(r.stdout.startsWith("usage: gdr-clean"), r.stdout);
});
