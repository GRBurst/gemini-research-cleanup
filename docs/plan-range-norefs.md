# Plan: range-norefs (wave 4: amendments 43–44 — a currency range is not math, noRefs in the configuration)

Spec: `docs/spec.md` §Commands (the doc-only `$` bullet), §Two exports (the alignment token bullet),
§Configuration, amendments 43–44. Branch `range-norefs`, base `359bd9f`; the branch fast-forwards onto
main `23e3f66` (the refined amendment 43: "an escaped closing `$` is currency, too") before T1 — the plan
is written against the refined wording. All fixtures below are synthetic (AGENTS.md: never paste real
report text into a test or any tracked file).

**owner decisions (recorded in the brief):** (1) "the command line always wins" means exactly: the
`--no-refs` flag given ⇒ no-refs is ON; the configuration decides only when the flag is absent
(`opts.noRefs ?? config.noRefs ?? global.noRefs ?? false`). (2) A pair (explicit `--text` or auto) with
effective noRefs true is a usage error with the SAME message as today's flag+pair check. (3) The
pi-task-router checkout is READ-ONLY — never written, including its `.git`; its path must not appear in
any tracked file (the leak check scans every tracked file, incl. this plan); the owner takes the
regeneration steps from a TODO file instead. (4) `qwen-multi-agent-benchmark` stays REFUSED in the replay
until the router gains a per-file `{"noRefs": true}` config, which this repo must not add — note it as
the documented refusal. (5) The replay re-run + `docs/replay.md` refresh is its own commit (T3), after the
two fix commits. (6) The usage text is unchanged (no new option) — `cli.help.options` is untouched.

**motivation** — a doc export can hold a mixed-escape currency range (`$300–\$**450**` — the first
`$` unescaped, the second escaped, a docx quirk): the `escapeDollars` mask treats `$300–\$` as a numeric
math span (its content holds no whitespace, the closing `$` sits before `*`), so the opener escapes
wrongly and the line keeps a lone unescaped `$` a renderer would pair; in a pair's token stream the same
shape opens a phantom math span that refuses the alignment. Amendment 43: a numeric span whose content
ENDS in `-`/`–` (the left half of a currency range) or whose closing `$` is ESCAPED is currency, not
math. Amendment 44: the configuration schema gains `noRefs`, a boolean that stands for `--no-refs`
(per-file, then global, then `false`; the flag still stands where given; a pair still refuses it).

**approach** — T1: three surgical edits — the mask in `escapeDollars` (`src/text.mjs`) gains two
fixed-length lookbehinds before the closer, the second `$`-replace gains a bold-digit lookahead, and the
pair tokenizer's digit-open close scan (`src/pair.mjs`, both call sites) skips a candidate closer that is
escaped or preceded by a dash. T2: `parseConfig` accepts `noRefs`; `apply` resolves the effective value
(per-file, then global, then `false`, the flag first) and refuses a pair that resolves true; the README
settings line and the Home Manager module's schema description name the new key. T3: re-run the
16-report replay and refresh `docs/replay.md` to that state (the doc is still the M5-era 8-report
state). T4: the capped nix check loop, the two real pairs' byte-identical acceptance, version and
close-out. The doc-only pipeline, the pair pipeline and the report formatting gain no new code paths —
only the two regexes, the two guard lines and the config wiring change.

## Decisions made

| choice | rationale | alternative rejected and why |
| --- | --- | --- |
| mask closer guard = two fixed-length lookbehinds `(?<![–-])(?<!\\)` before the `\$(?!\d)` | a numeric span is math only when its content ends in neither a dash nor an escaped `$` (amendment 43, refined); a "last content char is not a dash" class breaks the single-digit span `$0$` (the pattern's `\d` consumes the only content char, leaving `[^\s$]*` empty), so the rule must sit on the CLOSER, not the content | a trailing content class (rejects `$0$`); a capture-group rewrite (a second return path for the mask) |
| second replace `/(?<!\\)\$(?=(\*\*)?\d)/g` | a line must hold no lone unescaped `$` a renderer could pair (amendment 43: "a bolded digit included"); the export bolds with `**`, so `*450` (one star, italic) is deliberately NOT covered | `\*\d` (would escape a `$` before an italic opener the spec does not name); a lookahead with no group (identical matching, less self-documenting) |
| pair close-scan guard: skip the candidate closer when `chars[m].esc` OR the preceding content char is `-`/`–`, at BOTH call sites (main loop and the embedded-span branch) | the esc and dash checks are orthogonal (the mixed-escape line's closer is escaped, not dash-terminated); the two sites are the same rule duplicated by design (amendments 20–22 already duplicate it) — P1 (token invariance) holds only if both change | one site (the embedded-span branch would still open a phantom span inside a run); a shared helper (a refactor in a fix wave — its own task, not warranted) |
| `parseConfig` returns `noRefs: null` when absent | consistency with `citeStyle` (absent ⇒ `null`); the apply chain `opts.noRefs ?? config.noRefs ?? global.noRefs ?? false` reads uniformly | omitting the key (the `??` chain still works, but the shape diverges from `citeStyle`) |
| the existing `config.schema.ok` and `config.schema.citeStyle` test expectations gain `noRefs: null` (three `deepEqual`s: two in `config.schema.ok`, one in `config.schema.citeStyle`) | the returned object gains one key; the tests pin the whole object | a new test only (leaves a known-stale pin) |
| the report line does not distinguish the noRefs source | the spec: config noRefs "behaves as if `--no-refs` were given" — `formatReport`'s line `no reference list (--no-refs): escapes and headings only` stays byte-identical (existing tests pin it) | a second line variant (a report format for one fact) |
| `apply`'s pair branch loads the per-file config FOR noRefs ONLY | a pair with effective noRefs true is a usage error (amendment 44, "as with the flag"); `keep`/`citeStyle` keep having no effect in a pair | refusing config noRefs only for `--text` pairs (the auto pair would drift); loading config for keep/citeStyle too (dead values) |
| the pair usage message stays byte-identical (`--no-refs does not apply to a pair: the doc export's reference list is used`) | the tests pin the substring `--no-refs does not apply to a pair` (amendment 17's wording); a config-origin message would split one check into two | a second message naming the config (a second wording for one error) |
| T3 rewrites `docs/replay.md` to the 16-report state (it documents the 8-report M5 state, tool `ace949d`) | the brief: "refresh to the 16-report state"; the M5-era table is superseded; the still-valid D1–D4 explanations describe batch-1/2 reports that remain in the set and are kept | a delta-append (two overlapping tables in one doc) |
| no router path in any tracked file; the replay command uses a `<router-checkout>` placeholder | the leak check forbids `/home/<name>` in every tracked file, incl. this plan and `docs/replay.md` | writing the path (a leak on merge) |
| T4 bumps the version 0.4.0 → 0.5.0 | house pattern: every wave landing a user-visible change bumps in the close-out task (0.2.0 two-exports, 0.3.0 hm-ci-flags, 0.4.0 cite-gaps); a new config option is user-visible | no bump (the brief is silent — open question 1) |

## Files to read first

- `docs/spec.md` — §Commands (the doc-only `$` bullet), §Two exports (the alignment token bullet),
  §Configuration, amendments 43–44
- `src/text.mjs` — `escapeDollars` (the mask, the second replace), `nonCitationTransform`
- `src/pair.mjs` — `tokenize` (the digit-open math branch and the embedded-span branch: the two
  close-scan sites), the walk's `{ch, off, esc}` chars
- `src/config.mjs` — `parseConfig`, `loadFile`, `loadGlobalConfig`, `loadPerFileConfig`
- `src/apply.mjs` — the `--text`/auto-pair branch (where the config is NOT loaded today), the doc-only
  branch's `cleanDocument` options, the pre-loop `opts.text && opts.noRefs` check
- `src/report.mjs` — `formatReport`'s noRefs line (unchanged — read to confirm)
- `test/pair.test.mjs` — `seq`/`alignT` helpers, `pair.escape-dollars` (amendment 23), the
  escaped `\$8\.00`-vs-`$8.00` equal-runs test (the model for T1's align test), the `pair.clean.*` and
  `cli.pair.*` test shapes, the mid-file `runCli` import
- `test/config.test.mjs`, `test/apply.test.mjs` — the `withXdg`/`globalKeep` helpers, the
  `cli.config.*` test shapes
- `test/readme.test.mjs`, `test/properties.test.mjs` — the whitespace-collapsed README pins, the P1
  corpus
- `README.md` (the Home Manager settings sentence), `modules/default.nix` (the `settings` schema
  description), `flake.nix` (the `hm` assertions — unchanged)
- `scripts/replay.sh`, `docs/replay.md` — the replay mechanics, the current (M5-era) state
- `docs/plan-two-exports.md`, `docs/plan-cite-gaps.md` — the house plan shape
- `AGENTS.md` — the check loop, the commit rules, the leak patterns

## Type checking strategy

No typechecker: plain JS, no npm dependencies (AGENTS.md). The check is the unit suite
(`node --test test/*.test.mjs`); it is expected to reject: a range that gets masked (T1's escape pins),
a lone unescaped `$` left in a currency line (the bold-digit pins), a phantom math span in the pair
streams (the tokenize/align/clean pins), a non-boolean `noRefs` accepted (T2's schema pin), a flag
overridden by a config `false` (T2's flag-wins pin), and a pair that silently takes config noRefs
(T2's pair pin). JSDoc comments state the `parseConfig` return shape.

## Testing strategy

- **unit (pure, direct import)**: `escapeDollars` (T1: the 8-shape matrix + idempotence), `tokenize`
  (T1: the range/mask shapes), `parseConfig` (T2: the schema) — the two regexes and the schema are the
  heart of the wave.
- **pipeline (no I/O)**: `cleanPair` (T1: a range pair end-to-end, exact output) — the doc stream's
  escaped range against the content stream's mixed-escape/unescaped range.
- **CLI (subprocess via `runCli`)**: T2 — per-file/global/flag precedence, the wrong-type usage error,
  the pair usage error (auto + explicit); `withXdg` isolates the global config (a hermetic XDG dir).
- **property**: P1 (token invariance, a new corpus entry with the mixed-escape range + `$0$`), P2
  (`escapeDollars` idempotence over the pinned shapes), P3 (the config precedence chain, over the three
  CLI pins).
- **acceptance (manual, not a check)**: T3 the 16-report replay; T4 the two real pairs' byte-identical
  re-run (the `research/` directory of the main checkout, untracked files; the output goes to a tmp dir,
  never back into the checkout).
- **nix checks** (`unit`, `leak`, `leak-selftest`, `format`, `hm`): the capped AGENTS.md loop in T4,
  not per task. The plan file, `docs/replay.md`, the README and `modules/default.nix` are all tracked, so
  the leak check and Alejandra see them: no router path, no e-mail, no private/LAN addresses anywhere in
  them; the new nix line keeps Alejandra's formatting.

## Scenario coverage

| spec scenario | executed by |
| --- | --- |
| the mask: a numeric span's closer not escaped, span not ending in `-`/`–` (amendment 43) | T1 `pair.escape-dollars.range` |
| the mask: a single-digit span `$0$` and `$1{,}300$` stay masked (the lookbehind's edge) | T1 `pair.escape-dollars.range`, `pair.tokenize.range` |
| `escapeDollars` escapes a `$` before a bolded digit (`$**450**`) | T1 `pair.escape-dollars.range` (the unescaped-range shape needs mask AND replace) |
| a line holds no lone unescaped `$` | T1 `pair.escape-dollars.range` (every shape) + P2 |
| already-escaped `\$8.00` is untouched | T1 `pair.escape-dollars.range` |
| pair token stream: a digit-open span ending in a dash or closing with an escaped `$` is a run | T1 `pair.tokenize.range` |
| pair alignment: a doc-escaped range advances against the content's mixed-escape range (the `\$8\.00`-vs-`$8.00` model) | T1 `pair.align.range` |
| pair pipeline: a range pair cleans to the escaped range (exact output, prose ok) | T1 `pair.clean.range` |
| P1 invariance over a mixed-escape range text | `properties.tokens-invariant` (T1's new corpus entry) |
| config: `noRefs` a boolean; absent ⇒ `null`; wrong type ⇒ usage error naming the file (amendment 44) | T2 `config.schema.noRefs`, `cli.config.norefs-bad-type` |
| per-file noRefs applies to an export without a list | T2 `cli.config.norefs-per-file` |
| per-file, then global, then `false`; a per-file `false` stands over a global `true` | T2 `cli.config.norefs-global` |
| the flag stands where given (flag + config `false` ⇒ no-refs ON) | T2 `cli.config.norefs-flag-wins` |
| a pair (explicit `--text` or auto) with effective noRefs ⇒ usage error (amendment 44, cf. 17) | T2 `cli.pair.config-no-refs` |
| README and the HM module name the `noRefs` schema line | T2 `readme.norefs`; the nix `hm` eval (T4) |
| the replay reaches the 16-report state; the structural-variants delta closes | T3 |
| a real pair: footnotes-only output, byte-identical to the tracked behaviour | T4 (both pairs) |
| the nix checks (`unit`, `leak`, `leak-selftest`, `format`, `hm`) | T4 |

## Properties

- **P1 (token invariance, extended)**: for the new corpus entry (a body holding
  `fee $300–\$**450** x and $0$ end`), `tokenize(t)` and
  `tokenize(nonCitationTransform(t))` yield identical `(type, text)` sequences. It PASSES before the fix
  (both sides are identically wrong: `math:$300–$` + `run:450` on both) — it is a regression pin: after
  the fix both sides must be `run:$300–$450`, and a partial fix (mask without the pair guard, or vice
  versa) would make the two sides disagree and the property fail.
- **P2 (escape idempotence)**: `∀s` in the eight pinned shapes:
  `escapeDollars(escapeDollars(s)) === escapeDollars(s)` — a second pass adds nothing (an already-
  escaped `$` is never double-escaped by the `(?<!\\)` guards; a masked span re-masks).
- **P3 (config precedence)**: `effective = flag ?? perFile ?? global ?? false`, stated over values and
  pinned by the three `cli.config.norefs-*` tests (flag `true` + per-file `false` ⇒ on; per-file
  `false` + global `true` ⇒ off; all absent ⇒ `false`).

## Planted violations

The executable check per task is the node suite; each new behaviour is planted red once and seen fail,
and the CLEAN sweep plants the drop-out variants that could stay green by accident. Boxes are ticked
when the red was actually observed. (The T1 RED was already observed in the planner's probes against the
pre-fix code — the implementor re-observes it with the test in place.)

| behaviour | violation planted | must FAIL as | box |
| --- | --- | --- | --- |
| T1: the mask (dash-ending and escaped-closer spans) | the old mask `/(?<!\\)\$\d[^\s$]*\$(?!\d)/g` | `pair.escape-dollars.range`: the mixed-escape shape unchanged, the unescaped range unchanged | ☒ |
| T1: the bold-digit escape | the old second replace `/(?<!\\)\$(?=\d)/g` | `pair.escape-dollars.range`: the unescaped-range shape half-escaped (`price \$300–$**450** x`) | ☒ |
| T1: the pair close-scan guard | the whitespace-only guard (no `esc`/dash skip) | `pair.tokenize.range`: `math:$300–$` + `run:450`; `pair.align.range`: refusal; `pair.clean.range`: `code: "alignment"` | ☒ |
| T2: the `noRefs` schema | ignore the unknown `noRefs` key | `config.schema.noRefs`: the `deepEqual`s miss the key; the bad type comes back `ok: true` | ☒ |
| T2: the precedence chain | `config.noRefs ?? opts.noRefs ?? …` (config beats the flag) | `cli.config.norefs-flag-wins`: exit 1 (refused) where 0 is expected | ☒ |
| T2: the pair refusal | skip the config load in the pair branch | `cli.pair.config-no-refs`: exit 0 and `o.md` written where exit 2 is expected | ☒ |

## Coverage gap

- **Real mixed-escape lines**: one real occurrence exists (the structural-variants report's mixed-escape
  line, replayed in T3 — its bytes live in the replay diff and `docs/replay.md`, not in this plan or the
  tests); the synthetic pins carry the shape. More real ranges are not exercised.
- **`noRefs` through the real HM module**: the nix `hm` eval pins the keep/citeStyle write; the `noRefs`
  pass-through (free attrs → `builtins.toJSON`) is pinned by the CLI subprocess test (synthetic XDG
  dir) and the module description line only.
- **CRLF and long-document range interactions**: P1 pins the transform invariance on a mixed-escape
  body; a real CRLF range line is not tested.
- **`--in-place`/`--out-dir` with config noRefs**: they share `targetOf` with the doc-only path (covered
  by the existing target tests); the noRefs tests use `-o`.

## Snippets

### T1 — `src/text.mjs` (two lines inside `escapeDollars`; the doc comment updated)

```js
/** `$5.99` would open math in a renderer: escape a `$` before a digit (a bolded digit included) outside
 * math. A whitespace-free numeric span is math and keeps its opener (amendment 23) ONLY when its closing
 * `$` is not escaped and the span does not end in `-` or `–` — the left half of a currency range, as in
 * `$300–$450`, or a mixed-escape line, as in `$300–\$**450**` (amendment 43): it is currency, not math.
 * It is masked, then restored. */
export const escapeDollars = (text) => {
  const spans = [];
  // two fixed-length lookbehinds on the CLOSER: a "last content char" class cannot express the dash rule
  // for a single-digit span ($0$: the \d consumes the only content char, [^\s$]* stays empty)
  const masked = text.replace(/(?<!\\)\$\d[^\s$]*(?<![–-])(?<!\\)\$(?!\d)/g, (m) => {
    spans.push(m);
    return `\u0000${spans.length - 1}\u0000`;
  });
  return masked
    .replace(/(?<!\\)\$(?=(\*\*)?\d)/g, "\\$") // a digit, or a BOLDED digit ($**450** — amendment 43)
    .replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)]);
};
```

(the `–` is a literal en dash U+2013; the group in `(\*\*)?` is harmless — the replacement is a literal.)

The verified matrix (planner probes against the pre- and post-fix code; RED column = today's output):

| input | today (RED) | expected (GREEN) |
| --- | --- | --- |
| `fee $300–\$**450** x` | unchanged (the mask swallows `$300–\$`) | `fee \$300–\$**450** x` |
| `price $300–$**450** x` | unchanged (the mask swallows `$300–$`) | `price \$300–\$**450** x` |
| `range $300–$450 total` | `range \$300–\$450 total` | `range \$300–\$450 total` |
| `range $10-$20 and $30$ math` | `range \$10-\$20 and $30$ math` | `range \$10-\$20 and $30$ math` |
| `from $5 to $10 each` | `from \$5 to \$10 each` | `from \$5 to \$10 each` |
| `cost $0$ when 0 output` | unchanged | unchanged |
| `rate $1{,}300$ flat` | unchanged | unchanged |
| `\$8.00 each` | unchanged | unchanged |

### T1 — `src/pair.mjs` (both close-scan sites; the comment updated)

Main loop (the line after the `!isDigit(after)` check):

```js
            // skip the candidate close: the span holds whitespace, or the closer is escaped, or the
            // span ends in - or – (the left half of a currency range, as in $300–$450, or the
            // mixed-escape line $300–\$**450** — amendments 20–22, 43)
            if (
              isDigit(next) &&
              (chars.slice(k + 1, display ? m + 1 : m).some(({ ch }) => isSpace(ch)) ||
                chars[m].esc ||
                chars[m - 1].ch === "-" ||
                chars[m - 1].ch === "–")
            )
              continue;
```

The embedded-span branch (same rule, its own names):

```js
                if (
                  isDigit(nx) &&
                  (chars.slice(p + 1, disp ? m + 1 : m).some(({ ch }) => isSpace(ch)) ||
                    chars[m].esc ||
                    chars[m - 1].ch === "-" ||
                    chars[m - 1].ch === "–")
                )
                  continue;
```

Verified tokenize shapes (RED → GREEN): `fee $300–\$**450** x`: today
`["run:fee","math:$300–$","run:450","run:x"]` → `["run:fee","run:$300–$450","run:x"]`;
`price $300–$**450** x`: today `["run:price","math:$300–$","run:450","run:x"]` →
`["run:price","run:$300–$450","run:x"]`; `range $10-$20 and $30$ math` →
`["run:range","run:$10-$20","run:and","math:$30$","run:math"]` (the `$10-$20` run, the `$30$` math);
`cost $0$ when 0 output` and `rate $1{,}300$ flat` keep their math tokens (unchanged).

### T1 — `test/pair.test.mjs` (+4 tests, no new imports)

```js
test("pair.escape-dollars: a numeric span ending in a dash or closing with an escaped $ is currency, not math (amendment 43)", () => {
  const shapes = [
    ["fee $300–\\$**450** x", "fee \\$300–\\$**450** x"], // the mixed-escape line (the real bug)
    ["price $300–$**450** x", "price \\$300–\\$**450** x"], // the fully unescaped range
    ["range $300–$450 total", "range \\$300–\\$450 total"], // a plain en-dash range
    ["range $10-$20 and $30$ math", "range \\$10-\\$20 and $30$ math"], // a hyphen range; the math stays
    ["from $5 to $10 each", "from \\$5 to \\$10 each"],
    ["cost $0$ when 0 output", "cost $0$ when 0 output"], // single-digit math (the lookbehind's edge)
    ["rate $1{,}300$ flat", "rate $1{,}300$ flat"], // comma math
    ["\\$8.00 each", "\\$8.00 each"], // already escaped
  ];
  for (const [input, expected] of shapes) {
    assert.equal(escapeDollars(input), expected, input);
    assert.equal(escapeDollars(escapeDollars(input)), expected, `idempotent (P2): ${input}`);
  }
});

test("pair.tokenize: a digit-open span ending in a dash or closing with an escaped $ is a run (amendment 43)", () => {
  assert.deepEqual(seq(tokenize("fee $300–\\$**450** x")), ["run:fee", "run:$300–$450", "run:x"]);
  assert.deepEqual(seq(tokenize("price $300–$**450** x")), ["run:price", "run:$300–$450", "run:x"]);
  assert.deepEqual(seq(tokenize("range $10-$20 and $30$ math")), [
    "run:range", "run:$10-$20", "run:and", "math:$30$", "run:math",
  ]);
  assert.deepEqual(seq(tokenize("cost $0$ when 0 output")), ["run:cost", "math:$0$", "run:when", "run:0", "run:output"]);
  assert.deepEqual(seq(tokenize("rate $1{,}300$ flat")), ["run:rate", "math:$1{,}300$", "run:flat"]);
});

test("pair.align.matches: a doc-escaped currency range advances against the content's mixed-escape range (amendment 43)", () => {
  const a = alignT("fee \\$300–\\$**450** x\n", "fee $300–\\$**450** x\n");
  assert.equal(a.ok, true, a.reason);
  assert.deepEqual(a.sites, []);
  assert.deepEqual(a.formulas, []);
  assert.deepEqual(a.artifacts, []);
});

test("pair.clean.range: a pair with a currency range cleans to the escaped range (amendment 43)", () => {
  const p = rawPair({
    content: "# T\n\nthe fee is $300–$**450** (two to three hours) total.\n",
    doc: "# **T**\n\nthe fee is $300–\\$**450** (two to three hours) total.\n",
    refs: ["Alpha"],
  });
  const r = cleanPair(p.doc, p.content);
  assert.ok(r.ok, r.message);
  assert.equal(r.output, "# T\n\nthe fee is \\$300–\\$**450** (two to three hours) total.\n\n## Works cited\n\n[^1]: Alpha, <https://e1.invalid/p>\n");
  assert.equal(r.report.noRefs, false);
  assert.ok(r.report.prose.ok);
});
```

### T1 — `test/properties.test.mjs` (one new P1 corpus entry)

```js
    rawDoc("# **Title**\n\nfee $300–\\$**450** x and $0$ end\n"),
```

(a regression pin — it passes before AND after the fix; see P1.)

### T2 — `src/config.mjs` (the `noRefs` schema; the header comment's schema line gains `noRefs`)

```js
/**
 * Validate one configuration document (already-parsed JSON).
 * @param {string} path for the error messages
 * @param {unknown} cfg
 * @returns {{ok: true, keep: string[], citeStyle: string|null, noRefs: boolean|null} | {ok: false, message: string}}
 */
```

inside `parseConfig`, after the `citeStyle` block:

```js
    let noRefs = null;
    if (cfg.noRefs !== undefined) {
      if (typeof cfg.noRefs !== "boolean") throw new Error('"noRefs" must be a boolean');
      noRefs = cfg.noRefs;
    }
    return { ok: true, keep, citeStyle, noRefs };
```

and `loadFile`'s missing-file default: `return { ok: true, keep: [], citeStyle: null, noRefs: null };`

### T2 — `src/apply.mjs` (the effective noRefs; the pair refusal)

The pair branch (replaces the `if (opts.noRefs) { return usage(…); }` block; the pre-loop
`opts.text && opts.noRefs` check stays as the early flag+explicit-pair fast fail):

```js
    if (textGiven) {
      // no math.json; the per-file config is read for noRefs only (amendment 44) — keep and
      // citeStyle keep having no effect in a pair (the content text decides what a digit is)
      const config = loadPerFileConfig(dirname(path));
      if (!config.ok) return usage(io, config.message);
      if (opts.noRefs ?? config.noRefs ?? global.noRefs ?? false) {
        return usage(io, "--no-refs does not apply to a pair: the doc export's reference list is used");
      }
```

The doc-only branch's `cleanDocument` options (replaces `noRefs: opts.noRefs,`):

```js
      noRefs: opts.noRefs ?? config.noRefs ?? global.noRefs ?? false,
```

### T2 — `README.md` (the Home Manager settings sentence) and `modules/default.nix` (the schema description)

```
`settings` is the tool's global configuration (spec §Configuration): `keep`, a list of name
tokens whose digits are never split, `citeStyle` (`auto`, `word` or `tag`) and `noRefs` (a
boolean that stands for `--no-refs`). The file is written only when `settings` is non-empty,
and the command line always wins over it.
```

```nix
        Global configuration for the tool, written to
        ``$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json`` (or ``~/.config/gdr-clean/gdr-clean.json``
        when unset). Schema: ``keep`` (a list of name tokens whose digits are never split),
        ``citeStyle`` (``auto``, ``word`` or ``tag``) and ``noRefs`` (a boolean that stands for
        ``--no-refs``). The command line always wins.
```

README.md:108 (the per-file/global config sentence) changes from "or the global one at
  `$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/…` when unset), which also takes
  `citeStyle`." to the same line ending "which also takes `citeStyle` and `noRefs`." — no test pins
  that line; the new `readme.norefs` test pins the HM sentence above.

(the `hm` flake assertions pass the keep/citeStyle settings and are untouched; no `flake.lock` change.)

### T2 — the tests

`test/config.test.mjs` (+1 test; the three `deepEqual` expectations gain `noRefs: null` — two in
`config.schema.ok`, one in `config.schema.citeStyle`):

```js
test("config.schema.noRefs: a boolean; absent is null; a wrong type is an error naming the file (amendment 44)", () => {
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { noRefs: true }), { ok: true, keep: [], citeStyle: null, noRefs: true });
  assert.deepEqual(parseConfig("/g/gdr-clean.json", { noRefs: false }), { ok: true, keep: [], citeStyle: null, noRefs: false });
  assert.deepEqual(parseConfig("/g/gdr-clean.json", {}), { ok: true, keep: [], citeStyle: null, noRefs: null });
  const bad = parseConfig("/g/gdr-clean.json", { noRefs: "yes" });
  assert.equal(bad.ok, false);
  assert.ok(bad.message.startsWith("/g/gdr-clean.json:"), bad.message);
  assert.ok(bad.message.endsWith('"noRefs" must be a boolean'), bad.message);
});
```

`test/apply.test.mjs` (+4 tests; the existing `withXdg` helper is reused; the global file is written
with the existing `write` helper, as `globalKeep` does):

```js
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
```

`test/pair.test.mjs` (+1 test; `runCli` is already imported, `rawPair`/`scratch`/`write`/`join`/
`existsSync` come from the existing fixture import):

```js
test("cli.pair.config-no-refs: a pair with a noRefs config is a usage error, auto and explicit (amendment 44)", () => {
  const d = scratch();
  const p = rawPair({ content: "# T\n\nA claim.\n", doc: "# **T**\n\nA claim.\n", refs: ["Alpha"] });
  write(d, "R.md", p.content);
  write(d, "R.docx.md", p.doc);
  write(d, "gdr-clean.json", JSON.stringify({ noRefs: true }));
  const auto = runCli(["apply", join(d, "R.docx.md"), "-o", join(d, "o.md")]);
  assert.equal(auto.status, 2, auto.stderr);
  assert.ok(auto.stderr.includes("--no-refs does not apply to a pair"), auto.stderr);
  const explicit = runCli(["apply", "--text", join(d, "R.md"), join(d, "R.docx.md"), "-o", join(d, "o.md")]);
  assert.equal(explicit.status, 2, explicit.stderr);
  assert.ok(explicit.stderr.includes("--no-refs does not apply to a pair"), explicit.stderr);
  assert.ok(!existsSync(join(d, "o.md")), "nothing written on a usage error");
});
```

`test/readme.test.mjs` (+1 test):

```js
test("readme.norefs: the configuration schema names noRefs as the config form of --no-refs", () => {
  for (const part of ["noRefs", "--no-refs"]) assert.ok(readme.includes(part), part);
});
```

### T3 — the replay (recorded baseline; the router checkout is named on the command line only)

Re-run (after T1+T2; the checkout is the sibling pi-task-router repository, READ-ONLY; its path must
not be copied into any tracked file):

```sh
bash scripts/replay.sh <router-checkout> --out <a fresh tmp dir>
```

Baseline (pre-fix, recorded 2026-12-01 with the pre-fix branch code; router `main` @ `6bde7d2`):

| status | reports |
| --- | --- |
| identical (5) | `autonomous-code-review-economics`, `autonomous-merge-pipeline-size-limits`, `llm-code-review-economics`, `local-agent-harness-architecture`, `local-llm-agent-loops` |
| differs (9) | `agentic-plan-and-code-sizing`, `code-review-risk-classification`, `coding-agent-loop-harness-research`, `frontier-model-plan-review-protocol`, `llm-code-review-structural-variants`, `llm-routing-for-coding-agents`, `local-model-coding-orchestration-research`, `strong-model-oversight-for-agents`, `two-tier-agent-planning-architecture` |
| no tracked report (1) | `local-llm-single-repo-architecture` |
| refused (1) | `qwen-multi-agent-benchmark` — `no reference list (#### **Works cited**); rerun with --no-refs to clean the escapes and headings only` |

The `llm-code-review-structural-variants` diff is exactly ONE line: the replayed
the mixed-escape line (its replayed-vs-tracked bytes are in the T3 replay diff, quoted in `docs/replay.md`) — the mixed-escape range,
closed by amendment 43. Expected post-fix: **6 identical** (the five plus
`llm-code-review-structural-variants`), **8 differs** (the other eight, their diffs unchanged),
**1 untracked**, **1 refused** (`qwen` — the documented refusal: the router would need a per-file
`{"noRefs": true}` next to its originals or a `--no-refs` in the replay; this repo must not write to
that repository — the owner takes the regeneration steps from a TODO file). Exit 1 (differences and a
refusal remain).

`docs/replay.md` is rewritten to the 16-report state: the Result table (16 rows: slug, status, what is
left), the still-valid D1–D4 explanations kept (they describe batch-1/2 reports that remain in the
set), the batch-4 deltas explained per report as the replay's diffs show, the `qwen` refusal
documented, the "Sidecars of this replay" line updated (router branch/commit, the tool's merge
commit), and a one-paragraph note that this wave closed the structural-variants delta (amendment 43).
No router path in the doc (the leak check).

### T4 — the verification

```sh
# the capped AGENTS.md loop (the sandbox denies ~/.cache/nix):
export XDG_CACHE_HOME=/run/user/1000/pi/tmp/nix-cache XDG_DATA_HOME=/run/user/1000/pi/tmp/nix-data
F=git+file://$PWD o=(--option eval-cache false) cap=$((20 * 1024 * 1024))
names=$( (ulimit -v $cap && exec timeout -s KILL 300 nix eval --json "$F#checks.x86_64-linux" --apply builtins.attrNames "${o[@]}") ) &&
  names=$(jq -er '.[]' <<<"$names") || echo "LISTING FAILED"
for c in $names; do
  (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.$c" "${o[@]}") || echo "FAILED $c"
done
```

`git add` everything first (the flake reads the index). Expect no `LISTING FAILED` / `FAILED` line.

```sh
# the two real pairs (the research/ directory of the MAIN checkout, untracked files; auto-pair by
# complement; the overrides sidecars sit next to the files; the output goes to a tmp dir, never back
# into the checkout):
cd <main checkout>/research
node <worktree>/bin/gdr-clean.mjs apply "Multi-Agent Prompt Cache Strategy.docx.md" --out <tmp>/multi.md
node <worktree>/bin/gdr-clean.mjs apply "Local LLM Subagent Architectures.docx.md" --out <tmp>/sub.md
cmp "Multi-Agent Prompt Cache Strategy.docx.clean.md" <tmp>/multi.md   # must be byte-identical
cmp "Local LLM Subagent Architectures.docx.clean.md" <tmp>/sub.md      # must be byte-identical
```

Baseline (pre-fix, recorded 2026-12-01): both pairs already byte-identical — the amendments touch
neither (the real pairs contain no currency range and no configuration is read differently).

## Tasks

One task = one commit = one RED→GREEN→CLEAN step; commit with `git -c commit.gpgsign=false commit`.
Every task ends with flipping its own status in THIS file to `done` and ticking its planted-violation
boxes (the plan tracks its own tasks, like `docs/plan-hm-ci-flags.md`); the flip rides in the same
commit. Check command for every task: `node --test test/*.test.mjs` (all green before the commit; the
suite starts this wave at **251** passing — verified 2026-12-01). The nix checks run at T4, not per
task. Before T1: the branch fast-forwards onto main (HEAD `359bd9f` is main's parent): `git rebase
main` → HEAD `23e3f66`; re-run the suite (251 green) and start.

### T1 — a currency range is not math (status: done)

- **goal**: amendment 43 — `escapeDollars` (both modes) no longer masks a numeric span whose content
  ends in `-`/`–` or whose closing `$` is escaped, and escapes a `$` before a bolded digit; the pair
  tokenizer's digit-open close scan skips a closer that is escaped or preceded by a dash (both call
  sites), so a range tokenizes as one run on both sides of a pair.
- **files**: THIS file (new — it is committed here; its status flips ride in the later task
  commits), `src/text.mjs`, `src/pair.mjs`, `test/pair.test.mjs` (+4 tests),
  `test/properties.test.mjs` (+1 corpus entry).
- **RED (write first)**: the four tests and the corpus entry from the snippets.
  - **expected RED**: `node --test test/pair.test.mjs` → `pair.escape-dollars.range` fails (the
    mixed-escape and unescaped-range shapes come back unchanged); `pair.tokenize.range` fails
    (actual `["run:fee","math:$300–$","run:450","run:x"]` where a single run is expected);
    `pair.align.range` fails (`ok: false`, reason "different token" — the doc side is one run, the
    content side a math span + a run); `pair.clean.range` fails (`code: "alignment"`). The
    `properties.tokens-invariant` corpus entry PASSES in RED (P1 is a regression pin — both sides are
    identically wrong today). `node --test test/*.test.mjs` → 251 pass, 4 fail.
- **GREEN**: the two `escapeDollars` lines + comment (snippet T1a), the two close-scan guards +
  comment (snippet T1b).
- **CLEAN**: suite green (**255**); planted-violation sweep (old mask; old second replace; whitespace-
  only guard) per the table; the pre-existing `pair.escape-dollars` (amendment 23), `pair.tokenize.math`
  (amendments 20–21, 28) and the canonical pair's `\$8.00` pins stay byte-identical and green.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `range-norefs: a currency range is not math (amendment 43)`

### T2 — noRefs in the configuration (status: done)

- **goal**: amendment 44 — `parseConfig` accepts `noRefs` (boolean; wrong type = a usage error naming
  the file); `apply` resolves the effective noRefs as flag ⇒ per-file ⇒ global ⇒ `false` (the flag
  stands where given: flag present ⇒ no-refs on, the configuration decides only when the flag is
  absent); a pair (explicit `--text` or auto) with effective noRefs true is a usage error, same message
  as today's flag+pair check; the README settings line and the HM module's schema description name the
  key.
- **files**: `src/config.mjs`, `src/apply.mjs`, `test/config.test.mjs` (+1 test, the stated
  `config.schema.ok` change plus the three `deepEqual` expectations gaining `noRefs: null` — two in
  `config.schema.ok`, one in `config.schema.citeStyle`), `test/apply.test.mjs` (+4 tests),
  `test/pair.test.mjs` (+1 test), `test/readme.test.mjs` (+1 test), `README.md`, `modules/default.nix`.
- **RED (write first)**: the six new tests from the snippets (plus the `config.schema.ok` expectation
  change).
  - **expected RED**: `node --test test/config.test.mjs test/apply.test.mjs test/pair.test.mjs
    test/readme.test.mjs` → `config.schema.noRefs` fails (the returned objects hold no `noRefs` key;
    the bad type comes back `ok: true`); `config.schema.ok` AND `config.schema.citeStyle` fail (their
    changed expectations miss the key);
    `cli.config.norefs-per-file` fails (exit 1, the no-list refusal, where 0 is expected);
    `cli.config.norefs-global` fails on its first run (exit 1); `cli.config.norefs-bad-type` fails
    (exit 1 — the file is ignored today — where 2 is expected); `cli.pair.config-no-refs` fails
    (exit 0 and `o.md` written where 2 is expected); `readme.norefs` fails (`noRefs` absent from the
    README). `cli.config.norefs-flag-wins` PASSES in RED (the flag already works; the config is
    ignored — it pins the unchanged behaviour). The `cli.config.norefs-global` sub-case (per-file
    `false` + global `true` ⇒ exit 1) also passes in RED. `node --test test/*.test.mjs` → 254 pass,
    8 fail (6 new + the two changed expectations).
- **GREEN**: `parseConfig`/`loadFile` per the snippets; the pair branch's config load + effective
  noRefs + refusal; the doc-only `noRefs` line; the README sentence; the nix description line.
- **CLEAN**: suite green (**262**); planted-violation sweep (ignore the key; config-beats-flag
  precedence; no config load in the pair branch) per the table; the pre-existing `cli.config.*`
  (keep/citeStyle precedence), `refs.missing`, `refs.no-refs`, `cli.pair.text-usage` and
  `cli.pair.auto-no-refs` (the flag+pair checks) stay green.
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `range-norefs: noRefs in the configuration (amendment 44)`

### T3 — the 16-report replay, `docs/replay.md` refreshed (status: done)

- **goal**: the replay reaches the expected post-fix state (6 identical, 8 differs, 1 untracked,
  1 refused — the structural-variants delta closed by T1, `qwen` still refused as documented);
  `docs/replay.md` is rewritten from the M5-era 8-report state to the 16-report state.
- **files**: `docs/replay.md` (rewrite).
- **RED**: not applicable (a docs task; its check is the replay's status lines).
- **step**: re-run the replay per the T3 snippet; record the per-report status lines; verify they
  match the expected post-fix table. The ONLY allowed movement is structural-variants flipping
  differ → identical; structural-variants NOT flipping is a STOP as well. ANY other report moving in
  ANY direction — a new delta, an identical report newly differing (a regression), a differing report
  newly identical, or a refusal changing — is a STOP: something else changed upstream or the fix
  regressed. Beyond the status lines: the eight differing reports' diffs must be BYTE-IDENTICAL to the
  recorded pre-fix diffs (replay.sh prints them; compare, do not just read — the new bold-digit escape
  can move any `$` before `**digit` in any report). Record the full status lines and report back
  before touching the doc (never a silent rewrite); rewrite `docs/replay.md` per the snippet
  (the 16-row table, the kept D1–D4 explanations, the batch-4 delta explanations, the documented
  `qwen` refusal, the updated sidecars line, the wave-4 note; NO router path in the doc).
- **CLEAN**: `node --test test/*.test.mjs` still **262** (no test change); the doc is leak-safe by
  construction (the leak check itself runs at T4).
- **acceptance**: the replay's status lines exactly as expected; `git diff --stat` shows
  `docs/replay.md` only.
- **commit**: `replay: refresh to the 16-report state (amendment 43 closes the structural-variants
  delta)`

### T4 — verification, version 0.5.0, close-out (status: done)

- **goal**: the full capped nix check loop is green over the final tree (the plan, the refreshed
  `docs/replay.md`, the README and the nix line are all tracked and seen by `leak`/`format`/`hm`); the
  two real pairs re-run BYTE-IDENTICAL; the version bumps (open question 1); the plan closes.
- **files**: `package.json` (`"version": "0.5.0"` — the Nix derivation follows it, `flake.lock`
  untouched), THIS file (statuses + boxes).
- **step**: `git add -A` (the flake reads the index), then the T4 snippet: the capped nix loop (expect
  no `LISTING FAILED` / `FAILED`), then the two-pairs acceptance (expect both `cmp`s silent).
- **CLEAN**: suite green (**262**); flip every status in THIS file to `done`, tick every box (the plan
  closes here).
- **acceptance**: the nix loop + the two `cmp`s, per the snippet.
- **commit**: `range-norefs: verification and close-out (version 0.5.0)`
  (the commit also flips the remaining statuses to `done` — the plan closes here.)

## Open questions

1. **The version bump — RESOLVED (main confirmed):** bump to **0.5.0 in T4** (house pattern, the
   new configuration option is user-visible). T4's `package.json` line stands as written.
