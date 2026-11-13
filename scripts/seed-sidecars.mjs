#!/usr/bin/env node
// Turn the tables inside the three seed scripts (docs/seed/) into sidecar files:
//   <slug>.math.json       the formula transcriptions, one entry per image
//   <slug>.overrides.json  the hand-split fusions (a citation fused with a version number)
// The seed scripts run when imported, so their literals are read as text and evaluated alone.
// Usage: node scripts/seed-sidecars.mjs --out <dir> --originals <dir>
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { slugify, unescapeBody } from "../src/text.mjs";

const SEED = fileURLToPath(new URL("../docs/seed/", import.meta.url));
const USAGE = "usage: node scripts/seed-sidecars.mjs --out <dir> --originals <dir>";

/** The source of `const name = <literal>;`, found by counting brackets outside of strings. */
function literalSource(src, name) {
  const start = src.indexOf(`const ${name} = `);
  if (start < 0) throw new Error(`seed table ${name} not found`);
  let i = start + `const ${name} = `.length;
  const from = i;
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === "`") {
      for (i++; src[i] !== c; i++) if (src[i] === "\\" && c !== "`") i++;
    } else if ("{[(".includes(c)) depth++;
    else if ("}])".includes(c)) depth--;
    else if (c === ";" && depth === 0) return src.slice(from, i);
  }
  throw new Error(`seed table ${name} has no end`);
}

const table = (file, name) => new Function(`return (${literalSource(readFileSync(join(SEED, file), "utf8"), name)})`)();
const slugOfTitle = (title) => slugify(basename(title, extname(title)));

/** `$x$` -> {latex: "x"}; anything else is prose with a formula inside -> {text}. */
function entryOf(value, delimited) {
  if (!delimited) return { latex: value };
  const m = /^\$([^$]+)\$$/.exec(value);
  return m ? { latex: m[1] } : { text: value };
}

function mathTables() {
  const out = {};
  for (const file of ["clean-batch1.mjs", "clean-batch2.mjs"]) {
    for (const [title, rows] of Object.entries(table(file, "MATH"))) {
      out[slugOfTitle(title)] = Object.fromEntries(Object.entries(rows).map(([n, v]) => [n, entryOf(v, false)]));
    }
  }
  const batch3 = [
    ["MERGE_IMG", "autonomous-merge-pipeline-size-limits"],
    ["LOOP_IMG", "coding-agent-loop-harness-research"],
  ];
  for (const [name, slug] of batch3) {
    out[slug] = Object.fromEntries(
      Object.entries(table("clean-batch3.mjs", name)).map(([k, v]) => [k.replace(/^image/, ""), entryOf(v, true)]),
    );
  }
  return out;
}

/** [from, to] pairs of each seed script and the reports it cleaned. */
function overrideSets() {
  const batch1 = Object.keys(table("clean-batch1.mjs", "MATH")).map(slugOfTitle);
  return [
    { pairs: table("clean-batch1.mjs", "VERSIONS"), slugs: batch1 },
    { pairs: table("clean-batch3.mjs", "FUSIONS_MERGE"), slugs: ["autonomous-merge-pipeline-size-limits"] },
  ];
}

function main(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (argv[i] !== "--out" && argv[i] !== "--originals") return fail(2, `unknown option ${argv[i]}\n${USAGE}`);
    opts[argv[i].slice(2)] = argv[i + 1];
  }
  if (!opts.out || !opts.originals) return fail(2, USAGE);

  const originals = {};
  for (const f of readdirSync(opts.originals)) {
    if (extname(f) === ".md") originals[slugOfTitle(f)] = unescapeBody(readFileSync(join(opts.originals, f), "utf8"));
  }

  const math = mathTables();
  const overrides = {};
  for (const { pairs, slugs } of overrideSets()) {
    for (const [from, to] of pairs) {
      const holders = slugs.filter((s) => originals[s]?.includes(from));
      if (holders.length === 0) return fail(1, `no original holds the override key ${JSON.stringify(from)}`);
      for (const s of holders) (overrides[s] ??= {})[from] = to;
    }
  }

  mkdirSync(opts.out, { recursive: true });
  const put = (name, value) => writeFileSync(join(opts.out, name), `${JSON.stringify(value, null, 2)}\n`);
  for (const [slug, m] of Object.entries(math)) put(`${slug}.math.json`, m);
  for (const [slug, o] of Object.entries(overrides)) put(`${slug}.overrides.json`, o);
  return 0;
}

function fail(code, message) {
  process.stderr.write(`${message}\n`);
  return code;
}

process.exitCode = main(process.argv.slice(2));
