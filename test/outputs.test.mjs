import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, imageDefs } from "./fixtures.mjs";

const BODY = "# **Title**\n\nA claim\\.\n";

test("report.no-refs: --no-refs says so in the terminal report and the JSON", () => {
  const d = scratch();
  const f = write(d, "r.md", "# **Title**\n\nNo list\\: here\\.\n");
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "--no-refs", "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("no reference list (--no-refs): escapes and headings only"), r.stdout);
  assert.ok(r.stdout.includes("prose check: not applicable"), r.stdout);
  const [j] = JSON.parse(read(rep));
  assert.equal(j.noRefs, true);
  assert.equal(j.references, null);
});

test("cli.outputs.exclusive: -o, --out-dir and --in-place together are a usage error", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  for (const extra of [["-o", join(d, "o.md"), "--in-place"], ["--out-dir", join(d, "o"), "--in-place"], ["-o", join(d, "o.md"), "--out-dir", join(d, "o")]]) {
    const r = runCli(["apply", f, ...extra]);
    assert.equal(r.status, 2, extra.join(" "));
    assert.ok(r.stderr.includes("only one of"), r.stderr);
  }
  assert.equal(read(f), rawDoc(BODY));
});

test("cli.outputs.out-dir: missing directories are made, a refused file does not stop the others", () => {
  const d = scratch();
  const a = write(d, "My First Report.md", rawDoc(BODY));
  const bad = write(d, "No List.md", "# T\n\ntext\n");
  const b = write(d, "Second.md", rawDoc(BODY));
  const out = join(d, "deep", "er", "out");
  const r = runCli(["apply", a, bad, b, "--out-dir", out]);
  assert.equal(r.status, 1);
  assert.ok(existsSync(join(out, "my-first-report.md")) && existsSync(join(out, "second.md")));
  assert.equal(existsSync(join(out, "no-list.md")), false);
  assert.ok(r.stderr.includes("No List.md"), r.stderr);
});

test("cli.outputs.work-dir: extract and apply meet in --work-dir; the output stays where -o says", () => {
  const d = scratch();
  const f = write(d, "A Report.md", rawDoc("The value ![][image1] holds\n", { defs: imageDefs(1) }));
  const w = join(d, "work");
  assert.equal(runCli(["extract", f, "--work-dir", w]).status, 0);
  assert.ok(existsSync(join(w, "a-report.math.json")));
  assert.equal(existsSync(join(d, "a-report.math.json")), false);
  const fill = JSON.parse(read(join(w, "a-report.math.json")));
  fill["1"].latex = "x_1";
  write(w, "a-report.math.json", JSON.stringify(fill));
  const out = join(d, "clean.md");
  const r = runCli(["apply", f, "-o", out, "--work-dir", w]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).startsWith("The value $x_1$ holds\n"), read(out));
  const without = runCli(["apply", f, "-o", join(d, "again.md")]);
  assert.equal(without.status, 1, "the sidecars are not next to the input");
  assert.ok(without.stderr.includes("formulas"), without.stderr);
});

test("cli.outputs.in-place: several files are cleaned in place; a refusal leaves its file untouched", () => {
  const d = scratch();
  const a = write(d, "a.md", rawDoc(BODY));
  const bad = write(d, "b.md", "# T\n\ntext\n");
  const r = runCli(["apply", a, bad, "--in-place"]);
  assert.equal(r.status, 1);
  assert.ok(read(a).includes("## Works cited"));
  assert.equal(read(bad), "# T\n\ntext\n");
});
