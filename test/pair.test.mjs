// The pair (content export + doc export): token streams, the alignment oracle, the insertion.
// Synthetic fixtures only (spec §Two exports, plan two-exports).
import { test } from "node:test";
import assert from "node:assert/strict";
import { tokenize, align, buildPairBody, undoPair, finalizePair, PAIR_OPEN, PAIR_CLOSE } from "../src/pair.mjs";
import { cleanPair, cleanDocument } from "../src/clean.mjs";
import { escapeDollars } from "../src/text.mjs";
import { rawPair, rawDoc, cleanRefs, scratch, write, read, existsSync, join } from "./fixtures.mjs";
import { mkdirSync } from "node:fs";

const seq = (t) => t.tokens.map((x) => `${x.type}:${x.text}`);

// align over tokenized texts; the doc side is the first argument (plan two-exports).
const alignT = (doc, content) => align(tokenize(doc).tokens, tokenize(content).tokens, doc);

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

test("pair.tokenize.math: a $ before a / is currency (per-MTok rates), not a math open (amendment 20)", () => {
  const t = tokenize("| Base Input ($/MTok) | 5m Write | $$x$$ |\n");
  assert.deepEqual(seq(t), [
    "run:|",
    "run:Base",
    "run:Input",
    "run:($/MTok)",
    "run:|",
    "run:5m",
    "run:Write",
    "run:|",
    "math:$$x$$",
    "run:|",
  ]);
  const e = tokenize("| Base Input (\\$/MTok) | 5m Write | $$x$$ |\n"); // the doc escapes it: same stream (P1)
  assert.deepEqual(seq(e), seq(t));
});

test("pair.tokenize.code: a $ inside a backtick span is code, never a math delimiter (amendment 47)", () => {
  const t = tokenize("concatenated shell commands (`$CMD $ARGS` or `sh -c`) bypass filters\n");
  assert.deepEqual(seq(t), [
    "run:concatenated",
    "run:shell",
    "run:commands",
    "run:($CMD",
    "run:$ARGS",
    "run:or",
    "run:sh",
    "run:-c)",
    "run:bypass",
    "run:filters",
  ]);
  // the doc export escapes its backticks and its dollars: the same stream (P1)
  const e = tokenize("concatenated shell commands (\\`\\$CMD \\$ARGS\\` or \\`sh \\-c\\`) bypass filters\n");
  assert.deepEqual(seq(e), seq(t));
  // outside a span a $ still opens math; a span may hold a whole formula as code
  assert.deepEqual(seq(tokenize("rate $x$ and `$y$`")), ["run:rate", "math:$x$", "run:and", "run:$y$"]);
});

test("pair.tokenize.math: a $ before a digit opens math only when closed and whitespace-free ($0$; not currency pairs) (amendment 21)", () => {
  const a = tokenize("(or $0$ when 0 output tokens are billed)");
  assert.deepEqual(seq(a), ["run:(or", "math:$0$", "run:when", "run:0", "run:output", "run:tokens", "run:are", "run:billed)"]);
  const b = tokenize("between $5 and $10 total");
  assert.deepEqual(seq(b), ["run:between", "run:$5", "run:and", "run:$10", "run:total"]);
  const c = tokenize("cost $4 and $W$ each");
  assert.deepEqual(seq(c), ["run:cost", "run:$4", "run:and", "math:$W$", "run:each"]);
});

test("pair.escape-dollars: currency is escaped, but a one-token numeric math span's opener is not (amendment 23)", () => {
  assert.equal(escapeDollars("costs $5.99."), "costs \\$5.99.");
  assert.equal(escapeDollars("(or $0$ when 0 output)"), "(or $0$ when 0 output)");
  assert.equal(escapeDollars("between $5 and $6 total"), "between \\$5 and \\$6 total");
});

test("pair.escape-dollars: a numeric span ending in a dash or closing with an escaped $ is currency, not math (amendment 43)", () => {
  const shapes = [
    ["fee $300–\\$**450** x", "fee \\$300–\\$**450** x"], // the mixed-escape line (the real bug)
    ["price $300–$**450** x", "price \\$300–\\$**450** x"], // the fully unescaped range
    ["range $300–$450 total", "range \\$300–\\$450 total"], // a plain en-dash range
    ["range $10-$20 and $30$ math", "range \\$10-\\$20 and $30$ math"], // a hyphen range; the math stays
    ["from $5 to $10 each", "from \\$5 to \\$10 each"],
    ["cost $0$ when 0 output", "cost $0$ when 0 output"], // single-digit math (the lookbehind's edge)
    ["rate $1{,}300$ flat", "rate $1{,}300$ flat"], // comma math
    ["\\$8.00 each", "\\$8.00 each"], // already escaped
  ];
  for (const [input, expected] of shapes) {
    assert.equal(escapeDollars(input), expected, input);
    assert.equal(escapeDollars(escapeDollars(input)), expected, `idempotent (P2): ${input}`);
  }
});

test("pair.tokenize: a digit-open span ending in a dash or closing with an escaped $ is a run (amendment 43)", () => {
  assert.deepEqual(seq(tokenize("fee $300–\\$**450** x")), ["run:fee", "run:$300–$450", "run:x"]);
  assert.deepEqual(seq(tokenize("price $300–$**450** x")), ["run:price", "run:$300–$450", "run:x"]);
  assert.deepEqual(seq(tokenize("range $10-$20 and $30$ math")), [
    "run:range", "run:$10-$20", "run:and", "math:$30$", "run:math",
  ]);
  assert.deepEqual(seq(tokenize("cost $0$ when 0 output")), ["run:cost", "math:$0$", "run:when", "run:0", "run:output"]);
  assert.deepEqual(seq(tokenize("rate $1{,}300$ flat")), ["run:rate", "math:$1{,}300$", "run:flat"]);
});

test("pair.align.matches: a doc-escaped currency range advances against the content's mixed-escape range (amendment 43)", () => {
  const a = alignT("fee \\$300–\\$**450** x\n", "fee $300–\\$**450** x\n");
  assert.equal(a.ok, true, a.reason);
  assert.deepEqual(a.sites, []);
  assert.deepEqual(a.formulas, []);
  assert.deepEqual(a.artifacts, []);
});

test("pair.clean.range: a pair with a currency range cleans to the escaped range (amendment 43)", () => {
  const p = rawPair({
    content: "# T\n\nthe fee is $300–$**450** (two to three hours) total.\n",
    doc: "# **T**\n\nthe fee is $300–\\$**450** (two to three hours) total.\n",
    refs: ["Alpha"],
  });
  const r = cleanPair(p.doc, p.content);
  assert.ok(r.ok, r.message);
  assert.equal(r.output, "# T\n\nthe fee is \\$300–\\$**450** (two to three hours) total.\n\n## Works cited\n\n[^1]: Alpha, <https://e1.invalid/p>\n");
  assert.equal(r.report.noRefs, false);
  assert.ok(r.report.prose.ok);
});

test("pair.align.matches: a doc run with stray escaped backslashes (the docx's double escape, \\\\.) matches the content's \\.(amendment 32)", () => {
  const BS = "\\";
  const a = alignT("a " + BS + BS + "." + BS + BS + "." + BS + BS + ".|new: b", "a ...|new: b");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => x.kind), ["escape"]);
});

test("pair.align.matches: a numbered list item the docx renumbered (doc > 3. vs content 1.) is reported and skipped (amendment 34)", () => {
  const a = alignT("> 3. Minimum sample", "1. Minimum sample");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => x.kind), ["blockquote", "list-marker"]);
});

test("pair.align.refusals: a numbered run mid-line is not a list marker and still refuses (amendment 34)", () => {
  const a = alignT("step 3. goes here", "step 1. goes here");
  assert.equal(a.ok, false);
});

test("pair.align.matches: a content list marker the doc escaped (a code operator, no doc token) is reported and skipped (amendment 33)", () => {
  const BS = "\\";
  const A = "*";
  const a = alignT(`a (sigma ${BS}${A} Math.SQRT2);`, `a (sigma ${A} Math.SQRT2);`);
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => x.kind), ["list-marker"]);
});

test("pair.align.matches: a line-continuation backslash (raw in the content, escaped in the doc) tokenizes alike (amendment 31)", () => {
  const BS = "\\";
  const a = alignT("x " + BS + BS + "\n" + "y", "x " + BS + "\n" + "y");
  assert.ok(a.ok, a.reason);
});

test("pair.tokenize.tokens: a backslash before a newline is a lone backslash character (amendment 31)", () => {
  const t = tokenize("x \\\ny");
  assert.deepEqual(seq(t), ["run:x", "run:\\", "run:y"]);
});

test("pair.align.matches: a span citation glued before the sentence dot (amendment 30)", () => {
  const a = alignT("abcde2. x", "abc de. x");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => x.kind), ["span"]);
  assert.deepEqual(a.sites.map((s) => s.n), ["2"]);
});

test("pair.align.refusals: a citation on a digit-bearing stem (a commit hash) refuses; the override is the escape hatch (amendment 30)", () => {
  const a = alignT("a (commit 4be4cb4)9. b", "a (commit " + "`4be4cb4`" + "). b");
  assert.ok(!a.ok);
  // the override's already-cited form aligns
  const b = alignT("a (commit 4be4cb4)9. b", "a (commit " + "`4be4cb4`" + ")[^9]. b");
  assert.ok(b.ok, b.reason);
});

test("pair.align.refusals: a span token with two candidate digit runs and no match refuses (amendment 30)", () => {
  const a = alignT("a1b2c x", "a b c x");
  assert.ok(!a.ok);
});

test("pair.align.matches: a doc blockquote marker (numbered list as '> 1.') is reported and skipped (amendment 29)", () => {
  const a = alignT("> 1. First thing.\n> 2. Second thing.\n", "1. First thing.\n2. Second thing.\n");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => x.kind), ["blockquote", "blockquote"]);
});

test("pair.tokenize.math: a $ before ( opens math when the span closes ($(t_k + 0.5, t_k + 5.0]$, amendment 28)", () => {
  const t = tokenize("into the window $(t_k + 0.5, t_k + 5.0]$ now");
  assert.deepEqual(seq(t), ["run:into", "run:the", "run:window", "math:$(t_k + 0.5, t_k + 5.0]$", "run:now"]);
});

test("pair.tokenize.math: a $ before ( without a close is a run (amendment 28)", () => {
  const t = tokenize("at $(4.5 min) here");
  assert.deepEqual(seq(t), ["run:at", "run:$(4.5", "run:min)", "run:here"]);
});

test("pair.align.matches: a citation glued to a formula with a punctuation suffix (amendment 27)", () => {
  const a = alignT("a (![][image1]1) b", "a ($x$) b");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.sites.map((s) => `${s.n}/${s.stemLen}`), ["1/3"]); // stem is the whole math token
  assert.deepEqual(a.formulas.map((f) => f.n), [1]);
});

test("pair.align.refusals: a formula citation whose suffix does not match refuses (amendment 27)", () => {
  const a = alignT("a (![][image1]1) b", "a ($x$) c");
  assert.ok(!a.ok);
});

test("pair.align.matches: a doc image without a content formula counterpart is reported and skipped (amendment 26)", () => {
  const a = alignT("a\n![][image3]  \nTwo more.", "a\nTwo more.");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => `${x.kind}:${x.text}`), ["doc-only-image:![][image3]"]);
});

test("pair.align.refusals: a doc-only image with a glued citation run refuses (amendment 26)", () => {
  const a = alignT("a ![][image3]5 Two", "a Two");
  assert.ok(!a.ok);
  assert.match(a.reason, /image3/);
});

test("pair.align.matches: an escaped marker (doc \\+) matches the content's bare list token (amendment 25)", () => {
  const a = alignT("a **Parent \\+ 1 active child** b", "a **Parent + 1 active child** b");
  assert.ok(a.ok, a.reason);
  assert.deepEqual(a.artifacts.map((x) => `${x.kind}:${x.text}`), ["list-marker:+"]);
});

test("pair.tokenize.math: a corrupted doc span ($ before {) opens math; an escaped lone * contributes no token (amendment 24)", () => {
  const t = tokenize("then a ${K}^{=}0$\\*: the rest");
  assert.deepEqual(seq(t), ["run:then", "run:a", "math:${K}^{=}0$", "run::", "run:the", "run:rest"]);
});

test("pair.align.matches: a corrupted doc span pairs with the content's clean span (math, math) (amendment 24)", () => {
  const a = alignT("then ${K}^{=}0$\\*: the rest", "then $K^* = 0$: the rest");
  assert.ok(a.ok, a.reason);
});

test("pair.cleanPair: a doc formula image against the content's numeric math span ($0$) (amendment 23)", () => {
  const doc = "# **T**\n\nCost (or ![][image1] when 0 output) is low.\n\n[image1]: <data:image/png;base64,AAA=>\n\n#### **Works cited**\n\n> 1. A ref, [http://e1.invalid](http://e1.invalid)\n";
  const content = "# T\n\nCost (or $0$ when 0 output) is low.\n";
  const r = cleanPair(doc, content);
  assert.ok(r.ok, r.message);
  assert.ok(r.output.includes("(or $0$ when 0 output)"), r.output);
});

test("pair.tokenize.math: a lone unit $ and an escaped $ never open a span (Miss ($) and (\\$)) (amendment 22)", () => {
  const a = tokenize("Miss ($) see $x$ warm");
  assert.deepEqual(seq(a), ["run:Miss", "run:($)", "run:see", "math:$x$", "run:warm"]);
  const b = tokenize("Miss (\\$) see $x$ warm");
  assert.deepEqual(seq(b), seq(a));
});

test("pair.tokenize.tokens: a span glued to punctuation splits the run (a parenthesized image and a parenthesized math span)", () => {
  const a = tokenize("x (![][image2]) y\n").tokens;
  assert.deepEqual(a.map((t) => [t.type, t.text]), [
    ["run", "x"],
    ["run", "("],
    ["image", "![][image2]"],
    ["run", ")"],
    ["run", "y"],
  ]);
  // the token stream drops escapes (P1): the backslash of \\text is gone from the token text;
  // the output is built from the transform (which keeps it), not from the tokens
  const b = tokenize("x ($W_{\\text{m}}$) y\n").tokens;
  assert.deepEqual(b.map((t) => [t.type, t.text]), [
    ["run", "x"],
    ["run", "("],
    ["math", "$W_{text{m}}$"],
    ["run", ")"],
    ["run", "y"],
  ]);
});

test("pair.align.matches: a parenthesized image against a parenthesized math span (the docx formula in parentheses)", () => {
  const a = alignT("weights (![][image2]) were 1.0\n", "weights ($W_{\\text{model}}$) were 1.0\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.formulas, [{ n: 2, docLine: 1 }]);
  assert.deepEqual(a.sites, []);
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

test("pair.align.matches: a span with digits in its tail but no citation (the trailing-run scan must not steal them)", () => {
  // the tail's "200" is part of the text ($200/mo), not a citation run
  const a = alignT(
    "Max ($100/mo,5×Pro),orUltra/legacyMax20x($200/mo) subscriptions33.\n",
    "Max ($100/mo, 5× Pro), or Ultra / legacy Max 20x ($200/mo) subscriptions.\n",
  );
  assert.equal(a.ok, true);
  assert.deepEqual(a.artifacts, [{ kind: "span", line: 1, text: "($100/mo,5×Pro),orUltra/legacyMax20x($200/mo)" }]);
  assert.deepEqual(a.sites.map((s) => [s.n, s.stemLen, s.contentIndex]), [["33", 13, 11]]);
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

test("pair.align.refusals: a different token refuses at the first difference, named in both streams", () => {
  const a = alignT("alpha beta\n", "beta gamma\n");
  assert.equal(a.ok, false);
  assert.equal(a.code, "alignment");
  assert.equal(a.reason, "different token");
  assert.equal(a.docIndex, 0); // the first difference, not the last
  assert.equal(a.contentIndex, 0);
  assert.equal(a.docLine, 1);
  assert.equal(a.contentLine, 1);
});

test("pair.align.refusals: a trailing run of 5+ digits refuses, named", () => {
  const a = alignT("word56789.\n", "word.\n");
  assert.equal(a.ok, false);
  assert.equal(a.code, "alignment");
  assert.equal(a.reason, "trailing run of 5+ digits");
  assert.equal(a.docIndex, 0);
  assert.equal(a.contentIndex, 0);
});

test("pair.align.refusals: an extra doc or content token (a section present in one export only)", () => {
  const a = alignT("a\nnote\n", "a\n");
  assert.equal(a.ok, false);
  assert.equal(a.reason, "extra doc token");
  assert.equal(a.docIndex, 1);
  const b = alignT("a\n", "a\nnote\n");
  assert.equal(b.ok, false);
  assert.equal(b.reason, "extra content token");
  assert.equal(b.contentIndex, 1);
});

test("pair.align.refusals: type mismatches refuse (run vs math, an image skip that does not re-align, run vs a content cite, list vs run)", () => {
  assert.equal(alignT("x $y$ z\n", "x w z\n").reason, "different token");
  // a doc-only image is skipped (amendment 26); it refuses when the skip does not re-align the walk
  assert.equal(alignT("![][image1] x\n", "y x\n").reason, "different token");
  assert.equal(alignT("x y\n", "x [cite: 1]\n").reason, "different token");
  assert.equal(alignT("*\n", "first\n").reason, "different token");
});

test("pair.align.refusals: a doc cite group with no preceding token", () => {
  const a = alignT("[cite: 1] x\n", "x\n");
  assert.equal(a.ok, false);
  assert.equal(a.reason, "a cite group with no preceding token");
  assert.equal(a.docIndex, 0);
});

test("pair.align.refusals: the no-digit guard on the content (Qwen3 vs Qwen is a site only when the content is Qwen)", () => {
  assert.equal(alignT("v1x2\n", "v1x\n").reason, "different token");
  const a = alignT("Qwen3\n", "Qwen\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.sites.map((s) => s.n), ["3"]);
});

test("pair.align.matches: an owner-asserted [^n] absorbs the doc's digits on a digit-bearing stem (the override escape hatch)", () => {
  // the site form keeps its no-digit guard on the content (never guess), but the already-cited form is the
  // spec's named fix ("the fix is an override in the content text") and must work for version-like names
  assert.equal(alignT("5.x2.\n", "5.x.\n").reason, "different token"); // no override: still refused
  const a = alignT("5.x2.\n", "5.x[^2].\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.sites, []);
  assert.equal(alignT("5.x3.\n", "5.x[^2].\n").reason, "different token"); // the digits must match the assertion
});

test("pair.align.matches: table rules match across the exports' padding when the cell count is equal", () => {
  // the two exports draw the same table's rule line with different padding and alignment colons
  assert.equal(alignT("| :---- | :---- |\n", "| ----- | ----- |\n").ok, true);
  assert.equal(alignT("| :---- | :---- | :---- |\n", "| ----- | ----- |\n").reason, "different token"); // different table
});

test("pair.align.refusals: a leading digit run is a difference, not a site; a zero-padded run is not a digit run", () => {
  // doc-only never glues a citation at the start of a token (GLUED_AFTER requires a preceding character),
  // and a digit run starting with 0 is not a reference number (inRange rejects it)
  assert.equal(alignT("12a\n", "a\n").reason, "different token");
  assert.equal(alignT("word012.\n", "word.\n").reason, "different token");
});

test("pair.align.refusals: the artifact shapes match (span with and without the site, list marker)", () => {
  const a = alignT("a(bcdef)g2.\n", "a (bc def) g.\n");
  assert.equal(a.ok, true);
  assert.deepEqual(a.artifacts, [{ kind: "span", line: 1, text: "a(bcdef)g2." }]);
  assert.deepEqual(a.sites.map((s) => [s.n, s.stemLen]), [["2", 1]]);
  const b = alignT("a(bcdef)g.\n", "a (bc def) g.\n");
  assert.equal(b.ok, true);
  assert.deepEqual(b.sites, []);
  const c = alignT("* item\n", "- item\n");
  assert.equal(c.ok, true);
  assert.deepEqual(c.artifacts, [{ kind: "list-marker", line: 1, text: "*" }]);
});

test("pair.align.refusals: what still refuses after amendment 15", () => {
  assert.equal(alignT("a(bcdef)h.\n", "a (bc def) g.\n").reason, "different token"); // no concatenation equals the doc token
  assert.equal(alignT("*\n", "first\n").reason, "different token"); // a lone marker against a non-list token
  assert.equal(alignT("cost.\n", "cost[^9].\n").reason, "different token"); // a content [^n] the doc does not glue
});

const G = (n) => `\uE002${n}\uE003`;
const T = (n) => `\uE004${n}\uE005`;

const EMPTY_AL = { sites: [], groups: [], inserts: [], formulas: [], artifacts: [] };

function body(contentT, al, { nrefs, docText = contentT } = {}) {
  return buildPairBody(contentT, tokenize(contentT).tokens, { ok: true, ...EMPTY_AL, ...al }, { nrefs, docText });
}

test("pair.insert.sites: markers land at the walk's source offsets, before the suffix, one citation per run", () => {
  const contentT = "word stays. one and a cost.\n";
  const r = body(contentT, {
    sites: [
      { n: "3", stemLen: 5, contentIndex: 1, docLine: 1, docStart: 5, docToken: "stays3." },
      { n: "2", stemLen: 3, contentIndex: 2, docLine: 1, docStart: 13, docToken: "one2" },
      { n: "119", stemLen: 4, contentIndex: 5, docLine: 1, docStart: 20, docToken: "cost119." },
    ],
  }, { nrefs: 200 });
  assert.equal(r.ok, true);
  assert.equal(r.marked, `word stays${G(3)}. one${G(2)} and a cost${G(119)}.\n`);
  assert.equal(undoPair(r.marked), contentT);
  assert.equal(finalizePair(r.marked), "word stays[^3]. one[^2] and a cost[^119].\n");
  assert.deepEqual(r.converted.map((c) => [c.n, c.kind, c.line, c.token]), [
    [3, "paired", 1, "stays3."],
    [2, "paired", 1, "one2"],
    [119, "paired", 1, "cost119."],
  ]);
  for (const c of r.converted) assert.ok(c.context.length > 0, JSON.stringify(c));
});

test("pair.insert.sites: an escaped char in the span keeps the marker off the backslash", () => {
  const contentT = "| a\\|b |\n";
  const r = body(contentT, { sites: [{ n: "5", stemLen: 3, contentIndex: 1, docLine: 1, docStart: 4, docToken: "a|b5" }] }, { nrefs: 10 });
  assert.equal(r.ok, true);
  // start + stemLen over the stripped text would land on the backslash (index 5); the walk's offset is 6
  assert.equal(r.marked, `| a\\|b${G(5)} |\n`);
  assert.equal(undoPair(r.marked), contentT);
});

test("pair.insert.groups: in place a PAIR marker; inserts T markers after the preceding token or the stem", () => {
  const contentT = "Fact [cite: 1, 3] more.\n";
  const r = body(contentT, { groups: [{ ids: [1, 3], group: "[cite: 1, 3]", contentIndex: 1, docLine: 1, docStart: 5 }] }, { nrefs: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.marked, `Fact ${PAIR_OPEN}[cite: 1, 3]${PAIR_CLOSE} more.\n`);
  assert.equal(undoPair(r.marked), contentT);
  assert.equal(finalizePair(r.marked), "Fact [^1][^3] more.\n");
  assert.deepEqual(r.converted.map((c) => [c.n, c.kind]), [[1, "group"], [3, "group"]]);

  const c2 = "Fact more.\n";
  const r2 = body(c2, { inserts: [{ ids: [1, 3], group: "[cite: 1, 3]", afterIndex: 0, docLine: 1, docStart: 5, docToken: "[cite: 1, 3]" }] }, { nrefs: 3, docText: "Fact [cite: 1, 3] more.\n" });
  assert.equal(r2.ok, true);
  assert.equal(r2.marked, `Fact${T(1)}${T(3)} more.\n`);
  assert.equal(undoPair(r2.marked), c2);
  assert.equal(finalizePair(r2.marked), "Fact[^1][^3] more.\n");

  // a group-form insert (with stemLen) lands after the stem, before the absorbed punctuation
  const c3 = "Claim.\n";
  const r3 = body(c3, { inserts: [{ ids: [1, 2], group: "[cite: 1, 2]", afterIndex: 0, stemLen: 5, docLine: 1, docStart: 6, docToken: "[cite: 1, 2]" }] }, { nrefs: 2, docText: "Claim [cite: 1, 2].\n" });
  assert.equal(r3.ok, true);
  assert.equal(r3.marked, `Claim${T(1)}${T(2)}.\n`);
});

test("pair.insert.groups: an in-place group out of range is left untouched (no marker, no converted entry)", () => {
  const contentT = "Fact [cite: 1, 99] more.\n";
  const r = body(contentT, { groups: [{ ids: [1, 99], group: "[cite: 1, 99]", contentIndex: 1, docLine: 1, docStart: 5 }] }, { nrefs: 3 });
  assert.equal(r.ok, true);
  assert.equal(r.marked, contentT);
  assert.deepEqual(r.converted, []);
});

test("pair.insert.prose-check: undoPair(marked) is the transformed content, markers and all (P3)", () => {
  const contentT = "word stays. one [cite: 2, 3] and a cost.\n";
  const r = body(contentT, {
    sites: [
      { n: "3", stemLen: 5, contentIndex: 1, docLine: 1, docStart: 5, docToken: "stays3." },
      { n: "119", stemLen: 4, contentIndex: 6, docLine: 1, docStart: 35, docToken: "cost119." },
    ],
    groups: [{ ids: [2, 3], group: "[cite: 2, 3]", contentIndex: 3, docLine: 1, docStart: 16 }],
    inserts: [{ ids: [1], group: "[cite: 1]", afterIndex: 5, docLine: 1, docStart: 33, docToken: "[cite: 1]" }],
  }, { nrefs: 200 });
  assert.equal(r.ok, true);
  assert.equal(undoPair(r.marked), contentT);
});

test("pair.insert.out-of-range: a site past the reference count refuses, named, with the fix", () => {
  const r = body("word cost.\n", { sites: [{ n: "120", stemLen: 4, contentIndex: 1, docLine: 2, docStart: 6, docToken: "cost120." }] }, { nrefs: 119, docText: "word cost120.\n" });
  assert.equal(r.ok, false);
  assert.equal(r.code, "out-of-range");
  for (const frag of ["120", "doc line 2", "119", "override", "source"]) assert.ok(r.message.includes(frag), r.message);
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

// ── cleanPair: the paired pipeline (T6) ──────────────────────────────────────────────
// The canonical synthetic pair (plan two-exports): content C, doc D, three references, two
// formula images with data-URI defs. The doc side carries the two docx artifact shapes (the
// merged `a(bcdef)g2.` token and the `*` list markers) and the glued citations `one2`, `stays3.`.

const C = [
  "# Title", "",
  "The surcharge is $8.00 and the rate is $x = y$ while the cap is $0.05.", "",
  "| a | b |",
  "| - | - |",
  "| one | two |", "",
  "See `a b` for the rest.", "",
  "a `(bc def)` g.", "",
  "- first item", "- second item", "",
  "$$", "E = m c^2", "$$", "",
  "A trailing note stays.",
].join("\n");

const D = [
  "# **Title**", "",
  "The surcharge is \\$8\\.00 and the rate is ![][image1] while the cap is \\$0.05.", "",
  "| a | b |",
  "| - | - |",
  "| one2 | two |", "",
  "See a b for the rest.", "",
  "a(bcdef)g2.", "",
  "* first item", "* second item", "",
  "![][image2]", "",
  "A trailing note stays3.",
].join("\n");

const PAIR = rawPair({ content: C, doc: D, refs: ["Alpha", "Beta", "Gamma"], images: 2 });

const EXPECTED = [
  "# Title", "",
  "The surcharge is \\$8.00 and the rate is $x = y$ while the cap is \\$0.05.", "",
  "| a | b |",
  "| - | - |",
  "| one[^2] | two |", "",
  "See `a b` for the rest.", "",
  "a `(bc def)` g[^2].", "",
  "- first item", "- second item", "",
  "$$", "E = m c^2", "$$", "",
  "A trailing note stays[^3].", "",
  "## Works cited", "",
  "[^1]: Alpha, <https://e1.invalid/p>",
  "[^2]: Beta, <https://e2.invalid/p>",
  "[^3]: Gamma, <https://e3.invalid/p>",
].join("\n") + "\n";

test("pair.clean.happy: the canonical pair cleans to the pinned output with the paired report", () => {
  const r = cleanPair(PAIR.doc, PAIR.content);
  assert.ok(r.ok, r.message);
  assert.equal(r.output, EXPECTED);
  assert.equal(r.report.noRefs, false);
  assert.equal(r.report.references, 3);
  assert.deepEqual(r.report.cited, [2, 3]);
  assert.deepEqual(r.report.uncited, [1]);
  assert.deepEqual(r.report.dangling, []);
  assert.deepEqual(r.report.cite, { requested: "paired", used: "paired" });
  assert.deepEqual(r.report.converted.map((c) => [c.n, c.kind, c.line, c.token]), [
    [2, "paired", 7, "one2"],
    [2, "paired", 11, "a(bcdef)g2."],
    [3, "paired", 18, "stays3."],
  ]);
  for (const c of r.report.converted) assert.ok(c.context.length > 0, JSON.stringify(c));
  assert.deepEqual(r.report.artifacts, [
    { kind: "span", line: 11, text: "a(bcdef)g2." },
    { kind: "list-marker", line: 13, text: "*" },
    { kind: "list-marker", line: 14, text: "*" },
  ]);
  assert.deepEqual(r.report.glued, []);
  assert.deepEqual(r.report.lint, []);
  assert.deepEqual(r.report.prose, { ok: true });
});

test("pair.clean.no-mathjson: the data-URI defs are stripped and validated, never decoded; no sidecars are read", () => {
  const d = scratch();
  const cPath = write(d, "C.md", PAIR.content);
  const dPath = write(d, "D.md", PAIR.doc);
  const r = cleanPair(read(dPath), read(cPath)); // imported directly: nothing in the scratch dir is read
  assert.ok(r.ok, r.message);
  assert.equal(r.output, EXPECTED);
  assert.ok(PAIR.doc.includes("data:image/png;base64,"));
  assert.equal(r.report.references, 3);
});

test("pair.clean.happy-group: a [cite: a, b] the content lacks becomes [^a][^b] after the stem", () => {
  const p = rawPair({ content: "# T\n\nClaim.\n", doc: "# **T**\n\nClaim [cite: 1, 2].\n", refs: ["Alpha", "Beta"] });
  const r = cleanPair(p.doc, p.content);
  assert.ok(r.ok, r.message);
  assert.equal(
    r.output,
    "# T\n\nClaim[^1][^2].\n\n## Works cited\n\n[^1]: Alpha, <https://e1.invalid/p>\n[^2]: Beta, <https://e2.invalid/p>\n",
  );
  assert.deepEqual(r.report.converted.map((c) => [c.n, c.kind]), [
    [1, "cite-group"],
    [2, "cite-group"],
  ]);
});

test("pair.clean.formula-site: a digit run glued to a formula image cites after the math span (amendment 16)", () => {
  const refs = Array.from({ length: 28 }, (_, i) => `Ref ${i + 1}`);
  const p = rawPair({ content: "the rate $x = y$ is set.\n", doc: "the rate ![][image1]28 is set.\n", refs, images: 1 });
  const r = cleanPair(p.doc, p.content);
  assert.ok(r.ok, r.message);
  assert.ok(r.output.includes("the rate $x = y$[^28] is set."), r.output);
  assert.equal(r.report.references, 28);
  assert.deepEqual(r.report.cited, [28]);
});

test("pair.clean.private-use: a pair input holding U+E009 refuses (the PAIR markers are the tool's)", () => {
  const p = rawPair({ content: "# T\n\nText\uE009 here.\n", doc: "# **T**\n\nText here.\n" });
  const r = cleanPair(p.doc, p.content);
  assert.equal(r.ok, false);
  assert.equal(r.code, "private-use");
});

test("pair.clean.private-use: a doc-only input holding U+E008 refuses too (the range now covers the PAIR markers)", () => {
  const r = cleanDocument("# **T**\n\nText\uE008 here\n");
  assert.equal(r.ok, false);
  assert.equal(r.code, "private-use");
});

test("pair.insert.tie-break: a site at a token end and an insert after that same token keep the walk order", () => {
  const al = alignT("Fact2 [cite: 3] more.\n", "Fact more.\n");
  assert.equal(al.ok, true, JSON.stringify(al));
  const r = buildPairBody("Fact more.\n", tokenize("Fact more.\n").tokens, al, { nrefs: 3, docText: "Fact2 [cite: 3] more.\n" });
  assert.equal(r.ok, true);
  assert.equal(r.marked, `Fact${G(2)}${T(3)} more.\n`);
  assert.equal(undoPair(r.marked), "Fact more.\n");
});

// ── cleanPair: refusals and edges (T7) ───────────────────────────────────────────────

test("pair.clean.alignment-refusal: the first difference is named with the physical line and context in both files", () => {
  const content = "# T\n\n$$\nx\n$$\n\ncontentintro alpha here\nlast\n";
  const doc = rawDoc("# **T**\n\n$$x$$\n\ndocintro beta here\nlast\n", { refs: ["Alpha"] });
  const r = cleanPair(doc, content);
  assert.equal(r.ok, false);
  assert.equal(r.code, "alignment");
  for (const frag of ["different token", "doc line 5", "content line 7", "docintro", "contentintro", "$$x$$"]) {
    assert.ok(r.message.includes(frag), `${frag}: ${r.message}`);
  }
});

test("pair.clean.section-missing: a section present in one export and absent from the other refuses (not a tolerance)", () => {
  const Dm = [
    "# **Title**", "",
    "The surcharge is \\$8\\.00 and the rate is ![][image1] while the cap is \\$0.05.", "",
    "| a | b |",
    "| - | - |",
    "| one2 | two |", "",
    "See a b for the rest.", "",
    "a(bcdef)g2.", "",
    "* first item", "* second item", "",
    "![][image2]",
  ].join("\n");
  const p = rawPair({ content: C, doc: Dm, refs: ["Alpha", "Beta", "Gamma"], images: 2 });
  const r = cleanPair(p.doc, p.content);
  assert.equal(r.ok, false);
  assert.equal(r.code, "alignment");
  assert.ok(r.message.includes("extra content token"), r.message);
  assert.ok(r.message.includes("doc line 16"), r.message);
  assert.ok(r.message.includes("content line 20"), r.message);
});

test("pair.clean.stale: an override key absent from the content and the ref lines is a stale-override refusal", () => {
  const r = cleanPair(PAIR.doc, PAIR.content, { overrides: { "no-such-thing": "x" } });
  assert.equal(r.ok, false);
  assert.equal(r.code, "stale-override");
  assert.ok(r.message.includes("no-such-thing"), r.message);
});

test("pair.clean.dangling: a doc-glued digit the content already cites is not a site but a dangling citation", () => {
  const p = rawPair({ content: "# T\n\ncost[^9].\n", doc: "# **T**\n\ncost9.\n", refs: ["Alpha", "Beta", "Gamma"] });
  const r = cleanPair(p.doc, p.content);
  assert.equal(r.ok, false);
  assert.equal(r.code, "dangling-citation");
  assert.ok(r.message.includes("[^9]"), r.message);
  assert.ok(r.message.includes("3 entries"), r.message);
});

test("pair.clean.dangling: a content [^n] the doc never glues is an alignment refusal, not dangling", () => {
  const p = rawPair({ content: "# T\n\ncost[^9].\n", doc: "# **T**\n\ncost.\n", refs: ["Alpha"] });
  const r = cleanPair(p.doc, p.content);
  assert.equal(r.ok, false);
  assert.equal(r.code, "alignment");
});

test("pair.clean.no-refs-doc: a doc without a works-cited heading and no sites is body only; one site is out-of-range", () => {
  const r = cleanPair("# **T**\n\nA claim.\n", "# T\n\nA claim.\n");
  assert.ok(r.ok, r.message);
  assert.equal(r.output, "# T\n\nA claim.\n");
  assert.equal(r.report.noRefs, true);
  assert.equal(r.report.references, null);
  assert.deepEqual(r.report.cited, []);
  assert.deepEqual(r.report.dangling, []);

  const r2 = cleanPair("# **T**\n\nA claim9.\n", "# T\n\nA claim.\n");
  assert.equal(r2.ok, false);
  assert.equal(r2.code, "out-of-range");
  assert.ok(r2.message.includes("0 references"), r2.message);
});

test("pair.clean.overrides: an override applies to the content text and a ref line, listed with its match counts", () => {
  // the spec's own fix shape: the override makes the content the already-cited form the doc's digits match
  const refs = Array.from({ length: 11 }, (_, i) => (i === 10 ? "The cost of X" : `Ref ${i + 1}`));
  const p = rawPair({ content: "# T\n\nThe cost.\n", doc: "# **T**\n\nThe cost11.\n", refs });
  const r = cleanPair(p.doc, p.content, { overrides: { cost: "cost[^11]" } });
  assert.ok(r.ok, r.message);
  assert.ok(r.output.includes("The cost[^11]."), r.output);
  assert.ok(r.output.includes("[^11]: The cost[^11] of X, <https://e11.invalid/p>"), r.output);
  assert.deepEqual(r.report.overrides, [{ from: "cost", to: "cost[^11]", matches: 2 }]);
  assert.deepEqual(r.report.cited, [11]);
});

// ── CLI: --text (T8) ─────────────────────────────────────────────────────────────────

import { runCli } from "./helpers.mjs";

test("cli.pair.text-usage: --text wants exactly one input, an existing other file, and no --no-refs", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o = join(d, "o.md");

  const two = runCli(["apply", p, p, "--text", c, "-o", o]);
  assert.equal(two.status, 2, two.stderr);
  assert.ok(two.stderr.includes("exactly one input"), two.stderr);

  const self = runCli(["apply", p, "--text", p, "-o", o]);
  assert.equal(self.status, 2, self.stderr);
  assert.ok(self.stderr.includes("names the input itself"), self.stderr);

  const missing = runCli(["apply", p, "--text", join(d, "nope.md"), "-o", o]);
  assert.equal(missing.status, 2, missing.stderr);
  assert.ok(missing.stderr.includes("nope.md"), missing.stderr);

  const noRefs = runCli(["apply", p, "--text", c, "--no-refs", "-o", o]);
  assert.equal(noRefs.status, 2, noRefs.stderr);
  assert.ok(noRefs.stderr.includes("--no-refs does not apply to a pair"), noRefs.stderr);
});

test("cli.pair.option-no-effect: --cite-style and --keep with a pair are silently ignored", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o1 = join(d, "o1.md");
  const o2 = join(d, "o2.md");
  const r1 = runCli(["apply", "--text", c, p, "-o", o1]);
  assert.equal(r1.status, 0, r1.stderr);
  const r2 = runCli(["apply", "--cite-style", "word", "--keep", "foo", "--text", c, p, "-o", o2]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.equal(read(o2), read(o1));
});

test("cli.pair.happy: apply --text cleans the pair; stdout lists the paired file and the artifact matches", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o = join(d, "o.md");
  const beforeC = read(c);
  const beforeP = read(p);
  const r = runCli(["apply", "--text", c, p, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(o), EXPECTED);
  assert.equal(read(c), beforeC, "the content input is untouched");
  assert.equal(read(p), beforeP, "the doc input is untouched");
  assert.ok(r.stdout.includes(`paired with: ${c} (content export)`), r.stdout);
  assert.ok(
    r.stdout.includes('artifacts: span @ doc line 11: "a(bcdef)g2.", list-marker @ doc line 13: "*", list-marker @ doc line 14: "*"'),
    r.stdout,
  );
});

test("cli.pair.report: --report JSON carries file (the doc as given), paired (the content as given), cited and artifacts", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const rep = join(d, "rep.json");
  const r = runCli(["apply", "--text", c, p, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  const reports = JSON.parse(read(rep));
  assert.equal(reports[0].file, p);
  assert.equal(reports[0].paired, c);
  assert.deepEqual(reports[0].cited, [2, 3]);
  assert.deepEqual(reports[0].artifacts, [
    { kind: "span", line: 11, text: "a(bcdef)g2." },
    { kind: "list-marker", line: 13, text: "*" },
    { kind: "list-marker", line: 14, text: "*" },
  ]);
});

test("cli.pair.usage-text: --help names --text", () => {
  const r = runCli(["--help"]);
  assert.equal(r.status, 0);
  assert.ok(r.stdout.includes("--text"), r.stdout);
});

test("cli.pair.no-refs-stdout: a pair doc without a list says 'no reference list: body only'", () => {
  const d = scratch();
  const c = write(d, "C.md", "# T\n\nA claim.\n");
  const p = write(d, "D.md", "# **T**\n\nA claim.\n"); // no works-cited heading
  const r = runCli(["apply", "--text", c, p, "--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("no reference list: body only"), r.stdout);
});

// ── CLI: auto-pairing, the pair dry-run, doc-only regression (T9) ───────────────────

test("cli.pair.auto: X.docx.md with its X.md next to it pairs automatically", () => {
  const d = scratch();
  const c = write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const o = join(d, "o.md");
  const r = runCli(["apply", p, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(o), EXPECTED);
  assert.ok(r.stdout.includes(`paired with: ${c} (content export)`), r.stdout);
});

test("cli.pair.auto-content-side: a single X.md with its X.docx.md next to it pairs too (amendment 36)", () => {
  const d = scratch();
  const c = write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const o = join(d, "o.md");
  const beforeC = read(c);
  const beforeP = read(p);
  const r = runCli(["apply", c, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(o), EXPECTED);
  assert.ok(r.stdout.includes(`paired with: ${c} (content export)`), r.stdout);
  assert.equal(read(c), beforeC, "both inputs are untouched");
  assert.equal(read(p), beforeP);
});

test("cli.pair.auto-content-side-report: the report's file is the doc export, paired the input", () => {
  const d = scratch();
  const c = write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const rep = join(d, "r.json");
  const r = runCli(["apply", c, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  const reports = JSON.parse(read(rep));
  assert.equal(reports[0].file, p);
  assert.equal(reports[0].paired, c);
});

test("cli.pair.auto-dir-not-file: a directory named X.docx.md next to X.md is not a complement", () => {
  const d = scratch();
  const c = write(d, "R.md", rawDoc("# **T**\n\nA claim.\n"));
  mkdirSync(join(d, "R.docx.md"));
  const o = join(d, "o.md");
  const r = runCli(["apply", c, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.stdout.includes("paired with"), r.stdout);
  assert.equal(read(o), `# T\n\nA claim.\n\n${cleanRefs(["Alpha"])}`);
});

test("cli.pair.auto-no-complement-content: without a complement a content export still refuses without --no-refs", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const r = runCli(["apply", c, "-o", join(d, "o.md")]);
  assert.equal(r.status, 1, r.stderr);
  assert.ok(r.stderr.includes("--no-refs"), r.stderr);
});

test("cli.pair.auto-text-wins: --text wins over the complement search", () => {
  const d = scratch();
  const c = write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const s = write(d, "S.md", PAIR.content);
  const o = join(d, "o.md");
  const r = runCli(["apply", p, "--text", s, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`paired with: ${s} (content export)`), r.stdout);
  assert.ok(!r.stdout.includes(`paired with: ${c} (content export)`), r.stdout);
});

test("cli.pair.auto-no-refs: --no-refs with an automatic pair is a usage error (amendment 17)", () => {
  const d = scratch();
  write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const r = runCli(["apply", p, "--no-refs", "-o", join(d, "o.md")]);
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes("--no-refs does not apply to a pair"), r.stderr);
});

test("cli.pair.config-no-refs: a pair with a noRefs config is a usage error, auto and explicit (amendment 44)", () => {
  const d = scratch();
  const p = rawPair({ content: "# T\n\nA claim.\n", doc: "# **T**\n\nA claim.\n", refs: ["Alpha"] });
  write(d, "R.md", p.content);
  write(d, "R.docx.md", p.doc);
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: true }));
  const auto = runCli(["apply", join(d, "R.docx.md"), "-o", join(d, "o.md")]);
  assert.equal(auto.status, 2, auto.stderr);
  assert.ok(auto.stderr.includes("--no-refs does not apply to a pair"), auto.stderr);
  const explicit = runCli(["apply", "--text", join(d, "R.md"), join(d, "R.docx.md"), "-o", join(d, "o.md")]);
  assert.equal(explicit.status, 2, explicit.stderr);
  assert.ok(explicit.stderr.includes("--no-refs does not apply to a pair"), explicit.stderr);
  assert.ok(!existsSync(join(d, "o.md")), "nothing written on a usage error");
});

test("cli.pair.dry-run: a pair dry-run diffs the content export against the output and writes nothing", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o = join(d, "o.md");
  const r = runCli(["apply", "--text", c, p, "--dry-run", "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(existsSync(o), false, "nothing is written");
  const lines = r.stdout.split("\n");
  assert.ok(lines.includes(`--- ${c}`) && lines.includes(`+++ ${c} (cleaned)`), r.stdout);
  assert.ok(lines.includes("-| one | two |") && lines.includes("+| one[^2] | two |"), r.stdout);
  assert.ok(lines.includes("+## Works cited"), r.stdout);
});

test("cli.pair.default-target: a flagless apply of R.docx.md (R.md next to it) writes R.docx.clean.md", () => {
  const d = scratch();
  const c = write(d, "R.md", PAIR.content);
  const p = write(d, "R.docx.md", PAIR.doc);
  const beforeC = read(c);
  const beforeP = read(p);
  const r = runCli(["apply", p]);
  assert.equal(r.status, 0, r.stderr);
  const target = join(d, "R.docx.clean.md");
  assert.equal(read(target), EXPECTED);
  assert.ok(r.stdout.includes(`  target: ${target}`), r.stdout);
  assert.equal(read(c), beforeC, "both inputs are byte-identical");
  assert.equal(read(p), beforeP);
});

test("cli.pair.docx-alone: a lone X.docx.md without its neighbor runs doc-only, unchanged", () => {
  const d = scratch();
  const f = write(d, "L.docx.md", rawDoc("# **Title**\n\nA claim.\n"));
  const o = join(d, "o.md");
  const r = runCli(["apply", f, "-o", o]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(o), `# Title\n\nA claim.\n\n${cleanRefs(["Alpha"])}`);
});

// ── close-out: determinism, already-clean (T10) ─────────────────────────────────────

test("pair.deterministic: the same pair gives the same output; the CLI is deterministic too (P2)", () => {
  const r1 = cleanPair(PAIR.doc, PAIR.content);
  const r2 = cleanPair(PAIR.doc, PAIR.content);
  assert.ok(r1.ok && r2.ok, r1.message);
  assert.equal(r1.output, r2.output);
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o1 = join(d, "o1.md");
  const o2 = join(d, "o2.md");
  const a = runCli(["apply", "--text", c, p, "-o", o1]);
  const b = runCli(["apply", "--text", c, p, "-o", o2]);
  assert.equal(a.status, 0, a.stderr);
  assert.equal(b.status, 0, b.stderr);
  assert.equal(read(o1), read(o2));
});

test("pair.already-clean: the pair output is recognized as already clean by the doc-only mode", () => {
  const d = scratch();
  const c = write(d, "C.md", PAIR.content);
  const p = write(d, "D.md", PAIR.doc);
  const o = join(d, "o.md");
  assert.equal(runCli(["apply", "--text", c, p, "-o", o]).status, 0);
  const before = read(o);
  const r = runCli(["apply", o, "--dry-run"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("already clean"), r.stdout);
  assert.equal(read(o), before, "nothing changes");
});
