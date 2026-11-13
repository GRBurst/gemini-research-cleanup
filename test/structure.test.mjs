import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDocument } from "../src/clean.mjs";
import { rawDoc, cleanRefs } from "./fixtures.mjs";

/** Clean a body and return the output without the reference list. */
function body(raw, opts) {
  const r = cleanDocument(rawDoc(raw), opts);
  assert.ok(r.ok, r.message);
  assert.ok(r.output.endsWith(`\n${cleanRefs(["Alpha"])}`), r.output);
  return r.output.slice(0, r.output.length - cleanRefs(["Alpha"]).length - 1);
}

test("structure.crlf: CRLF input gives the same output as LF input", () => {
  const lf = cleanDocument(rawDoc("# T\n\nA line  \nB line\n"));
  const crlf = cleanDocument(rawDoc("# T\n\nA line  \nB line\n", { eol: "\r\n" }));
  assert.ok(lf.ok && crlf.ok);
  assert.equal(crlf.output, lf.output);
  assert.ok(!crlf.output.includes("\r"));
});

test("structure.escapes: \\- \\+ \\~ \\. \\: \\= \\! and word\\_word lose the backslash", () => {
  assert.equal(body("a\\-b \\+ \\~ 1\\. x\\: y\\= z\\!\n"), "a-b + ~ 1. x: y= z!\n");
  assert.equal(body("snake\\_case\\_name\n"), "snake_case_name\n");
});

test("structure.escapes: \\( \\) \\[ \\] \\# \\< \\> \\| lose the backslash where the character is plain text", () => {
  const raw = "(ICLR 2024\\) see \\[Inference\\] issue \\#15 a \\<10k b \\> c x\\|y\n";
  assert.equal(body(raw), "(ICLR 2024) see [Inference] issue #15 a <10k b > c x|y\n");
});

test("structure.escapes: kept where the plain character would start Markdown or HTML", () => {
  const raw = "\\# heading\n\\> quote\n1\\) item\n\\<div\\> \\</i\\> \\[x\\](https://a.invalid)\n| a \\| b |\n\\| box \\| a|b \\|\n";
  const want = "\\# heading\n\\> quote\n1\\) item\n\\<div> \\</i> [x\\](https://a.invalid)\n| a \\| b |\n\\| box \\| a|b \\|\n";
  assert.equal(body(raw), want);
});

test("structure.escapes: other escapes stay (\\$, \\*, a lone \\_)", () => {
  const keep = "\\$5 \\*star\\* \\_lone\n";
  assert.equal(body(keep), keep);
});

test("structure.headings: a heading that is one bold span loses the bold", () => {
  assert.equal(body("# **Title**\n\n### **Sub  heading**  \n"), "# Title\n\n### Sub  heading\n");
});

test("structure.headings: mixed bold in a heading and bold paragraphs stay", () => {
  const keep = "## **A** and **B**\n\n**bold paragraph**\n";
  assert.equal(body(keep), keep);
});

test("structure.blank: runs of three or more newlines become one blank line", () => {
  assert.equal(body("a\n\n\n\n\nb\n\n\nc\n"), "a\n\nb\n\nc\n");
});

test("structure.dollar: $ before a digit is escaped once, escaped ones stay", () => {
  assert.equal(body("costs $5.99 and \\$3 and $x\n"), "costs \\$5.99 and \\$3 and $x\n");
});

test("structure.trailing: hard-break spaces stay, the file ends in one newline", () => {
  assert.equal(body("a  \nb\n\n\n"), "a  \nb\n");
});

test("structure.already-clean: a cleaned file is detected and returned untouched", () => {
  const first = cleanDocument(rawDoc("# **T**\n\nText\\. $5\n"));
  assert.ok(first.ok);
  const again = cleanDocument(first.output);
  assert.equal(again.ok, true);
  assert.equal(again.skipped, "already-clean");
  assert.equal(again.output, first.output);
});

test("structure.already-clean: LaTeX escapes in a cleaned file survive (no marker, no processing)", () => {
  const clean = `# T\n\nWe use $a\\!b\\:c\\=d$ here.\n\n${cleanRefs(["Alpha"])}`;
  const r = cleanDocument(clean);
  assert.equal(r.skipped, "already-clean");
  assert.equal(r.output, clean);
});

test("structure.already-clean: a ## Works cited without [^n]: lines is not clean (no list)", () => {
  const r = cleanDocument("# T\n\ntext\n\n## Works cited\n\n");
  assert.equal(r.ok, false);
  assert.equal(r.code, "no-refs");
});

test("structure.already-clean: with --no-refs a file that changes nothing is skipped", () => {
  const same = cleanDocument("# T\n\nplain text\n", { noRefs: true });
  assert.equal(same.skipped, "already-clean");
  const changed = cleanDocument("# T\n\ntext\\.\n", { noRefs: true });
  assert.equal(changed.skipped, undefined);
  assert.equal(changed.output, "# T\n\ntext.\n");
});
