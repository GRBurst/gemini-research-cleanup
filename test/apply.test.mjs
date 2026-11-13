import { test } from "node:test";
import assert from "node:assert/strict";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, refLine, cleanRefs } from "./fixtures.mjs";

const BODY = "# Title\n\nA claim.\n";

test("cli.apply.mode: apply without -o, --out-dir, --in-place or --dry-run is a usage error", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc(BODY));
  const r = runCli(["apply", f]);
  assert.equal(r.status, 2);
  for (const flag of ["-o", "--out-dir", "--in-place", "--dry-run"]) assert.ok(r.stderr.includes(flag), r.stderr);
  assert.equal(read(f), rawDoc(BODY), "the input is untouched");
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
