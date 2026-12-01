// Properties over every fixture: idempotence, and the output carries no raw marker.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDocument } from "../src/clean.mjs";
import { normalizeEol, nonCitationTransform } from "../src/text.mjs";
import { tokenize } from "../src/pair.mjs";
import { FIXTURES, rawDoc } from "./fixtures.mjs";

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

// P1 (plan two-exports): the token stream is invariant under the non-citation transform.
test("properties.tokens-invariant: the token stream survives the non-citation transform", () => {
  const corpus = [
    rawDoc("# **Title**\n\nA\\-B claim\\. It costs $5.99.\n\n\n\nSecond.\n"),
    rawDoc("# **Title**\n\nLine  \nnext\n", { eol: "\r\n", refs: ["One", "Two"] }),
    "# **Head**\n\n| a | b |\n| - | :-- |\n| x\\|y | $5.99 |\n\n- one\n+ two\n* three\n\na `b c` d\n",
    rawDoc("# **Title**\n\nfee $300–\\$**450** x and $0$ end\n"),
  ];
  for (const raw of corpus) {
    const t = normalizeEol(raw);
    const a = tokenize(t);
    const b = tokenize(nonCitationTransform(t));
    assert.deepEqual(
      a.tokens.map((x) => `${x.type}:${x.text}`),
      b.tokens.map((x) => `${x.type}:${x.text}`),
      raw,
    );
  }
});
