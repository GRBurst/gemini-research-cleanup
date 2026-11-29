// The pair (content export + doc export): token streams, the alignment oracle, the insertion.
// Synthetic fixtures only (spec §Two exports, plan two-exports).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize, align } from "../src/pair.mjs";

const seq = (t) => t.tokens.map((x) => `${x.type}:${x.text}`);

// align over tokenized texts; the doc side is the first argument (plan two-exports).
const alignT = (doc, content) => align(tokenize(doc).tokens, tokenize(content).tokens);

const SITES = (a) => a.sites.map((s) => [s.n, s.stemLen, s.contentIndex, s.docLine, s.docToken]);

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

test("pair.align.matches: equal runs advance (an escaped \\$8\\.00 is the content's $8.00 token-wise)", () => {
  const a = alignT("The surcharge is \\$8\\.00 now.\n", "The surcharge is $8.00 now.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.sites, []);
  assert.deepEqual(a.formulas, []);
  assert.deepEqual(a.artifacts, []);
});

test("pair.align.matches: a content token plus a trailing run of 1-4 digits is a site", () => {
  const doc = "one two stays3. surcharge119. cost1234. latency)4\n";
  const a = alignT(doc, "one two stays. surcharge. cost. latency)\n");
  assert.equal(a.ok, true);
  assert.deepEqual(SITES(a), [
    ["3", 5, 2, 1, "stays3."],
    ["119", 9, 3, 1, "surcharge119."],
    ["1234", 4, 4, 1, "cost1234."],
    ["4", 8, 5, 1, "latency)4"],
  ]);
  assert.equal(a.sites[0].docStart, doc.indexOf("stays3."));
  assert.equal(a.sites[3].docStart, doc.indexOf("latency)4"));
});

test("pair.align.matches: a pure digit run after a math pair is a formula site (amendment 16)", () => {
  const a = alignT("the rate ![][image1]28 is set.\n", "the rate $x = y$ is set.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.formulas, [{ n: 1, docLine: 1 }]);
  assert.deepEqual(a.sites.map((s) => [s.n, s.stemLen, s.contentIndex, s.docToken]), [["28", 7, 2, "28"]]);

  // (math, math) with a display span: the site lands at the span's end
  const b = alignT("$$E = m c^2$$5\n", "$$\nE = m c^2\n$$\n");
  assert.equal(b.ok, true);
  assert.deepEqual(b.formulas, []);
  assert.deepEqual(b.sites.map((s) => [s.n, s.stemLen, s.contentIndex]), [["5", 15, 0]]);

  // a 5+ digit run after a math pair is no site: it falls into the ordinary run comparison
  const c = alignT("x ![][image1]56789 y\n", "x $y$ z\n");
  assert.equal(c.ok, false);
  assert.equal(c.code, "alignment");
  assert.equal(c.reason, "different token");
});

test("pair.align.matches: a list marker matches any list marker and is reported (amendment 15)", () => {
  const a = alignT("* item\n+ item2\n", "- item\n- item\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.artifacts, [
    { kind: "list-marker", line: 1, text: "*" },
    { kind: "list-marker", line: 2, text: "+" },
  ]);
  assert.deepEqual(a.sites.map((s) => [s.n, s.docLine]), [["2", 2]]);
});

test("pair.align.matches: a doc token merging content tokens is a span (amendment 15)", () => {
  const a = alignT("a(bcdef)g2.\n", "a (bc def) g.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.artifacts, [{ kind: "span", line: 1, text: "a(bcdef)g2." }]);
  assert.deepEqual(SITES(a), [["2", 1, 3, 1, "a(bcdef)g2."]]);

  // without the citation run the span matches but records no site
  const b = alignT("a(bcdef)g.\n", "a (bc def) g.\n");
  assert.equal(b.ok, true);
  assert.deepEqual(b.artifacts, [{ kind: "span", line: 1, text: "a(bcdef)g." }]);
  assert.deepEqual(b.sites, []);
});

test("pair.align.matches: image to math and math to math advance; rule to rule; doc lines are kept", () => {
  const a = alignT("![][image1] after\n", "$x = y$ after\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.formulas, [{ n: 1, docLine: 1 }]);
  assert.deepEqual(a.sites, []);

  const b = alignT("$$E = m c^2$$\n| - | - |\n", "$$\nE = m c^2\n$$\n| - | - |\n");
  assert.equal(b.ok, true);
  assert.deepEqual(b.sites, []);
  assert.deepEqual(b.artifacts, []);

  const c = alignT("alpha\nbeta2 gamma\n", "alpha\nbeta gamma\n");
  assert.equal(c.ok, true);
  assert.deepEqual(c.sites.map((s) => [s.n, s.docLine, s.docStart]), [["2", 2, 6]]);
});

test("pair.align.groups: a [cite: a, b] the content holds is converted in place", () => {
  const a = alignT("Fact [cite: 1, 3] more.\n", "Fact [cite: 1, 3] more.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.groups, [{ ids: [1, 3], group: "[cite: 1, 3]", contentIndex: 1, docLine: 1, docStart: 5 }]);
  assert.deepEqual(a.inserts, []);
});

test("pair.align.groups: a group the content lacks is inserted after the preceding token", () => {
  const a = alignT("Fact [cite: 1, 3] more.\n", "Fact more.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.groups, []);
  assert.deepEqual(a.inserts.map((x) => [x.ids, x.afterIndex, x.stemLen, x.docToken]), [[[1, 3], 0, undefined, "[cite: 1, 3]"]]);
});

test("pair.align.groups: a group absorbing the content's trailing punctuation (compared against doc[i+2])", () => {
  const a = alignT("Fact [cite: 1, 3].\n", "Fact.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.inserts.map((x) => [x.ids, x.afterIndex, x.stemLen]), [[[1, 3], 0, 4]]);
});

test("pair.align.groups: a group at the end of the doc body inserts after the last content token", () => {
  const a = alignT("Fact [cite: 1, 3]\n", "Fact\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.inserts.map((x) => [x.ids, x.afterIndex]), [[[1, 3], 0]]);
});

test("pair.align.groups: align records the group regardless of the reference count (the in-range guard is the caller's)", () => {
  const a = alignT("Fact [cite: 1, 999] more.\n", "Fact [cite: 1, 999] more.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.groups.map((g) => g.ids), [[1, 999]]);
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
