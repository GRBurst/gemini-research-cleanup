import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDocument } from "../src/clean.mjs";
import { rawDoc, cleanRefs, scratch, write, read, join } from "./fixtures.mjs";
import { runCli } from "./helpers.mjs";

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

test("cite.bold: an opening ** before a number is no footnote", () => {
  const keep = "| **1 – 49 LOC** | **3 files** (x) | **1. Inception** |\n|**2 items**|\n";
  assert.equal(cited(keep), keep);
  assert.equal(cited("**Version 2.0**3 | and **end.**4\n"), "**Version 2.0**[^3] | and **end.**[^4]\n");
});

test("cite.quote: digits after a closing quote or brace are footnotes, after an opening quote not", () => {
  assert.equal(cited('he said "stop now."26 next\n', { n: 30 }), 'he said "stop now."[^26] next\n');
  assert.equal(cited('a \\"b c.\\"27 |\n', { n: 30 }), 'a \\"b c.\\"[^27] |\n');
  assert.equal(cited('reply {"route": "other"}15. then\n'), 'reply {"route": "other"}[^15]. then\n');
  const keep = 'said "26 results" and ("12 items") here\n';
  assert.equal(cited(keep), keep);
});

test("cite.tag-end: digits after a tag are a footnote whatever follows, unless more digits", () => {
  assert.equal(cited("(IAL-Scan [Preprint]20), no evidence\n", { citeStyle: "tag" }), "(IAL-Scan [Preprint][^20]), no evidence\n");
  assert.equal(cited("x [Preprint]5-fold and [Preprint]2024 y\n", { citeStyle: "tag" }), "x [Preprint][^5]-fold and [Preprint]2024 y\n");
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

test("cite.tag: digits after a claim-type tag become footnotes, escaped brackets or not", () => {
  const t = "A claim \\[Peer-Reviewed\\]11. More [Preprint]3 x and models4.\n";
  assert.equal(
    cited(t, { citeStyle: "tag" }),
    "A claim [Peer-Reviewed][^11]. More [Preprint][^3] x and models4.\n",
  );
});

test("cite.tag: any bracket text followed by glued digits twice is a tag; once is not", () => {
  const two = "a [Custom]4 b [Custom]5 c\n";
  assert.equal(cited(two, { citeStyle: "tag" }), "a [Custom][^4] b [Custom][^5] c\n");
  const once = "a [Custom]4 b\n";
  assert.equal(cited(once, { citeStyle: "tag" }), once);
});

test("cite.tag: word style also converts a tag followed by digits (batch-4 shape included)", () => {
  const t = "tokens9. \\[Vendor or practitioner blog\\] and \\[Preprint\\]5 x\n";
  assert.equal(cited(t, { citeStyle: "word" }), "tokens[^9]. [Vendor or practitioner blog] and [Preprint][^5] x\n");
});

test("cite.auto: most glued sites after a tag picks tag, otherwise word; the choice is reported", () => {
  const tagged = "w1 models3 \\[Preprint\\]1 a \\[Preprint\\]2 b \\[Peer-Reviewed\\]3 c\n";
  const r = cleanDocument(rawDoc(tagged, { refs: titles(5) }));
  assert.equal(r.report.cite.used, "tag");
  assert.equal(r.report.cite.requested, "auto");
  assert.ok(r.output.includes("models3 "), "a glued word is left alone in tag style");
  const words = cleanDocument(rawDoc("models3 and cost4. then \\[Preprint\\]1 x\n", { refs: titles(5) }));
  assert.equal(words.report.cite.used, "word");
  assert.ok(words.output.includes("models[^3] and cost[^4]."));
});

test("cite.keep: the built-in names keep their digits", () => {
  const names = "Qwen3 INT8 R1 SHA256 v3 AVX2 DDR5 FP32 NVFP4 Q4 NL2 F1 v6 o1 qwen3 EXL2 end\n";
  assert.equal(cited(names), names);
});

test("cite.keep: model names are not on the built-in list (Opus4 in an export is a citation)", () => {
  assert.equal(cited("Claude Opus4. Next\n"), "Claude Opus[^4]. Next\n");
});

test("cite.keep: --keep extends the list, and a token matches as a whole", () => {
  assert.equal(cited("Zorbo3 now\n"), "Zorbo[^3] now\n");
  assert.equal(cited("Zorbo3 now\n", { keep: ["Zorbo3"] }), "Zorbo3 now\n");
  assert.equal(cited("MyQwen3 now\n"), "MyQwen[^3] now\n");
});

const report = (text, { n = 20, ...opts } = {}) => {
  const r = cleanDocument(rawDoc(text, { refs: titles(n) }), opts);
  assert.ok(r.ok, r.message);
  return r;
};

test("cite.decimal-ambiguous: a decimal with more digits is never split, but listed with its splits", () => {
  const r = report("intro\nLicensed under Apache 2.014 terms and Terminal-Bench 2.16.\n");
  assert.ok(r.output.includes("Apache 2.014 terms and Terminal-Bench 2.16."), r.output);
  const dec = r.report.ambiguous.filter((a) => a.kind === "decimal");
  assert.deepEqual(
    dec.map((a) => [a.line, a.token, a.splits]),
    [
      [2, "2.014", ["2.01+4", "2.0+14"]],
      [2, "2.16", ["2.1+6"]],
    ],
  );
  assert.ok(dec[0].context.includes("Apache 2.014"), dec[0].context);
});

test("cite.decimal-ambiguous: no valid split or no word before it: not listed", () => {
  const r = report("Opus 4.83 and p = 0.915 and cost $0.0675 ok\n", { n: 2 });
  assert.deepEqual(r.report.ambiguous.filter((a) => a.kind === "decimal"), []);
});

test("cite.name-like: a capitalised or digit-holding word is converted and listed", () => {
  const r = report("a\nZorbo3 and Yes5 | and H2O3 and models4 and cost)6 end\n");
  assert.ok(r.output.includes("Zorbo[^3] and Yes[^5] | and H2O[^3] and models[^4] and cost)[^6] end"), r.output);
  const names = r.report.ambiguous.filter((a) => a.kind === "name-like");
  assert.deepEqual(
    names.map((a) => [a.line, a.token]),
    [
      [2, "Zorbo3"],
      [2, "Yes5"],
      [2, "H2O3"],
    ],
  );
  assert.ok(names[0].context.includes("Zorbo"), names[0].context);
});

test("cite.overrides: literal text is replaced before the pass; the file is reported", () => {
  const r = report("Under Apache 2.014 terms and Zorbo3.\n", { overrides: { "Apache 2.014 ": "Apache 2.0[^14] " } });
  assert.ok(r.output.startsWith("Under Apache 2.0[^14] terms and Zorbo[^3].\n"), r.output);
  assert.deepEqual(r.report.overrides, [{ from: "Apache 2.014 ", to: "Apache 2.0[^14] ", matches: 1 }]);
  assert.deepEqual(r.report.ambiguous.filter((a) => a.kind === "decimal"), []);
});

test("cite.overrides: also apply to the [^n]: lines, and may redact", () => {
  const r = report("a secret here\n", { n: 3, overrides: { Ref2: "Ref two", secret: "[removed]" } });
  assert.ok(r.output.startsWith("a [removed] here\n"), r.output);
  assert.ok(r.output.includes("[^2]: Ref two, <https://e2.invalid/p>\n"), r.output);
});

test("cite.overrides: a key that matches nothing is a refusal naming it", () => {
  const r = cleanDocument(rawDoc("text\n"), { overrides: { "no such text": "x" } });
  assert.equal(r.ok, false);
  assert.equal(r.code, "stale-override");
  assert.ok(r.message.includes("no such text"), r.message);
});

test("cite.word.two-mark: a closing bracket takes a second mark, and an em dash is a separator (amendment 38)", () => {
  assert.equal(
    cited("models3), cost12); claim7)— end dash7 — more\n"),
    "models[^3]), cost[^12]); claim[^7])— end dash[^7] — more\n",
  );
  // the single-bracket shape stays a site (the old END accepted it; amendment 38 only adds):
  assert.equal(cited("f7) g h8) end\n"), "f[^7]) g h[^8]) end\n");
  // the em dash is a FIRST mark (new in amendment 38; `dash7 —` with the space was already a site):
  assert.equal(cited("dash7— more\n"), "dash[^7]— more\n");
});

test("cite.word.two-mark-kept: a second mark after a non-bracket, or a mark after the em dash, is not a site", () => {
  const keep = "a3,. c7—x d8),, stay\n";
  assert.equal(cited(keep), keep);
});

test("cite.word.two-mark-tag: the tag style leaves the word site alone (amendment 38)", () => {
  const keep = "models3), end \\[Preprint\\]1 x\n";
  assert.equal(cited(keep, { citeStyle: "tag" }), "models3), end [Preprint][^1] x\n");
});

test("cite.auto.two-mark-count: the new word shape counts toward the auto detection (amendment 38)", () => {
  const r = cleanDocument(rawDoc("w1 models3), a \\[Preprint\\]1 x \\[Preprint\\]2 y\n", { refs: titles(5) }));
  assert.equal(r.report.cite.used, "word");
});

test("cite.long-run: a run read whole over the references is listed with its in-range splits, never converted (amendment 39)", () => {
  const r = report("intro\nSee F119 and RQ354 v117 end\n");
  assert.ok(r.output.includes("See F119 and RQ354 v117 end"), r.output); // nothing converted
  const long = r.report.ambiguous.filter((a) => a.kind === "long-run");
  assert.deepEqual(
    long.map((a) => [a.line, a.token, a.splits]),
    [
      [2, "F119", ["F11+9", "F1+19"]],
      [2, "RQ354", ["RQ35+4"]],
      [2, "v117", ["v11+7", "v1+17"]],
    ],
  );
  assert.ok(long[0].context.includes("F119"), long[0].context);
});

test("cite.long-run-boundary: a leading-zero or one-digit run does not exceed the references (amendment 39)", () => {
  const r = report("a21 b20 c0 d01 e2026 f123.\n", { n: 20 });
  assert.ok(r.output.includes("a21 b[^20] c0 d01 e2026 f123."), r.output);
  const long = r.report.ambiguous.filter((a) => a.kind === "long-run");
  assert.deepEqual(
    long.map((a) => [a.line, a.token, a.splits]),
    [
      [1, "a21", ["a2+1"]],
      [1, "f123", ["f12+3"]],
    ],
  );
});

test("cite.long-run-kept: a kept word over the references is not listed (amendment 39)", () => {
  const r = report("x SHA256 y\n", { n: 5 });
  assert.ok(r.output.includes("SHA256"), r.output);
  assert.deepEqual(r.report.ambiguous.filter((a) => a.kind === "long-run"), []);
});

test("cite.long-run-report: the terminal line and the JSON field (amendment 39)", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("intro\nSee F119 and RQ354 v117 end\n", { refs: titles(20) }));
  const rep = join(d, "r.json");
  const r = runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("    line 2 long-run F119 (splits: F11+9, F1+19): intro See F119 and "), r.stdout);
  const [obj] = JSON.parse(read(rep));
  assert.deepEqual(
    obj.ambiguous.filter((a) => a.kind === "long-run").map((a) => [a.line, a.token, a.splits]),
    [
      [2, "F119", ["F11+9", "F1+19"]],
      [2, "RQ354", ["RQ35+4"]],
      [2, "v117", ["v11+7", "v1+17"]],
    ],
  );
});

test("cite.arxiv: an arXiv id with a version is never a citation site, built in (amendment 41)", () => {
  const keep = "see arXiv:2501.01234v1, and arXiv:2501.12345v2 ok\n";
  assert.equal(cited(keep), keep); // no keep entries given
  const r = report("intro\nsee arXiv:2501.01234v1, done\n");
  // the first entry is T3's DECIMAL_LONG listing of the id's own fraction (amendment 40, "wherever it sits");
  // the pin asserts the id is listed unconverted, like Qwen3
  assert.deepEqual(r.report.glued.map((g) => g.token), ["2501.0123", "01234v1"]);
});

test("cite.arxiv-styles: the tag style is untouched; the id is not a word site for the auto count (amendment 41)", () => {
  assert.equal(cited("arXiv:2501.01234v1, x\n", { citeStyle: "tag" }), "arXiv:2501.01234v1, x\n");
  const r = cleanDocument(rawDoc("arXiv:2501.01234v1, a \\[Preprint\\]1 x\n", { refs: titles(5) }));
  assert.equal(r.report.cite.used, "tag");
});

test("cite.arxiv-long-run: an out-of-range version is not listed as a long run (amendment 41)", () => {
  const r = report("intro\narXiv:2501.01234v21 end\n"); // 21 > the 20 references
  assert.ok(r.output.includes("arXiv:2501.01234v21 end"), r.output);
  assert.deepEqual(r.report.ambiguous.filter((a) => a.kind === "long-run"), []);
});


test("cite.name-like-short: a one- or two-letter word is converted and listed (amendment 42)", () => {
  const r = report("a\nCR-Bench-v2 and x4 end\n");
  assert.ok(r.output.includes("CR-Bench-v[^2] and x[^4] end"), r.output);
  const names = r.report.ambiguous.filter((a) => a.kind === "name-like");
  assert.deepEqual(
    names.map((a) => [a.line, a.token]),
    [
      [2, "v2"],
      [2, "x4"],
    ],
  );
  assert.ok(names[0].context.includes("CR-Bench"), names[0].context);
});

test("cite.name-like-short-anchor: an empty word (the anchor was a bracket or a quote) is not listed (amendment 42)", () => {
  const r = report('a\nv2 and cost)6 and q"9 ok\n');
  assert.ok(r.output.includes('v[^2] and cost)[^6] and q"[^9] ok'), r.output);
  assert.deepEqual(
    r.report.ambiguous.filter((a) => a.kind === "name-like").map((a) => [a.line, a.token]),
    [[2, "v2"]],
  );
});
