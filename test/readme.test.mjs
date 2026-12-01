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

test("readme.default-target: names the one-command form and the default target", () => {
  for (const part of ["name.clean.md", "inserted before the last"]) assert.ok(readme.includes(part), part);
});

test("readme.hm: names the Home Manager module, enable and the settings as the global config", () => {
  for (const part of ["homeModules", "programs.gdr-clean.enable", "settings", "gdr-clean.json"]) assert.ok(readme.includes(part), part);
});

test("readme.development: says CI runs the same checks as AGENTS.md", () => {
  assert.ok(/GitHub Actions/i.test(readme), readme);
  assert.ok(readme.includes("AGENTS.md"), readme);
});

test("readme.name-like: the name-like rule names capitalised, digit-holding and one- or two-letter words", () => {
  for (const part of ["name-like", "capitalised", "one or two letters"]) assert.ok(readme.includes(part), part);
});

test("readme.norefs: the configuration schema names noRefs as the config form of --no-refs", () => {
  for (const part of ["noRefs", "--no-refs"]) assert.ok(readme.includes(part), part);
});
