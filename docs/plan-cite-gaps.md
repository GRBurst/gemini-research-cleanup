# Plan: cite-gaps (amendments 38–42: second mark after digits, out-of-range splits, label integers and long decimals, arXiv ids, short-word flag)

Spec: `docs/spec.md` §Citation styles, §Ambiguous digits, §Remaining glued digits, amendments 38–42. The
shapes and the counts come from `docs/backlog.md` items 1–5 (batch 4). Branch `cite-gaps`, base `b5097b4`.
All fixtures below are synthetic (AGENTS.md: never paste real report text into a test).

**owner decisions (the design is decided — the tasks implement it, they do not re-litigate it):** scope A
of the wave: T1 is the only conversion-rule change (amendment 38); T2 and T3 are listings with candidate
splits, never conversions (39–40); T4 is a built-in exclusion, no keep entry (41); T5 is the name-like
extension (42); the per-task check is the node suite (`node --test test/*.test.mjs`); the nix checks
(`unit`, `leak`, `leak-selftest`, `format`, `hm`) run at merge, not per task.

**motivation** — batch 4 left about 30 citations unconverted (`models3),`, `cost12);`, `claim7)—`: the
`word` rule allows at most one mark after the digits and no em dash), about three three-digit runs over the
reference count silently dropped (`F119`), fused numbers invisible to every listing (`Table 91`, `0.53324`),
nine arXiv ids mangled without a per-id keep entry (`arXiv:2501.01234v1` → `v[^1]`), and one-letter words
converted without a flag (`CR-Bench-v2` → `v[^2]`). Amendments 38–42 close exactly these gaps; this plan
implements them tests-first, one scenario per commit, pinning every new conversion, every new terminal line
and every new JSON field.

**approach** — T0 names the `hm` check in the two stale docs check lists (one line each). T1 rewrites the
`END` lookahead in `src/cite.mjs` (the only conversion change of the wave). T2 adds an out-of-range word-run
listing to the `ambiguous` bucket of the report (the decimal case's bucket), kind `long-run`, in
`src/cite.mjs`. T3 extends `src/glued.mjs` with two new shapes — four-or-more fraction digits wherever they
sit, and label integers (`Table 91`) — that carry `splits` into the remaining-glued listing, and teaches
`src/report.mjs` to render `splits` on a glued line; the two `gluedSites` call sites in `src/clean.mjs`
pass the reference count. T4 adds a built-in arXiv-id exclusion at the word-site level in `src/cite.mjs`.
T5 widens the name-like condition in the same replacement. T6 bumps the version, updates the one README
sentence the wave changes, and closes the plan.

## Decisions made

| choice | rationale | alternative rejected and why |
| --- | --- | --- |
| T1's END: the second mark after a bracket is OPTIONAL, and the classes escape `]` (`[)\]]`, `[,.;:!?)]\]]`) | the old single-bracket shape `word7) ` must stay a site (monotonicity, P1); in this V8 a `]` right after `[` is an empty class, not a member, so the bracket class must be `[)\]]` — verified by the 22-shape matrix (`.scratch-end-probe4.mjs`) | the planner's first draft (`[)\](?:…)` with a required second mark) — a malformed class, and it would silently drop every old `word7) ` site |
| T2 listing lands in the `ambiguous` bucket (kind `long-run`), like the decimal case | the brief: "same listing treatment as the decimal case"; the decimal case is `r.ambiguous` with `splits`; the terminal line and the JSON field then need no new format | a new bucket or a `glued` entry — a third report shape for one that already exists |
| T3 listing lands in the `glued` bucket, entries gain an optional `splits` key | the spec and the brief: "the remaining-glued listing gains two shapes"; `gluedSites` is that listing | the `ambiguous` bucket — the spec's wording; the `glued` bucket is the one the user reads for "what the rules left alone" |
| T3 glued terminal line: ` (splits: a, b)` appended after `⟨token⟩` | the smallest extension of the pinned line `    line N: ctx  ⟨token⟩`; mirrors the ambiguous wording `(splits: …)` | a new section or a different layout — a third format for one concept |
| T2 trigger is `Number(run) > nrefs`, NOT `!inRange(run)` | the spec: "a glued run read whole that exceeds the number of references"; `01`/`0` do not exceed anything (the leading-zero rule of `inRange` is about conversion, not about the trigger) | `!inRange` — would list `d01` and `c0` in the existing `cite.range` fixture |
| T2/T3 entries are listed only when an in-range split exists | mirrors the decimal case exactly (no split ⇒ nothing an override could apply); keeps the listing to actionable sites | always listing with empty splits — noise, and a divergent format |
| split format `${prefix}+${cite}` with `j = 1..min(3, runLen-1)` | mirrors the decimal loop; the spec's "the last one to three digits as the citation"; the numeric part keeps at least one digit | a 4-digit citation (e.g. `0.3+3324`) — the spec caps the citation at three digits |
| T3 listing of a label integer: `len ≥ 3` OR (`len ≥ 2` AND strictly longer in digits than every same-label sibling in the file) | "three digits long or longer than every other integer"; a one-digit integer can never be a fusion (a citation is 1–3 digits glued to a number), so it is never listed; siblings = every other `label + integer` occurrence in the masked body of the same file (code, URLs, footnotes are masked out already) | vacuous truth for one-digit integers (a lone `Table 5` would be listed) — open question 2 |
| T3 label match: exact case, mandatory dot for `Eq.`/`Fig.`, the label as a standalone token, one space before the integer | the spec names `Table`, `Figure`, `Section`, `Eq.`, `Fig.`; conservative matching — a listing is an eyeball aid, a false label is noise | case-insensitive, optional dot, multi-space — looser than the spec's letter; open question 3 |
| T4 guard = substring test: the glued digits END a substring matching `\d{4}\.\d{4,5}v\d+`; applied at the word-site level (count, replacement, T2 loop) | the spec's letter (the id may sit after `arXiv:`, a URL or nothing); one helper at the site level covers conversion, auto-detection and the T2 listing; tag style never applies the word rule, so it is untouched by construction | a keep-list entry per id (what batch 4 did — the amendment removes exactly that); a regex on the whole line — would need line re-anchoring in three places |
| T5 condition: `prefix.length ≥ 1 && (prefix.length ≤ 2 \|\| /^[A-Z]/ \|\| /\d/)` where `prefix` is the alnum run before the digits | the spec's third name-like trigger, "one or two letters long"; `prefix` is what the code already computes; the empty prefix (anchor `)`, `%`, `}`, quote, formula) is never name-like | `prefix.length <= 2` alone — would list `cost)6` (empty prefix) |
| `gluedSites(text, nrefs = 0)` — optional second parameter | the existing one-argument calls in `test/lint.test.mjs` stay byte-identical; `nrefs = 0` lists no new shape (no split is in range) | a required parameter or an options object — would change five existing test calls |
| the old glued `DECIMAL` narrows to two-or-three fraction digits + `(?!\d)`; the four-plus case moves to the new `DECIMAL_LONG` | one listing per decimal: `2.0014` must not be listed once plain and once with splits | keep both regexes — the `seen` map dedupes by token but the plain (no-splits) entry would win the tie |
| T0 covers the README's stale checks line as well as AGENTS.md | the same one-line scenario ("the check lists name the `hm` check") sits in both docs; one commit | AGENTS.md only (the brief's letter) — leaves a known-stale line one section away; open question 7 |
| T6 README: update ONLY the name-like bullet | the README names that rule ("A capitalised word … is listed … as name-like") and T5 changes it; the T1 suffix, the T2/T3 listings and the T4 rule are new behaviour the README does not name, and the README defers to the spec for the full rules | a README bullet per amendment — turns the workflow doc into a rule dump; open question 7 |

## Files to read first

- `docs/spec.md` — §Citation styles (the amended `word` bullet), §Ambiguous digits, §Remaining glued digits, amendments 38–42
- `docs/backlog.md` — items 1–5 (the shapes and the counts)
- `src/cite.mjs` — `END`, `GLUED_AFTER`, `WORD_RE`, the decimal loop, `wordOf`, `wordSites`, the word replacement, `citeBody`'s `reference`
- `src/glued.mjs` — `GLUED`, `DECIMAL`, `gluedSites` (T3's home)
- `src/report.mjs` — `formatReport` (the `ambiguous:` and `remaining glued digits:` lines)
- `src/clean.mjs` — the two `gluedSites(head)` call sites (doc-only and pair)
- `src/keep.mjs` — `DEFAULT_KEEP` (whole-token matching; why `SHA256` is the T2 kept-word pin)
- `test/cite.test.mjs` — the `cited()`/`report()` helpers, the decimal and name-like pins (the style to mirror)
- `test/lint.test.mjs` — the `gluedSites` pins and the `cli.glued.*` runCli pins
- `test/report.test.mjs`, `test/readme.test.mjs` — terminal/JSON and README test style
- `test/fixtures.mjs`, `test/helpers.mjs` — `rawDoc`, `cleanRefs`, `runCli`
- `docs/plan-hm-ci-flags.md` — the house plan shape (RED/GREEN/CLEAN, the planted-violation table, status per task)
- `AGENTS.md` — the check loop, the commit rules

## Type checking strategy

No typechecker: plain JS, no npm dependencies (AGENTS.md). For the JS tasks the unit suite
(`node --test test/*.test.mjs`) is the checker; JSDoc comments on the changed functions state the shapes
(the snippets below carry them). It is expected to reject: a second mark after a non-closing bracket (the
`cite.word.two-mark-kept` counter-pine), an out-of-range run that gets converted instead of listed (the
`cite.long-run` output pin), a 4-fraction decimal listed twice or without splits (the `glued.decimal-long`
deepEqual), a label integer listed by case-insensitive or boundary-less matching (the `glued.label-int-kept`
counter-pine), an arXiv id converted (the `cite.arxiv` output pin), and a one-letter conversion that is not
listed (the `cite.name-like-short` deepEqual).

## Testing strategy

- **pure (direct import)**: `src/glued.mjs` via `test/lint.test.mjs` (T3: the two new shapes, the boundary
  pins, the counter-pines); `src/cite.mjs` via `test/cite.test.mjs` (T1 conversions and counter-pines, T2
  entries, T4 the keep/output pins, T5 the name-like condition). No I/O.
- **CLI (subprocess via `runCli`)**: T2 `cite.long-run-report` (the exact `long-run` terminal line + the
  JSON `ambiguous` field), T3 `cli.glued.splits` (the exact glued terminal lines + the JSON `glued` field
  with `splits`). The terminal pins go through `formatReport`, the JSON pins through `--report`.
- **properties**: P1–P5 below, in the JS suite.
- **docs**: T0 is a `grep -F` check over the two docs lines; T6 is a `readme.*` test (the house style).
- **acceptance (manual, not a check)**: the batch-4 replay (`scripts/replay.sh` on a pi-task-router
  checkout) — see coverage gap.

## Scenario coverage

| spec scenario | executed by |
| --- | --- |
| 38: `models3),`, `cost12);`, `claim7)—` are sites | T1 `cite.word.two-mark` |
| 38: the em dash is a first mark (`dash7— ` is a site; `dash7 —` already was) | T1 `cite.word.two-mark` |
| 38: a second mark only after a closing bracket (`a3,.` stays) | T1 `cite.word.two-mark-kept` |
| 38: a mark after an em dash is not a site (`c7—x`, `d8),,` stay) | T1 `cite.word.two-mark-kept` |
| 38: the digits-before-`)` shape is unchanged (`latency)4 `) | pre-existing `cite.word` (preserved) |
| 38: tag style unchanged; auto detection counts the new word shape | T1 `cite.word.two-mark-tag`, `cite.auto.two-mark-count` |
| 39: a run read whole over the references is listed with its in-range splits, never converted (`F119` → `F11+9`, `F1+19`) | T2 `cite.long-run` (output pin + entries) |
| 39: leading zeros and one-digit runs do not exceed (`c0`, `d01` not listed; `a21`, `f123` listed) | T2 `cite.long-run-boundary` |
| 39: a kept word over the references is not listed | T2 `cite.long-run-kept` |
| 39: the exact terminal line and JSON field | T2 `cite.long-run-report` |
| 40: a decimal with four or more fraction digits is listed wherever it sits, with splits (`0.53324` → `0.5332+4`, `0.533+24`) | T3 `glued.decimal-long` |
| 40: no in-range split ⇒ not listed | T3 `glued.decimal-long` (the `nrefs = 2` case) |
| 40: three fraction digits stay the plain word-decimal shape (`1.000`), four take the split shape (`0.1234`) | T3 `glued.decimal-boundary` |
| 40: a label integer three digits long or longer than every sibling is listed with splits (`Table 91`, `Section 330`, `Fig. 1234`); one-digit (`Eq. 5`) and shorter-than-sibling (`Table 12` vs `Table 345`) are not | T3 `glued.label-int`, `glued.label-int-kept` |
| 40: label matching is case-sensitive, dot-mandatory, word-boundary (`table 91`, `myTable 91`, `Eq 5` not listed) | T3 `glued.label-int-kept` |
| 40: both shapes never converted; the exact terminal lines and JSON field | T3 `cli.glued.splits` (output unchanged, lines pinned) |
| 41: an arXiv id with a version is never a citation site, built in (no keep entry) | T4 `cite.arxiv` (output pin) |
| 41: the id still appears in the remaining-glued listing like Qwen3 (token `01234v1`) | T4 `cite.arxiv` (glued pin) |
| 41: tag style untouched; the id is not a word site for the auto count | T4 `cite.arxiv-styles` |
| 42: a conversion whose word is one or two letters long is listed as name-like (`v2`, `x4`) | T5 `cite.name-like-short` |
| 42: the anchor may be `)`, `%`, `}`, a quote or a formula — an empty word is never listed (`cost)6`, `q"9`) | T5 `cite.name-like-short-anchor` |
| Done means: idempotence and the prose check survive the wave | pre-existing `properties.*` (preserved; T2/T3/T5 are listings only, T1/T4 conversions are markers the prose check undoes) |

## Properties

- **P1 (T1 monotonicity)**: the new site set strictly extends the old one — every shape the old `END`
  accepted is accepted by the new one (all pre-existing pins unchanged), and the new acceptor is exactly
  `digits + (M? M2?) + (space | pipe | EOL)` with `M ∈ {,.;:!?—} ∪ {) ]}`, `M2 ∈ {,.;:!?)]} ∪ {—}` only
  when `M ∈ {) ]}`. (T1 tests; the counter-pines pin the two rejections.)
- **P2 (T2)**: a word run is listed iff `Number(run) > nrefs ∧ ¬keep(run) ∧ ¬arxiv(run) ∧ ∃ j ≤ min(3,
  |run|−1): inRange(last j digits)`; the output is byte-identical with and without the listing (listings
  never convert — the output pin in `cite.long-run`).
- **P3 (T3)**: the listing is monotone in `nrefs` — more references can only add splits and entries, never
  remove them (`0.53324` with 2 refs: absent; with 30: two splits). A plain entry never gains a `splits`
  key (the `glued.decimal-boundary` pin: `1.000` has none).
- **P4 (T4)**: the excluded sites are exactly the word sites whose digits end a substring matching
  `\d{4}\.\d{4,5}v\d+`; the exclusion applies identically to the conversion, the auto-detection count and
  the T2 listing (one helper, three call sites); the remaining-glued listing is unchanged by the guard
  (the token `01234v1` pin).
- **P5 (T5)**: the name-like set contains every conversion the old rule made (monotone); the added
  members are exactly the 1–2-letter-word sites not already listed; the empty prefix never lists
  (`cite.name-like-short-anchor`).

## Planted violations

The executable check per task is the node suite; each new behaviour is planted red once and seen fail, and
the CLEAN sweep plants the drop-out variants that could stay green by accident. Boxes are ticked when the
red was actually observed.

| behaviour | violation planted | must FAIL as | box |
| --- | --- | --- | --- |
| T0: the check lists name `hm` | (the RED is the planted state) run the grep before editing | exit 1, no output | ☑ |
| T1: the second mark after a closing bracket | the old `END` (no second mark, no em dash) | `cite.word.two-mark`: `models3),` stays unconverted | ☑ |
| T1: a second mark only after a bracket | an `END` that allows the second mark after ANY first mark | `cite.word.two-mark-kept`: `a3,.` gets converted | ☑ |
| T1: the new shape counts for auto | drop the new shape from the count (keep it in the replacement) | `cite.auto.two-mark-count`: `used` is `tag` where `word` must stand | ☑ |
| T2: the long-run listing | no T2 loop at all (the RED state) | `cite.long-run`: the filter is `[]` where three entries are expected | ☑ |
| T2: the trigger | `!inRange(digits)` instead of `Number(digits) > nrefs` | `cite.long-run-boundary`: `c0`/`d01` get listed | ☑ |
| T3: the 4+ fraction shape | the `DECIMAL_LONG` hit with `splits` forced to `[]` | `glued.decimal-long`: `0.53324` absent from the listing | ☑ |
| T3: the label sibling scan | drop the sibling comparison (list only `len ≥ 3`) | `glued.label-int`: `Table 91` (two digits) absent | ☑ |
| T3: the old decimal narrows | leave the old `DECIMAL` at `\d{2,4}` (no `(?!\d)`, no 2–3 narrowing) | `glued.decimal-boundary`: `0.1234` listed plain instead of with splits | ☑ |
| T4: the arXiv guard | the guard in the count and the T2 loop but NOT the replacement | `cite.arxiv`: the output holds `v[^1]` | ☑ |
| T4: the guard in the count | the guard in the replacement but NOT the auto count | `cite.arxiv-styles`: `used` is `word` where `tag` must stand | ☑ |
| T5: the short-word trigger | the old condition (capitalised or digit-holding only) | `cite.name-like-short`: the filter is `[]` where `v2`/`x4` are expected | ☑ |

## Coverage gap

- **The nix checks** (`unit`, `leak`, `leak-selftest`, `format`, `hm`) run at merge, not per task; the
  per-task check is `node --test test/*.test.mjs`. The plan file itself is tracked, so the leak check sees
  it: it holds synthetic words and synthetic arXiv ids only — no e-mail addresses, no home paths of named
  users, no private or LAN addresses. The T6 acceptance runs the FULL capped AGENTS.md loop.
- **The batch-4 replay** (`scripts/replay.sh <pi-task-router checkout>`): the manual acceptance. After this
  wave the diff against the tracked reports CHANGES in the expected directions — the ~30 second-mark sites
  convert (they were hand overrides), the nine arXiv ids need no keep entry, and the reports gain new
  `long-run`/glued `splits` lines. The owner updates `docs/replay.md` with the new deltas; that is the only
  place the real batch-4 counts (about 30, 3, 9) get verified.
- **Pair mode**: T2–T5 are doc-only by construction (pair mode hard-codes `ambiguous: []` and decides
  digits by alignment); T3's label/decimal shapes DO apply to the pair's remaining-glued listing (the call
  site passes the doc's reference count) — no pair test pins a new shape (the canonical pair has none), so
  a pair body with `Table 91` is covered only by the doc-only pins. Acceptable: the shape lives in
  `gluedSites`, which the pure tests exercise directly.

## Snippets

### T1 — the new `END` (`src/cite.mjs`, replaces the current one-line definition)

```js
// digits are a citation when followed by at most one mark of , . ; : ! ? ) ] or an em dash, and, when
// that mark is a closing bracket, by one FURTHER such mark or an em dash (the second mark is optional:
// the old single-bracket shape `word7) ` stays a site); then a space, | or the line end (amendment 38).
// The anchor side is unchanged: `latency)4 ` is still a site. `]` is escaped in the classes: in this
// V8 a `]` right after `[` is an empty class, not a member (`[])]` is rejected: Unmatched ')').
const END = String.raw`(?=(?:[,.;:!?]|\u2014|[)\]](?:[,.;:!?)\]]|\u2014)?)?(?: |\||$))`;
```

Accepts: `word7` + space/pipe/EOL (as before); `word7,` + space/pipe/EOL (as before, every single mark);
`word7)` or `word7]` + space/pipe/EOL (as before — the single-bracket shape stays: the second mark is
optional); `word7)` or `word7]` + one more of `, . ; : ! ? ) ]` or `—` + space/pipe/EOL (NEW — includes
`word7))` and `word7])`); `word7` + `—` + space/pipe/EOL (NEW). Rejects: `word3,.` (a second mark after
a non-bracket), `word7—)` (a bracket after the em dash), `word7),,` (three marks), `word7—x` (no
separator after the em dash). Verified by the 22-shape matrix in `.scratch-end-probe4.mjs` (old vs new
END: zero regressions, all new shapes accepted, all stays stay).

### T2 — the long-run listing (`src/cite.mjs`, inserted directly after the `wordSites` line)

```js
// amendment 39: a word run read whole over the number of references is listed with its in-range splits
// (the last one to three digits as the citation), never converted; a kept word is not a site at all,
// so it is not listed. (T4 adds the arXiv disjunct to the guard.)
for (const m of out.matchAll(WORD_RE)) {
  const digits = m[1];
  if (Number(digits) <= nrefs || keep.has(wordOf(m.index, digits, out))) continue;
  const token = wordOf(m.index, digits, out);
  const splits = [];
  for (let j = 1; j <= Math.min(3, digits.length - 1); j++) {
    const cite = digits.slice(digits.length - j);
    if (inRange(cite)) splits.push(`${token.slice(0, -j)}+${cite}`);
  }
  if (splits.length) {
    ambiguous.push({ kind: "long-run", line: lineOf(out, m.index), token, splits, context: show(context(out, m.index, digits.length)) });
  }
}
```

The entry mirrors the decimal case: `{kind, line, token, splits, context}` in `r.ambiguous`; terminal
line `    line N long-run TOKEN (splits: a, b): CONTEXT` (the existing `formatReport` code renders it —
no change to `src/report.mjs` in T2). Style-independent (like the decimal loop, before the style branch);
doc-only (pair mode keeps `ambiguous: []`).

### T3 — `src/glued.mjs` (the new shapes)

```js
// a decimal with two or three fraction digits after a word, not part of a longer run: Apache 2.014
// (was \d+\.\d{2,4}: the four-plus case moves to DECIMAL_LONG, so no decimal is listed twice)
const DECIMAL = new RegExp(String.raw`(?<=[A-Za-z][\w-]* )\d+\.\d{2,3}(?!\d)${END}`, "gm");
// a decimal with four or more fraction digits, wherever it sits (amendment 40): 0.53324
const DECIMAL_LONG = new RegExp(String.raw`\d+\.\d{4,}${END}`, "gm");
// an integer after a label (amendment 40): Table 91 — exact case, the dot mandatory, the label as a
// standalone token, one space before the integer
const LABEL_INT = /(?<![A-Za-z0-9])(Table|Figure|Section|Eq\.|Fig\.) (\d+)/g;
```

```js
/**
 * @param {string} text body after the conversion (formulas as placeholders)
 * @param {number} [nrefs] the number of references, for the in-range splits (amendment 40)
 * @returns {{token: string, line: number, context: string, splits?: string[]}[]} once per distinct token, in text order
 */
export function gluedSites(text, nrefs = 0) {
  const { masked, restore } = protect(text);
  const inRange = (d) => d[0] !== "0" && Number(d) >= 1 && Number(d) <= nrefs;
  const decimalSplits = (token) => {
    const [int, frac] = token.split(".");
    const splits = [];
    for (let j = 1; j <= Math.min(3, frac.length - 1); j++) {
      const cite = frac.slice(frac.length - j);
      if (inRange(cite)) splits.push(`${int}.${frac.slice(0, frac.length - j)}+${cite}`);
    }
    return splits;
  };
  const labelSplits = (token) => {
    const i = token.indexOf(" ");
    const int = token.slice(i + 1);
    const splits = [];
    for (let j = 1; j <= Math.min(3, int.length - 1); j++) {
      const cite = int.slice(int.length - j);
      if (inRange(cite)) splits.push(`${token.slice(0, token.length - j)}+${cite}`);
    }
    return splits;
  };
  // the label scan needs every sibling in the file (code, URLs and footnotes are masked out)
  const labels = [...masked.matchAll(LABEL_INT)];
  const labelHits = labels.filter((m) => {
    const len = m[2].length;
    const others = labels.filter((o) => o !== m && o[1] === m[1]).map((o) => o[2].length);
    return len >= 3 || (len >= 2 && others.every((l) => len > l));
  });
  const candidates = [
    ...masked.matchAll(GLUED).map((m) => [m, null]),
    ...masked.matchAll(DECIMAL).map((m) => [m, null]),
    ...masked.matchAll(DECIMAL_LONG).map((m) => [m, "decimal"]),
    ...labelHits.map((m) => [m, "label"]),
  ].sort((a, b) => a[0].index - b[0].index);
  const seen = new Map();
  for (const [m, kind] of candidates) {
    const token = restore(m[0]);
    if (seen.has(token)) continue;
    const splits = kind === "decimal" ? decimalSplits(token) : kind === "label" ? labelSplits(token) : [];
    if (kind !== null && !splits.length) continue; // the new shapes are listed only with in-range splits
    const left = restore(sliceWhole(masked, m.index - 25, m.index)).replace(/\s+/g, " ");
    seen.set(token, { token, line: lineOf(masked, m.index), context: left, ...(kind !== null ? { splits } : {}) });
  }
  return [...seen.values()];
}
```

`src/report.mjs` (the glued line gains the splits; the `ambiguous` lines are untouched):

```js
for (const g of r.glued.slice(0, GLUED_SHOWN))
  lines.push(`    line ${g.line}: ${g.context}  ⟨${g.token}⟩${g.splits ? ` (splits: ${g.splits.join(", ")})` : ""}`);
```

`src/clean.mjs` (both call sites pass the reference count):

```js
// doc-only:
glued: gluedSites(head, split.refs === null ? 0 : split.refs.length).map((g) => ({ ...g, token: formulas(g.token), context: formulas(g.context) })),
// pair:
glued: gluedSites(head, nrefs),
```

### T4 — the arXiv guard (`src/cite.mjs`)

Module scope, next to the other regexes:

```js
// an arXiv id with a version, \d{4}.\d{4,5}v\d+ (amendment 41): the site's digits end the id.
// Substring match — the id may sit after `arXiv:`, a URL or nothing.
const ARXIV_ID = /\d{4}\.\d{4,5}v\d+$/;
const isArxivSite = (s, offset, digits) => ARXIV_ID.test(s.slice(Math.max(0, offset - 14), offset + digits.length));
```

Three call sites (T4's diff):

```js
// the auto-detection count (wordSites line):
const wordSites = [...out.matchAll(WORD_RE)].filter((m) => inRange(m[1]) && !keep.has(wordOf(m.index, m[1], out)) && !isArxivSite(out, m.index, m[1])).length;
// the word replacement guard:
if (!inRange(digits) || keep.has(wordOf(offset, digits, s)) || isArxivSite(s, offset, digits)) return m;
// the T2 loop guard (T2's line, as it lands with T4):
if (Number(digits) <= nrefs || keep.has(wordOf(m.index, digits, out)) || isArxivSite(out, m.index, digits)) continue;
```

Pair mode is unchanged: the alignment decides (a content token that holds a digit is never split
automatically), and the pair's remaining-glued listing already shows the token `01234v1`.

### T5 — the widened name-like condition (`src/cite.mjs`, the word replacement)

```js
const prefix = /[A-Za-z0-9]*$/.exec(s.slice(Math.max(0, offset - 40), offset))[0];
// a capitalised or digit-holding word, or a word of one or two letters (amendment 42): v2, x4, k8 are
// names far more often than citations. An empty prefix (the anchor was ), % or } or a quote) never lists.
if (prefix.length >= 1 && (prefix.length <= 2 || /^[A-Z]/.test(prefix) || /\d/.test(prefix))) {
  ambiguous.push({ kind: "name-like", line: lineOf(s, offset), token: prefix + digits, context: show(context(s, offset, digits.length)) });
}
```

### T6 — README (the one sentence the wave changes)

The bullet in "Citations that are not obvious" reads today:

```
  A capitalised word that was converted is listed in the report as `name-like`, so a `--keep` can undo it.
```

It becomes:

```
  A word that was converted is listed in the report as `name-like` when it is capitalised, already holds
  digits, or is one or two letters long (`v2`, `x4`, `k8`), so a `--keep` can undo it.
```

Judgment (spelled out per the brief): T1 changes what may FOLLOW the digits; the README's word-rule bullet
names only the anchors ("glued to a letter, ), %, a closing ** or a formula") — unchanged. T2/T3 are new
listings the README does not name; T4 is a built-in rule the README's keep bullet does not enumerate
(the README defers to `docs/spec.md` for the full rules). Only the name-like bullet is a named, changed,
user-visible behaviour.

## Tasks

One task = one commit = one RED→GREEN→CLEAN step; commit with `git -c commit.gpgsign=false commit`.
Every task ends with flipping its own status in THIS file to `done` and ticking its planted-violation
boxes (the plan tracks its own tasks, like `docs/plan-hm-ci-flags.md`); the flip rides in the same
commit. Check command for every task: `node --test test/*.test.mjs` (all green before the commit; the
suite starts this wave at 232 passing). The nix checks run at merge (T6's acceptance), not per task.
Existing tests are preserved; NO pre-existing test changes in this wave — the new shapes appear in no
existing fixture, and `gluedSites`'s second parameter is optional (the one-argument calls in
`test/lint.test.mjs` stay byte-identical). Order: T0→T6. T1→T5 touch `test/cite.test.mjs`
(append-only; T3 additionally `test/lint.test.mjs`) and `src/cite.mjs` (T1/T2/T4/T5) or `src/glued.mjs` (T3) — the order keeps each diff
small and each commit independently green.

### T0 — name the `hm` check in the check lists (status: done)

- **goal**: the check lists in `AGENTS.md` and the README name all five checks — `unit`, `leak`,
  `leak-selftest`, `format`, `hm` (the flake has had `hm` since the hm-ci-flags wave). Scope note: the
  brief named AGENTS.md; the README's `The Nix checks (…)` line is the same stale scenario and rides in
  this commit (open question 7).
- **files**: `AGENTS.md`, `README.md`.
- **RED (write first)**: the failing check:

  ```sh
  grep -nF '(`unit`, `leak`, `leak-selftest`, `format`, `hm`)' AGENTS.md README.md
  ```

  **expected RED**: exit 1, no output (neither line names `hm`).
- **GREEN**: the two one-line edits:
  - `AGENTS.md`: `Checks (`unit`, `leak`, `leak-selftest`, `format`), one capped …` → `Checks (`unit`, `leak`, `leak-selftest`, `format`, `hm`), one capped …`
  - `README.md`: `The Nix checks (`unit`, `leak`, `leak-selftest`, `format`) are` → `The Nix checks (`unit`, `leak`, `leak-selftest`, `format`, `hm`) are` (the CI sentence below it already names `hm`).
- **CLEAN**: the grep exits 0 with one match per file; suite green (no code touched).
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: name the hm check in the checks lists (AGENTS.md, README)`

### T1 — the `word` rule: a second mark after a closing bracket, the em dash as separator (status: done)

- **goal**: amendment 38 — the ONLY conversion change of the wave. `models3),`, `cost12);`, `claim7)—` and `dash7— `
  (the em dash as first mark) become sites; `dash7 —` with the space was already a site; `a3,.` (second mark after a non-bracket), `c7—x` (a mark after the em dash)
  and `d8),,` (three marks) stay; `latency)4 ` is unchanged; the tag style is unchanged; the new shape
  counts toward the auto detection.
- **files**: `src/cite.mjs` (the `END` line), `test/cite.test.mjs` (+4 tests).
- **RED (write first)** (in `test/cite.test.mjs`, using the existing `cited()`/`report()` helpers):
  - `cite.word.two-mark: a closing bracket takes a second mark, and an em dash is a separator (amendment 38)`:

    ```js
    assert.equal(
      cited("models3), cost12); claim7)— end dash7 — more\n"),
      "models[^3]), cost[^12]); claim[^7])— end dash[^7] — more\n",
    );
    // the single-bracket shape stays a site (the old END accepted it; amendment 38 only adds):
    assert.equal(cited("f7) g h8) end\n"), "f[^7]) g h[^8]) end\n");
    // the em dash is a FIRST mark (new in amendment 38; `dash7 —` with the space was already a site):
    assert.equal(cited("dash7— more\n"), "dash[^7]— more\n");
    ```

  - `cite.word.two-mark-kept: a second mark after a non-bracket, or a mark after the em dash, is not a site`:

    ```js
    const keep = "a3,. c7—x d8),, stay\n";
    assert.equal(cited(keep), keep);
    ```

  - `cite.word.two-mark-tag: the tag style leaves the word site alone (amendment 38)`:

    ```js
    const keep = "models3), end \\[Preprint\\]1 x\n";
    assert.equal(cited(keep, { citeStyle: "tag" }), "models3), end [Preprint][^1] x\n");
    ```

  - `cite.auto.two-mark-count: the new word shape counts toward the auto detection (amendment 38)`:

    ```js
    const r = cleanDocument(rawDoc("w1 models3), a \\[Preprint\\]1 x \\[Preprint\\]2 y\n", { refs: titles(5) }));
    assert.equal(r.report.cite.used, "word");
    ```

    (word sites: `w1` + `models3),` = 2; tag sites: 2 — the tie goes to `word`; without the count the
    detection would pick `tag`.)
  - **expected RED**: `node --test test/cite.test.mjs` → `cite.word.two-mark` fails, actual
    `"models3), cost12); claim7)— end dash[^7] — more\n"` (only `dash7` converts — the space is the
    separator; `models3),`, `cost12);`, `claim7)—` and the tight `dash7—` do not) vs the expected line above;
    `cite.auto.two-mark-count` fails, `used` is `"tag"` where `"word"` is expected. The two kept-pins
    PASS before the fix (they pin the rejections).
- **GREEN**: replace `END` per the snippet.
- **CLEAN**: suite green; planted-violation sweep (old `END`; the any-first-mark variant; the count
  variant) per the table.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: word rule — a second mark after a closing bracket and the em dash as separator (amendment 38)`

### T2 — out-of-range word runs: listed with their in-range splits, never converted (status: done)

- **goal**: amendment 39 — a word run read whole over the number of references is listed in the report
  (the `ambiguous` bucket, kind `long-run`) with its line, the run as token and the candidate splits in
  range (the last one to three digits as the citation), never converted; kept words and (from T4 on) arXiv
  ids are not listed; leading zeros and one-digit runs do not trigger.
- **files**: `src/cite.mjs` (the loop after the `wordSites` line), `test/cite.test.mjs` (+4 tests,
  +imports of `runCli`, `scratch`, `write`, `read`, `join` — the report test uses the CLI).
- **RED (write first)** (in `test/cite.test.mjs`, `n` defaults to 20 references):
  - `cite.long-run: a run read whole over the references is listed with its in-range splits, never converted (amendment 39)`:

    ```js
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
    ```

  - `cite.long-run-boundary: a leading-zero or one-digit run does not exceed the references (amendment 39)`:

    ```js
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
    ```

    (`c0` and `d01` read as 0 and 1 — they do not exceed 20; `e2026` is a four-digit run, not a word
    site; `b20` converts as before.)
  - `cite.long-run-kept: a kept word over the references is not listed (amendment 39)`:

    ```js
    const r = report("x SHA256 y\n", { n: 5 });
    assert.ok(r.output.includes("SHA256"), r.output);
    assert.deepEqual(r.report.ambiguous.filter((a) => a.kind === "long-run"), []);
    ```

  - `cite.long-run-report: the terminal line and the JSON field (amendment 39)`:

    ```js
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
    ```

    (the terminal line ends with a space — the context's trailing space; the JSON object gains no new
    top-level key: `long-run` rides in the existing `ambiguous` array, exactly like `decimal`.)
  - **expected RED**: `node --test test/cite.test.mjs` → `cite.long-run` and `cite.long-run-boundary`
    fail with the filter `[]` where entries are expected; `cite.long-run-report` fails on both the
    missing terminal line and the empty JSON filter; `cite.long-run-kept` PASSES in RED (its
    `deepEqual(filter, [])` holds before the loop exists). The output pins PASS before the fix
    (nothing converts).
- **GREEN**: insert the loop per the snippet (T2's two-argument guard; T4 widens it).
- **CLEAN**: suite green; planted-violation sweep (no loop; the `!inRange` trigger) per the table.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: out-of-range word runs are listed with their in-range splits, never converted (amendment 39)`

### T3 — the remaining-glued listing: long decimals and label integers with splits (status: done)

- **goal**: amendment 40 — the remaining-glued listing (`glued`) gains two shapes, listed with their
  candidate splits in range and never converted: (a) a decimal with four or more fraction digits wherever
  it sits (`0.53324` → `0.5332+4`, `0.533+24`); (b) an integer after `Table`, `Figure`, `Section`, `Eq.`
  or `Fig.` that is three digits long or longer than every other integer after the same label in the file
  (`Table 91` → `Table 9+1`). Both listed only when an in-range split exists; the old 2–3-fraction
  word-decimal stays plain.
- **files**: `src/glued.mjs` (the regexes, `gluedSites`'s signature and body), `src/report.mjs` (the
  glued line), `src/clean.mjs` (both call sites), `test/lint.test.mjs` (+5 tests).
- **RED (write first)** (in `test/lint.test.mjs`, which already imports `gluedSites` and the CLI helpers):
  - `glued.decimal-long: four or more fraction digits are listed wherever they sit, with their in-range splits (amendment 40)`:

    ```js
    const sites = gluedSites("p = 0.53324 ok and score 0.3331 end", 30);
    assert.deepEqual(
      sites.map((s) => [s.token, s.splits]),
      [
        ["0.53324", ["0.5332+4", "0.533+24"]],
        ["0.3331", ["0.333+1"]],
      ],
    );
    assert.deepEqual(gluedSites("p = 0.53324 ok", 2), [], "no in-range split, not listed");
    ```

  - `glued.decimal-boundary: three fraction digits stay the plain word-decimal shape; four are the split shape (amendment 40)`:

    ```js
    const sites = gluedSites("alpha 1.000 beta and gamma 0.1234 delta", 30);
    assert.deepEqual(
      sites.map((s) => [s.token, s.splits ?? null]),
      [
        ["1.000", null],
        ["0.1234", ["0.123+4"]],
      ],
    );
    ```

  - `glued.label-int: a label integer is listed at three digits or when longer than every sibling, with its splits (amendment 40)`:

    ```js
    const sites = gluedSites("See Table 1 and Table 2, then Table 91. Section 330 too, Eq. 5 and Fig. 1234 end.", 30);
    assert.deepEqual(
      sites.map((s) => [s.token, s.splits]),
      [
        ["Table 91", ["Table 9+1"]],
        ["Section 330", ["Section 3+30"]],
        ["Fig. 1234", ["Fig. 123+4"]],
      ],
    );
    ```

    (`Table 1`/`Table 2` are one digit — never listed; `Eq. 5` likewise; `Section 330`: `30` is in
    range, `0` is not; `Fig. 1234`: `34` and `234` are over 30.)
  - `glued.label-int-kept: case, the dot and the word boundary decide the label; siblings decide the two-digit case (amendment 40)`:

    ```js
    assert.deepEqual(gluedSites("table 91 and myTable 91 and Eq 5 ok", 30), []);
    assert.deepEqual(
      gluedSites("Table 345 and Table 12 ok", 30).map((s) => [s.token, s.splits]),
      [["Table 345", ["Table 34+5"]]],
    );
    ```

  - `cli.glued.splits: the new shapes reach the terminal and the JSON with their splits (amendment 40)`:

    ```js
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
    ```

    (the terminal lines end right after the `)` of the splits group; three spaces sit between the
    context and `⟨` — the context's own trailing space plus the pinned two; the body's output is
    unchanged: nothing in it converts.)
  - **expected RED**: `node --test test/lint.test.mjs` → `glued.decimal-long` fails (the sites are one
    plain entry, `["0.3331"]`, where two split entries are expected), `glued.label-int` fails (`[]`
    where three are expected), `cli.glued.splits`
    fails (the glued section holds no such lines). `glued.decimal-boundary` fails on the second entry
    (`0.1234` is listed plain under today's regex, without splits); `glued.label-int-kept`'s first
    assert passes (today lists nothing).
- **GREEN**: per the snippets — the two new regexes, the narrowed `DECIMAL`, the second `gluedSites`
  parameter with the two-pass label scan, the report line, the two call sites.
- **CLEAN**: suite green; planted-violation sweep (empty splits; the sibling scan dropped; the old
  `DECIMAL` left wide) per the table; the pre-existing `glued.*` pins (the four one-argument pure ones and the `cli.glued.*` ones) stay
  byte-identical and green.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: remaining-glued listing — four-plus fraction decimals and label integers with their splits (amendment 40)`

### T4 — arXiv ids with a version are never citation sites, built in (status: done)

- **goal**: amendment 41 — a site whose digits end a `\d{4}.\d{4,5}v\d+` id is never converted, in any
  style that applies the word rule, and never counted by the auto detection; no keep entry is needed;
  the id still appears in the remaining-glued listing (token `01234v1`).
- **files**: `src/cite.mjs` (the helper + the three call sites), `test/cite.test.mjs` (+2 tests).
- **RED (write first)** (in `test/cite.test.mjs`):
  - `cite.arxiv: an arXiv id with a version is never a citation site, built in (amendment 41)`:

    ```js
    const keep = "see arXiv:2501.01234v1, and arXiv:2501.12345v2 ok\n";
    assert.equal(cited(keep), keep); // no keep entries given
    const r = report("intro\nsee arXiv:2501.01234v1, done\n");
    assert.deepEqual(r.report.glued.map((g) => g.token), ["01234v1"]); // listed like Qwen3
    ```

  - `cite.arxiv-styles: the tag style is untouched; the id is not a word site for the auto count (amendment 41)`:

    ```js
    assert.equal(cited("arXiv:2501.01234v1, x\n", { citeStyle: "tag" }), "arXiv:2501.01234v1, x\n");
    const r = cleanDocument(rawDoc("arXiv:2501.01234v1, a \\[Preprint\\]1 x\n", { refs: titles(5) }));
    assert.equal(r.report.cite.used, "tag");
    ```

    (tag sites: 1; word sites: 0 once the id is excluded — without the guard the id counts as a word
    site and the tie goes to `word`.)
  - **expected RED**: `node --test test/cite.test.mjs` → `cite.arxiv` fails, actual
    `"see arXiv:2501.01234v[^1], and arXiv:2501.12345v[^2] ok\n"` (both version digits converted — the
    batch-4 shape) and the glued pin fails (the converted body leaves no `01234v1` token);
    `cite.arxiv-styles` fails, `used` is `"word"` where `"tag"` is expected (the tag-style pin passes
    before the fix — it pins the unchanged style).
- **GREEN**: the helper per the snippet; the three call sites.
- **CLEAN**: suite green; planted-violation sweep (guard missing from the replacement; guard missing from
  the count) per the table.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: arXiv ids with a version are never citation sites, built in (amendment 41)`

### T5 — one- and two-letter words are listed as name-like (status: done)

- **goal**: amendment 42 — a conversion whose word (the alnum run before the digits) is one or two
  letters long is listed as `name-like` with its line and context, so a `--keep` can undo it
  (`CR-Bench-v2` → `v[^2]` was silent in batch 4); the empty prefix (anchor `)`, `%`, `}`, a quote, a
  formula) is never listed.
- **files**: `src/cite.mjs` (the name-like condition in the word replacement), `test/cite.test.mjs`
  (+2 tests).
- **RED (write first)** (in `test/cite.test.mjs`, `n` defaults to 20):
  - `cite.name-like-short: a one- or two-letter word is converted and listed (amendment 42)`:

    ```js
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
    ```

    (the token is the prefix plus the digits — for `CR-Bench-v2` the prefix is the letter run `v`, as
    the code already computes it.)
  - `cite.name-like-short-anchor: an empty word (the anchor was a bracket or a quote) is not listed (amendment 42)`:

    ```js
    const r = report('a\nv2 and cost)6 and q"9 ok\n');
    assert.ok(r.output.includes('v[^2] and cost)[^6] and q"[^9] ok'), r.output);
    assert.deepEqual(
      r.report.ambiguous.filter((a) => a.kind === "name-like").map((a) => [a.line, a.token]),
      [[2, "v2"]],
    );
    ```

  - **expected RED**: `node --test test/cite.test.mjs` → `cite.name-like-short` fails, the filter is
    `[]` where `[[2,"v2"],[2,"x4"]]` is expected (both conversions ALREADY happen today — the output
    pin passes before the fix); `cite.name-like-short-anchor` fails on the same shape.
- **GREEN**: the widened condition per the snippet.
- **CLEAN**: suite green; planted-violation sweep (the old condition) per the table; the pre-existing
  `cite.name-like` pin (Zorbo/Yes/H2O, no short words) stays green.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `cite-gaps: one- and two-letter words are listed as name-like (amendment 42)`

### T6 — version 0.4.0, the README name-like line, plan close-out (status: done)

- **goal**: the version bumps 0.3.0 → 0.4.0 (a user-visible conversion and listing change landed); the
  one README sentence the wave changes (the name-like bullet) is updated per the judgment in the
  snippets; the plan closes.
- **files**: `package.json`, `README.md`, `test/readme.test.mjs` (+1 test).
- **RED (write first)**:

  ```js
  test("readme.name-like: the name-like rule names capitalised, digit-holding and one- or two-letter words", () => {
    for (const part of ["name-like", "capitalised", "one or two letters"]) assert.ok(readme.includes(part), part);
  });
  ```

  **expected RED**: `node --test test/readme.test.mjs` → `readme.name-like` fails: the README bullet
  names only "A capitalised word" (missing "one or two letters").
- **GREEN**: the README bullet per the snippet; `"version": "0.4.0"` in `package.json` (the Nix
  derivation follows it; `flake.lock` untouched — no task of this wave needs it).
- **CLEAN**: suite green; flip every task status in THIS file to `done` and tick every box (the plan
  closes here).
- **acceptance**: `node --test test/*.test.mjs`; then the FULL capped AGENTS.md loop (all five checks
  `unit leak leak-selftest format hm` — the plan file, the README and `package.json` are all tracked, so
  the leak check and Alejandra see them):

  ```sh
  F=git+file://$PWD o=(--option eval-cache false) cap=$((20 * 1024 * 1024))
  names=$( (ulimit -v $cap && exec timeout -s KILL 300 nix eval --json "$F#checks.x86_64-linux" --apply builtins.attrNames "${o[@]}") ) &&
    names=$(jq -er '.[]' <<<"$names") || echo "LISTING FAILED"
  for c in $names; do
    (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.$c" "${o[@]}") || echo "FAILED $c"
  done
  ```

- **commit**: `cite-gaps: version 0.4.0, the README name-like line, plan close-out`
  (the commit also flips T6 and the remaining statuses to `done` — the plan closes here.)

## Open questions

All seven open questions are RESOLVED by the orchestrator (2026-11-30, each verified against the code):

1. **The T2 kind string.** RESOLVED: `long-run` confirmed (terminal: `line 2 long-run F119 (splits: …)`).
2. **The one-digit label-integer edge.** RESOLVED: a one-digit integer is NEVER listed (a fusion needs
   at least two digits); a LONE two-digit integer IS listed (the vacuous reading of "longer than every
   other") — the spec's letter.
3. **The label match.** RESOLVED: exact case, the dot mandatory, the label as a standalone token, one
   space before the integer — confirmed.
4. **The bucket split.** RESOLVED: T2 → `r.ambiguous`, T3 → `r.glued`. Verified: the decimal case
   pushes into `ambiguous` (src/cite.mjs) and the remaining-glued listing is `gluedSites` (src/glued.mjs);
   the spec's letter supports the two-bucket reading.
5. **A four-plus fraction decimal in `ambiguous` too?** RESOLVED: NO — four-plus decimals land in `glued`
   only. Verified: `DECIMAL_RE` in src/cite.mjs is two-to-three fraction digits with a trailing
   lookahead, so a four-plus decimal never reaches `ambiguous`; no double listing.
6. **T2 and tag sites.** RESOLVED: word-rule runs only; an out-of-range tag site stays unlisted (the
   backlog shapes are all word runs; a tag extension would be a future amendment if a batch shows it).
7. **Scope of the doc tasks.** RESOLVED: T0 includes the README's stale checks line; T6's README updates
   ONLY the name-like bullet.
