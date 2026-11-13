import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { ROOT } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, imageDefs } from "./fixtures.mjs";

const run = (args) => {
  const r = spawnSync("bash", ["scripts/replay.sh", ...args], { cwd: ROOT, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

const BODY = "# **Some Title**\n\nA claim1 and ![][image1] more\\.\n";
const CLEANED = "# Some Title\n\nA claim[^1] and $x$ more.\n\n## Works cited\n\n[^1]: Alpha, <https://e1.invalid/p>\n";

/** A router-shaped checkout: originals, sidecars and the tracked cleaned report. */
function checkout({ cleaned = CLEANED } = {}) {
  const d = scratch();
  write(d, "docs/research/originals/Some Title.md", rawDoc(BODY, { defs: imageDefs(1) }));
  write(d, "docs/research/cleanup/some-title.math.json", JSON.stringify({ 1: { latex: "x" } }));
  if (cleaned !== null) write(d, "docs/research/some-title.md", cleaned);
  return d;
}

test("replay.identical: a report that reproduces its tracked version exits 0", () => {
  const d = checkout();
  const r = run([d]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes("some-title.md: identical"), r.stdout);
});

test("replay.delta: a difference is shown as a diff and exits 1", () => {
  const d = checkout({ cleaned: CLEANED.replace("A claim[^1]", "A claim") });
  const r = run([d]);
  assert.equal(r.status, 1, r.stdout);
  assert.ok(r.stdout.includes("some-title.md: differs"), r.stdout);
  assert.ok(r.stdout.includes("-A claim and $x$ more."), r.stdout);
  assert.ok(r.stdout.includes("+A claim[^1] and $x$ more."), r.stdout);
});

test("replay.untracked: an original without a tracked report is listed, not replayed", () => {
  const d = checkout({ cleaned: null });
  const r = run([d]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.ok(r.stdout.includes("some-title.md: no tracked report, not replayed"), r.stdout);
});

test("replay.refused: a refusal of the tool counts as a delta", () => {
  const d = checkout();
  write(d, "docs/research/cleanup/some-title.math.json", JSON.stringify({ 1: { latex: "" } }));
  const r = run([d]);
  assert.equal(r.status, 1);
  assert.ok(r.stdout.includes("some-title.md: refused"), r.stdout);
});

test("replay.leaves-checkout: nothing is written into the checkout, the output goes to --out", () => {
  const d = checkout();
  const out = scratch();
  const r = run([d, "--out", out]);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(read(join(out, "some-title.md")), CLEANED);
  assert.equal(existsSync(join(d, "docs/research/originals/some-title.md")), false);
  assert.equal(read(join(d, "docs/research/some-title.md")), CLEANED);
});

test("replay.usage: the checkout argument is required and must hold the originals", () => {
  assert.equal(run([]).status, 2);
  const r = run([scratch()]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("docs/research/originals"), r.stderr);
});
