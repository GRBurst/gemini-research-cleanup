# Replay of the sixteen reports

The three seed scripts (`docs/seed/`) cleaned eight Deep Research exports by hand-tuned rules. The replay runs
`gdr-clean` over the sixteen raw exports the router tracks and compares each result with the tracked report. It is a
manual acceptance test, not a flake check: the tool must not depend on that repository.

    scripts/seed-sidecars.mjs --out <router>/docs/research/cleanup --originals <router>/docs/research/originals
    scripts/replay.sh <router>

`seed-sidecars.mjs` reads the formula tables and the hand-split fusions out of the seed scripts (batches 1-3); the
batch-4 sidecars are maintained in the router's own `docs/research/cleanup/`. `replay.sh` cleans every original that
has a tracked report (one batch-4 original, `local-llm-single-repo-architecture`, has none yet: listed, not
replayed) with the sidecars in `docs/research/cleanup/` and the keep list in `docs/research/originals/gdr-clean.json`,
writes only to `--out`, and shows a diff for every report that differs.

Sidecars of this replay: pi-task-router, branch `main`, commit 6bde7d2. Tool at that point: `7b2433e`.

## Result

| Report | Replay | What is left |
|---|---|---|
| `agentic-plan-and-code-sizing` | differs in 2 lines | D1, D2 |
| `autonomous-code-review-economics` | identical | nothing |
| `autonomous-merge-pipeline-size-limits` | identical | nothing |
| `code-review-risk-classification` | differs in 29 lines | D5 |
| `coding-agent-loop-harness-research` | differs in 2 lines | D4 |
| `frontier-model-plan-review-protocol` | differs in 9 lines | D1, D2 |
| `llm-code-review-economics` | identical | nothing |
| `llm-code-review-structural-variants` | identical | nothing — its delta closed by this wave (below) |
| `llm-routing-for-coding-agents` | differs in 12 lines | D1, D2 |
| `local-agent-harness-architecture` | identical | nothing |
| `local-llm-agent-loops` | identical | nothing |
| `local-llm-single-repo-architecture` | no tracked report | listed, not replayed |
| `local-model-coding-orchestration-research` | differs in 15 lines | D1, D2 |
| `qwen-multi-agent-benchmark` | refused | no reference list (the documented refusal below) |
| `strong-model-oversight-for-agents` | differs in 17 lines | D1, D2 |
| `two-tier-agent-planning-architecture` | differs in 10 lines | D1, D2, D3 |

Of the fourteen replayed reports, six are byte-identical; the eight that differ are exactly the D1-D5 deltas below,
and dropping those lines leaves the tracked version (no hunk touches a formula). The tool's report over the
fourteen: prose check ok, no dangling citation, no lint finding. The per-citation comparison (every `[^n]`, as
multisets of citation number, and of 22 characters of left context) agrees for all of them except
`two-tier-agent-planning-architecture` (D3: the replay carries the one citation the seed missed) and
`code-review-risk-classification` (D5: the 50 positions hold no `[^n]` in the replayed text); in three further
reports a D2 unescape falls inside the 22-character window (1, 7 and 8 citations; the numbers are equal).

## This wave closed one delta

`llm-code-review-structural-variants` differed by exactly one line: its export holds a mixed-escape currency range
(the first `$` unescaped, the second escaped by a hand override in the sidecar), and before this wave the mask
treated the range as a numeric math span, so the opener stayed unescaped: the replayed line read `$300–\$**450**`
where the tracked one reads `\$300–\$**450**`. Amendment 43 (a numeric span whose closing `$` is escaped is
currency, not math) closed it: the replayed line now escapes both dollars and the report is byte-identical.

## Deltas, explained

- **D1. A blank line after a bold heading (batches 1 and 2).** The seed scripts removed bold from headings with
  `/^(#+) \*\*(.*)\*\*\s*$/gm`, whose `\s*` also swallowed the newline after the heading: `## Title` was glued to the next
  paragraph. Batch 3 had no such bug. The tool keeps the blank line (98 blank lines, one per converted heading of the body). The
  line counts are equal once those lines are dropped. Renders the same; not a defect of the tool.
- **D2. Escapes.** The tracked reports of batches 1 and 2 keep `\)`, `\[`, `\]`, `\#`, `\>`, `\<` and, in titles,
  `\|`; batch 3 had unescaped all of them, and `_` too. The tool unescapes `( ) [ ] # < > |` where the plain character
  starts no Markdown or HTML (spec, amendment 9), so batches 1 and 2 now lose those backslashes (24 `\)`, 17 `\[`/`\]`
  pairs, 10 `\>`, 14 `\|` in titles, 2 `\#`, 2 `\<`). The JSON snippet in an indented code block
  loses its `\[ \]`; the drawn box of the frontier report keeps its `\|` (a line that starts with a pipe stays escaped).
- **D3. One citation the seed missed.** `two-tier-agent-planning-architecture`, table cell `**Terminal-Bench 2.0**3`:
  the seed left the 3 glued to the closing `**` (batch 2's pass had no rule that reached it); the tool converts it to
  `**Terminal-Bench 2.0**[^3]`. The tracked report is the one at fault.
- **D4. Batch 3 against the guards (loop report).** The tool keeps `\<` before a letter (`goto \<line> navigation`: unescaped
  it is an HTML tag and vanishes when rendered) and the three `\_` that are not between word characters
  (`(\_action_error_state)`). Batch 3 removed them.
- **D5. Word-glued digits under the detected tag style (risk report).** The export's citations are claim tags with
  the digit glued (`\[peer-reviewed\]2`), so the auto detection reports `tag`; under tag, a digit after a claim tag is
  a citation, a digit glued to a plain word is not (that is the `word` style). Fifty positions in 29 lines are
  word-glued (table cells such as `CodeRabbit4` and `Peer-reviewed2`, one prose line, `cited in12`): the
  hand-cleaned tracked report converted all of them to `[^n]`; the tag-style replay leaves them glued. An explicit
  `--cite-style word` converts those positions (and more), so no single auto-detected style reproduces the hand mix;
  the difference is conversion coverage, not content.

## The refusal

`qwen-multi-agent-benchmark` is refused: its export carries no reference list
(`no reference list (#### **Works cited**); rerun with --no-refs to clean the escapes and headings only`). Cleaning
it would need a per-file `{"noRefs": true}` next to the originals (or a `--no-refs` in the replay); this repository
never writes to the router checkout, so the refusal stands and the regeneration steps are recorded in the router's
own TODO file.

## What the replay needed besides the seed tables (hand fixes)

The tracked reports carry fixes made after the scripts ran. Each is in the sidecars as an override, the tool's
mechanism for a hand split (the report lists the decimal and name-like sites to make them findable):

| Report | Key (text after unescaping) | Becomes |
|---|---|---|
| `llm-routing-for-coding-agents` | `Apache 2.07.` | `Apache 2.0[^7].` |
| | `LiveCodeBench v533` | `LiveCodeBench v5[^33]` |
| | `unverified\*30` | `unverified\*[^30]` |
| | `N>2N > 2N>2` | `$N > 2$` (Word's equation fallback text, repeated three times in a header cell) |
| `strong-model-oversight-for-agents` | `to 6.03.` | `to 6.0[^3].` |
| | `Terminal-Bench 2.13.` | `Terminal-Bench 2.1[^3].` |
| `local-model-coding-orchestration-research` | `Terminal-Bench 2.021.` | `Terminal-Bench 2.0[^21].` |
| | `speedup vs. GPT-51` | `speedup vs. GPT-5[^1]` |
| | `Fable 53` | `Fable 5[^3]` |
| | an OpenReview URL with a `referrer` query | the URL without it (the tracked reference is trimmed) |

`docs/research/originals/gdr-clean.json` keeps `AI21` and `M3` (both capitalised, so the tool had converted them and
listed them as `name-like`). The seed overrides themselves (batch 1: five in `llm-routing`, four in `local-model`;
batch 3: five in `autonomous-merge`) are carried over unchanged.

## What the replay changed in the tool

Spec amendments 9 to 12, each written as a failing test first: the wider guarded escape set, opening against closing
`**`, digits after a closing quote or `}`, and digits after a tag bracket whatever follows. Also a link destination
with escaped parentheses (`...\(/profile\)`), which the first run refused as a stray reference line, and the keep
list without `Opus4`, `Sonnet4`, `Haiku3` (in the exports, glued, they were citations).

## Findings about the tracked reports

- `docs/research/cleanup.md` counts "Cited" for batch 2 over the whole file, reference definitions included: the true
  numbers of citations in the body are 25 (`agentic-plan-and-code-sizing`), 28 (`frontier-model-plan-review-protocol`)
  and 25 (`two-tier-agent-planning-architecture`), not 58, 40 and 35. `llm-routing-for-coding-agents` has 31 after the
  hand fixes, not 30.
- The formula doubts listed there (OCR in batch 3, the `+`/`−` cells, `\le` against `<`) are carried over as they were:
  the math sidecars hold the transcriptions of the seed tables; nothing was looked at again.
