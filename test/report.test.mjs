import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, join, rawDoc } from "./fixtures.mjs";
import { citeBody } from "../src/cite.mjs";
import { cleanDocument } from "../src/clean.mjs";
import { proseDrift, undoCitations } from "../src/prose.mjs";

const refs3 = ["A", "B", "C"];
const BODY = "# Title\n\nAlpha models1 run. Beta costs2, more.\n";

test("report.summary: apply prints references, cited, uncited, style, prose check", () => {
  const d = scratch();
  const f = write(d, "doc.md", rawDoc(BODY, { refs: refs3 }));
  const r = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(r.status, 0, r.stderr);
  for (const part of ["3 references, 2 cited, 1 uncited (3)", "cite style: word (requested auto), 2 converted", "prose check: ok", "overrides: 0"]) {
    assert.ok(r.stdout.includes(part), `${part}\n${r.stdout}`);
  }
});

test("report.json: --report writes one object per file with the full report", () => {
  const d = scratch();
  const f = write(d, "doc.md", rawDoc(BODY, { refs: refs3 }));
  const rep = join(d, "r.json");
  assert.equal(runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep], { cwd: d }).status, 0);
  const [r] = JSON.parse(read(rep));
  assert.equal(r.file, f);
  assert.equal(r.references, 3);
  assert.deepEqual(r.cited, [1, 2]);
  assert.deepEqual(r.uncited, [3]);
  assert.deepEqual(r.dangling, []);
  assert.deepEqual(r.prose, { ok: true });
  assert.deepEqual(r.cite, { requested: "auto", used: "word" });
  assert.equal(r.converted.length, 2);
  for (const key of ["ambiguous", "overrides", "glued", "lint"]) assert.ok(Array.isArray(r[key]), key);
});

test("report.json: refused and skipped files are in the report too", () => {
  const d = scratch();
  const bad = write(d, "bad.md", "# T\n\nno list\n");
  const done = write(d, "done.md", rawDoc(BODY, { refs: refs3 }));
  assert.equal(runCli(["apply", done, "--in-place"]).status, 0);
  const rep = join(d, "r.json");
  const r = runCli(["apply", bad, done, "--out-dir", join(d, "out"), "--report", rep]);
  assert.equal(r.status, 1);
  const [a, b] = JSON.parse(read(rep));
  assert.equal(a.refused.code, "no-refs");
  assert.equal(b.skipped, "already-clean");
});

test("report.dangling: a footnote without a reference is a refusal", () => {
  const d = scratch();
  const f = write(d, "doc.md", rawDoc("Alpha claim1.\n", { refs: ["A"] }));
  write(d, "doc.overrides.json", JSON.stringify({ "claim1.": "claim[^9]." }));
  const r = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("[^9]") && r.stderr.includes("dangling"), r.stderr);
  const g = write(d, "g.md", rawDoc("Already [^7] there.\n", { refs: ["A"] }));
  const r2 = runCli(["apply", g, "-o", join(d, "o2.md")]);
  assert.equal(r2.status, 1);
  assert.ok(r2.stderr.includes("[^7]"), r2.stderr);
});

test("prose.undo: glued digits come back, a converted [cite: ...] disappears with its space", () => {
  const body = "Claim models3. Plain \\[Preprint\\]2 and **bold**1 end [cite: 1, 2].\n";
  const c = citeBody(body, { nrefs: 5 });
  assert.ok(c.text.includes("models\uE0023\uE003"), "markers are in the text");
  assert.equal(undoCitations(c.text), body.replace(" [cite: 1, 2]", ""));
});

test("prose.invariant: undoing every marker gives the reference text of the pass", () => {
  const bodies = [
    "A models3. B \\[Peer-Reviewed\\]4 and **bold**1, x.\n",
    "Plain [cite: 1, 2] and models5 `code9` https://x.invalid/a9 end\n",
    "No citations here 2024 and Zorbo2.4 stay.\n",
  ];
  for (const body of bodies) {
    const c = citeBody(body, { nrefs: 5 });
    assert.equal(undoCitations(c.text), c.reference, body);
    assert.equal(proseDrift(c.reference, undoCitations(c.text)), null);
  }
  const touched = citeBody(bodies[0], { nrefs: 5 });
  assert.notEqual(touched.text, touched.reference);
});

test("prose.drift: the first difference is reported with its line and a snippet of both sides", () => {
  assert.equal(proseDrift("abc\ndef\n", "abc\ndef\n"), null);
  const drift = proseDrift("abc\ndef ghi\n", "abc\ndxf ghi\n");
  assert.equal(drift.line, 2);
  assert.equal(drift.offset, 5);
  assert.ok(drift.expected.startsWith("ef ghi"), drift.expected);
  assert.ok(drift.actual.startsWith("xf ghi"), drift.actual);
  const tail = proseDrift("abc", "abcd");
  assert.equal(tail.offset, 3);
});

test("prose.refusal: a cite pass that changes anything but footnotes is a refusal naming the line", () => {
  const raw = rawDoc("# Title\n\nAlpha models1 run.\nBeta runs.\n", { refs: refs3 });
  const clumsy = (text, ctx) => {
    const c = citeBody(text, ctx);
    return { ...c, text: c.text.replace("Beta", "Betta") };
  };
  const r = cleanDocument(raw, { citePass: clumsy });
  assert.equal(r.ok, false);
  assert.equal(r.code, "prose-drift");
  assert.ok(r.message.includes("line 4") && r.message.includes("ta runs"), r.message);
  assert.equal(cleanDocument(raw).ok, true);
});
