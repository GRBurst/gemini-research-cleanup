import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, join, rawDoc, refLine, imageDefs } from "./fixtures.mjs";
import { lintText } from "../src/lint.mjs";
import { gluedSites } from "../src/glued.mjs";
import { sliceWhole } from "../src/context.mjs";

// The hits are assembled here so that this file passes the leak scan itself.
const dot = (...parts) => parts.join(".");
const email = `u${"@"}example.invalid`;
const home = `${"/home"}/alice/notes`;
const lan = (host) => `${"http:"}//${host}/x`;

test("lint.kinds: e-mail, home path, RFC 1918, CGNAT, LAN host names and one-label URLs, with lines", () => {
  const text = [
    `Mail ${email} now`,
    `file ${home} here`,
    `hosts ${dot(10, 1, 2, 3)} and ${dot(172, 16, 0, 1)} and ${dot(172, 31, 255, 1)} and ${dot(192, 168, 1, 1)}`,
    `tail ${dot(100, 64, 0, 1)} and ${dot(100, 127, 255, 255)}`,
    `names box.local and nas.lan and r.home.arpa and x.ts.net`,
    `urls ${lan("nas")} and ${"http:"}//nas:8080/y`,
  ].join("\n");
  const found = lintText(text).map((f) => `${f.line} ${f.kind} ${f.text}`);
  assert.deepEqual(found, [
    `1 email ${email}`,
    `2 home-path ${"/home"}/alice`,
    `3 private-address ${dot(10, 1, 2, 3)}`,
    `3 private-address ${dot(172, 16, 0, 1)}`,
    `3 private-address ${dot(172, 31, 255, 1)}`,
    `3 private-address ${dot(192, 168, 1, 1)}`,
    `4 cgnat-address ${dot(100, 64, 0, 1)}`,
    `4 cgnat-address ${dot(100, 127, 255, 255)}`,
    "5 lan-host box.local",
    "5 lan-host nas.lan",
    "5 lan-host r.home.arpa",
    "5 lan-host x.ts.net",
    `6 lan-url ${"http:"}//nas`,
    `6 lan-url ${"http:"}//nas:8080`,
  ]);
});

test("lint.clean: public addresses, versions, localhost and look-alikes are not findings", () => {
  const text = [
    `public ${dot(8, 8, 8, 8)} ${dot(172, 15, 0, 1)} ${dot(172, 32, 0, 1)} ${dot(11, 0, 0, 1)} ${dot(100, 63, 0, 1)} ${dot(100, 128, 0, 1)} ${dot(1, 10, 1, 2, 3)}`,
    `version 10.2 and 4.0 and ${"http:"}//localhost:8080/x and https://example.org/a`,
    "words: locale, island, lang, localhost, local",
    "a home dir like /home/ alone and ~/notes",
  ].join("\n");
  assert.deepEqual(lintText(text), []);
});

test("cli.lint: the report lists findings of the output, reference lines included", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(`Write ${email} or see ${home}.\n`, { refs: [refLine(1, "Alpha", lan(dot(192, 168, 1, 5)))] }));
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("lint: 3"), r.stdout);
  assert.ok(r.stdout.includes("line 1: email: "), r.stdout);
  const kinds = JSON.parse(read(rep))[0].lint.map((l) => `${l.line}:${l.kind}`);
  assert.deepEqual(kinds, ["1:email", "1:home-path", "5:private-address"]);
});

test("glued.sites: letters, %, ) and decimals after a word, once per distinct token, with line and left context", () => {
  const text = "The first claim about Qwen3 holds.\nAgain Qwen3 and\n\n   gap SHA256 too\nrate 90%7 ok (f)4 and Apache 2.014 end";
  const sites = gluedSites(text);
  assert.deepEqual(
    sites.map((s) => [s.token, s.line]),
    [["Qwen3", 1], ["SHA256", 4], ["90%7", 5], ["f)4", 5], ["2.014", 5]],
  );
  assert.equal(sites[0].context, "The first claim about ");
  assert.equal(sites[1].context, " Again Qwen3 and gap ");
});

test("glued.skip: hyphenated names, URLs, code, footnotes, plain numbers and prices are not sites", () => {
  const text = "Qwen3-Coder and `x9` and https://e.invalid/a9 and [^123] and [^12]: and plain 2024 and \\$5.99 and 7 x";
  assert.deepEqual(gluedSites(text), []);
});

test("glued.closers: a closing ** or quote and a } are sites, an opening ** is not", () => {
  const text = "| **1 – 49 LOC** | **3 files** | and **bold**3 and said \"stop.\"26 or {\"a\": 1}15 x";
  assert.deepEqual(
    gluedSites(text).map((s) => s.token),
    ["bold**3", "\"26", "1}15"],
  );
});

test("glued.formula: digits glued to a formula placeholder are a site", () => {
  const text = "a threshold \uE0000\uE00128 here";
  const [s] = gluedSites(text);
  assert.equal(s.token, "\uE0000\uE00128");
});

test("context.whole: a cut never lands inside a placeholder or marker", () => {
  const s = "abcdef\uE00012\uE001ghi\uE00234\uE003jkl";
  assert.equal(sliceWhole(s, 8, 12), "\uE00012\uE001gh", "left cut inside a placeholder");
  assert.equal(sliceWhole(s, 0, 4), "abcd");
  assert.equal(sliceWhole(s, 10, 15), "ghi\uE00234\uE003", "right cut inside a marker");
  assert.equal(sliceWhole(s, 14, 20), "\uE00234\uE003jkl");
});

test("cli.glued: leftover glued digits are listed with the line and restored formulas", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("Line one\nSee Qwen3 and ![][image1]28 end\n", { refs: ["Alpha"], defs: imageDefs(1) }));
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "x" } }));
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  const glued = JSON.parse(read(rep))[0].glued.map((g) => [g.token, g.line]);
  assert.deepEqual(glued, [["Qwen3", 2], ["$x$28", 2]]);
  assert.ok(r.stdout.includes("remaining glued digits: 2"), r.stdout);
});

test("cli.glued.cap: the terminal lists 40 sites and counts the rest; --report has them all", () => {
  const d = scratch();
  const words = Array.from({ length: 45 }, (_, i) => `Ab${i + 10}`);
  const f = write(d, "r.md", rawDoc(`${words.join(" and ")} end\n`, { refs: ["Alpha"] }));
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("remaining glued digits: 45"), r.stdout);
  assert.ok(r.stdout.includes("... and 5 more (all in --report)"), r.stdout);
  assert.equal(r.stdout.split("\n").filter((l) => l.includes("⟨Ab")).length, 40);
  assert.equal(JSON.parse(read(rep))[0].glued.length, 45);
});

test("cli.lint.no-refs: --no-refs output is linted too", () => {
  const d = scratch();
  const f = write(d, "r.md", `# **T**\n\nMail ${email}\n`);
  const rep = join(d, "rep.json");
  assert.equal(runCli(["apply", f, "--no-refs", "-o", join(d, "o.md"), "--report", rep]).status, 0);
  assert.deepEqual(JSON.parse(read(rep))[0].lint.map((l) => l.kind), ["email"]);
});

test("cli.glued.context: a formula at the cut of the left context is restored whole", () => {
  const d = scratch();
  const body = `![][image1]${"y".repeat(22)} Qwen3 end\n`;
  const f = write(d, "r.md", rawDoc(body, { refs: ["Alpha"], defs: imageDefs(1) }));
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "x" } }));
  const rep = join(d, "rep.json");
  assert.equal(runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]).status, 0);
  const [g] = JSON.parse(read(rep))[0].glued;
  assert.equal(g.context, `$x$${"y".repeat(22)} `);
});

test("cli.cite.context: a formula at the cut of a converted citation's context is restored whole", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(`![][image1]${"y".repeat(16)} models3 end\n`, { refs: ["A", "B", "C"], defs: imageDefs(1) }));
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "x" } }));
  const rep = join(d, "rep.json");
  assert.equal(runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]).status, 0);
  const [c] = JSON.parse(read(rep))[0].converted;
  assert.ok(c.context.startsWith(`$x$${"y".repeat(16)} models3`), JSON.stringify(c.context));
});

test("glued.decimal-long: four or more fraction digits are listed wherever they sit, with their in-range splits (amendment 40)", () => {
  const sites = gluedSites("p = 0.53324 ok and score 0.3331 end", 30);
  assert.deepEqual(
    sites.map((s) => [s.token, s.splits]),
    [
      ["0.53324", ["0.5332+4", "0.533+24"]],
      ["0.3331", ["0.333+1"]],
    ],
  );
  assert.deepEqual(gluedSites("p = 0.53324 ok", 2), [], "no in-range split, not listed");
});

test("glued.decimal-boundary: three fraction digits stay the plain word-decimal shape; four are the split shape (amendment 40)", () => {
  const sites = gluedSites("alpha 1.000 beta and gamma 0.1234 delta", 30);
  assert.deepEqual(
    sites.map((s) => [s.token, s.splits ?? null]),
    [
      ["1.000", null],
      ["0.1234", ["0.123+4"]],
    ],
  );
});

test("glued.label-int: a label integer is listed at three digits or when longer than every sibling, with its splits (amendment 40)", () => {
  const sites = gluedSites("See Table 1 and Table 2, then Table 91. Section 330 too, Eq. 5 and Fig. 1234 end.", 30);
  assert.deepEqual(
    sites.map((s) => [s.token, s.splits]),
    [
      ["Table 91", ["Table 9+1"]],
      ["Section 330", ["Section 3+30"]],
      ["Fig. 1234", ["Fig. 123+4"]],
    ],
  );
});

test("glued.label-int-kept: case, the dot and the word boundary decide the label; siblings decide the two-digit case (amendment 40)", () => {
  assert.deepEqual(gluedSites("table 91 and myTable 91 and Eq 5 ok", 30), []);
  assert.deepEqual(
    gluedSites("Table 345 and Table 12 ok", 30).map((s) => [s.token, s.splits]),
    [["Table 345", ["Table 34+5"]]],
  );
});

test("cli.glued.splits: the new shapes reach the terminal and the JSON with their splits (amendment 40)", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("intro\nSee Table 91 and 0.53324 end\n", { refs: Array.from({ length: 20 }, (_, i) => `R${i}`) }));
  const rep = join(d, "r.json");
  const r = runCli(["apply", f, "-o", join(d, "o.md"), "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("  remaining glued digits: 2"), r.stdout);
  assert.ok(r.stdout.includes("    line 2: intro See   ⟨Table 91⟩ (splits: Table 9+1)"), r.stdout);
  assert.ok(r.stdout.includes("    line 2: intro See Table 91 and   ⟨0.53324⟩ (splits: 0.5332+4)"), r.stdout);
  assert.deepEqual(
    JSON.parse(read(rep))[0].glued.map((g) => [g.token, g.splits]),
    [
      ["Table 91", ["Table 9+1"]],
      ["0.53324", ["0.5332+4"]],
    ],
  );
});
