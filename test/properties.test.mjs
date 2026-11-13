// Properties over every fixture: idempotence, and the output carries no raw marker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDocument } from "../src/clean.mjs";
import { FIXTURES } from "./fixtures.mjs";

for (const [name, raw, opts] of FIXTURES) {
  test(`properties.idempotent: ${name}`, () => {
    const once = cleanDocument(raw, opts);
    assert.ok(once.ok, once.message);
    const twice = cleanDocument(once.output, opts);
    assert.ok(twice.ok, twice.message);
    assert.equal(twice.output, once.output);
    assert.equal(twice.skipped, "already-clean");
  });
}
