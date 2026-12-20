# gdr-clean: specification

`gdr-clean` cleans Markdown files exported from Gemini Deep Research ("Export to Docs", then downloaded as
Markdown). Node.js ≥ 22, no npm dependencies; ImageMagick (`magick`) is optional. Tests come first (`node:test`),
with small synthetic fixtures that exercise every rule below; fixtures never hold text of a real report.

The first version of this text was a prompt written after six exports (copied verbatim in the first commit of this
repository). Batches 2–4 (fifteen exports in all) forced the amendments listed at the end; the sections below
already include them.

## The input format (observed on fifteen exports)

- Line endings may be CRLF.
- Inline math is exported as images: the body uses `![][imageN]`, and the end of the file holds definitions
  `[imageN]: <data:image/png;base64,...>`. Most are formulas (tau, N ≥ 2, a weighted sum of scores, a SHA256 hash
  expression), not decoration, so they must become LaTeX, not be deleted. Some are not formulas at all (a currency
  cell); an entry may therefore hold raw Markdown (below).
- Citations are digits glued to the preceding word or punctuation, before punctuation, a space, `|` or the end of
  the line: `models3.`, `cost12,`, `latency)4 `, `90%7`, `**bold**12`, `$x$28`. A few appear as `[cite: 5, 11]`.
  Some exports put the number after a claim-type tag, `\[Peer-Reviewed\]11`; one batch escapes the tag and glues
  the digits before it: `tokens9. \[Vendor or practitioner blog\]`. References reach at least 84.
- The reference list starts at `#### **Works cited**`; each entry is
  `> n. Title, [https\://example.org/x](https://example.org/x)` (some have no comma before the link). Titles are
  sometimes truncated by Gemini; leave them as they are. The body may contain `> n. …` lines too (a numbered list in
  a quote): only the lines after the heading are references.
- Markdown escapes everywhere: `\- \+ \~ \. \: \= \!` and `word\_word`.
- Headings are bold: `## **Title**`.
- Currency like `$5.99` would be parsed as math by renderers.
- An export may have no reference list (a prompt-and-result note with a source audit section).

## Commands

Two phases, because the formula images need eyes (a vision model or a human), and the tool itself stays
deterministic. A pair of content and doc export needs no eyes at all (Two exports).

### `gdr-clean extract <file.md>... [--work-dir <dir>]`

- Decodes every image to `<stem>.images/imageN.png`.
- Writes `<stem>.math.json`: `{"1": {"latex": "", "context": "... the threshold ![][image1] is ..."}, ...}`, each
  entry with the sentence around its use as a `context` hint.
- If `magick` exists, also writes `<stem>.images/sheet.png`, a labelled montage of all images at a legible scale, so
  a vision model can transcribe them all from one picture.
- Prints what is left to fill. Images are regenerable and are never committed.
- `<stem>` is the slug of the input's file name (lower case, runs of other characters become `-`): the files
  `Autonomous Merge Pipeline Size Limits.md` and `autonomous-merge-pipeline-size-limits.md` share one sidecar set.
  The sidecars go next to the input, or into `--work-dir`.

### `gdr-clean apply <file.md>... (-o <out> | --out-dir <dir> | --in-place | --dry-run)`

The output is not the input by default: `-o <out>` (one input), `--out-dir <dir>` (the files get their slug names),
`--in-place` (opt-in); at most one of them. Without one of them and without `--dry-run`, each input is written next to
itself as `<name>.clean.md` — its file name with `.clean` inserted before the last `.md`
(`My Report.docx.md` → `My Report.docx.clean.md`); the report names the targets.
`--dry-run` writes nothing (whatever else is given) and prints a unified diff of the input against the cleaned text
(line endings normalised, lines over 200 characters shortened: the data-URI lines of a raw export would drown it).
`--work-dir <dir>` as above.
`--text <file.md>` names the content export paired with the single doc export input (Two exports); it
requires exactly one input.

- Refuses to run while any formula in `<stem>.math.json` is empty, and names the missing ones (not for a pair:
  it decodes no images).
- Replaces `![][imageN]` with `$<latex>$` (an entry with `"text"` instead of `"latex"` is inserted verbatim: it is
  Markdown, not forced into `$…$`) and deletes the data-URI lines.
- Turns glued citations into footnotes `[^n]`, only for 1 ≤ n ≤ the number of references; never inside `$…$` math,
  code, or URLs.
- Converts `[cite: a, b]` to `[^a][^b]`.
- Rewrites the reference list to `## Works cited` with `[^n]: Title, <url>` lines (unescaping the title).
- Removes the Markdown escapes, the bold in headings, and runs of 3+ blank lines; escapes `$` before a digit
  (a bolded digit included) as `\$` outside math; a `$<digit>` span is a one-token number as math only when it
  neither ends in a dash (the left half of a currency range, as in `$300–$450`) nor closes with an escaped `$`
  (a mixed-escape line, as in `$300–\$**450**`) (amendment 43). Escapes that go: `\- \+ \~ \. \: \= \! \( \[` and `word\_word` always; `\) \] \# \< \> \|` where the
  plain character starts no Markdown or HTML: they stay for `\)` after a list number, `\]` before `(`, `\#` and `\>`
  at the start of a line, `\<` before a letter, `/`, `!` or `?`, and `\|` in a table row. Titles lose them all
  (`\_` too) but `\<` before a letter.
- Refuses an export without a reference list unless `--no-refs` is given (escapes and headings only; reported).
- Writes a report (stdout, and `--report <file>` as a JSON array with one object per input, refused and skipped files
  included: `refused: {code, message}`, `skipped`) per file: references, cited ids, uncited ids, dangling
  citations (must be none), ambiguous cases, the overrides applied, the remaining glued-digit sites, the publishing
  lint, and the result of the prose check. The cite-style line names how many sites each style would convert, and
  warns when `auto` chose the style that leaves word-glued sites behind (amendment 45).
- Is idempotent: a second run changes nothing; an already-cleaned file is detected and skipped.

Exit status: 0 done or skipped; 1 refusal (empty formula, no reference list, prose drift, dangling citation, stale
override); 2 usage error.

## Citation styles

`--cite-style auto|word|tag`, default `auto`, the detection reported.

- `word`: digits (1–3) glued to a letter, `)`, `%`, `}`, a closing `**` or `*` (one that follows a word character or
  punctuation, not an opening `**1 – 49 LOC**`), a closing quote (`"` or `\"` after a word character or punctuation,
  not an opening one), or a formula, followed by at most one of `, . ; : ! ? ) ]` or an em dash (—), and, when that
  mark is a closing bracket (`)` or `]`), by one further such mark or an em dash; in every case a space, `|` or the
  end of the line follows.
- `tag`: digits glued to the closing `]` of a claim-type tag (`[Peer-Reviewed]11`, whatever follows, unless more
  digits); a bracket text counts as a tag
  when it is followed by glued digits in the file at least twice (the built-in set `Peer-Reviewed`, `Preprint`,
  `Vendor or practitioner blog` is always one).
- `auto` picks `tag` when most glued sites follow a tag, otherwise `word`. In `tag` style a glued word is left alone;
  in `word` style a tag followed by digits is still a candidate, so the batch-4 shape (`tokens9. \[…\]`) needs no mode of its own.
- `[cite: a, b]` is converted in every style.

## Ambiguous digits: never guess

Digits glued to a word are sometimes part of the name: `Qwen3`, `GPT-5`, `R1`, `v3`, `INT8`, `AVX2`, `DDR5`,
`FP32`, `SHA256`, `4o`. And a version number can swallow a citation: `Apache 2.014 ` is `Apache 2.0` + citation 14,
`CC BY 4.03 ` is `CC BY 4.0` + citation 3, `Claude Opus 4.83` is `Opus 4.8` + 3.

- A built-in allowlist of name tokens (the list above and the names earlier batches needed) is extendable with
  `--keep <token>` or a `gdr-clean.json` (`{"keep": ["Llama3"]}`) next to the files. A token matches as a whole: the
  run of letters and digits that ends in the glued digits.
- A decimal followed by more digits (`\d+\.\d{2,}`) is never converted automatically; it is listed in the report with
  its line number and the candidate splits, and is applied only through an overrides file.
- A glued run read whole that exceeds the number of references is listed in the report with its line number and the
  candidate splits in range (the last one to three digits as the citation), never converted; an override applies one.
- An arXiv id with a version (`\d{4}\.\d{4,5}v\d+`, as in `arXiv:2501.01234v1`) is never a citation site: the version
  digits stay, and the id is listed with the remaining glued digits.
- Any other glued number whose word looks like a name (a capitalised word or one that already holds digits, such as
  `Llama3`), or whose word is one or two letters long (`v2`, `x4` and `k8` are names far more often than
  citations), is converted like any citation and listed in the report as `name-like`, with its line and context, so a
  `--keep` can undo it.

## Overrides

`<stem>.overrides.json` maps literal source text to its replacement, applied to the unescaped text and to the
`[^n]:` lines: `{"Apache 2.014 ": "Apache 2.0[^14] "}`. A key must match at least once (a key that matches nothing is
a refusal: the file is stale). Overrides may change content (a redaction); they are listed in the report. A key
cannot span a formula.

## Configuration

A `gdr-clean.json` next to the files holds per-file settings; a global configuration at
`$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/gdr-clean/gdr-clean.json` when `XDG_CONFIG_HOME`
is unset) holds settings for every file. Same schema for both: `keep`, a list of strings the citation pass
never splits, `citeStyle`, one of `auto`, `word`, `tag`, and `noRefs`, a boolean that stands for `--no-refs`
(amendment 44).

The command line always wins: `--keep` extends the configuration lists (global, then per-file, then the
flag), `--cite-style` stands where given, and `--no-refs` stands where given. Without the flag, `citeStyle`
is the per-file value, then the global one, then `auto`, and `noRefs` is the per-file value, then the global
one, then `false` (still a usage error for a pair, as with the flag). Invalid JSON or a wrong schema in
either file is a usage error that names the file.

A per-report sidecar `<slug>.args` next to the files (the slug as in the overrides sidecar) is a JSON
object with this same schema and carries settings for that report alone: it sits between the command line
and the per-directory configuration, and a sidecar `keep` extends the lists in the order global,
per-directory, sidecar, `--keep` (amendment 46).

## Two exports (a content export and a doc export)

The same research can be exported twice: a **content export** in which the formulas stay as inline and
display LaTeX (`$…$`, `$$…$$`), code stays in backticks, and there are no citations and no works cited, and
a **doc export** in the format above. Given together, the pair needs no `math.json` and no vision step: the
content export is the text the doc export is about, so it decides what a glued digit is without guessing.

- Pairing: `apply --text <content.md> <doc.md> -o …` (exactly one input), or automatically by complement
  search: the input `X.docx.md` pairs with the file next to it named like itself minus `.docx` (`X.md`), and
  the input `X.md` pairs with the file next to it named like itself with `.docx` inserted before the last
  `.md` (`X.docx.md`). `--text` naming the input itself is a usage error. Without a complement, the input runs
  in the doc-only mode above, unchanged. In pair mode
  `--cite-style` and `--keep` have no effect (the content text decides what a digit is), and `--no-refs` is a
  usage error.
- Roles: the output body is the content export (its LaTeX, code and prose); the doc export is read for its
  citation sites and its reference list only. Its images are not decoded; no `<stem>.math.json` is required
  and no `extract` is needed.
- Alignment: both files are read as token streams. A token is a math span (a `$…$` or `$$…$$` span; an
  unescaped `$` opens a span only when the next character is a `$` (display), a letter, or a digit — a digit
  only when the span it closes holds no whitespace, does not end in a dash, and does not close with an escaped
  `$` (a one-token number as math, as in `$0$`; never a currency range, as in `$300–$450`, or a mixed-escape
  line, as in `$300–\$**450**`; a `$` inside a backtick code span is code and neither opens nor closes a
  span, amendment 47); the doc export
  escapes its currency, and an escaped `$` or a `$` before any other character (the lone unit in `($)`, the
  rate in `$/MTok`) is a run; the close is the next `$` that does not sit before a digit, or the next `$$`),
  an image reference `![][imageN]`, or a run of non-whitespace characters after removing escapes, `**` and
  backticks; a table rule line (cells holding only `-` and `:`) is one token. Walking the doc stream against
  the content stream, a doc token matches when it equals the content token, when it is the content token plus
  a trailing run of one to four digits (a citation site), or when both are math spans; after such a pair, a doc
  token that is a run of one to four digits on its own is a citation site, inserted after the math span (a
  citation glued to a formula). Two docx artifact tolerances apply, each reported: a lone `*`, `-` or `+` token
  matches any of the others (a list marker), and a doc token (minus a citation run) matches two or more
  consecutive content tokens when it equals them with all spaces removed (the docx export drops spaces around
  code-span words). Table rule lines match when their cell counts are equal (the two exports render the same
  table's rule with different padding and alignment colons); a different cell count is a different table. The
  doc export's
  works-cited section (from its `#### **Works cited**` heading to the end of the file) has no counterpart and
  is skipped (its image-def lines are stripped before the reference list is parsed, as in the doc-only mode).
  Any other difference — an extra, missing or different token, or a trailing run of five or more digits —
  refuses and prints the first difference with the line and context in both files; a section present in one
  export and absent from the other is such a difference, not a tolerance.
- A citation site `…word<digits>` becomes `[^<digits>]` in the content text, after the word and before any
  following punctuation (`surcharge1.` → `surcharge[^1].`). The run is one citation: `119` is citation 119,
  never 11 and 9. A site whose run exceeds the number of references refuses and is named in the report; the
  fix is an override in the content text (`{"cost": "cost[^11]"}`) or in the source.
- A content token that already holds a digit is never split into name and site automatically (version-like
  names refuse). The exception is the owner's assertion: content that holds `[^n]` at the spot (through an
  override) matches a doc token that is exactly the stem, the run of `n`, and a digit-free suffix; the doc's
  run is consumed and nothing is inserted. An owner's assertion is not a guess.
- A `[cite: a, b]` group in the doc export that the content export does not hold produces `[^a][^b]` after
  the preceding token; if the content export holds the same literal group, the tokens match and the group is
  converted in place as in the doc-only mode.
- The works cited of the output is the doc export's list, rewritten as in the doc-only mode (`## Works
  cited`, `[^n]: Title, <url>` lines) and appended after the content body, which keeps its own source tables
  or notes.
- A pair is deterministic: the same two files always give the same output. `--dry-run` and `--report` work as
  in the doc-only mode; the report's `file` is the doc export, a `paired` field names the content export, and
  the artifact matches are listed with their kind, line and text.

## The prose check

Remove every `[^n]` that the tool added (digits that were glued come back; a converted `[cite: …]` disappears with
its leading space) and the result must equal the non-citation transform of the input (escapes, headings, blank
runs, `$`) exactly, with the overrides applied to both. Otherwise `apply` fails and prints the first drift position.
For a pair the check runs against the content export: the output body with every inserted `[^n]` removed must
equal the non-citation transform of the content export, overrides applied to it; the appended works-cited
block is not part of the check. Otherwise the run is refused and prints the first difference.

## Publishing lint (report only)

The report lists e-mail-like strings, `/home/<name>` paths, RFC 1918 and CGNAT addresses, `.local`, `.lan`,
`.home.arpa`, `.ts.net` hosts and URLs whose host is one bare label (a machine name, not `localhost`) found in the
output, with line numbers. Fixing one is an override, never silent.

## Remaining glued digits

After the conversion the report lists every remaining site where one to four digits are glued to a letter, `%`, `)`,
`*` or a formula (`Qwen3`, `90%7`, `(f)4`, `$x$28`), and every decimal with two to four fraction digits after a word
(`Apache 2.014`) or with four or more fraction digits wherever it sits (`0.53324`), and every integer after
`Table`, `Figure`, `Section`, `Eq.` or `Fig.` that is three digits long or longer than every other integer after the
same label in the file (`Table 91`), the decimals and the label integers with their candidate splits in range (the
last one to three digits as the citation), once per distinct token with its first line and 25 characters of left
context, for an eyeball check of what the rules left alone (the `glued.mjs` helper of the first batches, built in; it
also listed plain numbers such as `2024` and prices, which here are not sites). Code, URLs and footnotes are not
scanned. The terminal shows the first 40; `--report` has them all.

## Done means

- Tests pass and cover each rule, including idempotence, the refusal on missing formulas, the ambiguity report, the
  prose check, and no conversion inside math.
- On a real export: no `data:image` and no `![][image` left, no dangling footnote, no `> n.` reference line left,
  and the prose check passes.
- On a real pair: the output body is the content text plus footnotes only (nothing else changed), every
  footnote number is a reference in the doc export, the works cited is the doc export's list, the paired prose
  check passes, and a second run on the same pair gives the same output.
- A README with the two-phase workflow, including the instruction for the vision step: "Read
  `<stem>.images/sheet.png`, fill `<stem>.math.json` with inline LaTeX, using each entry's context to resolve
  ambiguity," and naming the pair as the one-command path (`apply` on a `X.docx.md` with its `X.md` next to
  it). The README names the one-command invocation without an output flag (the complement is searched next to
  the single input; the output is `name.clean.md`) and the Home Manager module (`programs.gdr-clean`, whose
  `settings` are written to the global configuration).

## Out of scope

OCR (one batch used tesseract because its model had no vision); a possible later `extract --ocr` would pre-fill
drafts marked `"source": "ocr"` that `apply` still refuses until a human confirms them. Takeout exports (HTML with
LaTeX intact) have their own tool.

## Amendments to the first version

1. Output is not in place by default (`-o`, `--out-dir`, `--in-place`): the owner's repository tracks raw originals
   (`Title With Spaces.md`) and cleaned slugs (`title-with-spaces.md`) side by side.
2. `--work-dir` for the sidecars (`math.json`, `overrides.json`, `images/`).
3. Citation styles `word`, `bold` (part of `word`), `tag` with auto-detection, up to three digits (references reach 84).
4. The prose check is exact: citations out, the remainder equals the non-citation transform (stronger than a
   word-level diff).
5. Images are not always formulas: a `math.json` entry may hold `"text"`.
6. An export without a reference list is refused unless `--no-refs`.
7. Publishing lint (report only), and overrides that also apply to reference lines.
8. OCR is out of version 1.

Found by the replay of the first eight reports (M5, `docs/replay.md`):

9. The escape set is wider (`( ) [ ] # < > |`, guarded as above), as batch 3 had it; titles likewise.
10. A `**` opens or closes: digits after an opening `**` (`**3 files**`) are not a citation; digits after a closing
    quote or `}` are.
11. In tag style the digits after a tag bracket are a citation whatever follows (`[Preprint]20), no`).
12. Model names (`Opus4`, `Sonnet4`, `Haiku3`) are not on the built-in keep list: glued, they were citations.

Found with the first content-plus-doc pair (2026-11-28):

13. A content export (LaTeX intact, code intact, no citations, no works cited) paired with a doc export needs
    no `math.json` and no vision step; the content text decides which glued digits are citations (Two
    exports).
14. The doc export is the content export's file name with `.docx` before the `.md` (`X.docx.md` next to
    `X.md`); the pair is found automatically or with `--text`.
15. The docx export writes list items with `*` and drops spaces around code-span words; both are reported
    artifact tolerances of the pair alignment, never silent (2026-11-28).
16. A run of one to four digits in the doc stream after a math pair is a citation site, inserted after the
    math span (a citation glued to a formula, the pair form of `$x$28`).
17. In pair mode `--cite-style` and `--keep` have no effect (the content text decides), `--no-refs` is a usage
    error, and the image-def lines are stripped before the reference list is parsed (2026-11-28).
18. The owner-asserted `[^n]` absorbs the doc's digit run even on a stem that holds digits (version-like
    names such as `Fable 5.x` are precisely where the override is the named fix); the automatic site form
    still requires a digit-free content token (2026-11-30).
19. Table rule lines of a pair match when their cell counts are equal; the padding and alignment colons
    differ between the exports and are not semantic. `--no-refs` given with an automatic pair (no `--text`)
    is a usage error, as with an explicit pair (2026-11-30).
20. In a pair's token stream, a `$` before a `/` (a per-unit currency rate, as in `$/MTok`) does not open a
    math span; the content export leaves such rates unescaped, the doc export escapes them, and both must
    tokenize to the same run (2026-11-30).
21. In a pair's token stream, a `$` before a digit opens a math span only when it is closed and the span
    holds no whitespace (a one-token number as math, as in `$0$`); an unclosed or spaced `$<digit>` span is a
    run (currency, as in “between $5 and $10”) (2026-11-30).
22. Refines 20–21: in a pair's token stream, a `$` opens a math span only when it is unescaped and the next
    character is a `$`, a letter, or a digit (a digit only per 21); the doc export escapes its currency, and an
    escaped `$` or a `$` before any other character (the lone unit in `($)`, the rate in `$/MTok`) is a run.
    Without this, the doc's `\$` in a table header opens a span that swallows the rest of the table (2026-11-30).
23. `escapeDollars` (both modes) masks a whitespace-free numeric math span (a `$<digit>…$` span holding no
    whitespace, as in `$0$`) before escaping currency, so the span's opener is not escaped; the content export
    holds such spans unescaped and pair mode must keep them tokenizable (2026-11-30).
24. (a) In a pair's token stream, an unescaped `$` before a `{` also opens a math span: the doc export corrupts
    span interiors (e.g. `$K^* = 0$` becomes `${K}^{=}0$`), and the (math, math) tolerance pairs the corrupted span
    with its clean content counterpart. (b) A lone escaped `*` (the docx pipeline's `\*`, a star the export pushed
    outside a corrupted span) is not a list token and contributes no token; in the content export the same star
    sits inside the formula. (2026-11-30)
25. An escaped list character in one export (the doc's `\+` in a table cell, tokenized as a run) matches the
    other export's bare list token; it is reported as a list-marker artifact. (2026-11-30)
26. A doc image without a formula counterpart at the same place in the content (a chart the content export
    dropped) is reported as a `doc-only-image` artifact and skipped. If a 1-4 digit run is glued to such an image,
    the run is a citation with no anchor and the alignment refuses. (2026-11-30)
27. Extends 16: a citation glued to a formula may carry a punctuation suffix inside the doc token (the doc's
    `…$w_r = 0.027$1)` is `1` plus `)`). The suffix must equal the next content token exactly; the site sits at
    the formula's end and the suffix token is consumed on both sides. (2026-11-30)
28. An unescaped `$` before a `(` also opens a math span when the span closes (the content export writes
    intervals such as `$(t_k + 0.5, t_k + 5.0]$`); without a close the `$` stays in a run. (2026-11-30)
29. The doc wraps numbered lists in blockquotes (`> 1.`, `> 2.`) where the content uses plain numbering
    (`1.`, `2.`). A doc token that is a lone `>` (a blockquote marker) is reported as a `blockquote` artifact
    and skipped; a `>` on the content side with no doc counterpart still refuses. (2026-11-30)
30. Extends 15: in a span, the glued citation run is found among all 1-4 digit runs of the doc token (the docx
    may drop the code backticks that keep the run away from the punctuation), not only at the end. Exactly one
    digit run may reproduce the content concatenation; if none or more than one does, the alignment refuses.
    (2026-11-30)
31. A backslash followed by a newline is not an escape pair (a line-continuation backslash): it stays a lone
    backslash character. The content's raw continuation backslash then tokenizes like the doc's escaped `\\`, and
    a pair's token streams agree on continuation lines. (2026-11-30)
32. The docx double-escapes characters that the content export escapes once: the doc's `\\.` (an escaped
    backslash plus an escaped dot) is the content's `\.` (an escaped dot). Two run tokens whose texts become equal
    once backslashes are removed from one side match, and the doc side is reported as an `escape` artifact and
    skipped. (2026-11-30)
33. The docx escapes code operators that the content export keeps bare: a content list marker (`*`, `-`, `+`)
    whose doc position is the escaped form of the same marker (the doc's `\*` contributes no token) is reported
    as a `list-marker` artifact and skipped; a bare marker with a doc counterpart still matches or refuses as
    before. (2026-11-30)
34. The docx renumbers numbered lists in its own global sequence: a doc run `N.` (one or two digits) that sits
    at the start of a doc line or right after a blockquote marker, against a content run `M.` at the start of a
    content line, with the next tokens equal, is the same list item and is reported as a `list-marker` artifact;
    the content's number stands. (2026-11-30)
35. Without an output flag and without `--dry-run`, `apply` writes each input next to itself as
    `<name>.clean.md` (its file name with `.clean` inserted before the last `.md`); the input is never
    overwritten and the report names the targets. (2026-11-30)
36. The complement search is symmetric: a single input `X.md` pairs automatically with the file next to it
    named like itself with `.docx` inserted before the last `.md` (`X.docx.md`), not only the other way
    round. (2026-11-30)
37. A global configuration (`$XDG_CONFIG_HOME` or `~/.config`, then `gdr-clean/gdr-clean.json`) shares the
    per-file schema, gains `citeStyle`, and sits under the per-file configuration and the flags; a present but
    invalid global file is a usage error naming the file (a missing one is the default). (2026-11-30)

Found with the replay of batch 4 (the seven exports of pi-task-router's `docs/research/`, `docs/backlog.md`):

38. The `word` rule allows a second mark after the digits when the first is a closing bracket (`)` or `]`), and
    counts the em dash (—) as a separator: `models3),`, `cost12);` and `claim7)—` are sites (batch 4 left about 30
    such sites unconverted, each an override). The digits-before-`)` shape (`latency)4 `) is unchanged (2026-11-30).
39. A glued run that read whole exceeds the number of references is listed with its candidate splits in range
    (the last one to three digits as the citation), as the decimal case is listed; it is never converted
    (`F119` is `F1` plus 19) (2026-11-30).
40. The remaining-glued listing gains two shapes, listed with their candidate splits in range and never converted:
    a decimal with four or more fraction digits wherever it sits (`0.53324` is `0.533` plus 24), and an integer
    after `Table`, `Figure`, `Section`, `Eq.` or `Fig.` that is three digits long or longer than every other
    integer after the same label in the file (`Table 91` is `Table 9` plus 1) (2026-11-30).
41. An arXiv id with a version (`\d{4}\.\d{4,5}v\d+`, as in `arXiv:2501.01234v1`) is never a citation site, built in
    (batch 4 needed a keep entry per id) (2026-11-30).
42. A conversion whose word is one or two letters long is listed as `name-like` with the other name-like
    conversions (`CR-Bench-v2` became `v[^2]` silently in batch 4) (2026-11-30).
43. A `$` before a digit opens a math span (a pair's token stream, refining 20–22) only when the span it
    closes ends in neither a dash (the left half of a currency range, `$300–$450`) nor an escaped `$` (a
    mixed-escape line, `$300–\$**450**` — the doc export escapes its currency): a one-token number as math,
    as in `$0$`, nothing else. `escapeDollars` (both modes, refining 23) masks a numeric span the same way:
    its closing `$` must not be escaped, and the span must not end in `-` or `–`. `escapeDollars` also
    escapes a `$` that sits before a bolded digit (`$**450**`), so a line holds no lone unescaped `$`
    (2026-12-01).
44. The configuration schema gains `noRefs`, a boolean: where `true`, `apply` behaves as if `--no-refs` were
    given (per-file value, then global; a `--no-refs` flag still stands where given, and a pair still
    refuses it, as with the flag) (2026-12-01).

Found while re-running the replay on the router's sixteen reports (`docs/replay.md`, delta D5):

45. The report's cite-style line names the number of sites each style would convert — `word` converts the
    word-glued sites and the tag sites, `tag` the tag sites — as
    `cite style: tag (requested auto), 64 converted (tag 64, word 114)`. When `auto` chooses `tag` while
    word-glued sites in range exist (the style not chosen would convert more than a quarter of what the
    chosen one leaves), a warning line follows:
    `warning: word would convert 50 more sites; consider --cite-style word` (the batch-4 flip that left
    about 50 of 114 sites glued; D5). There is no warning when `word` is chosen (it converts the tag sites
    too) or when the style was requested explicitly. A pair selects no style (its line stays
    `cite style: paired (requested paired), … converted`) and carries neither the counts nor a warning
    (2026-12-01).
46. A per-report sidecar `<slug>.args` next to the files (the slug as in the overrides sidecar: the file name
    with `.md` off, lower-cased, runs of other characters as `-`) is a JSON object with the configuration
    schema and carries settings for that report alone: it sits between the command line and the per-directory
    configuration (a flag still stands where given; a missing file is the default; a present but invalid one
    is a usage error naming the file). A sidecar `noRefs` is a usage error for a pair, as with the flag, and
    a sidecar `citeStyle` has no effect in a pair, as the configuration. The replay of a checkout then needs
    no per-report flags: the sidecar travels with the files (2026-12-01).

Found while cleaning a real pair (`docs/backlog.md`, item 10):

47. A `$` inside a backtick code span is code, never a math delimiter (2026-12-20). The content export keeps
    its code in backticks, so `` `$CMD $ARGS` `` is two words; the tokenizer read its two `$` as one inline
    math span (`$CMD $`) and the pair refused as a doc run against a content math token. A code span opens
    at an unescaped backtick run and closes at the next run of the same length (a run of another length is
    literal text inside it); a `$` inside a span neither opens nor closes a math span. The doc export
    escapes both its backticks and its dollars, so its stream is unchanged (property P1).
