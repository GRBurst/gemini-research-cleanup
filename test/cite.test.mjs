import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDocument } from "../src/clean.mjs";
import { rawDoc, cleanRefs } from "./fixtures.mjs";

const titles = (n) => Array.from({ length: n }, (_, i) => `Ref${i + 1}`);

/** Clean `text` as a body with `n` references; returns the body part of the output. */
function cited(text, { n = 20, ...opts } = {}) {
  const r = cleanDocument(rawDoc(text, { refs: titles(n) }), opts);
  assert.ok(r.ok, r.message);
  const refs = cleanRefs(titles(n));
  assert.ok(r.output.endsWith(`\n${refs}`), r.output);
  return r.output.slice(0, r.output.length - refs.length - 1);
}

test("cite.word: digits glued to a letter, ), % are footnotes before punctuation, space, | or EOL", () => {
  assert.equal(cited("models3. cost12, latency)4 up 90%7 end\n"), "models[^3]. cost[^12], latency)[^4] up 90%[^7] end\n");
  assert.equal(cited("| a | text5 | b |\nlast line9\n"), "| a | text[^5] | b |\nlast line[^9]\n");
  assert.equal(cited("so it is7; or8: or9! or even10? yes\n"), "so it is[^7]; or[^8]: or[^9]! or even[^10]? yes\n");
});

test("cite.range: only 1 <= n <= references; leading zeros and long numbers stay", () => {
  assert.equal(cited("a21 b20 c0 d01 e2026 f123.\n", { n: 20 }), "a21 b[^20] c0 d01 e2026 f123.\n");
});

test("cite.word: digits inside a name or decimal are not glued citations", () => {
  const keep = "Qwen3.8 is NL2Repo with 4o and v2.5x\n";
  assert.equal(cited(keep, { keep: ["Qwen3"] }), keep);
});

test("cite.bold: a closing ** followed by digits is a footnote", () => {
  assert.equal(cited("this is **bold**12 text and **more**3.\n"), "this is **bold**[^12] text and **more**[^3].\n");
});

test("cite.protected: URLs, inline code and code fences are never touched", () => {
  const keep = "see https://example.invalid/page5 and `code5` here\n\n```\nlet x5 = 3\n```\n";
  assert.equal(cited(keep), keep);
  assert.equal(cited("link (https://example.invalid/a)4 ok\n"), "link (https://example.invalid/a)[^4] ok\n");
});

test("cite.cite-tag: [cite: a, b] becomes [^a][^b] in every style, escaped or not", () => {
  assert.equal(cited("claim [cite: 5, 11].\n"), "claim[^5][^11].\n");
  assert.equal(cited("claim \\[cite: 5, 11\\].\n"), "claim[^5][^11].\n");
  assert.equal(cited("line one  \n\\[cite: 2\\].  \nnext\n"), "line one  \n[^2].  \nnext\n");
  assert.equal(cited("claim [cite: 5, 11].\n", { citeStyle: "tag" }), "claim[^5][^11].\n");
});

test("cite.cite-tag: an id past the references stays as text", () => {
  assert.equal(cited("claim [cite: 5, 99].\n", { n: 20 }), "claim [cite: 5, 99].\n");
});
