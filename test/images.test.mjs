import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cleanDocument } from "../src/clean.mjs";
import { runCli } from "./helpers.mjs";
import { scratch, write, read, existsSync, join, rawDoc, png, imageDefs, magickShim } from "./fixtures.mjs";

const BODY = "# T\n\nThe threshold ![][image1] is set; also ![][image2] and again ![][image1].\n\nLast ![][image3] line.\n";
const titles = ["Alpha", "Beta"];
const doc = (body = BODY, n = 3) => rawDoc(body, { refs: titles, defs: imageDefs(n) });

test("images.extract: decodes every image, writes math.json with contexts, says what is left to fill", () => {
  const d = scratch();
  const f = write(d, "My Report.md", doc());
  const r = runCli(["extract", f]);
  assert.equal(r.status, 0, r.stderr);
  for (const n of [1, 2, 3]) assert.ok(existsSync(join(d, "my-report.images", `image${n}.png`)), `image${n}.png`);
  assert.deepEqual(readFileSync(join(d, "my-report.images", "image2.png")), png(5, 3, 101));
  const math = JSON.parse(read(join(d, "my-report.math.json")));
  assert.deepEqual(Object.keys(math), ["1", "2", "3"]);
  assert.equal(math["1"].latex, "");
  assert.ok(math["1"].context.includes("The threshold ![][image1] is set"), math["1"].context);
  assert.ok(math["3"].context.includes("Last ![][image3] line"), math["3"].context);
  assert.ok(r.stdout.includes("3 left to fill"), r.stdout);
  assert.equal(read(f), doc(), "the input is untouched");
});

test("images.extract: a rerun keeps the filled entries and adds the missing ones", () => {
  const d = scratch();
  const f = write(d, "r.md", doc());
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "\\tau", context: "old" }, 9: { latex: "gone" } }));
  const r = runCli(["extract", f]);
  assert.equal(r.status, 0, r.stderr);
  const math = JSON.parse(read(join(d, "r.math.json")));
  assert.equal(math["1"].latex, "\\tau");
  assert.ok(math["1"].context.includes("threshold"), "the context is refreshed");
  assert.equal(math["2"].latex, "");
  assert.equal(math["9"], undefined, "an entry without an image is dropped");
  assert.ok(r.stdout.includes("2 left to fill"), r.stdout);
});

test("images.work-dir: --work-dir holds the sidecars, named by the slug of the input", () => {
  const d = scratch();
  const f = write(d, "Some Title.md", doc());
  assert.equal(runCli(["extract", f, "--work-dir", join(d, "w")]).status, 0);
  assert.ok(existsSync(join(d, "w", "some-title.math.json")));
  assert.ok(existsSync(join(d, "w", "some-title.images", "image1.png")));
  assert.ok(!existsSync(join(d, "some-title.math.json")));
});

test("images.sheet: with magick on PATH a labelled montage of all images is written", () => {
  const d = scratch();
  const f = write(d, "r.md", doc());
  const bin = magickShim(d);
  const r = runCli(["extract", f], { env: { PATH: bin } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(read(join(d, "r.images", "sheet.png")), "SHEET");
  const args = read(join(d, "magick.log")).trim().split("\n");
  assert.equal(args[0], "montage");
  assert.ok(args.includes("-label"), args.join(" "));
  for (const n of [1, 2, 3]) assert.ok(args.some((a) => a.endsWith(`image${n}.png`)), `image${n} in the montage`);
  assert.ok(r.stdout.includes("sheet.png"), r.stdout);
});

test("images.sheet: without magick no sheet is written and the run still succeeds", () => {
  const d = scratch();
  const f = write(d, "r.md", doc());
  const r = runCli(["extract", f], { env: { PATH: join(d, "empty") } });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!existsSync(join(d, "r.images", "sheet.png")));
  assert.ok(r.stdout.includes("magick"), r.stdout);
});

test("images.extract: a file without images writes nothing and says so", () => {
  const d = scratch();
  const f = write(d, "r.md", rawDoc("plain\n"));
  const r = runCli(["extract", f]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes("no images"), r.stdout);
  assert.ok(!existsSync(join(d, "r.math.json")));
});

test("images.refusal: an empty formula refuses and names every missing image", () => {
  const d = scratch();
  const f = write(d, "r.md", doc());
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "" }, 2: { latex: "x" }, 3: { latex: " " } }));
  const out = join(d, "o.md");
  const r = runCli(["apply", f, "-o", out]);
  assert.equal(r.status, 1);
  assert.ok(r.stderr.includes("image1") && r.stderr.includes("image3"), r.stderr);
  assert.ok(!r.stderr.includes("image2"), r.stderr);
  assert.ok(!existsSync(out));
});

test("images.refusal: no math.json at all, an image without an entry, delimiters in latex", () => {
  const d = scratch();
  const f = write(d, "r.md", doc());
  const none = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(none.status, 1);
  assert.ok(none.stderr.includes("extract"), none.stderr);
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "a" }, 2: { latex: "b" } }));
  const partial = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(partial.status, 1);
  assert.ok(partial.stderr.includes("image3"), partial.stderr);
  write(d, "r.math.json", JSON.stringify({ 1: { latex: "$a$" }, 2: { latex: "b" }, 3: { latex: "c" } }));
  const delim = runCli(["apply", f, "-o", join(d, "o.md")]);
  assert.equal(delim.status, 1);
  assert.ok(delim.stderr.includes("image1") && delim.stderr.includes("$"), delim.stderr);
});

test("images.apply: every use becomes $latex$, the definitions go", () => {
  const math = { 1: { latex: "\\tau" }, 2: { latex: "N \\geq 2" }, 3: { latex: "x_{i}" } };
  const r = cleanDocument(doc(), { math });
  assert.ok(r.ok, r.message);
  assert.ok(r.output.startsWith("# T\n\nThe threshold $\\tau$ is set; also $N \\geq 2$ and again $\\tau$.\n\nLast $x_{i}$ line.\n"), r.output);
  assert.ok(!r.output.includes("data:image") && !r.output.includes("![][image"), r.output);
});

test("images.text: an entry with text is inserted verbatim, not wrapped in $", () => {
  const body = "Price ![][image1] tokens) here.\n";
  const r = cleanDocument(doc(body, 1), { math: { 1: { text: "\\$0.10 Input ($\\le 100k$" } } });
  assert.ok(r.ok, r.message);
  assert.ok(r.output.startsWith("Price \\$0.10 Input ($\\le 100k$ tokens) here.\n"), r.output);
});

test("images.protect: formulas never meet the escape, dollar or citation rules", () => {
  const body = "Set ![][image1] and ![][image2] to ![][image3].\n";
  const math = { 1: { latex: "N5 \\!k2 5" }, 2: { latex: "\\$5.99 \\- a" }, 3: { latex: "p_{1}) 7" } };
  const r = cleanDocument(doc(body), { math });
  assert.ok(r.ok, r.message);
  assert.ok(r.output.startsWith("Set $N5 \\!k2 5$ and $\\$5.99 \\- a$ to $p_{1}) 7$.\n"), r.output);
});

test("images.glued: digits glued to a formula are a citation", () => {
  const body = "Value ![][image1]2. And (![][image2])1 here ![][image3]\n";
  const r = cleanDocument(doc(body), { math: { 1: { latex: "x" }, 2: { latex: "y" }, 3: { latex: "z" } } });
  assert.ok(r.ok, r.message);
  assert.ok(r.output.startsWith("Value $x$[^2]. And ($y$)[^1] here $z$\n"), r.output);
});

test("images.guard: private-use characters in the input are a refusal (the placeholders use them)", () => {
  const r = cleanDocument(rawDoc("text \uE000 here\n"));
  assert.equal(r.ok, false);
  assert.equal(r.code, "private-use");
});
