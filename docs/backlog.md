# Backlog: gaps found by batch 4

Found while cleaning the seven exports of batch 4 with `gdr-clean` 0.1.0 (commit 078975e) in pi-task-router's
`docs/research/` (its `cleanup.md`, section "Batch 4"). Nothing here is fixed; each item is a candidate for a spec
amendment, a failing test first. The shapes below are synthetic; the counts are from the six reports with a
reference list (about 50 hand fixes and keep entries in all).

## Citations the rules leave glued

The report lists them under "remaining glued digits", so they are findable, but each costs an override.

1. **Digits before `)` and a second punctuation mark** (about 30 sites). `models3),` `cost12);` `claim7)—`: the
   `word` rule allows at most one of `, . ; : ! ? ) ]` between the digits and the following space, `|` or end of line,
   and these have two (or an em dash). Candidate: allow a closing bracket followed by one such mark, and the em dash
   as a separator; keep the digits-before-`)` shape (`latency)4 `) as it is.
2. **Three-digit runs over the reference count** (3 sites). `F119` is `F1` plus 19, `RQ354` is `RQ3` plus 54,
   `v117` is `v1` plus 17: the digit run is read whole, exceeds the number of references and is dropped. Candidate:
   when the whole run is out of range, report the splits that are in range (as the decimal case does) instead of
   saying nothing.
3. **Number fusions.** `Table 91` is `Table 9` plus 1, `Section 330` is `Section 3` plus 30, `0.53324` is
   `0.533` plus 24, `0.3331` is `0.333` plus 1. The decimal rule only looks at `\d+\.\d{2,4}` right after a word;
   a decimal after a dash or with five fraction digits, and an integer fused to a citation, are not in any listing.
   Found by hand (numbers after `Table`, `Figure`, `Section`; decimals with more digits than their neighbours).
   Candidate: list integers after `Table|Figure|Section|Eq.|Fig.` that exceed a plausible range or whose
   siblings are shorter, and every decimal with three or more fraction digits next to a reference-sized tail.

## Names converted as citations

4. **arXiv ids with a version.** `arXiv:2501.01234v1, ` became `v[^1],`: the token the keep list sees is the run
   `01234v1`, so a keep entry per id was needed (nine in batch 4). Candidate: an arXiv id (`\d{4}\.\d{4,5}v\d+`) is
   never a citation site, built in.
5. **A lowercase word plus digits is converted without a flag.** `CR-Bench-v2 ` became `v[^2]` and was not listed as
   `name-like`: the flag needs a capital letter or digits in the word *before* the glued digits, and `v` has neither.
   Candidate: flag any conversion whose word is one or two letters long; `v2`, `x4`, `k8` are names far more often
   than citations. (`v3` is on the built-in list; `v1`, `v2` are not.)

## Detection and tooling

6. **`--cite-style auto` flips with the keep list.** One report (tags and glued words both in use) was `word`
   until names were added to the keep list, then `tag`, which leaves word-glued citations alone (about 50 of 114).
   The detection is reported, but the flip is silent in effect. Candidate: report the number of sites each style
   would convert, and warn when the other style would convert more than a quarter of what the chosen one leaves.
7. **A `$` before `**` is not escaped.** `$300–$**450**` keeps its second `$` (the escape applies before a digit
   only); a line with an odd number of unescaped `$` can pair with a later one in a renderer. Candidate: escape every
   `$` outside math that cannot be a closing delimiter, or report an odd count per line.
8. **`scripts/replay.sh` takes no per-report options.** It passes the same flags to every original, so a report that
   needs `--cite-style word` and a note that needs `--no-refs` (batch 4) show as `differs` or refused. Candidate: read
   per-report options from a sidecar, `<slug>.args` next to `<slug>.overrides.json`, or let `gdr-clean.json` hold
   `{"options": {"<slug>": ["--cite-style", "word"]}}`; the router meanwhile keeps `docs/research/cleanup/clean-batch4.sh`
   as the replay of batch 4.
9. **`docs/replay.md` says batch 4 has no tracked report.** It has now (seven files); the replay of batches 1–3 is
   unchanged except that the keep list of batch 4 also fixes `FP8` and `INT4` in batch 2's two-tier report (the tracked
   report had both as citations; fixed by hand in the router).
