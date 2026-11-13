import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, imageDefs } from "./fixtures.mjs";
import { unifiedDiff } from "../src/diff.mjs";

test("diff.equal: equal texts give no diff", () => {
  assert.equal(unifiedDiff("a\nb\n", "a\nb\n"), "");
});

test("diff.hunk: a changed line is shown with context and numbered hunk headers", () => {
  const a = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"].join("\n") + "\n";
  const b = a.replace("\n5\n", "\nfive\n");
  assert.equal(unifiedDiff(a, b, { context: 2 }), "@@ -3,5 +3,5 @@\n 3\n 4\n-5\n+five\n 6\n 7\n");
});

test("diff.hunks: far apart changes are two hunks; added and removed lines count", () => {
  const lines = Array.from({ length: 20 }, (_, i) => `l${i + 1}`);
  const a = `${lines.join("\n")}\n`;
  const b = `${[...lines.slice(0, 1), "new", ...lines.slice(2, 19)].join("\n")}\n`;
  const d = unifiedDiff(a, b, { context: 1 }).split("\n");
  assert.deepEqual(d.filter((l) => l.startsWith("@@")), ["@@ -1,3 +1,3 @@", "@@ -19,2 +19,1 @@"]);
  assert.ok(d.includes("-l2") && d.includes("+new") && d.includes("-l20"));
});

test("diff.long: lines past 200 characters are shortened and say how long they were", () => {
  const long = "x".repeat(500);
  const d = unifiedDiff(`${long}\n`, "short\n");
  assert.ok(d.split("\n").every((l) => l.length <= 230), d);
  assert.ok(d.includes("500 chars"), d);
});

test("cli.dry-run: prints a diff and a report, writes nothing, not even with -o", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("# **Title**\n\nA\\-B models1 claim\\.\n", { refs: ["Alpha", "Beta"] }));
  const before = read(f);
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "--dry-run", "-o", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(existsSync(out), false);
  assert.equal(read(f), before);
  const lines = r.stdout.split("\n");
  assert.ok(lines.includes(`--- ${f}`) && lines.includes(`+++ ${f} (cleaned)`), r.stdout);
  assert.ok(lines.includes("-# **Title**") && lines.includes("+# Title"), r.stdout);
  assert.ok(lines.includes("-A\\-B models1 claim\\.") && lines.includes("+A-B models[^1] claim."), r.stdout);
  assert.ok(r.stdout.includes("2 references, 1 cited, 1 uncited (2)"), r.stdout);
});

test("cli.dry-run: CRLF input does not make every line a change; image data stays short", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("Same line\n\nChanged\\. ![][image1]\n", { eol: "\r\n", defs: imageDefs(1) }));
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "x" } }));
  const r = runCli(["apply", f, "--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.split("\n").some((l) => l.startsWith("-Same line")), r.stdout);
  assert.ok(r.stdout.split("\n").every((l) => l.length <= 230), r.stdout);
  assert.ok(r.stdout.includes("+Changed. $x$"), r.stdout);
});

test("cli.dry-run: a refusal still exits 1, and --report is still written", () => {
  const d = scratch();
  const f = write(d, "r.md", "# T\n\nno list\n");
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "--dry-run", "--report", rep]);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(read(rep))[0].refused.code, "no-refs");
});
