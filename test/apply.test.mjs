import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, refLine, cleanRefs } from "./fixtures.mjs";

const BODY = "# Title\n\nA claim.\n";

test("cli.apply.default-target: no output flag writes <name>.clean.md next to the input", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  const rep = join(d, "rep.json");
  const r = runCli(["apply", f, "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  const target = join(d, "r.clean.md");
  assert.equal(read(target), `# Title\n\nA claim.\n\n${cleanRefs(["Alpha"])}`);
  assert.equal(read(f), rawDoc(BODY), "the input is never overwritten");
  assert.ok(r.stdout.includes(`  target: ${target}`), r.stdout);
  const reports = JSON.parse(read(rep));
  assert.equal(reports[0].target, target);
  // P6: a second flagless run rewrites the same target byte-identically
  const once = read(target);
  const r2 = runCli(["apply", f]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.ok(r2.stdout.includes(`  target: ${target}`), r2.stdout);
  assert.equal(read(target), once, "the target is rewritten byte-identically");
  assert.equal(read(f), rawDoc(BODY));
});

test("cli.apply.default-target-naming: .clean is inserted before the LAST .md", () => {
  const d = scratch();
  const a = write(d, "notes.md", rawDoc(BODY));
  const b = write(d, "My Report.docx.md", rawDoc(BODY));
  const r = runCli(["apply", a, b]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(d, "notes.clean.md")), "notes.md -> notes.clean.md");
  assert.ok(existsSync(join(d, "My Report.docx.clean.md")), "My Report.docx.md -> My Report.docx.clean.md");
  assert.equal(existsSync(join(d, "notes.md.clean.md")), false, "not an append");
  assert.ok(existsSync(a) && existsSync(b), "the inputs are still there");
});

test("cli.apply.default-target-multiple: two inputs, no flags, two targets, both inputs untouched", () => {
  const d = scratch();
  const a = write(d, "a.md", rawDoc(BODY));
  const b = write(d, "b.md", rawDoc(BODY));
  const r = runCli(["apply", a, b]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(d, "a.clean.md")) && existsSync(join(d, "b.clean.md")));
  assert.equal(read(a), rawDoc(BODY));
  assert.equal(read(b), rawDoc(BODY));
});

test("cli.apply.out: -o writes the cleaned file and leaves the input alone", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  const out = join(d, "clean.md");
  const r = runCli(["apply", f, "-o", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(out), `# Title\n\nA claim.\n\n${cleanRefs(["Alpha"])}`);
  assert.equal(read(f), rawDoc(BODY));
});

test("cli.apply.out: -o with two inputs is a usage error", () => {
  const d = scratch();
  const a = write(d, "a.md", rawDoc(BODY));
  const b = write(d, "b.md", rawDoc(BODY));
  const r = runCli(["apply", a, b, "-o", join(d, "o.md")]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.includes("one input"), r.stderr);
});

test("cli.apply.out-dir: files get their slug names", () => {
  const d = scratch();
  const f = write(d, "My Great Report.md", rawDoc(BODY));
  const r = runCli(["apply", f, "--out-dir", join(d, "o")]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(d, "o", "my-great-report.md")));
  assert.ok(existsSync(f), "the raw original is still there");
});

test("cli.apply.in-place: --in-place overwrites the input", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  const r = runCli(["apply", f, "--in-place"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(f).includes("## Works cited"));
});

test("cli.apply.usage: unknown option, missing file and no input exit 2", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  const opt = runCli(["apply", f, "--frob", "-o", join(d, "o.md")]);
  assert.equal(opt.status, 2);
  assert.ok(opt.stderr.includes("--frob"), opt.stderr);
  const missing = runCli(["apply", join(d, "nope.md"), "-o", join(d, "o.md")]);
  assert.equal(missing.status, 2);
  assert.ok(missing.stderr.includes("nope.md"), missing.stderr);
  const none = runCli(["apply", "-o", join(d, "o.md")]);
  assert.equal(none.status, 2);
});

test("refs.docs-list: the bold heading and > n. lines become ## Works cited with [^n]: lines", () => {
  const d = scratch();
  const refs = [
    refLine(1, "First \\- title\\_x", "https://a.invalid/x"),
    "> 2. Second without comma [https\\://b.invalid/y](https://b.invalid/y)  ",
    "> 3. [Third as a link](https://c.invalid/z)  ",
  ];
  const f = write(d, "r.md", rawDoc(BODY, { refs }));
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(
    read(out),
    `# Title\n\nA claim.\n\n## Works cited\n\n[^1]: First - title_x, <https://a.invalid/x>\n[^2]: Second without comma, <https://b.invalid/y>\n[^3]: Third as a link, <https://c.invalid/z>\n`,
  );
});

test("refs.title-escapes: a title loses \\| \\# \\[ \\] \\( \\), keeps \\< before a letter", () => {
  const d = scratch();
  const refs = [refLine(1, "Cost \\| Blog \\#5 \\[PDF\\] \\(x\\) \\<T\\> \\<3")];
  const f = write(d, "r.md", rawDoc(BODY, { refs }));
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).includes("[^1]: Cost | Blog #5 [PDF] (x) \\<T> <3, <https://e1.invalid/p>"), read(out));
});

test("refs.url-parens: a link destination with escaped parentheses is one reference", () => {
  const d = scratch();
  const refs = [
    "> 1. Profile page, [https\\://a.invalid/f?r=%5Bq%5D(%2Fp\\_x)](https://a.invalid/f?r=%5Bq%5D\\(/p?id%3D~S\\))  ",
    "> 2. [Only link](https://b.invalid/y\\(1\\))  ",
  ];
  const f = write(d, "r.md", rawDoc(BODY, { refs }));
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).includes("[^1]: Profile page, <https://a.invalid/f?r=%5Bq%5D(/p?id%3D~S)>\n[^2]: Only link, <https://b.invalid/y(1)>\n"), read(out));
});

test("refs.body-quotes: > n. lines before the heading are body text and stay", () => {
  const d = scratch();
  const body = "# T\n\n> 1. a quoted list item\n> 2. another one\n\nText.\n";
  const f = write(d, "r.md", rawDoc(body));
  const out = join(d, "o.md");
  assert.equal(runCli(["apply", f, "-o", out]).status, 0);
  assert.ok(read(out).startsWith("# T\n\n> 1. a quoted list item\n> 2. another one\n\nText.\n"), read(out));
});

test("refs.stray: an unparsable line after the heading is a refusal naming it", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY, { refs: ["Alpha", "> 2. no link here"] }));
  const r = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("> 2. no link here"), r.stderr);
  assert.ok(!existsSync(join(d, "o.md")), "nothing written on refusal");
});

test("refs.missing: no reference list is a refusal that names --no-refs", () => {
  const d = scratch();
  const f = write(d, "r.md", "# T\n\nText.\n");
  const r = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("--no-refs"), r.stderr);
});

test("refs.no-refs: --no-refs cleans an export without a list", () => {
  const d = scratch();
  const f = write(d, "r.md", "# T\n\nText\\.\n");
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out, "--no-refs"]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(out), "# T\n\nText.\n");
});

test("cli.apply.idempotent: a second --in-place run says already clean and changes no byte", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  assert.equal(runCli(["apply", f, "--in-place"]).status, 0);
  const once = read(f);
  const r = runCli(["apply", f, "--in-place"]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("already clean"), r.stdout);
  assert.equal(read(f), once);
});

test("cli.apply.idempotent: -o of an already clean file still writes the output", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  assert.equal(runCli(["apply", f, "--in-place"]).status, 0);
  const out = join(d, "copy.md");
  assert.equal(runCli(["apply", f, "-o", out]).status, 0);
  assert.equal(read(out), read(f));
});

test("cli.apply.cite-options: --cite-style, --keep and gdr-clean.json next to the file", () => {
  const d = scratch();
  const refs = ["A", "B", "C", "D"];
  const f = write(d, "r.md", rawDoc("Zorbo3 and Foo2 and \\[Preprint\\]1 x\n", { refs }));
  const out = join(d, "o.md");
  assert.equal(runCli(["apply", f, "-o", out, "--keep", "Zorbo3", "--cite-style", "word"]).status, 0);
  assert.ok(read(out).startsWith("Zorbo3 and Foo[^2] and [Preprint][^1] x\n"), read(out));
  write(d, "gdr-clean.json", JSON.stringify({ keep: ["Foo2"] }));
  assert.equal(runCli(["apply", f, "-o", out]).status, 0);
  assert.ok(read(out).startsWith("Zorbo[^3] and Foo2 and"), read(out));
  const bad = runCli(["apply", f, "-o", out, "--cite-style", "bold"]);
  assert.equal(bad.status, 2);
  assert.ok(bad.stderr.includes("--cite-style"), bad.stderr);
});

// The global configuration (spec §Configuration, amendment 37). Each cli.config.* case sets and
// restores process.env.XDG_CONFIG_HOME around the run (the child inherits it); no env leakage.
function withXdg(dir, fn) {
  const prev = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prev;
  }
}

const globalKeep = (dir, tokens) => write(dir, "gdr-clean/gdr-clean.json", JSON.stringify({ keep: tokens }));

test("cli.config.global-keep: the global config's keep list is honoured", () => {
  const d = scratch();
  const xdg = scratch();
  globalKeep(xdg, ["Foo2"]);
  const f = write(d, "r.md", rawDoc("Foo2 and Zorbo3.\n", { refs: ["A", "B", "C"] }));
  const out = join(d, "o.md");
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).startsWith("Foo2 and Zorbo[^3]"), read(out));
});

test("cli.config.merge-order: keep extends global, then per-file, then the flag", () => {
  const d = scratch();
  const xdg = scratch();
  globalKeep(xdg, ["Foo2"]);
  write(d, "gdr-clean.json", JSON.stringify({ keep: ["Bar3"] }));
  const f = write(d, "r.md", rawDoc("Foo2 and Bar3 and Baz4.\n", { refs: ["A", "B", "C", "D", "E"] }));
  const out = join(d, "o.md");
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", out, "--keep", "Baz4"]));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).startsWith("Foo2 and Bar3 and Baz4.\n"), read(out));
});

test("cli.config.cite-style-precedence: flag, then per-file, then global, then auto", () => {
  const d = scratch();
  const xdg = scratch();
  write(xdg, "gdr-clean/gdr-clean.json", JSON.stringify({ citeStyle: "word" }));
  const f = write(d, "r.md", rawDoc(BODY, { refs: ["A", "B", "C"] }));
  const out = join(d, "o.md");
  const a = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(a.status, 0, a.stderr);
  assert.ok(a.stdout.includes("(requested word)"), a.stdout);
  write(d, "gdr-clean.json", JSON.stringify({ citeStyle: "tag" }));
  const b = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(b.status, 0, b.stderr);
  assert.ok(b.stdout.includes("(requested tag)"), b.stdout);
  const c = withXdg(xdg, () => runCli(["apply", f, "-o", out, "--cite-style", "auto"]));
  assert.equal(c.status, 0, c.stderr);
  assert.ok(c.stdout.includes("(requested auto)"), c.stdout);
});

test("cli.config.missing-is-default: a missing global file is the default, not an error", () => {
  const d = scratch();
  const xdg = scratch();
  const f = write(d, "r.md", rawDoc(BODY, { refs: ["A", "B", "C"] }));
  const out = join(d, "o.md");
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("(requested auto)"), r.stdout);
});

test("cli.config.global-invalid-json: invalid JSON in the global file is a usage error naming it", () => {
  const d = scratch();
  const xdg = scratch();
  write(xdg, "gdr-clean/gdr-clean.json", "{oops");
  const f = write(d, "r.md", rawDoc(BODY));
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", join(d, "o.md")]));
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes(join(xdg, "gdr-clean", "gdr-clean.json")), r.stderr);
});

test("cli.config.global-invalid-schema: a wrong schema is a usage error naming the file", () => {
  const d = scratch();
  const xdg = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  write(xdg, "gdr-clean/gdr-clean.json", JSON.stringify({ keep: "nope" }));
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", join(d, "o.md")]));
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes(join(xdg, "gdr-clean", "gdr-clean.json")), r.stderr);
  write(xdg, "gdr-clean/gdr-clean.json", JSON.stringify({ citeStyle: "bold" }));
  const s = withXdg(xdg, () => runCli(["apply", f, "-o", join(d, "o.md")]));
  assert.equal(s.status, 2, s.stderr);
  assert.ok(s.stderr.includes("citeStyle"), s.stderr);
});

test("cli.config.per-file-invalid: the same rule for the per-file file", () => {
  const d = scratch();
  const xdg = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  write(d, "gdr-clean.json", JSON.stringify({ keep: 3 }));
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", join(d, "o.md")]));
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes(join(d, "gdr-clean.json")), r.stderr);
  write(d, "gdr-clean.json", JSON.stringify({ citeStyle: "bold" }));
  const s = withXdg(xdg, () => runCli(["apply", f, "-o", join(d, "o.md")]));
  assert.equal(s.status, 2, s.stderr);
  assert.ok(s.stderr.includes("citeStyle"), s.stderr);
});

test("cli.config.home-fallback: an empty XDG_CONFIG_HOME reads ~/.config (the home directory of the run)", () => {
  const d = scratch();
  const home = scratch();
  write(home, ".config/gdr-clean/gdr-clean.json", JSON.stringify({ keep: ["Foo2"] }));
  const f = write(d, "r.md", rawDoc("Foo2 and Zorbo3.\n", { refs: ["A", "B", "C"] }));
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out], { env: { XDG_CONFIG_HOME: "", HOME: home } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(read(out).startsWith("Foo2 and Zorbo"), read(out));
});

test("cli.apply.overrides: <stem>.overrides.json next to the input, or in --work-dir; stale ones refuse", () => {
  const d = scratch();
  const f = write(d, "My Report.md", rawDoc("Under Apache 2.014 terms.\n", { refs: Array.from({ length: 20 }, (_, i) => `R${i}`) }));
  write(d, "my-report.overrides.json", JSON.stringify({ "Apache 2.014 ": "Apache 2.0[^14] " }));
  const out = join(d, "o.md");
  assert.equal(runCli(["apply", f, "-o", out]).status, 0);
  assert.ok(read(out).startsWith("Under Apache 2.0[^14] terms.\n"), read(out));
  write(d, "w/my-report.overrides.json", JSON.stringify({ "gone": "x" }));
  const stale = runCli(["apply", f, "-o", out, "--work-dir", join(d, "w")]);
  assert.equal(stale.status, 1);
  assert.ok(stale.stderr.includes("gone"), stale.stderr);
});

// The configuration's noRefs (spec §Configuration, amendment 44): the flag stands where given; the
// configuration decides per file, then globally, then false.
test("cli.config.norefs-per-file: a gdr-clean.json with noRefs true next to the files cleans an export without a list (amendment 44)", () => {
  const d = scratch();
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: true }));
  const f = write(d, "r.md", "# T\n\nText\\.\n");
  const out = join(d, "o.md");
  const rep = join(d, "r.json");
  const r = runCli(["apply", f, "-o", out, "--report", rep]);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(out), "# T\n\nText.\n");
  assert.ok(r.stdout.includes("no reference list (--no-refs): escapes and headings only"), r.stdout);
  assert.equal(JSON.parse(read(rep))[0].noRefs, true);
});

test("cli.config.norefs-global: the global noRefs applies without a per-file value; a per-file value stands first (amendment 44)", () => {
  const d = scratch();
  const xdg = scratch();
  write(xdg, "gdr-clean/gdr-clean.json", JSON.stringify({ noRefs: true }));
  const f = write(d, "r.md", "# T\n\nText\\.\n");
  const out = join(d, "o.md");
  const r = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(r.status, 0, r.stderr); // global true, no per-file value
  assert.equal(read(out), "# T\n\nText.\n");
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: false }));
  const r2 = withXdg(xdg, () => runCli(["apply", f, "-o", out]));
  assert.equal(r2.status, 1, r2.stderr); // per-file false stands first: the list is still missing
  assert.ok(r2.stderr.includes("--no-refs"), r2.stderr);
});

test("cli.config.norefs-flag-wins: --no-refs stands where given, over a per-file noRefs false (amendment 44)", () => {
  const d = scratch();
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: false }));
  const f = write(d, "r.md", "# T\n\nText\\.\n");
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out, "--no-refs"]);
  assert.equal(r.status, 0, r.stderr); // the flag given ⇒ no-refs on, the config decides only when the flag is absent
  assert.equal(read(out), "# T\n\nText.\n");
});

test("cli.config.norefs-bad-type: a non-boolean noRefs is a usage error naming the file (amendment 44)", () => {
  const d = scratch();
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: "yes" }));
  const f = write(d, "r.md", "# T\n\nText\\.\n");
  const r = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(r.status, 2, r.stderr);
  assert.ok(r.stderr.includes("gdr-clean.json"), r.stderr);
  assert.ok(r.stderr.includes('"noRefs" must be a boolean'), r.stderr);
});
