// The configuration module (spec §Configuration, amendment 37): pure path resolution and
// schema validation, no I/O.
import { test } from "node:test";
import assert from "node:assert/strict";
import { globalConfigPath, parseConfig } from "../src/config.mjs";

test("config.path.xdg: XDG_CONFIG_HOME set wins over the home directory", () => {
  assert.equal(globalConfigPath({ XDG_CONFIG_HOME: "/x/y", HOME: "/h" }), "/x/y/gdr-clean/gdr-clean.json");
});

test("config.path.unset: no XDG_CONFIG_HOME -> ~/.config", () => {
  assert.equal(globalConfigPath({ HOME: "/h" }), "/h/.config/gdr-clean/gdr-clean.json");
});

test("config.path.empty: an empty XDG_CONFIG_HOME is treated as unset", () => {
  assert.equal(globalConfigPath({ XDG_CONFIG_HOME: "", HOME: "/h" }), "/h/.config/gdr-clean/gdr-clean.json");
});

test("config.schema.ok: valid keep + citeStyle; absent fields are keep [] and citeStyle null; unknown keys ignored", () => {
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { keep: ["Llama3"], citeStyle: "tag", frob: 1 }), {
    ok: true,
    keep: ["Llama3"],
    citeStyle: "tag",
    noRefs: null,
  });
  assert.deepEqual(parseConfig("/g/gdr-clean.json", {}), { ok: true, keep: [], citeStyle: null, noRefs: null });
});

test("config.schema.keep: keep must be a list of strings, the message prefixed by the path", () => {
  const notAList = parseConfig("/g/gdr-clean.json", { keep: "nope" });
  assert.equal(notAList.ok, false);
  assert.ok(notAList.message.startsWith("/g/gdr-clean.json:"), notAList.message);
  assert.ok(notAList.message.endsWith('"keep" must be a list of strings'), notAList.message);
  const badMember = parseConfig("/g/gdr-clean.json", { keep: ["ok", 3] });
  assert.equal(badMember.ok, false);
  assert.ok(badMember.message.endsWith('"keep" must be a list of strings'), badMember.message);
});

test("config.schema.citeStyle: one of auto, word, tag; the message names citeStyle", () => {
  const bad = parseConfig("/g/gdr-clean.json", { citeStyle: "bold" });
  assert.equal(bad.ok, false);
  assert.ok(bad.message.includes("citeStyle"), bad.message);
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { citeStyle: "tag" }), {
    ok: true,
    keep: [],
    citeStyle: "tag",
    noRefs: null,
  });
});

test("config.schema.noRefs: a boolean; absent is null; a wrong type is an error naming the file (amendment 44)", () => {
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { noRefs: true }), { ok: true, keep: [], citeStyle: null, noRefs: true });
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { noRefs: false }), { ok: true, keep: [], citeStyle: null, noRefs: false });
  assert.deepEqual(parseConfig("/g/gdr-clean.json", {}), { ok: true, keep: [], citeStyle: null, noRefs: null });
  const bad = parseConfig("/g/gdr-clean.json", { noRefs: "yes" });
  assert.equal(bad.ok, false);
  assert.ok(bad.message.startsWith("/g/gdr-clean.json:"), bad.message);
  assert.ok(bad.message.endsWith('"noRefs" must be a boolean'), bad.message);
});
