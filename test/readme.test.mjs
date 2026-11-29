import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ROOT } from "./helpers.mjs";
import { join } from "node:path";

// the README is wrapped: compare with whitespace runs collapsed
const readme = readFileSync(join(ROOT, "README.md"), "utf8").replace(/\s+/g, " ");

test("readme.vision: carries the instruction for the vision step, verbatim", () => {
  assert.ok(
    readme.includes("Read `<stem>.images/sheet.png`, fill `<stem>.math.json` with inline LaTeX, using each entry's context to resolve ambiguity."),
  );
});

test("readme.workflow: names both commands, the sidecars and the exit codes", () => {
  for (const part of ["gdr-clean extract", "gdr-clean apply", "<stem>.math.json", "<stem>.overrides.json", "gdr-clean.json", "--dry-run", "--report", "Exit status"]) {
    assert.ok(readme.includes(part), part);
  }
});

test("readme.scope: points takeout exports elsewhere in one line", () => {
  assert.ok(/[^.]*takeout[^.]*separate[^.]*\./i.test(readme));
});

test("readme.pair: names the pair as the one-command path, the auto-pair and the artifact tolerances", () => {
  for (const part of ["--text", ".docx.md", "one command", "artifact"]) assert.ok(readme.includes(part), part);
});
