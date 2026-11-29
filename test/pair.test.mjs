// The pair (content export + doc export): token streams, the alignment oracle, the insertion.
// Synthetic fixtures only (spec §Two exports, plan two-exports).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize } from "../src/pair.mjs";

const seq = (t) => t.tokens.map((x) => `${x.type}:${x.text}`);

test("pair.tokenize.math: a $…$ span is one token; a display span may hold lines", () => {
  const src = "the rate is $x = y$ here.\n";
  const t = tokenize(src);
  assert.deepEqual(seq(t), ["run:the", "run:rate", "run:is", "math:$x = y$", "run:here."]);
  const m = t.tokens[3];
  assert.equal(m.display, false);
  assert.equal(m.line, 1);
  assert.equal(m.start, 12);
  assert.equal(m.end, 19);
  assert.deepEqual(m.offs, [12, 13, 14, 15, 16, 17, 18]);
  assert.equal(src.slice(m.start, m.end), m.text);

  const dsrc = "a $$\nE = m c^2\n$$ b\n";
  const d = tokenize(dsrc);
  assert.deepEqual(d.tokens.map((x) => x.type), ["run", "math", "run"]);
  const dm = d.tokens[1];
  assert.equal(dm.display, true);
  assert.equal(dm.text, "$$\nE = m c^2\n$$");
  assert.equal(dm.line, 1);
  assert.equal(dsrc.slice(dm.start, dm.end), dm.text);
  assert.equal(dm.offs.length, dm.text.length);
});

test("pair.tokenize.math: a $ before a digit is a run, not a math open; an unclosed $ is a run", () => {
  const t = tokenize("costs $5.99 or \\$5 each. price $ only.\n");
  assert.deepEqual(seq(t), [
    "run:costs",
    "run:$5.99",
    "run:or",
    "run:$5",
    "run:each.",
    "run:price",
    "run:$",
    "run:only.",
  ]);
});

test("pair.tokenize.tokens: image refs, runs, ** and backticks, cite groups, table rules, lines", () => {
  const src = [
    "See ![][image7] for it.",
    "models12. **bold**12 and `a b` here.",
    "\\[cite: 5, 11\\] at the end",
    "",
    "| a | b |",
    "| - | :-- |",
    "last $x$ one.",
  ].join("\n");
  const t = tokenize(src);
  assert.deepEqual(seq(t), [
    "run:See",
    "image:![][image7]",
    "run:for",
    "run:it.",
    "run:models12.",
    "run:bold12",
    "run:and",
    "run:a",
    "run:b",
    "run:here.",
    "cite:[cite: 5, 11]",
    "run:at",
    "run:the",
    "run:end",
    "run:|",
    "run:a",
    "run:|",
    "run:b",
    "run:|",
    "rule:| - | :-- |",
    "run:last",
    "math:$x$",
    "run:one.",
  ]);
  assert.equal(t.tokens[1].n, 7);
  assert.equal(t.tokens[1].line, 1);
  const cite = t.tokens[10];
  assert.deepEqual(cite.ids, [5, 11]);
  assert.equal(cite.line, 3);
  const rule = t.tokens[19];
  assert.equal(rule.line, 6);
  assert.equal(src.slice(rule.start, rule.end), rule.text);
  assert.equal(t.tokens[22].line, 7);
  for (const tok of t.tokens) {
    assert.equal(tok.offs.length, tok.text.length);
    assert.ok(tok.end >= tok.start, JSON.stringify(tok));
  }
});

test("pair.tokenize.list: a lone * - + is a list token; a marker glued to text is not (amendment 15)", () => {
  const src = "* item one\n- item two\n+ item three\n| - | - |\n**bold**12 and *a b* end.\n";
  const t = tokenize(src);
  assert.deepEqual(seq(t), [
    "list:*",
    "run:item",
    "run:one",
    "list:-",
    "run:item",
    "run:two",
    "list:+",
    "run:item",
    "run:three",
    "rule:| - | - |",
    "run:bold12",
    "run:and",
    "run:a",
    "run:b",
    "run:end.",
  ]);
  assert.equal(t.tokens[0].start, 0);
  assert.equal(t.tokens[0].end, 1);
  assert.equal(t.tokens[0].offs[0], 0);
  assert.equal(t.tokens[9].line, 4);
  const bold = t.tokens[10];
  assert.equal(bold.start, src.indexOf("bold")); // after the ** (the first kept char)
  assert.equal(bold.end, src.indexOf("12") + 2);
  const b = t.tokens[13]; // the * of *a b* is dropped, the span still ends past it
  assert.equal(b.start, src.indexOf("b*"));
  assert.equal(b.end, src.indexOf("b*") + 2);
  for (const tok of t.tokens) assert.equal(tok.offs.length, tok.text.length);
});
