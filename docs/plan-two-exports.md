# Plan: two exports (a content export and a doc export)

Spec: `docs/spec.md` §Two exports, §Commands, §Citation styles, §Ambiguous digits, §Overrides, §The prose
check, §Done means (amendments 13–14). Branch `two-exports`, base `bf2b668`.

**motivation** — the same research can be exported twice: a **content export** (formulas stay as `$…$` /
`$$…$$` LaTeX, code in backticks, no citations, no works cited) and a **doc export** (formula images, glued
citations, `#### **Works cited**`, data-URI defs). Given both, `apply` cleans in one command with no
`math.json` and no vision step: the output body is the content export with `[^n]` footnotes inserted where the
doc export glues digits the content export lacks, and the works cited is the doc export's list, rewritten as in
doc-only mode. The content text is the oracle that decides which glued digit is a citation, without guessing.

**approach** — a new pure module `src/pair.mjs` (token streams, alignment walk, citation insertion) plus a new
pipeline function `cleanPair` in `src/clean.mjs` mirroring `cleanDocument`. The doc export is read for its
citation sites and reference list only (its images are never decoded); the content export is run through the
existing non-citation transform (escapes, headings, blank runs, `$`) with overrides, and `[^n]` markers are
inserted into that transformed text at offsets taken from a token walk. The doc-only pipeline is untouched;
without a pair every existing test stays green byte-for-byte.

## Decisions made

| choice | rationale | alternative rejected and why |
| --- | --- | --- |
| new module `src/pair.mjs`; pipeline fn `cleanPair` in `src/clean.mjs` | alignment/insertion is a distinct concern with its own markers; the pipeline sits next to `cleanDocument` to reuse `splitReferences`, `refDef`, `gluedSites`, `lintText`, `proseDrift` | a second CLI command (rejected: the spec says `apply --text` / auto-pair, one command) |
| align the **raw** doc body against the **transformed** content (override applied) | the doc's file line numbers are exact; the insertion lands in the text that actually becomes the output; the token stream is invariant under the non-citation transform (property P1), so one walk serves both | transform the doc too (line numbers drift after `collapseBlanks`); raw-raw with offset mapping (a second mapping layer the spec does not need) |
| match forms for a doc run token D vs content run token C (D ≠ C): site `D = stem + digits(1–4) + suffix`, `C = stem + suffix`, C holds no digit; already-cited `D = stem + digits + suffix`, `C = stem + [^digits] + suffix` (same digits) | the spec's own override example `{"cost": "cost[^11]"}` only works if an owner-asserted `[^n]` in the content absorbs the doc's digits; the no-digit guard never guesses on version-like names | literal "content plus trailing digits" with no guard (would convert digits glued to currency); no already-cited form (would make the spec's override example dead) — see open question 3 |
| a citation glued to a formula image (`![][imageN]28` in the doc) refuses: the digit run is an extra doc token | the spec's match relation has no form for it and the token design keeps the image a single token; the tool never guesses | an image-plus-digits site form inserting after the math span — plausible, but beyond the spec's letter; open question 1 |
| a doc math span matches any content math span ("both are math spans", no text equality) | the spec's words; parallels image↔math (a doc span can be mangled text the content holds as clean LaTeX) | requiring equality — would refuse doc exports whose short spans were mangled by the docx conversion; open question 6 |
| `[^n]` markers: reuse G (U+E002/U+E003) and T (U+E004/U+E005) from `cite.mjs`; new P pair U+E008/U+E009 carrying the original `[cite: …]` text | G/T undo rules differ per mode (pair undo deletes; doc-only undo restores digits), so the undo is a pair-specific function; P needs the payload because the in-place group must come back in the paired prose check | a fresh marker pair for everything (four new code points for two that already exist) |
| out-of-range run (digits > number of references) refuses, naming the site and the fix; the dangling check then applies uniformly to the final body | spec: "refuses and is named in the report; the fix is an override in the content text or in the source"; uniform dangling keeps "every footnote number is a reference" (Done means) | exempting override-produced `[^n]` from dangling — would allow footnotes with no reference |
| overrides load for the **doc** stem (`<doc-stem>.overrides.json`, `--work-dir` honoured); applied to the content transform and to the `[^n]:` lines; a key matching nothing is stale | the doc is the input (the report's `file`); the existing override rule already covers both texts | loading for the content stem — a second sidecar convention for one feature |
| `gdr-clean.json` (`keep`) is not loaded in pair mode | `keep` exists for the style-based citation pass, which a pair does not run | loading it — would make a pair refuse on an irrelevant file |
| `--no-refs` + a pair is a usage error | a pair always cites from the doc export's reference list; a doc without a list is handled by `nrefs = 0` (body-only output when the doc has no sites, refusal when it does) | honouring `--no-refs` silently — two ways to say the same thing |
| dry-run for a pair prints the unified diff of the **content export** against the output (header `--- <content>` / `+++ <content> (cleaned)`) | the output body derives from the content export; that is the diff that proves "footnotes only" | diffing the doc export — the diff would be dominated by images and escapes, not by the tool's work |
| report: `file` = doc export, `paired` = content export (as given on the command line), `cite: {requested: "paired", used: "paired"}`, converted sites carry **doc** line numbers | spec §Two exports and §Commands | doc line numbers in a separate field — duplicates information |

## Files to read first

- `docs/spec.md` — §Two exports, §The prose check, §Overrides, §Commands, §Done means
- `src/clean.mjs` — `cleanDocument`: the pipeline shape, override bookkeeping, report object
- `src/cite.mjs` — marker conventions (G/T), `protect`, `finalize`, how converted/ambiguous entries are built
- `src/text.mjs` — `unescapeBody`, `debold`, `collapseBlanks`, `escapeDollars` (the non-citation transform)
- `src/refs.mjs` — `splitReferences`, `parseRefLine`, `refDef`, `WORKS_CITED_RAW`
- `src/prose.mjs` — `undoCitations`, `proseDrift`
- `src/args.mjs`, `src/apply.mjs`, `src/cli.mjs` — option parsing, per-file loop, usage text
- `src/sidecars.mjs`, `src/context.mjs`, `src/glued.mjs`, `src/lint.mjs` — stems, marker-safe slices, report passes
- `test/fixtures.mjs`, `test/helpers.mjs`, `test/structure.test.mjs`, `test/apply.test.mjs`, `test/dryrun.test.mjs` — scratch dirs, `rawDoc`/`refLine`/`imageDefs`, `runCli` idioms

## Type checking strategy

No typechecker: plain JS, no npm dependencies (AGENTS.md). The check is the unit suite
(`node --test test/*.test.mjs`); it is expected to reject broken alignment (a mismatched pair must refuse,
not emit), a wrong insertion offset (the paired prose check must drift), and any doc-only behaviour change
(all existing tests must stay green). JSDoc comments on the new functions state the shapes.

## Testing strategy

- **unit (pure functions, direct import)**: `tokenize` (T1), `align` (T2–T4), `buildPairBody` (T5) — the
  alignment oracle and insertion are the heart of the feature and are tested without I/O.
- **pipeline (`cleanPair`, no I/O)**: T6–T7 — transform + alignment + refs + report + refusals, exact-output
  assertions on synthetic pairs.
- **CLI (subprocess via `runCli`)**: T8–T9 — `--text`, usage errors, auto-pairing, `--report` JSON, dry-run.
- **property**: token-stream invariance under the non-citation transform (P1, T1); determinism (P2, T10);
  paired prose (P3, T5/T6).
- **acceptance (manual, not a check)**: a real pair from an export — the owner runs `apply --text` and checks
  Done means §pair by eye. The untracked pair already in `research/` of the main checkout is the first
  candidate (never copy its text into fixtures or this plan).
- **nix checks** (`unit`, `leak`, `leak-selftest`, `format`): one capped `nix build` each, run by the owner
  after the branch lands (slow; not part of the per-task loop here). The leak check scans every tracked file,
  including this plan: no e-mail addresses, no `/home/<name>`, no private/Tailscale addresses, no LAN host
  URLs; fixtures use the user `u` and hosts `localhost`, `*.invalid` or one letter.

## Scenario coverage

| spec scenario | executed by |
| --- | --- |
| pairing `apply --text <content> <doc> -o …`, exactly one input | T8 `cli.pair.text-usage` |
| `--text` naming the input itself → usage error (exit 2) | T8 `cli.pair.text-usage` |
| `--text` with several inputs → usage error | T8 `cli.pair.text-usage` |
| automatic pair when the input ends `.docx.md` and the same name minus `.docx` sits next to it | T9 `cli.pair.auto` |
| without a pair, doc-only mode unchanged (byte-for-byte) | T9 `cli.pair.docx-alone` + the entire pre-existing suite |
| output body is the content export (LaTeX, code, prose, own tables/notes) | T6 `pair.clean.happy` (exact output) |
| images not decoded; no `math.json` required; no `extract` needed | T6 `pair.clean.happy` (the pair carries data-URI defs and no sidecar) |
| token: math span `$…$`/`$$…$$` (a `$` not before a digit, paired with the next such `$`; display may hold inner whitespace, one token); currency `$5.99` not math | T1 `pair.tokenize.math` |
| token: image reference `![][imageN]` | T1 `pair.tokenize.tokens` |
| token: run after removing escapes, `**`, backticks | T1 `pair.tokenize.tokens` |
| token: table rule line is one token | T1 `pair.tokenize.rule` |
| match: equal token; content plus 1–4 digits (citation site); both math spans; image↔math | T2 `pair.align.matches` |
| the doc works-cited section (heading to EOF, incl. data-URI lines) is skipped | T6 `pair.clean.happy` (defs after the heading never reach the walk) |
| refusal: extra, missing or different token; trailing run of 5+ digits; first difference with line and context in both files | T4 `pair.align.refusals`, T7 `pair.clean.alignment-refusal` |
| insertion after the word, before trailing punctuation (`surcharge1.` → `surcharge[^1].`); the run is one citation (`119` → `[^119]`) | T2 `pair.align.matches`, T5 `pair.insert.sites`, T6 `pair.clean.happy` |
| out-of-range run refuses and is named; fix named (override in the content text or in the source) | T5 `pair.insert.out-of-range`, T7 `pair.clean.alignment-refusal` |
| `[cite: a, b]` without a content counterpart → `[^a][^b]` after the preceding token | T3 `pair.align.groups`, T6 `pair.clean.happy-group` |
| `[cite: a, b]` held by the content → converted in place as in doc-only mode | T3 `pair.align.groups` (in-place case, incl. the in-range guard) |
| works cited from the doc list, rewritten `## Works cited` + `[^n]:` lines, appended after the content body | T6 `pair.clean.happy` |
| deterministic: same pair → same output; second run on the same pair gives the same output | T10 `pair.deterministic` |
| `--dry-run` for a pair: diff of the content export against the output | T9 `cli.pair.dry-run` |
| report: `file` = doc, `paired` field, references/cited/uncited/dangling from the doc, converted sites with doc line numbers, out-of-range named, lint over the output | T8 `cli.pair.report`, T6 `pair.clean.happy`, T5 `pair.insert.out-of-range` |
| paired prose check: output body minus every inserted `[^n]` equals the non-citation transform of the content (overrides applied); the works-cited block is not part of the check | T5 `pair.insert.prose-check`, T6 `pair.clean.happy` |
| usage text names `--text` | T8 `cli.pair.usage-text` (+ the extended `cli.help.options`) |
| README names the pair as the one-command path | T10 `readme.pair` |
| version 0.2.0 | T10 (package.json) |

## Properties

- **P1 (token invariance)**: `∀t` in the synthetic corpus: `tokenize(t).map((x) => x.type + x.text) ===
  tokenize(escapeDollars(collapseBlanks(debold(unescapeBody(t))))).map(same)`. Derives the expectation from the
  transform itself; survives new fixture files. (Pins nothing.)
- **P2 (determinism)**: `∀(d, c)` synthetic pair: `cleanPair(d, c, o).output === cleanPair(d, c, o).output`
  (pure re-run) and two `runCli` invocations write byte-identical files.
- **P3 (paired prose)**: for every pair fixture: `undoPair(marked) === contentT`, where `marked` is the text
  `buildPairBody` produced and `contentT` the override-applied transform — the check the pipeline runs, stated
  over values.
- **P4 (footnotes only)**: for the canonical pair: the output body minus exactly the inserted `[^n]`/converted
  groups equals `contentT` (asserted by re-deriving the expected string in the test, not by regex over the
  output).
- **P5 (doc-only regression)**: every pre-existing test passes unchanged — the guard that "without a pair the
  input runs in the doc-only mode above, unchanged".

## Planted violations

The executable check here is the unit suite; each refusing behaviour is planted red once before its GREEN, and
seen fail. The nix `leak`/`format` checks are not run in this worktree (slow builds are out of the loop); the
leak discipline above is the stand-in, verified by the owner's check run.

| behaviour | violation planted | must FAIL as | box |
| --- | --- | --- | --- |
| alignment refusal (T4) | a doc token absent from the content (`alpha` vs `beta`); a 5-digit run (`word56789.` vs `word.`) | the RED of `pair.align.refusals` before `align` returns refusals; after GREEN, delete the 5-digit guard for one run and watch the same test fail | ☐ |
| out-of-range refusal (T5) | a site `120` against 119 references | RED of `pair.insert.out-of-range`; after GREEN, drop the range test in `buildPairBody` for one run and watch it fail | ☐ |
| paired prose check (T5/T6) | mutate the insertion to drop the suffix handling (`stays[^3].` becomes `stays.[^3]`) | `pair.insert.prose-check` / `pair.clean.happy` must fail with `prose-drift` | ☐ |
| usage errors (T8) | `--text` with two inputs; `--text` naming the input | RED of `cli.pair.text-usage` before the validation exists (the option is even unknown to `parseArgs`) | ☐ |
| stale override in a pair (T7) | an override key absent from both the content and the ref lines | RED of `pair.clean.stale` before `cleanPair` counts matches | ☐ |

## Coverage gap

- **A real pair**: the synthetic fixtures pin the token shapes, but a real export's docx conversion has mangled
  lines the spec does not name (see open question 4). The owner runs the tool on the real pair and reads the
  report; nothing here exercises it.
- **Display math that wraps across many lines and mixed inline/display density** beyond the fixture's one
  display span: the tokenizer rule is property-tested (P1) but the real density is unverified.
- **`--out-dir`/`--in-place` for a pair** share `targetOf` with doc-only (covered by that code path's tests),
  but no pair-specific out-dir test is planned; the happy path uses `-o`.
- **CRLF real pairs**: the doc-only CRLF tests cover normalization; the pair reuses `normalizeEol` first thing
  (no dedicated pair CRLF test).

## Snippets

### Canonical synthetic pair (shared by T6–T10; leak-safe)

```js
// test/fixtures.mjs — added
/** A content export: the body as-is (LaTeX, code, tables, notes; no citations, no works cited). */
export const rawContent = (body) => `${body.replace(/\n+$/, "")}\n`;

/** A matching pair: `content` and `doc` are the two exports of one report; the doc side gets the
 *  bold-heading/works-cited/data-URI shell of `rawDoc`. */
export function rawPair({ content, doc, refs = ["Alpha"], images = 0 }) {
  return { content: rawContent(content), doc: rawDoc(doc, { refs, defs: imageDefs(images) }) };
}
```

```js
// the canonical bodies (in test/pair.test.mjs, reused by the pipeline/CLI tests)
const C = [
  "# Title", "",
  "The surcharge is $8.00 and the rate is $x = y$ while the cap is $0.05.", "",
  "| a | b |",
  "| - | - |",
  "| one | two |", "",
  "See `a b` for the rest.", "",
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
  "![][image2]", "",
  "A trailing note stays3.",
].join("\n");

const pair = rawPair({ content: C, doc: D, refs: ["Alpha", "Beta", "Gamma"], images: 2 });
```

Expected cleaned output (T6 pins it exactly):

```
# Title

The surcharge is \$8.00 and the rate is $x = y$ while the cap is \$0.05.

| a | b |
| - | - |
| one[^2] | two |

See `a b` for the rest.

$$
E = m c^2
$$

A trailing note stays[^3].

## Works cited

[^1]: Alpha, <https://e1.invalid/p>
[^2]: Beta, <https://e2.invalid/p>
[^3]: Gamma, <https://e3.invalid/p>
```

Alignment trace of the canonical pair: `#`/`Title` equal (the `**` is stripped); `$8.00` and `$0.05.` equal
(the doc's `\$…` escapes are removed token-wise); `image1` ↔ math `$x = y$`; `image2` ↔ display span
`$$\nE = m c^2\n$$` (one token across the newline); table rule line one token each side; `one2` → site
(stem `one`, digits `2`, doc line 7); `stays3.` → site (stem `stays`, digits `3`, suffix `.`, doc line 13);
`a b` (backticks stripped in the content) equal.

### `src/pair.mjs`

```js
// Token streams and the alignment oracle for a content+doc pair. Pure.

export const PAIR_OPEN = "\uE008"; // in-place [cite: …] marker: carries the original group text
export const PAIR_CLOSE = "\uE009";
export const PRIVATE_USE = /[\uE000-\uE009]/; // cleanPair and cleanDocument reject inputs holding these

/**
 * Tokenize one export (EOL-normalized). Escapes, `**` and backticks are removed token-wise; offsets and
 * lines refer to the given text.
 * @returns {{tokens: {type: "math"|"image"|"cite"|"rule"|"run", text: string, start: number,
 *                    end: number, line: number, display?: boolean, n?: number, ids?: number[]}[]}}
 */
export function tokenize(text) { /* see walk below */ }

// walk:
//   chars: {ch, off}[]  — `\x` contributes x (escape removed); `*` and backtick are dropped; everything else
//     contributes itself. A math span may span lines (display), so the walk is over chars, not lines.
//   at position k (ch non-whitespace):
//     table rule: ch is the first non-whitespace of its raw line, the raw line matches /^[\s|:\-]+$/ and
//       contains "-"  → one {type:"rule"} token for the trimmed line
//     image: the source at off matches /^!\[\]\[image(\d+)\]/  → {type:"image", n}
//     cite: the chars from k read `[cite: ?(\d{1,3}(?:, ?\d{1,3})*) ?\]`  → {type:"cite", ids}
//     math: ch === "$" and the next ch is not a digit:
//       display = next ch is "$"; close at the next "$" "$" (display) or the next "$" not before a digit
//       (inline); no close → the rest is a run token. Span text keeps inner whitespace: one token.
//     run: maximal non-whitespace chars → {type:"run", text}
//   line of a token = 1 + newlines before `start` (1-based, the file's line after normalizeEol).

/**
 * Walk the doc token stream against the content token stream.
 * @returns {
 *   { ok: true, sites: {n: string, stemLen: number, contentIndex: number, docLine: number, docToken: string}[],
 *     groups: {ids: number[], group: string, contentIndex: number, docLine: number}[],
 *     inserts: {ids: number[], group: string, afterIndex: number, docLine: number, docToken: string}[],
 *     formulas: {n: number, docLine: number}[] }
 * | { ok: false, code: "alignment", reason: string, docIndex: number, contentIndex: number,
 *     docLine: number, contentLine: number } }
 */
export function align(docTokens, contentTokens) { /* see relation below */ }

// match relation (i over doc, j over content; advance both on a match):
//   (image, math)                       → formulas entry; advance both
//   (math,  math)                       → advance both            ("both are math spans", no equality)
//   (rule,  rule)                       → equal: advance; else refuse "different token"
//   (cite,  cite same ids)              → groups entry (in place); advance both
//   (cite,  other)                      → inserts entry with afterIndex = j - 1; advance doc only
//                                         (j === 0 → refuse "a cite group with no preceding token")
//   (run,   run):
//     equal                             → advance
//     else, with D' = doc[i+1], D'' = doc[i+2], and C = content[j]:
//       site:  D = stem + digits(1–4) + suffix, C = stem + suffix, C holds no digit
//                                                      → sites entry; advance both
//       long:  the trailing digit run is 5+ digits with C = stem + suffix (no digit in C)
//                                                      → refuse "trailing run of 5+ digits"
//       group: doc[i+1] is a cite group, C starts with D, P = C.slice(D.length) is non-empty, holds no
//              digit, and (D' is absent or D'.text === P) → inserts entry (afterIndex = j, the stem is D)
//              recorded as {…, stemLen: D.length, afterContentIndex: j}; advance doc past the group and
//              D' (i += 2, or i += 1 when D' is absent), advance both (j += 1)
//       already-cited: C = stem + [^d] + P, D = stem + d + P (d 1–4 digits, P holds no digit, the rest of
//              C outside [^d] holds no digit) → advance both, no insertion
//     else                              → refuse "different token"
//   anything else (incl. run↔math, image↔run, run↔cite) → refuse "different token"
// end: i < doc.length → refuse "extra doc token"; j < content.length → refuse "extra content token"
// A (cite, other) whose content token C = D + P (P non-empty, no digit) with the doc exhausted after the
// group is the (cite, other) case with afterIndex = j - 1 and j not advanced — the same rule covers a
// group at the end of the doc body.
```

Insertion (T5):

```js
/**
 * Insert the pair's citation markers into the transformed content text.
 * @returns {
 *   { ok: true, marked: string,
 *     converted: {n: number, kind: "paired"|"group"|"cite-group", line: number, token: string,
 *                 context: string}[] }
 * | { ok: false, code: "out-of-range", message: string } }
 */
export function buildPairBody(contentT, contentTokens, al, { nrefs, docText }) { /* … */ }

//   refuse first, naming: `out-of-range citation: doc line ${docLine} glues ${n} but the list has
//   ${nrefs} references; fix: an override in the content text ({"<stem>": "<stem>[^${n}]"}) or in the
//   source`
//   insert right-to-left by offset into contentT:
//     site (al.sites):        contentTokens[j].start + stemLen  → G marker  \uE002<n>\uE003
//     group (al.groups):      contentTokens[j].start..end       → P marker  \uE008<group text>\uE009
//     insert (al.inserts):    end of contentTokens[afterIndex]  → T markers \uE004<id>\uE005 per id
//   context: 25 chars of docText before the doc token + the token + 5 after, whitespace runs collapsed
//   (same shape as cite.mjs `context`).

export const undoPair = (s) =>
  s.replace(/\uE002(\d+)\uE003/g, "").replace(/\uE004(\d+)\uE005/g, "").replace(/\uE008([^\uE009]*)\uE009/g, "$1");
export const finalizePair = (s) =>
  s.replace(/\uE002(\d+)\uE003|\uE004(\d+)\uE005/g, (_, g, t) => `[^${g ?? t}]`)
   .replace(/\uE008(\[cite: [^\uE009]*)\uE009/g, (_, group) =>
       group.match(/\d+/g).map((n) => `[^${n}]`).join(""));
// paired prose check: proseDrift(contentT, undoPair(marked)) — null is ok (the appended works-cited block
// is built afterwards and is not part of the check).
```

In-place group in-range guard: an in-place group converts only when every id ≤ nrefs (doc-only behaviour,
`cite.mjs` `CITE_TAG_RE`); otherwise the group text stays in the body untouched (no marker, no converted
entry).

### `cleanPair` (in `src/clean.mjs`)

```js
/**
 * The paired pipeline: doc export (citations + reference list) and content export (the text).
 * @returns {{ok: true, output: string, report: object} | {ok: false, code: string, message: string}}
 */
export function cleanPair(docRaw, contentRaw, { overrides = {} } = {}) {
  // 1  doc = normalizeEol(docRaw); PRIVATE_USE on both inputs → refuse("private-use", …)
  // 2  split = splitReferences(doc)            // stray-refs / duplicate-ref refusals, as doc-only
  // 3  rawC = normalizeEol(contentRaw)
  // 4  c = unescapeBody(rawC); c = overridden(c); c = escapeDollars(collapseBlanks(debold(c)))
  //       (overrides applied to the unescaped content text, as in doc-only; matches are counted here)
  // 5  docTok  = tokenize(split.body)          // the raw doc body: file line numbers for the report
  //     conRawT = tokenize(rawC)               // the raw content: file line numbers for refusal messages
  //     conT    = tokenize(c)                  // the transformed content: insertion offsets
  //       (property P1: conRawT and conT have identical (type, text) sequences)
  // 6  al = align(docTok, conT)
  //     refusal → refuse("alignment", `alignment failed: ${reason} at doc line ${docLine} vs content
  //            line ${contentLine}: doc ${JSON.stringify(docToken)} …context… | content
  //            ${JSON.stringify(conToken)} …context…`)  // 25 chars of context in each source text
  // 7  nrefs = split.refs === null ? 0 : split.refs.length
  //     built = buildPairBody(c, conT, al, { nrefs, docText: split.body })   // out-of-range refusal
  // 8  drift = proseDrift(c, undoPair(built.marked)) → refuse("prose-drift", …first drift position…)
  // 9  body = finalizePair(built.marked) with trailing newlines reduced to one "\n"
  // 10 citedIds = sorted unique [^n] in body; refIds = (split.refs ?? []).map(r => r.n)
  //     dangling = citedIds − refIds → refuse("dangling-citation", …as doc-only…)
  // 11 defs = (split.refs ?? []).map((r) => overridden(refDef(r))); a key with 0 matches over content +
  //     defs → refuse("stale-override", …)
  // 12 output = split.refs ? `${body}\n\n## Works cited\n\n${defs.join("\n")}\n` : body
  // 13 report = { noRefs: split.refs === null, references, cited: citedIds, uncited, dangling: [],
  //     cite: {requested: "paired", used: "paired"}, converted: built.converted, ambiguous: [],
  //     overrides: [{from, to, matches}], glued: gluedSites(body), lint: lintText(output), prose: {ok: true} }
}
```

`cleanDocument`'s private-use regex becomes `PRIVATE_USE` (the two extra code points are markers the tool
uses internally, so an input holding them is refused too). `context.mjs` `PAIRS` gains `["\uE008", "\uE009"]`.
`text.mjs` gains `export const nonCitationTransform = (t) => escapeDollars(collapseBlanks(debold(unescapeBody(t))));`
(used by property P1; `cleanPair` keeps the override-applied spelling inline, step 4).

### CLI (`src/args.mjs`, `src/apply.mjs`, `src/cli.mjs`)

```js
// args.mjs OPTIONS
"--text": { key: "text", value: true },
```

```
// apply.mjs, after the existing validation (all exit 2 via usage()):
opts.text && files.length !== 1            → "--text names the content export paired with the single doc
                                             export input; give exactly one input"
textPath = resolve(cwd, opts.text)
!existsSync(textPath)                      → `no such file: ${opts.text}`
textPath === inputPath                     → "--text names the input itself; the content export is a
                                             different file"
opts.text && opts.noRefs                   → "--no-refs does not apply to a pair: the doc export's
                                             reference list is used"
// per input (auto-pair, when opts.text is absent):
base = basename(f); if base.endsWith(".docx.md") → neighbor = join(dirname(f), base.slice(0, base.length - 8) + ".md");
if existsSync(neighbor) → paired input (content = neighbor)
// paired input: no config, no math.json; overrides from sidecarPath(workDir, stemOf(f), ".overrides.json")
//   result = cleanPair(read(docPath), read(textPath), { overrides: overrides.value })
//   refusal: `gdr-clean: ${f}: ${message}`; reports.push({ file: f, refused: { code, message } }); status 1
//   success: io.stdout(formatReport(f, { paired: textGiven, ...result.report }));
//     reports.push({ file: f, paired: textGiven, ...result.report });
//   dry-run: unifiedDiff(normalizeEol(rawContentText), result.output), header
//     `--- ${textGiven}` / `+++ ${textGiven} (cleaned)` ("no changes" when empty)
// report JSON entry: { file: f (the doc as given), paired: <content as given>, …report }
```

`formatReport` gains one line when `r.paired` is present: `paired with: ${r.paired} (content export)`.

Usage text (`src/cli.mjs`), in the apply options block:

```
           --text <file>      pair: the content export for the single doc export input — no math.json, no
                              vision step (also found automatically: X.md next to X.docx.md)
```

### README (T10)

A new section after "Workflow" (the two-phase path keeps its steps; the pair is the one-command path):

```
## Two exports: one command

If you exported the research twice — a **content export** (formulas as LaTeX, code in backticks, no
citations, no works cited) and a **doc export** (the raw format) — the pair needs no `math.json` and no
vision step; the content text decides which glued digit is a citation.

    gdr-clean apply "My Report.docx.md" -o my-report.md              # with "My Report.md" next to it
    gdr-clean apply --text "My Report.md" "My Report.docx.md" -o my-report.md

The output body is the content export with `[^n]` footnotes where the doc export glues digits; the works
cited is the doc export's list. The doc export's images are not decoded, and the prose check proves that
only footnotes changed. A token the two exports disagree on is a refusal that names the first difference
in both files.
```

Plus `package.json`: `"version": "0.2.0"`.

## Tasks

One task = one commit = one RED→GREEN→CLEAN step. Check command for every task: `node --test test/*.test.mjs`
(all green before the commit). Existing tests are preserved; `cli.help.options` (test/cli.test.mjs) is the only
pre-existing test that changes: its option list gains `"--text"` because the usage text names the new option
(T8). All tasks start at status **pending**. Commits: `git -c commit.gpgsign=false commit`.

### T1 — token stream (status: pending)

- **goal**: `tokenize` produces math / image / cite / rule / run tokens with offsets and file lines; the
  token stream is invariant under the non-citation transform.
- **files**: `src/pair.mjs` (new), `src/text.mjs` (+`nonCitationTransform`), `test/pair.test.mjs` (new),
  `test/properties.test.mjs` (+1 test).
- **RED (write first)**: in `test/pair.test.mjs` —
  - `pair.tokenize.math`: inline `$x = y$`; display `$$\nE = m c^2\n$$` is one token with `display: true`;
    `$5.99` and `\$5` are runs, not math; an unclosed `$` falls back to a run.
  - `pair.tokenize.tokens`: `![][image7]` is one image token (`n: 7`); `models12.` is a run; `**bold**12`
    and `` `a b` `` lose their markers token-wise; `\[cite: 5, 11\]` is one cite token with
    `ids: [5, 11]`; a table rule line `| - | :-- |` is one rule token; line numbers match the file (1-based,
    including a display span that starts on one line and closes on a later one).
  - in `test/properties.test.mjs` — `properties.tokens-invariant`: for every text in a small synthetic
    corpus (the plain/crlf fixtures plus one with a table rule, an escaped pipe, `$5.99`, a bold heading),
    `tokenize(t)` and `tokenize(nonCitationTransform(t))` yield identical `(type, text)` sequences.
  - **expected RED**: `Cannot find module '…/src/pair.mjs'` (the new tests fail to load); everything else
    green.
- **GREEN**: implement `tokenize` per the snippet; add `nonCitationTransform` to `text.mjs`.
- **CLEAN**: suite green.
- **commit**: `two exports: token stream (math spans, image refs, cite groups, table rules, runs)`

### T2 — alignment: the match walk (status: pending)

- **goal**: `align` walks two token streams and records matches and citation sites; it does not refuse yet
  except structurally impossible input is out of scope here — the success path and its bookkeeping.
- **files**: `src/pair.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.align.matches`:
  - equal runs advance (incl. `$8.00` vs the escaped `\$8\.00` form via `tokenize` of both raw strings);
  - a site with empty suffix (`one2` vs `one`), with a punctuation suffix (`stays3.` vs `stays.`), 4-digit
    runs (`surcharge119.` vs `surcharge.`), after a `)` (`latency)4` vs `latency)`);
  - image↔math (any display/inline span) and math↔math advance without recording a site;
  - rule↔rule equal advances;
  - both streams exhausted → `ok: true` with the right `sites`/`formulas` entries (doc line numbers from the
    doc tokens).
  - **expected RED**: `align` is not exported (tests fail on the missing function).
- **GREEN**: implement the walk's match forms per the snippet (no cite handling yet: a cite token on either
  side refuses "different token" until T3; the end-of-stream check returns `ok: false` "extra doc token" /
  "extra content token" already, since it is part of the walk).
- **CLEAN**: suite green.
- **commit**: `two exports: alignment walk (equal tokens, citation sites, image-to-math pairs)`

### T3 — alignment: cite groups (status: pending)

- **goal**: a `[cite: a, b]` in the doc is handled in all four shapes: in place (content holds the same
  literal group), after the preceding token (mid-sentence), absorbing the content's trailing punctuation
  (`fact [cite: 1, 3].` vs `fact.`), and at the end of the doc body.
- **files**: `src/pair.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.align.groups`:
  - in place: doc and content both hold `Fact [cite: 1, 3] more` → a `groups` entry, both advance;
  - mid-sentence: doc `Fact [cite: 1, 3] more`, content `Fact more` → an `inserts` entry with
    `afterIndex` at `Fact`;
  - suffix absorption: doc `Fact [cite: 1, 3].` content `Fact.` → an `inserts` entry with
    `stemLen` on `Fact` (the walk consumes the group and the `.` together);
  - end of doc body: doc `Fact [cite: 1, 3]` content `Fact` → an `inserts` entry;
  - the in-range guard is the caller's (asserted in T5): `align` records the group regardless of range.
  - **expected RED**: the cite branch still refuses "different token".
- **GREEN**: implement the cite branch and the group-aware run lookahead per the snippet.
- **CLEAN**: suite green.
- **commit**: `two exports: alignment cite groups (in place, after the preceding token, suffix absorption)`

### T4 — alignment: refusals (status: pending)

- **goal**: every other difference refuses with the first difference, the reason, and the line in both
  streams (context is composed by `cleanPair` in T7).
- **files**: `src/pair.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.align.refusals`:
  - different token (`alpha` vs `beta`) → `ok: false`, `reason: "different token"`, `docIndex`/`contentIndex`
    at the first difference;
  - trailing run of 5+ digits (`word56789.` vs `word.`) → `reason: "trailing run of 5+ digits"`;
  - extra doc token / extra content token at the end → the matching reasons;
  - type mismatches refuse (run vs math, image vs run, run vs cite on the content side);
  - a doc cite group as the first token (no preceding token) → `reason: "a cite group with no preceding
    token"`;
  - a content token holding a digit where the doc gludes none, and the no-digit guard (`Qwen3`-vs-`Qwen`
    is a site only when the content is `Qwen`; `v1x2` vs `v1x` refuses).
  - **expected RED**: these cases currently misbehave (the walk either matches wrong or refuses with the
    wrong reason).
- **GREEN**: implement the refusal paths; keep the `first` indices stable (the first difference, not the
  last).
- **CLEAN**: suite green.
- **commit**: `two exports: alignment refusals (first difference, 5+ digit runs, extra tokens)`

### T5 — insertion: `buildPairBody`, the paired prose check, out-of-range (status: pending)

- **goal**: markers are inserted into the transformed content text at the right offsets; `undoPair` restores
  exactly `contentT` (the paired prose check); `finalizePair` writes `[^n]`; an out-of-range run refuses,
  named, with the fix.
- **files**: `src/pair.mjs`, `src/context.mjs` (+P pair), `src/clean.mjs` (`PRIVATE_USE` in
  `cleanDocument`), `test/pair.test.mjs`.
- **RED**: `pair.insert.sites`, `pair.insert.groups`, `pair.insert.prose-check`,
  `pair.insert.out-of-range`:
  - sites: contentT `word stays. one and a cost.` with sites 3 (suffix `.`), 2 (empty), 119 (one citation,
    never 11 and 9) → the marked text is exactly `word stays\uE0023\uE003. one\uE0022\uE003 and a
    cost\uE002119\uE003.`; `undoPair(marked) === contentT`; `finalizePair(marked) === 'word stays[^3].
    one[^2] and a cost[^119].'`;
  - groups: an in-place group becomes `\uE008[cite: 1, 3]\uE009` in place (undo restores the group; finalize
    writes `[^1][^3]`); an inserts entry puts `\uE0041\uE005\uE0043\uE005` after the preceding token;
  - the in-range guard: an in-place group with an id > nrefs is left untouched (no marker);
  - out-of-range: site `120` against `nrefs: 119` → `{ok: false, code: "out-of-range"}` whose message
    contains `120`, the doc line, `119`, `override` and `source`.
  - **expected RED**: `buildPairBody` is not exported.
- **GREEN**: implement `buildPairBody`, `undoPair`, `finalizePair`, the P marker; extend `PRIVATE_USE` and
  `context.mjs` `PAIRS`.
- **CLEAN**: suite green.
- **commit**: `two exports: citation insertion with the paired prose check and the out-of-range refusal`

### T6 — `cleanPair`: the pipeline (status: pending)

- **goal**: the paired end-to-end run: transform + alignment + insertion + works cited + report, on the
  canonical pair; the doc's images are never decoded (no `math.json`, no `extract`).
- **files**: `src/clean.mjs` (`cleanPair`), `test/pair.test.mjs` (imports `rawContent`/`rawPair` added to
  `test/fixtures.mjs` in this task).
- **RED**: `pair.clean.happy` (canonical pair → the exact expected output pinned in the snippet, report
  `references: 3`, `cited: [2, 3]`, `uncited: [1]`, `dangling: []`, `cite.used: "paired"`, two `converted`
  entries with doc lines 7 and 13 and non-empty `context`, `glued: []`, `lint: []`, `prose.ok: true`);
  `pair.clean.no-mathjson`: the same pair with the doc's data-URI defs and no sidecars in the scratch dir
  (imports `cleanPair` directly — no sidecars are ever read); `pair.clean.happy-group`: a pair whose doc
  holds `Claim [cite: 1, 2].` that the content lacks → the output holds `Claim[^1][^2].` and a `converted`
  entry with `kind: "cite-group"`.
  - **expected RED**: `cleanPair` is not exported.
- **GREEN**: implement `cleanPair` (steps 1–13 of the snippet) and the `rawContent`/`rawPair` fixtures.
- **CLEAN**: suite green.
- **commit**: `two exports: cleanPair pipeline (content body, doc works cited, paired report)`

### T7 — `cleanPair`: refusals and edges (status: pending)

- **goal**: the pair's refusals carry the right code and message; overrides, dangling citations and a doc
  without a reference list behave as decided.
- **files**: `src/clean.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.clean.alignment-refusal` (doc `…alpha …` vs content `…beta …` → `code: "alignment"`,
  message contains both line numbers and a context fragment from each file; `--report`-level: the refused
  object carries the code); `pair.clean.stale` (an override key absent from content and ref lines →
  `stale-override`); `pair.clean.dangling` (the content holds a literal `[^9]` the doc's 3-ref list lacks →
  `dangling-citation` naming `[^9]`); `pair.clean.no-refs-doc` (a doc without a works-cited heading and no
  citation sites → ok, body only, `noRefs: true`, `references: null`; the same doc with one site →
  `out-of-range` against 0 references); `pair.clean.overrides` (an override applied to the content text and
  to a ref line, listed with its match counts).
  - **expected RED**: the refusal/edge paths are missing (wrong codes or crashes).
- **GREEN**: finish `cleanPair`'s refusal/edge paths.
- **CLEAN**: suite green.
- **commit**: `two exports: cleanPair refusals (alignment, stale override, dangling, no reference list)`

### T8 — CLI: `--text` (status: pending)

- **goal**: `apply --text <content> <doc>` with its usage errors, the `paired` report field, the usage
  text.
- **files**: `src/args.mjs`, `src/apply.mjs`, `src/cli.mjs`, `test/pair.test.mjs`, `test/cli.test.mjs`
  (`cli.help.options` list gains `"--text"` — the only pre-existing test that changes, because the usage
  text names the new option).
- **RED**: `cli.pair.text-usage` (two inputs + `--text` → exit 2 naming the one-input rule; `--text` naming
  the input itself → exit 2; `--text` to a missing file → exit 2 naming the file); `cli.pair.happy`
  (`runCli(["apply", "--text", content, doc, "-o", out])` on the canonical pair → exit 0, exact output,
  input files untouched); `cli.pair.report` (`--report r.json` → `reports[0].file` is the doc as given,
  `reports[0].paired` the content as given, `cited` deep-equals `[2, 3]`); `cli.pair.usage-text`
  (`--help` names `--text`).
  - **expected RED**: `unknown option '--text'` (exit 2) in every `--text` test.
- **GREEN**: wire `--text` through `parseArgs`/`apply` per the snippet (paired input branch: no config, no
  `math.json`, `cleanPair`, refusal/success/dry-run as specified), the `formatReport` `paired` line, the
  usage text.
- **CLEAN**: suite green.
- **commit**: `two exports: apply --text (usage errors, paired report field, usage text)`

### T9 — CLI: auto-pairing, the pair dry-run, doc-only regression (status: pending)

- **goal**: `X.docx.md` with `X.md` next to it pairs automatically; the pair dry-run diffs the content
  export against the output; a lone `X.docx.md` runs doc-only, byte-for-byte.
- **files**: `src/apply.mjs`, `test/pair.test.mjs`.
- **RED**: `cli.pair.auto` (canonical pair written as `R.docx.md` + `R.md`, no `--text` → exit 0, exact
  output, `paired` names the neighbor); `cli.pair.dry-run` (`--text` + `--dry-run` → exit 0, nothing
  written, stdout contains `--- <content>`, `+++ <content> (cleaned)`, a `-| one | two |`/`+| one[^2] |
  two |` pair and the appended `## Works cited` lines); `cli.pair.docx-alone` (`L.docx.md` with the
  doc-only body/refs and no neighbor → exit 0, output exactly the doc-only clean of the same text, e.g.
  `# Title\n\nA claim.\n\n${cleanRefs(["Alpha"])}`).
  - **expected RED**: the auto-pair tests run doc-only (a refusal without a math.json or a missing-pair
    error, depending on the body) and the dry-run test has no pair at all.
- **GREEN**: the auto-pair rule (`base.endsWith(".docx.md")` + existing neighbor, explicit `--text`
  wins), the pair dry-run branch.
- **CLEAN**: suite green.
- **commit**: `two exports: automatic pairing for X.docx.md and the pair dry-run diff`

### T10 — close-out: determinism, README, version (status: pending)

- **goal**: Done means for a pair; the README names the pair as the one-command path; the version bumps to
  0.2.0.
- **files**: `test/pair.test.mjs`, `test/readme.test.mjs`, `README.md`, `package.json`.
- **RED**: `pair.deterministic` (two `cleanPair` runs on the canonical pair are byte-identical, and two
  `runCli -o` invocations write identical files); `pair.already-clean` (the cleaned pair output is
  recognized by a doc-only `apply --dry-run` as `already clean` and changes nothing); `readme.pair` (the
  README, whitespace-collapsed, contains `--text`, `.docx.md` and `one command`).
  - **expected RED**: `readme.pair` fails on the current README; the determinism/already-clean tests fail
    only if T6–T9 drifted (expected to pass — they are regression pins, and the README test is the real
    red).
- **GREEN**: the README section from the snippet; `"version": "0.2.0"` in `package.json` (the Nix
  derivation follows it; `flake.lock` untouched).
- **CLEAN**: suite green; then, for the owner: the capped nix checks (`unit`, `leak`, `leak-selftest`,
  `format`) and a manual run on the real pair (see coverage gap).
- **commit**: `two exports: README one-command path, determinism pins, version 0.2.0`

## Open questions

Nothing below is decided by this plan; each has the plan's default behaviour marked.

1. **A citation glued directly to a formula image.** The doc-only shape `$x$28` becomes `![][imageN]28` in
   the doc stream (image token + digit run) with only the math span in the content stream. The spec's match
   relation has no form for it; default (this plan): refuse as "extra doc token". Synthetic example: content
   `the rate $x = y$ is set.` vs doc `the rate ![][image1]28 is set.` (3 references) → refused today; the
   alternative is a site form inserting after the math span (`the rate $x = y$[^28] is set.`). The input
   format section lists `$x$28` as a normal shape, so this is the likeliest real-world refusal.
2. **A doc that glues both a digit and a group** (`word2 [cite: 3, 4]` vs content `word.`): the
   decomposition (stem `word`, digits `2`, suffix ``) does not match the content's suffix `.`, and the
   group lookahead requires the content to start with the doc token — so it refuses. Default: refuse
   (ambiguous, never guess). Confirm.
3. **Overrides vs the dangling check.** The spec's out-of-range fix `{"cost": "cost[^11]"}` only leads to a
   clean run when id 11 is in the doc's reference list (the list need not be contiguous, e.g. references
   `{1, 2, 11}`): the already-cited match form (T3/T5) then accepts it and the uniform dangling check
   passes. With a contiguous list `1..n`, an override `[^11]` for `11 > n` is refused as a dangling
   citation — no override can fix that case, only "in the source". Default: already-cited form + uniform
   dangling. Alternative: exempt owner-inserted `[^n]` from the pair's dangling check.
4. **Content material the doc export lacks.** The spec exempts only the doc's works-cited section from the
   walk. If the content export holds a trailing section (source tables, notes) that the doc export does not
   hold at all, the walk refuses "extra content token". A manual reading of the first real pair (the
   untracked files in `research/` of the main checkout) found: the content export has more lines than the
   doc body (412 vs 363), and at least one line where the docx conversion dropped the backticks and spaces of
   a code span, yielding a doc token the content splits into several — under the current rules the tool
   refuses there. Default: refuse (the spec's letter). Decisions needed: is refusing the first real pair
   acceptable (fix: edit the exports, or run doc-only), and if the content legitimately trails, should
   trailing content tokens be skipped instead?
5. **`--no-refs` with a pair.** Unspecified. Default: usage error (a pair always uses the doc export's
   reference list; a doc without one is handled by `nrefs = 0`). Alternative: honour it as body-only.
6. **Math-span equality.** "Or when both are math spans" is read without text equality (a doc raw span can
   be mangled text the content holds as clean LaTeX; a real doc export does hold such short raw spans).
   Default: match any doc math span against any content math span. Alternative: require equality, which
   refuses mangled spans.
7. **Content line numbers in refusal messages.** Default: the file's line (the content is tokenized raw as
   well, only for line/context in messages; insertion uses the transformed offsets). The transformed line
   can differ after a `collapseBlanks` — confirm the file's line is what the owner wants.
