# Replay of the first eight reports (M5)

The three seed scripts (`docs/seed/`) cleaned eight Deep Research exports by hand-tuned rules. The replay runs
`gdr-clean` over the same raw exports and compares the result with the reports pi-task-router tracks. It is a manual
acceptance test, not a flake check: the tool must not depend on that repository.

    scripts/seed-sidecars.mjs --out <router>/docs/research/cleanup --originals <router>/docs/research/originals
    scripts/replay.sh <router>

`seed-sidecars.mjs` reads the formula tables and the hand-split fusions out of the seed scripts. `replay.sh` cleans
every original that has a tracked report (batch 4 has none yet: listed, not replayed) with the sidecars in
`docs/research/cleanup/` and the keep list in `docs/research/originals/gdr-clean.json`, writes only to `--out`, and
shows a diff for every report that differs.

Sidecars of this replay: pi-task-router, branch `research-cleanup`, commit e13ced4 (off a3bad40; `main` is untouched).
Tool at that point: `ace949d`.

## Result

| Report | Replay | What is left |
|---|---|---|
| `autonomous-merge-pipeline-size-limits` | identical | nothing |
| `coding-agent-loop-harness-research` | differs in 2 lines | D4 |
| `agentic-plan-and-code-sizing` | differs | D1, D2 (2 lines) |
| `frontier-model-plan-review-protocol` | differs | D1, D2 (9 lines) |
| `llm-routing-for-coding-agents` | differs | D1, D2 (12 lines) |
| `local-model-coding-orchestration-research` | differs | D1, D2 (15 lines) |
| `strong-model-oversight-for-agents` | differs | D1, D2 (17 lines) |
| `two-tier-agent-planning-architecture` | differs | D1, D2, D3 (10 lines) |

With the blank line after a heading and the backslashes taken out, every report equals its tracked version except
D3. The per-citation comparison (every `[^n]` with 22 characters of left context, as multisets) agrees for all eight
reports except D3, and the formulas (138 entries from the seed tables, one of them `text`) come out the same.

Report of the tool over the replay (all eight): prose check ok, no dangling citation, no lint finding.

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
