# Plan: two exports (a content export and a doc export)

Spec: `docs/spec.md` §Two exports, §Commands, §Citation styles, §Ambiguous digits, §Overrides, §The prose
check, §Done means (amendments 13–17). Branch `two-exports`, base `bf2b668`.

**owner decisions (recorded in the plan review)** — Q1: a citation glued to a formula image is ALLOWED
(amendment 16); Q4: the docx artifact matches are a reported tolerance (amendment 15); Q2, Q3, Q5, Q6, Q7:
the plan defaults stand (refuse digit + group; already-cited form + uniform dangling; `--no-refs` + pair is
a usage error (amendment 17); math spans match without text equality; physical file lines in refusal
messages). All seven are resolved in Open questions.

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
| align the **raw** doc body against the **transformed** content (override applied) | the doc's file line numbers are exact; the insertion lands in the text that actually becomes the output; the token stream is invariant under the non-citation transform (property P1), so one walk serves both; refusal messages use the physical file lines (content from the raw tokens, open question 7 — resolved) | transform the doc too (line numbers drift after `collapseBlanks`); raw-raw with offset mapping (a second mapping layer the spec does not need) |
| match forms for a doc run token D vs content run token C (D ≠ C): site `D = stem + digits(1–4) + suffix`, `C = stem + suffix`, C holds no digit; already-cited `D = stem + digits + suffix`, `C = stem + [^digits] + suffix` (same digits) | the spec's own override example `{"cost": "cost[^11]"}` only works if an owner-asserted `[^n]` in the content absorbs the doc's digits; the no-digit guard never guesses on version-like names | literal "content plus trailing digits" with no guard (would convert digits glued to currency); no already-cited form (would make the spec's override example dead) — see open question 3 (resolved: the plan default stands) |
| a citation glued to a formula image (`![][imageN]28` in the doc) is a site inserted after the math span (owner decision; amendment 16): after (image, math) and (math, math), a next doc token that is a pure 1–4 digit run records a site at the math token's end (the digit run is consumed from the doc; the content advances only on the math) | the site form is generic over token kinds — the pair form of the doc-only `$x$28` shape — and the digit run after a math pair can only be a citation (the content holds the math span) | refusing as "extra doc token" (this plan's original default, open question 1 — resolved: the owner allowed the form) |
| the two docx artifact tolerances (a lone `*`/`-`/`+` list marker; a doc token merging ≥2 content tokens with the spaces dropped) are matches, each recorded as a report artifact (owner decision; amendment 15) | the spec's match relation carries both forms and requires them to be reported; the output body is unaffected (report-only, P6) | refusing the shapes (this plan's pre-amendment default, open question 4 — resolved) — the docx export writes them deterministically, so refusing would fail a real pair on its first list or code-span line |
| a doc math span matches any content math span ("both are math spans", no text equality) | the spec's words; parallels image↔math (a doc span can be mangled text the content holds as clean LaTeX) | requiring equality — would refuse doc exports whose short spans were mangled by the docx conversion; open question 6 (resolved: no text equality) |
| `[^n]` markers: reuse G (U+E002/U+E003) and T (U+E004/U+E005) from `cite.mjs`; new PAIR pair U+E008/U+E009 (PAIR_OPEN/PAIR_CLOSE — distinct from cite.mjs's module-private P_OPEN/P_CLOSE U+E006/U+E007) carrying the original `[cite: …]` text | G/T undo rules differ per mode (pair undo deletes; doc-only undo restores digits), so the undo is a pair-specific function; PAIR needs the payload because the in-place group must come back in the paired prose check | a fresh marker pair for everything (four new code points for two that already exist) |
| out-of-range run (digits > number of references) refuses, naming the site and the fix; the dangling check then applies uniformly to the final body | spec: "refuses and is named in the report; the fix is an override in the content text or in the source"; uniform dangling keeps "every footnote number is a reference" (Done means) | exempting override-produced `[^n]` from dangling — would allow footnotes with no reference |
| overrides load for the **doc** stem (`<doc-stem>.overrides.json`, `--work-dir` honoured); applied to the content transform and to the `[^n]:` lines; a key matching nothing is stale | the doc is the input (the report's `file`); the existing override rule already covers both texts | loading for the content stem — a second sidecar convention for one feature |
| `gdr-clean.json` (`keep`) is not loaded in pair mode | `keep` exists for the style-based citation pass, which a pair does not run | loading it — would make a pair refuse on an irrelevant file |
| `--no-refs` + a pair is a usage error (amendment 17) | a pair always cites from the doc export's reference list; a doc without a list is handled by `nrefs = 0` (body-only output when the doc has no sites, refusal when it does); open question 5 (resolved) | honouring `--no-refs` silently — two ways to say the same thing |
| `--cite-style` and `--keep` given with a pair have no effect (silently ignored) — the content text decides what a digit is; only `--no-refs` is a usage error | spec §Two exports: "In pair mode `--cite-style` and `--keep` have no effect" (amendment 17); the style-based citation pass does not run in a pair | usage errors for `--cite-style`/`--keep` — the spec says "no effect", not "refused" |
| dry-run for a pair prints the unified diff of the **content export** against the output (header `--- <content>` / `+++ <content> (cleaned)`) | the output body derives from the content export; that is the diff that proves "footnotes only" | diffing the doc export — the diff would be dominated by images and escapes, not by the tool's work |
| report: `file` = doc export, `paired` = content export (as given on the command line), `cite: {requested: "paired", used: "paired"}`, converted sites carry **doc** line numbers, artifact matches are listed with their kind, line and text | spec §Two exports ("the artifact matches are listed with their kind, line and text") and §Commands (amendments 15, 17) | doc line numbers in a separate field — duplicates information |

## Files to read first

- `docs/spec.md` — §Two exports, §The prose check, §Overrides, §Commands, §Done means
- `src/clean.mjs` — `cleanDocument`: the pipeline shape, override bookkeeping, report object
- `src/cite.mjs` — marker conventions (G/T), `protect`, `finalize`, how converted/ambiguous entries are built
- `src/text.mjs` — `unescapeBody`, `debold`, `collapseBlanks`, `escapeDollars` (the non-citation transform)
- `src/refs.mjs` — `splitReferences`, `parseRefLine`, `refDef`, `WORKS_CITED_RAW`
- `src/prose.mjs` — `undoCitations`, `proseDrift`
- `src/args.mjs`, `src/apply.mjs`, `src/cli.mjs` — option parsing, per-file loop, usage text
- `src/images.mjs` — `parseImages`: strips and validates the data-URI def lines (the pair reuses the strip
  and validation, never the decode or the substitution)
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
  paired prose (P3, T5/T6); artifact matches are report-only (P6, T6/T10).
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
| match: equal token; content plus 1–4 digits (citation site); both math spans; image↔math; a citation glued to a formula — a pure 1–4 digit run after a math pair is a site at the math token's end (amendment 16) | T2 `pair.align.matches` |
| token: a lone `*`/`-`/`+` (a whole token of that one character) is a list token; a marker glued to text is not a marker (amendment 15) | T1 `pair.tokenize.list` |
| match: a list marker matches any of `*`/`-`/`+`, recorded as a `list-marker` artifact (amendment 15) | T2 `pair.align.matches`, T4 `pair.align.refusals` |
| match: span — a doc token (minus a citation run) equals ≥2 consecutive content tokens with all spaces removed; consumes them all; a site on the span's last token when a citation run was present; recorded as a `span` artifact (amendment 15) | T2 `pair.align.matches`, T4 `pair.align.refusals`, T6 `pair.clean.happy` |
| the doc works-cited section (heading to EOF, incl. data-URI lines) is skipped — the image-def lines are stripped and validated before `splitReferences` (reusing `parseImages`, as in the doc-only mode; amendment 17) | T6 `pair.clean.happy` (defs after the heading never reach the walk) |
| refusal: extra, missing or different token; trailing run of 5+ digits; first difference with line and context in both files | T4 `pair.align.refusals`, T7 `pair.clean.alignment-refusal` |
| insertion after the word, before trailing punctuation (`surcharge1.` → `surcharge[^1].`); the run is one citation (`119` → `[^119]`) | T2 `pair.align.matches`, T5 `pair.insert.sites`, T6 `pair.clean.happy` |
| out-of-range run refuses and is named; fix named (override in the content text or in the source) | T5 `pair.insert.out-of-range`, T7 `pair.clean.alignment-refusal` |
| `[cite: a, b]` without a content counterpart → `[^a][^b]` after the preceding token | T3 `pair.align.groups`, T6 `pair.clean.happy-group` |
| `[cite: a, b]` held by the content → converted in place as in doc-only mode | T3 `pair.align.groups` (in-place case, incl. the in-range guard) |
| works cited from the doc list, rewritten `## Works cited` + `[^n]:` lines, appended after the content body (one blank line before the list — the doc-only `trimEnd()` shape) | T6 `pair.clean.happy` |
| report: artifact matches are listed with kind, line and text (report field + `formatReport` line + `--report` JSON); the tolerance changes the report only, never the output body | T6 `pair.clean.happy`, T8 `cli.pair.report`, P6 |
| `--no-refs` + a pair → usage error; `--cite-style`/`--keep` with a pair → no effect (amendment 17) | T8 `cli.pair.text-usage`, `cli.pair.option-no-effect` |
| a section present in one export and absent from the other refuses (such a difference, not a tolerance) | T4 `pair.align.refusals`, T7 `pair.clean.section-missing` |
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
- **P6 (artifact matches are report-only)**: for the canonical pair (which carries a span match and two
  list-marker matches): the output body minus exactly the inserted `[^n]` still equals `contentT` (P4 holds
  with artifacts present) and `report.artifacts` lists exactly the pinned `{kind, line, text}` entries — the
  artifact tolerances change the report and the match decision, never the output body; determinism (P2) is
  unaffected. (T6 `pair.clean.happy`, T10.)

## Planted violations

The executable check here is the unit suite; each refusing behaviour is planted red once before its GREEN, and
seen fail. The nix `leak`/`format` checks are not run in this worktree (slow builds are out of the loop); the
leak discipline above is the stand-in, verified by the owner's check run.

| behaviour | violation planted | must FAIL as | box |
| --- | --- | --- | --- |
| alignment refusal (T4) | a doc token absent from the content (`alpha` vs `beta`); a 5-digit run (`word56789.` vs `word.`) | the RED of `pair.align.refusals` before `align` returns refusals; after GREEN, delete the 5-digit guard for one run and watch the same test fail | ☐ |
| artifact tolerances match (T4) | the span and list-marker shapes refuse as "different token" / "extra content token" (the pre-amendment-15 behaviour) | the T4 RED span/list cases before the rules are in `align`; after GREEN, drop the span rule for one run and watch the same tests fail | ☐ |
| out-of-range refusal (T5) | a site `120` against 119 references | RED of `pair.insert.out-of-range`; after GREEN, drop the range test in `buildPairBody` for one run and watch it fail | ☐ |
| paired prose check (T5/T6) | mutate the insertion to drop the suffix handling (`stays[^3].` becomes `stays.[^3]`) | `pair.insert.prose-check` / `pair.clean.happy` must fail with `prose-drift` | ☐ |
| usage errors (T8) | `--text` with two inputs; `--text` naming the input | RED of `cli.pair.text-usage` before the validation exists (the option is even unknown to `parseArgs`) | ☐ |
| stale override in a pair (T7) | an override key absent from both the content and the ref lines | RED of `pair.clean.stale` before `cleanPair` counts matches | ☐ |

## Coverage gap

- **A real pair**: the synthetic fixtures pin the token shapes, including the two docx artifact tolerances
  (see open question 4 — resolved as the reported artifact tolerance), but a real export's docx conversion may
  hold mangling the spec does not name (a section the doc lacks still refuses: such a difference, not a
  tolerance). The owner runs the tool on the real pair and reads the report; nothing here exercises it.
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

const pair = rawPair({ content: C, doc: D, refs: ["Alpha", "Beta", "Gamma"], images: 2 });
```

The canonical pair carries the two docx artifact shapes so the report listing is pinned (leak-safe, the
amendment-15 example): the doc line `a(bcdef)g2.` is the docx's merge of the content's `` a `(bc def)` g. ``
(spaces around the code span dropped, citation `2` glued to the last word), and the doc lists with `*`
where the content lists with `-`.

Expected cleaned output (T6 pins it exactly):

```
# Title

The surcharge is \$8.00 and the rate is $x = y$ while the cap is \$0.05.

| a | b |
| - | - |
| one[^2] | two |

See `a b` for the rest.

a `(bc def)` g[^2].

- first item
- second item

$$
E = m c^2
$$

A trailing note stays[^3].

## Works cited

[^1]: Alpha, <https://e1.invalid/p>
[^2]: Beta, <https://e2.invalid/p>
[^3]: Gamma, <https://e3.invalid/p>
```

(One blank line before `## Works cited`: the body is `trimEnd()`ed before the list is appended — the
doc-only shape.)

Alignment trace of the canonical pair: `#`/`Title` equal (the `**` is stripped); `$8.00` and `$0.05.` equal
(the doc's `\$…` escapes are removed token-wise); `image1` ↔ math `$x = y$` (no digit run follows, so no
formula site); table rule line one token each side; `one2` → site (stem `one`, digits `2`, doc line 7);
`a b` (backticks stripped in the content) equal; `a(bcdef)g2.` → span artifact (amendment 15): the doc
token minus its citation run `2` equals the content tokens `a` + `(bc` + `def)` + `g.` with all spaces
removed — all four consumed, a site on the LAST token `g.` (stem `g`, suffix `.`, n `2`, doc line 11),
artifact `{kind: "span", line: 11, text: "a(bcdef)g2."}`; `*` ↔ `-` list markers (doc lines 13 and 14) →
two `list-marker` artifacts; `image2` ↔ display span `$$\nE = m c^2\n$$` (one token across the newline);
`stays3.` → site (stem `stays`, digits `3`, suffix `.`, doc line 18).

### `src/pair.mjs`

```js
// Token streams and the alignment oracle for a content+doc pair. Pure.

export const PAIR_OPEN = "\uE008"; // in-place [cite: …] marker: carries the original group text
export const PAIR_CLOSE = "\uE009";
// The PAIR pair (U+E008/U+E009) is distinct from cite.mjs's module-private P_OPEN/P_CLOSE (U+E006/U+E007):
// never reuse their names or code points.
export const PRIVATE_USE = /[\uE000-\uE009]/; // cleanPair and cleanDocument reject inputs holding these

/**
 * Tokenize one export (EOL-normalized). Escapes, `**` and backticks are removed token-wise; offsets and
 * lines refer to the given text.
 * @returns {{tokens: {type: "math"|"image"|"cite"|"rule"|"list"|"run", text: string, start: number,
 *                    end: number, line: number, offs: number[], display?: boolean, n?: number,
 *                    ids?: number[]}[]}}
 */
export function tokenize(text) { /* see walk below */ }

// walk:
//   chars: {ch, off}[]  — `\x` contributes x (escape removed) for ANY escaped char, including `\$`
//     (text.mjs's ESCAPED set does not cover `$`, but the doc writes `\$8\.00` for the content's `$8.00`
//     and the canonical trace depends on the strip making both equal token-wise); `*` and backtick are
//     dropped except the lone list marker below; everything else contributes itself. A math span may span
//     lines (display), so the walk is over chars, not lines.
//   at position k (ch non-whitespace):
//     table rule: ch is the first non-whitespace of its raw line, the raw line matches /^[\s|:\-]+$/ and
//       contains "-"  → one {type:"rule"} token for the trimmed line
//     image: the source at off matches /^!\[\]\[image(\d+)\]/  → {type:"image", n}
//     cite: the chars from k read `[cite: ?(\d{1,3}(?:, ?\d{1,3})*) ?\]`  → {type:"cite", ids}
//     math: ch === "$" and the next ch is not a digit:
//       display = next ch is "$"; close at the next "$" "$" (display) or the next "$" not before a digit
//       (inline); no close → the rest is a run token. Span text keeps inner whitespace: one token.
//     list (amendment 15): the run is exactly one character, `*`, `-` or `+` (a whole token of that char,
//       whitespace around it) → {type: "list", text: ch}. The lone marker is detected BEFORE any `*`
//       dropping — the ordering: lone marker first, then `**` bold removal, then the lone `*` italic
//       markers attached to text are removed; a marker glued to text is not a marker (the `**` of
//       `**bold**12` and the `*` of `*a b*` are still dropped from longer runs). This supersedes "drop
//       every `*`".
//     run: maximal non-whitespace chars → {type:"run", text}
//   each token's `offs` is the walk's {ch, off} list: the source offset of every character of `text`;
//   `end` is just past the token's last source char (a run's text is shorter than its span when an
//   escaped char survives unescapeBody, e.g. `\|` in a table row). Insertion offsets are computed from
//   `offs`/`end` — never `start + k` over the stripped text, which can land on a backslash.
//   line of a token = 1 + newlines before `start` (1-based, the file's line after normalizeEol).

/**
 * Walk the doc token stream against the content token stream.
 * @returns {
 *   { ok: true, sites: {n: string, stemLen: number, contentIndex: number, docLine: number, docStart: number,
 *     docToken: string}[],
 *     groups: {ids: number[], group: string, contentIndex: number, docLine: number, docStart: number}[],
 *     inserts: {ids: number[], group: string, afterIndex: number, docLine: number, docStart: number,
 *     docToken: string, stemLen?: number}[],
 *     formulas: {n: number, docLine: number}[],
 *     artifacts: {kind: "list-marker"|"span", line: number, text: string}[] }
 * | { ok: false, code: "alignment", reason: string, docIndex: number, contentIndex: number,
 *     docLine: number, contentLine: number } }
 */
export function align(docTokens, contentTokens) { /* see relation below */ }

// match relation (i over doc, j over content; advance both on a match):
//   (image, math)                       → formulas entry; advance both; then the formula-site check
//   (math,  math)                       → advance both            ("both are math spans", no equality);
//                                         then the formula-site check
//   formula-site (amendment 16): after either of the above, if the next doc token is a pure 1–4 digit
//                                run → a site inserted at the math token's END (contentIndex = the math
//                                token, stemLen = its text length, n = the digits; docLine/docStart/
//                                docToken of the digit run); the digit run is consumed (i += 1), the
//                                content advances only on the math. A 5+ digit run is no site (it falls
//                                into the ordinary run comparison and refuses).
//   (rule,  rule)                       → equal: advance; else refuse "different token"
//   (list,  list)                       → matches any of `*`/`-`/`+` against any of them (a list marker,
//                                         amendment 15) → artifacts entry {kind: "list-marker", line: the
//                                         doc token's line, text: the doc marker}; advance both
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
//       group: doc[i+1] is a cite group, C starts with D, P = C.slice(D.length) holds no digit:
//              P empty (mid-sentence)    → inserts entry (afterIndex = j); advance i += 2, j += 1
//              P non-empty (suffix absorption): D'' = doc[i+2] is present and D''.text === P (the
//                    absorbed punctuation is doc[i+2], not doc[i+1]) → inserts entry recorded as
//                    {…, stemLen: D.length, afterIndex: j}; the walk consumes the run, the group and the
//                    punctuation (i += 3, j += 1)
//       span (amendment 15): D minus its trailing 1–4 digit run (the citation, when present) equals the
//              concatenation of the texts of ≥2 consecutive content tokens from C with all spaces removed
//              (the docx export drops spaces around code-span words) → consume D and all of them;
//              artifacts entry {kind: "span", line: the doc token's line, text: the doc token}; when a
//              citation run was present, a site on the span's LAST content token (stemLen = that token's
//              text length minus the suffix — the `subscriptions33.` shape). The single-token forms are
//              tried first; at most one run length can match (each added token lengthens the
//              concatenation), so the match is unique.
//       already-cited: C = stem + [^d] + P, D = stem + d + P (d 1–4 digits, P holds no digit, the rest of
//              C outside [^d] holds no digit) → advance both, no insertion
//     else                              → refuse "different token"
//   anything else (incl. run↔math, image↔run, run↔cite, list↔run, list↔math) → refuse "different token"
// end: i < doc.length → refuse "extra doc token"; j < content.length → refuse "extra content token"
//   (a section present in one export and absent from the other is such a difference, not a tolerance —
//   the works-cited skip is the only exemption)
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
//   insert right-to-left by SOURCE offset into contentT: every offset is the walk's source offset for the
//   insertion point (the token's offs list / end), never `start + k` over the stripped text — a run's text
//   is shorter than its span when an escaped char survives unescapeBody (e.g. `\|` in a table row) and
//   `start + k` would land on the backslash. `insOff(tok, k)` = the offset after the first k chars of
//   tok = k < tok.text.length ? tok.offs[k] : tok.end:
//     site (al.sites):        insOff(contentTokens[j], stemLen)   → G marker  \uE002<n>\uE003
//       (a formula site, stemLen = the math token's text length, inserts at the math token's end;
//       a span site, stemLen over the span's last token, inserts before the absorbed suffix)
//     group (al.groups):      contentTokens[j].start..end         → PAIR marker
//                             \uE008<group text>\uE009  (the whole token span)
//     insert (al.inserts):    insOff(contentTokens[afterIndex], stemLen ?? text.length)
//                             → T markers \uE004<id>\uE005 per id — a cite-form insert (no stemLen) lands at
//                             the token's end; a group-form insert (with stemLen) lands after the STEM,
//                             before the absorbed punctuation
//   context: 25 chars of docText before the entry's docStart source offset + the doc token + 5 after,
//   whitespace runs collapsed (same shape as cite.mjs `context`) — docStart is the offset, not a re-find
//   of the token on its line (which breaks when the token occurs twice).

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
  // 1  doc = normalizeEol(docRaw); rawC = normalizeEol(contentRaw); PRIVATE_USE on both inputs →
  //     refuse("private-use", …)
  // 2  imgs = parseImages(doc)                  // the image-def lines are stripped and VALIDATED before
  //     the reference list is parsed, as in the doc-only mode (amendment 17) — the defs sit after the
  //     works-cited heading, so the body's line numbers stay the physical file lines; a def that is not a
  //     base64 data URI refuses "bad-image-definition". The images are never decoded (no math.json, no
  //     substituteImages)
  // 3  split = splitReferences(imgs.text)       // stray-refs / duplicate-ref refusals, as doc-only
  // 4  c = unescapeBody(rawC); c = overridden(c); c = escapeDollars(collapseBlanks(debold(c)))
  //       (overrides applied to the unescaped content text, as in doc-only; matches are counted here)
  // 5  docTok  = tokenize(split.body)          // the raw doc body: file line numbers for the report
  //     conRawT = tokenize(rawC)               // the raw content: file line numbers for refusal messages
  //     conT    = tokenize(c)                  // the transformed content: insertion offsets
  //       (property P1: conRawT and conT have identical (type, text) sequences)
  // 6  al = align(docTok, conT)
  //     refusal → refuse("alignment", `alignment failed: ${reason} at doc line ${docLine} vs content
  //            line ${contentLine}: doc ${JSON.stringify(docToken)} …context… | content
  //            ${JSON.stringify(conToken)} …context…`)
  //       the line numbers and contexts come from the physical file lines: the content side from
  //       rawC/conRawT (the content is tokenized raw exactly so its message lines are the file's lines,
  //       not the post-collapseBlanks ones) and the doc side from the doc stream (split.body, whose body
  //       lines are the file's lines — the def strip happens after the heading); 25 chars of context in
  //       each source text
  // 7  nrefs = split.refs === null ? 0 : split.refs.length
  //     built = buildPairBody(c, conT, al, { nrefs, docText: split.body })   // out-of-range refusal
  // 8  drift = proseDrift(c, undoPair(built.marked)) → refuse("prose-drift", …first drift position…)
  // 9  head = finalizePair(built.marked).trimEnd()   // the doc-only shape: exactly one "\n" before the
  //                                                   // appended list (one blank line), as in
  //                                                   // cleanDocument's `head = body.trimEnd()`
  // 10 citedIds = sorted unique [^n] in head; refIds = (split.refs ?? []).map(r => r.n)
  //     dangling = citedIds − refIds → refuse("dangling-citation", …as doc-only…)
  // 11 defs = (split.refs ?? []).map((r) => overridden(refDef(r))); a key with 0 matches over content +
  //     defs → refuse("stale-override", …)
  // 12 output = split.refs ? `${head}\n\n## Works cited\n\n${defs.join("\n")}\n` : head + "\n"
  // 13 report = { noRefs: split.refs === null, references, cited: citedIds, uncited, dangling: [],
  //     cite: {requested: "paired", used: "paired"}, converted: built.converted, artifacts: al.artifacts,
  //     ambiguous: [], overrides: [{from, to, matches}], glued: gluedSites(head),
  //     lint: lintText(output), prose: {ok: true} }
}
```

`cleanDocument`'s private-use regex becomes `PRIVATE_USE` (the two extra code points are markers the tool
uses internally, so an input holding them is refused too). `context.mjs` `PAIRS` gains `["\uE008", "\uE009"]`
(the PAIR pair — distinct from cite.mjs's module-private P_OPEN/P_CLOSE at U+E006/U+E007).
`text.mjs` gains `export const nonCitationTransform = (t) => escapeDollars(collapseBlanks(debold(unescapeBody(t))));`
(used by property P1; `cleanPair` keeps the override-applied spelling inline, step 4).

### CLI (`src/args.mjs`, `src/apply.mjs`, `src/cli.mjs`)

```js
// args.mjs OPTIONS
"--text": { key: "text", value: true },
```

```
// apply.mjs: "--text" joins the ALLOWED option set (one line — without it parseArgs still rejects it),
// and, after the existing validation (all exit 2 via usage()):
opts.text && files.length !== 1            → "--text names the content export paired with the single doc
                                             export input; give exactly one input"
textPath = resolve(cwd, opts.text)
!existsSync(textPath)                      → `no such file: ${opts.text}`
textPath === inputPath                     → "--text names the input itself; the content export is a
                                             different file"
opts.text && opts.noRefs                   → "--no-refs does not apply to a pair: the doc export's
                                             reference list is used" (a usage error for a pair,
                                             amendment 17)
// opts.citeStyle / opts.keep given with a pair: no effect (silently ignored — the content text decides;
// spec §Two exports), no validation line needed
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

`formatReport` gains lines when `r.paired` is present: `paired with: ${r.paired} (content export)`, and —
when `r.artifacts` is non-empty — one terminal line listing the artifact matches, each as
`kind @ doc line N: text` (e.g. `artifacts: span @ doc line 11: "a(bcdef)g2.", list-marker @ doc line
13: "*", list-marker @ doc line 14: "*"`), omitted when there are none. The doc-only noRefs line
(`no reference list (--no-refs): escapes and headings only`) is NOT printed for a pair: a pair's noRefs
report says `no reference list: body only` — `--no-refs` is a usage error for a pair (amendment 17), so
the doc-only wording would name an option the pair cannot take.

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
only footnotes changed. Two docx artifact tolerances apply and are reported, never silent: a lone `*`, `-`
or `+` (a list marker) matches any of the others, and a doc token that the docx export merged from two or
more content tokens (it drops the spaces around code-span words) matches them — each is listed in the
report with its kind, line and text. Any other token the two exports disagree on is a refusal that names
the first difference in both files (a section present in one export and absent from the other is such a
difference).
```

Plus `package.json`: `"version": "0.2.0"`.

## Tasks

One task = one commit = one RED→GREEN→CLEAN step. Check command for every task: `node --test test/*.test.mjs`
(all green before the commit). Existing tests are preserved; `cli.help.options` (test/cli.test.mjs) is the only
pre-existing test that changes: its option list gains `"--text"` because the usage text names the new option
(T8). All tasks start at status **pending**. Commits: `git -c commit.gpgsign=false commit`.

### T1 — token stream (status: pending)

- **goal**: `tokenize` produces math / image / cite / rule / list / run tokens with the source offsets
  (`offs`), the source `end`, and file lines; the token stream is invariant under the non-citation
  transform.
- **files**: `src/pair.mjs` (new), `src/text.mjs` (+`nonCitationTransform`), `test/pair.test.mjs` (new),
  `test/properties.test.mjs` (+1 test).
- **RED (write first)**: in `test/pair.test.mjs` —
  - `pair.tokenize.math`: inline `$x = y$`; display `$$\nE = m c^2\n$$` is one token with `display: true`;
    `$5.99` and `\$5` are runs, not math; an unclosed `$` falls back to a run.
  - `pair.tokenize.tokens`: `![][image7]` is one image token (`n: 7`); `models12.` is a run; `**bold**12`
    and `` `a b` `` lose their markers token-wise; `\[cite: 5, 11\]` is one cite token with
    `ids: [5, 11]`; a table rule line `| - | :-- |` is one rule token; line numbers match the file (1-based,
    including a display span that starts on one line and closes on a later one);
  - `pair.tokenize.list` (amendment 15): a lone `* item` line tokenizes to a list token (text `*`) + run
    `item`; `- item` and `+ item` likewise; the rule check still wins (`| - | - |` is one rule token);
    a marker glued to text is not a marker: `**bold**12` → run `bold12`, `*a b*` → runs `a`, `b`; every
    token carries `offs` (the walk's {ch, off} list) and a source `end`;
  - in `test/properties.test.mjs` — `properties.tokens-invariant`: for every text in a small synthetic
    corpus (the plain/crlf fixtures plus one with a table rule, an escaped pipe, `$5.99`, a bold heading
    and a list-marker line), `tokenize(t)` and `tokenize(nonCitationTransform(t))` yield identical
    `(type, text)` sequences.
  - **expected RED**: `Cannot find module '…/src/pair.mjs'` (the new tests fail to load); everything else
    green.
- **GREEN**: implement `tokenize` per the snippet (the list token with its detection order, the any-`\x`
  strip incl. `\$`, `offs`, and the source `end`); add `nonCitationTransform` to `text.mjs`.
- **CLEAN**: suite green.
- **commit**: `two exports: token stream (math spans, image refs, cite groups, table rules, list markers,
  runs)`

### T2 — alignment: the match walk (status: pending)

- **goal**: `align` walks two token streams and records matches, citation sites (incl. a citation glued to
  a formula, amendment 16) and the docx artifact matches (list marker, span — amendment 15, each as an
  `artifacts` entry); it does not refuse yet except structurally impossible input is out of scope here —
  the success path and its bookkeeping.
- **files**: `src/pair.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.align.matches`:
  - equal runs advance (incl. `$8.00` vs the escaped `\$8\.00` form via `tokenize` of both raw strings);
  - a site with empty suffix (`one2` vs `one`), with a punctuation suffix (`stays3.` vs `stays.`), 3-digit
    runs (`surcharge119.` vs `surcharge.`), 4-digit runs (`cost1234.` vs `cost.`), after a `)`
    (`latency)4` vs `latency)`);
  - a citation glued to a formula (amendment 16; the plan's former open question 1 — resolved: allowed):
    content `the rate $x = y$ is set.` vs doc `the rate ![][image1]28 is set.` → after (image, math), the
    pure digit run `28` is a site inserted at the math token's end (n `28`, consumed from the doc, the
    content advances only on the math) — the output form is `the rate $x = y$[^28] is set.`; the same after
    (math, math) with a display span: doc `$$E = m c^2$$5` vs content `$$\nE = m c^2\n$$` → a site at the
    span's end; a 5+ digit run after a math pair is no site (it falls into the ordinary run comparison and
    refuses);
  - a list marker (amendment 15): doc `* item` vs content `- item` → (list, list) matches any of
    `*`/`-`/`+` and records an artifact `{kind: "list-marker", line, text}`; `+` matches too;
  - a span (amendment 15): doc `a(bcdef)g2.` vs content runs `a`, `(bc`, `def)`, `g.` → the doc token minus
    its citation run `2` equals the concatenation with all spaces removed; the walk consumes all four
    content tokens, records a site on the LAST one (`g.`, stemLen 1, n `2`) and an artifact
    `{kind: "span", line, text: "a(bcdef)g2."}`; without the citation run (doc `a(bcdef)g.`) the match
    records no site;
  - image↔math (any display/inline span) and math↔math advance without recording a site (a following pure
    1–4 digit run becomes the formula site — the bullet above);
  - rule↔rule equal advances;
  - both streams exhausted → `ok: true` with the right `sites`/`formulas` entries (doc line numbers from the
    doc tokens).
  - **expected RED**: `align` is not exported (tests fail on the missing function).
- **GREEN**: implement the walk's match forms per the snippet (no cite handling yet: a cite token on either
  side refuses "different token" until T3; the end-of-stream check returns `ok: false` "extra doc token" /
  "extra content token" already, since it is part of the walk) — the equal/site/long forms, the list rule,
  the span rule (the single-token forms are tried first), the formula-site check, and the `artifacts`
  entries.
- **CLEAN**: suite green.
- **commit**: `two exports: alignment walk (equal tokens, citation sites, image-to-math pairs, formula
  sites, artifact matches)`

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
    `stemLen` on `Fact` (the walk consumes three doc tokens — the run `Fact`, the group, the punctuation
    run `.`; the absorbed punctuation is compared against doc[i+2]: i += 3, j += 1);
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
  - extra doc token / extra content token at the end → the matching reasons; a section present in one
    export and absent from the other is such a difference, not a tolerance (the spec's sentence): the
    content holds a trailing note the doc lacks → "extra content token"; the doc holds a section the
    content lacks → "extra doc token" (the works-cited skip is the only exemption);
  - type mismatches refuse (run vs math, image vs run, run vs cite on the content side, list vs run);
  - a doc cite group as the first token (no preceding token) → `reason: "a cite group with no preceding
    token"`;
  - a content token holding a digit where the doc glues none, and the no-digit guard (`Qwen3`-vs-`Qwen`
    is a site only when the content is `Qwen`; `v1x2` vs `v1x` refuses);
  - artifact shapes now MATCH (amendment 15 — RED while they still refuse): a span with the trailing site
    (doc `a(bcdef)g2.` vs content `a`, `(bc`, `def)`, `g.` → match + site on `g.` + a span artifact), a
    span without (doc `a(bcdef)g.` → match, no site), and list-marker `*` vs `-` (match + a list-marker
    artifact);
  - what still refuses after amendment 15: a doc token no concatenation of content tokens equals (doc
    `a(bcdef)h.` vs the content runs → "different token"); a lone marker against a non-list content token
    (doc `*` vs content `first` → "different token"); a content `[^n]` the doc does not glue (content
    `cost[^9].` vs doc `cost.` → "different token" — the complement of the T7 dangling pin).
  - **expected RED**: these cases currently misbehave (the walk either matches wrong or refuses with the
    wrong reason; the artifact match cases refuse until the rules land).
- **GREEN**: implement the refusal paths and the artifact match forms (list, span) that turn the RED match
  cases green; keep the `first` indices stable (the first difference, not the last).
- **CLEAN**: suite green.
- **commit**: `two exports: alignment refusals (first difference, 5+ digit runs, extra tokens)`

### T5 — insertion: `buildPairBody`, the paired prose check, out-of-range (status: pending)

- **goal**: markers are inserted into the transformed content text at the right offsets; `undoPair` restores
  exactly `contentT` (the paired prose check); `finalizePair` writes `[^n]`; an out-of-range run refuses,
  named, with the fix.
- **files**: `src/pair.mjs`, `src/context.mjs` (+the PAIR pair in `PAIRS`), `src/clean.mjs` (`PRIVATE_USE`
  in `cleanDocument`), `test/pair.test.mjs`.
- **RED**: `pair.insert.sites`, `pair.insert.groups`, `pair.insert.prose-check`,
  `pair.insert.out-of-range`:
  - sites: contentT `word stays. one and a cost.` with sites 3 (suffix `.`), 2 (empty), 119 (one citation,
    never 11 and 9) → the marked text is exactly `word stays\uE0023\uE003. one\uE0022\uE003 and a
    cost\uE002119\uE003.`; `undoPair(marked) === contentT`; `finalizePair(marked) === 'word stays[^3].
    one[^2] and a cost[^119].'`;
  - a site on a token whose source span holds an escaped char that survives the transform (a table row's
    `\|`): contentT `| a\|b |` with a site n `5` on the token (text `a|b`, stem = the whole text) → the
    marked text is exactly `| a\|b\uE0025\uE003 |` — the marker lands at the walk's source offset just
    past the stem, not on the backslash (`start + stemLen` over the stripped text would);
  - groups: an in-place group becomes `\uE008[cite: 1, 3]\uE009` in place (the PAIR markers — distinct from
    cite.mjs's P_OPEN/P_CLOSE — undo restores the group; finalize writes `[^1][^3]`); an inserts entry puts
    `\uE0041\uE005\uE0043\uE005` after the preceding token, and a group-form inserts entry with `stemLen`
    lands after the stem, before the absorbed punctuation (`Claim` + `.` → `Claim\uE0041\uE005\uE0042\uE005.`);
  - the in-range guard: an in-place group with an id > nrefs is left untouched (no marker);
  - out-of-range: site `120` against `nrefs: 119` → `{ok: false, code: "out-of-range"}` whose message
    contains `120`, the doc line, `119`, `override` and `source`.
  - **expected RED**: `buildPairBody` is not exported.
- **GREEN**: implement `buildPairBody` (the `insOff` source-offset helper over the walk's `offs`),
  `undoPair`, `finalizePair`, the PAIR markers (PAIR_OPEN/PAIR_CLOSE U+E008/U+E009 — distinct from
  cite.mjs's module-private P_OPEN/P_CLOSE U+E006/U+E007); extend `PRIVATE_USE` and `context.mjs` `PAIRS`.
- **CLEAN**: suite green.
- **commit**: `two exports: citation insertion with the paired prose check and the out-of-range refusal`

### T6 — `cleanPair`: the pipeline (status: pending)

- **goal**: the paired end-to-end run: transform + alignment + insertion + works cited + report, on the
  canonical pair; the doc's images are never decoded (no `math.json`, no `extract`); the image-def lines
  are stripped and validated before the reference list is parsed (reusing `parseImages`, as in doc-only).
- **files**: `src/clean.mjs` (`cleanPair`), `test/pair.test.mjs` (imports `rawContent`/`rawPair` added to
  `test/fixtures.mjs` in this task).
- **RED**: `pair.clean.happy` (canonical pair → the exact expected output pinned in the snippet, report
  `references: 3`, `cited: [2, 3]`, `uncited: [1]`, `dangling: []`, `cite.used: "paired"`, three
  `converted` entries (n `2` doc line 7 token `one2`, n `2` doc line 11 token `a(bcdef)g2.` — the span
  site —, n `3` doc line 18 token `stays3.`) each with non-empty `context`, `artifacts` deep-equal to
  `[{kind: "span", line: 11, text: "a(bcdef)g2."}, {kind: "list-marker", line: 13, text: "*"},
  {kind: "list-marker", line: 14, text: "*"}]`, `glued: []`, `lint: []`, `prose.ok: true`);
  `pair.clean.no-mathjson`: the same pair with the doc's data-URI defs and no sidecars in the scratch dir
  (imports `cleanPair` directly — no sidecars are ever read); `pair.clean.happy-group`: a pair whose doc
  holds `Claim [cite: 1, 2].` that the content lacks → the output holds `Claim[^1][^2].` and a `converted`
  entry with `kind: "cite-group"`.
  - **expected RED**: `cleanPair` is not exported.
- **GREEN**: implement `cleanPair` (steps 1–13 of the snippet — incl. the `parseImages` def strip before
  `splitReferences` and the `trimEnd()` body shape) and the `rawContent`/`rawPair` fixtures.
- **CLEAN**: suite green.
- **commit**: `two exports: cleanPair pipeline (content body, doc works cited, paired report)`

### T7 — `cleanPair`: refusals and edges (status: pending)

- **goal**: the pair's refusals carry the right code and message; overrides, dangling citations and a doc
  without a reference list behave as decided.
- **files**: `src/clean.mjs`, `test/pair.test.mjs`.
- **RED**: `pair.clean.alignment-refusal` (doc `…alpha …` vs content `…beta …` → `code: "alignment"`,
  message contains both physical file line numbers — the content line from `conRawT`/`rawC`, the doc line
  from the doc stream — and a context fragment from each file; `--report`-level: the refused object
  carries the code); `pair.clean.section-missing` (the canonical pair with one trailing content line
  absent from the doc → `code: "alignment"` naming the first difference in both files; spec: a section
  present in one export and absent from the other is such a difference, not a tolerance); `pair.clean.stale`
  (an override key absent from content and ref lines → `stale-override`); `pair.clean.dangling` (the doc
  glues `cost9.` and the content holds the already-cited form `cost[^9].` — the alignment matches the
  already-cited form (T3) with no insertion, and the body's `[^9]` is not in the doc's 3-reference list →
  `dangling-citation` naming `[^9]`; a content-only `[^9]` against a digit-less doc token is an ALIGNMENT
  refusal, not dangling — pinned in T4); `pair.clean.no-refs-doc` (a doc without a works-cited heading and
  no citation sites → ok, body only, `noRefs: true`, `references: null`; the same doc with one site →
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
  the input itself → exit 2; `--text` to a missing file → exit 2 naming the file; `--no-refs` + `--text`
  → exit 2 — a usage error for a pair, amendment 17); `cli.pair.option-no-effect` (`--cite-style word` or
  `--keep foo` with a pair → exit 0, output byte-identical to the run without them — no effect, not an
  error); `cli.pair.happy` (`runCli(["apply", "--text", content, doc, "-o", out])` on the canonical pair →
  exit 0, exact output, input files untouched, stdout holds the `paired with:` line and the `artifacts:`
  line); `cli.pair.report` (`--report r.json` → `reports[0].file` is the doc as given,
  `reports[0].paired` the content as given, `cited` deep-equals `[2, 3]`, `artifacts` deep-equals the
  canonical pin — three entries with `kind`, `line`, `text`); `cli.pair.usage-text` (`--help` names
  `--text`).
  - **expected RED**: `unknown option '--text'` (exit 2) in every `--text` test.
- **GREEN**: wire `--text` through `parseArgs`/`apply` per the snippet (the `ALLOWED`-set line, the paired
  input branch: no config, no `math.json`, `cleanPair`, refusal/success/dry-run as specified), the
  `formatReport` `paired`/`artifacts` lines and the pair noRefs wording, the usage text.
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
  README, whitespace-collapsed, contains `--text`, `.docx.md`, `one command` and `artifact` — the
  tolerance wording).
  - **expected RED**: `readme.pair` fails on the current README; the determinism/already-clean tests fail
    only if T6–T9 drifted (expected to pass — they are regression pins, and the README test is the real
    red).
- **GREEN**: the README section from the snippet; `"version": "0.2.0"` in `package.json` (the Nix
  derivation follows it; `flake.lock` untouched).
- **CLEAN**: suite green; then, for the owner: the capped nix checks (`unit`, `leak`, `leak-selftest`,
  `format`) and a manual run on the real pair (see coverage gap).
- **commit**: `two exports: README one-command path, determinism pins, version 0.2.0`

## Open questions — all resolved

The plan review and the owner resolved all seven questions (the plan's defaults stood unless noted); the
spec amendments 15, 16 and 17 record the decisions that change the spec. Each line: the decision, then
where it lives.

1. **A citation glued directly to a formula image — RESOLVED: ALLOWED** (owner decision; the plan's
   default was to refuse). A pure 1–4 digit run in the doc stream after a math pair is a site inserted
   after the math span (the pair form of the doc-only `$x$28` shape). Lives in: spec amendment 16 and the
   §Two exports match relation; the decision row; the `formula-site` rule in the align snippet; T2 RED —
   the synthetic example is content `the rate $x = y$ is set.` vs doc `the rate ![][image1]28 is set.`
   (3 references) → `the rate $x = y$[^28] is set.`. The input format section lists `$x$28` as a normal
   shape, so this was the likeliest real-world refusal; it is now a match.
2. **A doc that glues both a digit and a group (`word2 [cite: 3, 4]` vs content `word.`) — RESOLVED:
   refuse** (the plan default stands — ambiguous, never guess: the decomposition does not match the
   content's suffix, and the group lookahead requires the content to start with the doc token). Lives in:
   the group rule in the align snippet (the digit run is not absorbed) and T4 RED.
3. **Overrides vs the dangling check — RESOLVED: already-cited form + uniform dangling** (the plan
   default stands: the spec's out-of-range fix `{"cost": "cost[^11]"}` only leads to a clean run when id
   11 is in the doc's reference list (the list need not be contiguous, e.g. references `{1, 2, 11}`): the
   already-cited match form then accepts it and the uniform dangling check passes. With a contiguous list
   `1..n`, an override `[^11]` for `11 > n` is refused as a dangling citation — no override can fix that
   case, only "in the source"). Lives in: the decision row, the already-cited match form (T3/T5), the
   uniform dangling check and the T7 `pair.clean.dangling` pin.
4. **Content material the doc export lacks — RESOLVED: the reported artifact tolerance** (owner decision;
   spec amendment 15; the plan's default had been to refuse, the spec's letter). A lone `*`/`-`/`+` list-marker match and a space-dropped span match are matches, each
   listed in the report with its kind, line and text — reported, never silent, never a refusal; the output
   body is unaffected (P6). A section present in one export and absent from the other is still a refusal
   (spec: such a difference, not a tolerance). Lives in: spec amendment 15 and the §Two exports match
   relation; the `list` token and its detection order (T1), the list/span rules and `artifacts` (T2), the
   T4 RED cases, the report field + `formatReport` line + `--report` JSON (T6/T8), and P6. Motivation
   reference, kept from a manual reading of the first real pair (the untracked files in `research/` of the
   main checkout; abstracted, no report text): the "different token" refusal fired at doc line 58 vs
   content line 67 — a code-span line the docx conversion dropped the spaces of, yielding a doc token the
   content splits into several (now the `a(bcdef)g2.` span shape); the exports' bodies run 412 vs 363
   lines, so a trailing section the doc lacks would still refuse the real pair until the owner hand-edits
   the content export or runs doc-only.
5. **`--no-refs` with a pair — RESOLVED: usage error** (the plan default stands; spec amendment 17: a pair
   always uses the doc export's reference list; a doc without one is handled by `nrefs = 0`). Lives in: the
   decision row, the CLI validation snippet, T8 RED (`cli.pair.text-usage`), and the `formatReport`
   noRefs wording for a pair.
6. **Math-span equality — RESOLVED: no text equality** (the plan default stands: "both are math spans" is
   read without text equality — a doc raw span can be mangled text the content holds as clean LaTeX; a real
   doc export does hold such short raw spans). Lives in: the decision row, the align snippet, T2 RED.
7. **Content line numbers in refusal messages — RESOLVED: the physical file lines** (the plan default
   stands: the content is tokenized raw, `conRawT`, exactly for the message lines — the transformed line can
   differ after a `collapseBlanks`; insertion uses the transformed offsets). Lives in: `cleanPair` steps
   5–6, T7 RED (the test asserts both physical line numbers + a context fragment from each file).
