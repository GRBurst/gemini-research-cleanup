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
deterministic.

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
`--in-place` (opt-in); at most one of them. Without one of them and without `--dry-run`, `apply` is a usage error.
`--dry-run` writes nothing (whatever else is given) and prints a unified diff of the input against the cleaned text
(line endings normalised, lines over 200 characters shortened: the data-URI lines of a raw export would drown it).
`--work-dir <dir>` as above.

- Refuses to run while any formula in `<stem>.math.json` is empty, and names the missing ones.
- Replaces `![][imageN]` with `$<latex>$` (an entry with `"text"` instead of `"latex"` is inserted verbatim: it is
  Markdown, not forced into `$…$`) and deletes the data-URI lines.
- Turns glued citations into footnotes `[^n]`, only for 1 ≤ n ≤ the number of references; never inside `$…$` math,
  code, or URLs.
- Converts `[cite: a, b]` to `[^a][^b]`.
- Rewrites the reference list to `## Works cited` with `[^n]: Title, <url>` lines (unescaping the title).
- Removes the Markdown escapes, the bold in headings, and runs of 3+ blank lines; escapes `# gdr-clean: specification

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
deterministic.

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
`--in-place` (opt-in); at most one of them. Without one of them and without `--dry-run`, `apply` is a usage error.
`--dry-run` writes nothing (whatever else is given) and prints a unified diff of the input against the cleaned text
(line endings normalised, lines over 200 characters shortened: the data-URI lines of a raw export would drown it).
`--work-dir <dir>` as above.

- Refuses to run while any formula in `<stem>.math.json` is empty, and names the missing ones.
- Replaces `![][imageN]` with `$<latex>$` (an entry with `"text"` instead of `"latex"` is inserted verbatim: it is
  Markdown, not forced into `$…$`) and deletes the data-URI lines.
- Turns glued citations into footnotes `[^n]`, only for 1 ≤ n ≤ the number of references; never inside `$…$` math,
  code, or URLs.
- Converts `[cite: a, b]` to `[^a][^b]`.
- Rewrites the reference list to `## Works cited` with `[^n]: Title, <url>` lines (unescaping the title).
 before a digit as `\# gdr-clean: specification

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
deterministic.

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
`--in-place` (opt-in); at most one of them. Without one of them and without `--dry-run`, `apply` is a usage error.
`--dry-run` writes nothing (whatever else is given) and prints a unified diff of the input against the cleaned text
(line endings normalised, lines over 200 characters shortened: the data-URI lines of a raw export would drown it).
`--work-dir <dir>` as above.

- Refuses to run while any formula in `<stem>.math.json` is empty, and names the missing ones.
- Replaces `![][imageN]` with `$<latex>$` (an entry with `"text"` instead of `"latex"` is inserted verbatim: it is
  Markdown, not forced into `$…$`) and deletes the data-URI lines.
- Turns glued citations into footnotes `[^n]`, only for 1 ≤ n ≤ the number of references; never inside `$…$` math,
  code, or URLs.
- Converts `[cite: a, b]` to `[^a][^b]`.
- Rewrites the reference list to `## Works cited` with `[^n]: Title, <url>` lines (unescaping the title).

  outside math. Escapes that go: `\- \+ \~ \. \: \= \! \( \[` and `word\_word` always; `\) \] \# \< \> \|` where the
  plain character starts no Markdown or HTML: they stay for `\)` after a list number, `\]` before `(`, `\#` and `\>`
  at the start of a line, `\<` before a letter, `/`, `!` or `?`, and `\|` in a table row. Titles lose them all
  (`\_` too) but `\<` before a letter. `\# gdr-clean: specification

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
deterministic.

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
`--in-place` (opt-in); at most one of them. Without one of them and without `--dry-run`, `apply` is a usage error.
`--dry-run` writes nothing (whatever else is given) and prints a unified diff of the input against the cleaned text
(line endings normalised, lines over 200 characters shortened: the data-URI lines of a raw export would drown it).
`--work-dir <dir>` as above.

- Refuses to run while any formula in `<stem>.math.json` is empty, and names the missing ones.
- Replaces `![][imageN]` with `$<latex>$` (an entry with `"text"` instead of `"latex"` is inserted verbatim: it is
  Markdown, not forced into `$…$`) and deletes the data-URI lines.
- Turns glued citations into footnotes `[^n]`, only for 1 ≤ n ≤ the number of references; never inside `$…$` math,
  code, or URLs.
- Converts `[cite: a, b]` to `[^a][^b]`.
- Rewrites the reference list to `## Works cited` with `[^n]: Title, <url>` lines (unescaping the title).
, `\*`, `\\` and a lone `\_` stay.
- Refuses an export without a reference list unless `--no-refs` is given (escapes and headings only; reported).
- Writes a report (stdout, and `--report <file>` as a JSON array with one object per input, refused and skipped files
  included: `refused: {code, message}`, `skipped`) per file: references, cited ids, uncited ids, dangling
  citations (must be none), ambiguous cases, the overrides applied, the remaining glued-digit sites, the publishing
  lint, and the result of the prose check.
- Is idempotent: a second run changes nothing; an already-cleaned file is detected and skipped.

Exit status: 0 done or skipped; 1 refusal (empty formula, no reference list, prose drift, dangling citation, stale
override); 2 usage error.

## Citation styles

`--cite-style auto|word|tag`, default `auto`, the detection reported.

- `word`: digits (1–3) glued to a letter, `)`, `%`, `}`, a closing `**` or `*` (one that follows a word character or
  punctuation, not an opening `**1 – 49 LOC**`), a closing quote (`"` or `\"` after a word character or punctuation,
  not an opening one), or a formula, followed by at most one of `, . ; : ! ?
  ) ]` and then a space, `|` or the end of the line.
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
- Any other glued number whose word looks like a name (a capitalised word or one that already holds digits, such as
  `Llama3`) is converted like any citation and listed in the report as `name-like`, with its line and context, so a
  `--keep` can undo it.

## Overrides

`<stem>.overrides.json` maps literal source text to its replacement, applied to the unescaped text and to the
`[^n]:` lines: `{"Apache 2.014 ": "Apache 2.0[^14] "}`. A key must match at least once (a key that matches nothing is
a refusal: the file is stale). Overrides may change content (a redaction); they are listed in the report. A key
cannot span a formula.

## The prose check

Remove every `[^n]` that the tool added (digits that were glued come back; a converted `[cite: …]` disappears with
its leading space) and the result must equal the non-citation transform of the input (escapes, headings, blank
runs, `$`) exactly, with the overrides applied to both. Otherwise `apply` fails and prints the first drift position.

## Publishing lint (report only)

The report lists e-mail-like strings, `/home/<name>` paths, RFC 1918 and CGNAT addresses, `.local`, `.lan`,
`.home.arpa`, `.ts.net` hosts and URLs whose host is one bare label (a machine name, not `localhost`) found in the
output, with line numbers. Fixing one is an override, never silent.

## Remaining glued digits

After the conversion the report lists every remaining site where one to four digits are glued to a letter, `%`, `)`,
`*` or a formula (`Qwen3`, `90%7`, `(f)4`, `$x$28`), and every decimal with two to four fraction digits after a word
(`Apache 2.014`), once per distinct token with its first line and 25 characters of left context, for an eyeball check
of what the rules left alone (the `glued.mjs` helper of the first batches, built in; it also listed plain numbers such
as `2024` and prices, which here are not sites). Code, URLs and footnotes are not scanned. The terminal shows the first
40; `--report` has them all.

## Done means

- Tests pass and cover each rule, including idempotence, the refusal on missing formulas, the ambiguity report, the
  prose check, and no conversion inside math.
- On a real export: no `data:image` and no `![][image` left, no dangling footnote, no `> n.` reference line left,
  and the prose check passes.
- A README with the two-phase workflow, including the instruction for the vision step: "Read
  `<stem>.images/sheet.png`, fill `<stem>.math.json` with inline LaTeX, using each entry's context to resolve
  ambiguity."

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
