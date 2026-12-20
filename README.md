# gdr-clean

`gdr-clean` turns Markdown exported from Gemini Deep Research ("Export to Docs", then download as Markdown) into
readable, citable Markdown.

A raw export holds formulas as base64 images, citations as digits glued to words (`models3.`), a bold heading on
every section and an escaped reference list. The tool turns those images into inline LaTeX (`$\tau$`), the glued
digits into footnotes (`[^3]`) and a `> n. Title, <url>` list into `## Works cited`, drops the Markdown escapes
(`\-`, `\[`, `word\_word`, …) and the bold in headings, and escapes `$5.99` so renderers keep it as currency. A
report says what was done and what the rules left alone, and a prose check proves nothing but footnotes changed.

Plain Node.js ≥ 22, no npm dependencies. ImageMagick (`magick`) is optional: with it, `extract` also writes a
labelled contact sheet of every formula image.

> [!NOTE]
> Takeout exports (HTML with LaTeX intact) are a different format, handled by a separate takeout tool. The full
> rules are in [`docs/spec.md`](docs/spec.md).

## Install and run

```bash
nix run github:GRBurst/gemini-research-cleanup -- --help   # once published
node bin/gdr-clean.mjs --help                              # from a checkout
nix build .#default                                       # a wrapper that finds magick
```

## Workflow

Two phases, because the formula images need eyes and the tool itself stays deterministic. A content/doc pair (see
below) needs neither phase one nor the vision step.

1. **Extract.** `gdr-clean extract "My Report.md"` writes next to the input (or into `--work-dir <dir>`), named
   after the slug of the file name (`my-report`):

   - `<stem>.images/imageN.png` — every image decoded (regenerable, never committed);
   - `<stem>.images/sheet.png` — a labelled montage of all images, if `magick` is on `PATH`;
   - `<stem>.math.json` — `{"1": {"latex": "", "context": "... the threshold ![][image1] is ..."}, ...}`.

2. **Transcribe.** Read `<stem>.images/sheet.png`, fill `<stem>.math.json` with inline LaTeX, using each entry's
   context to resolve ambiguity. Give `latex` without the `$` delimiters; an image that is not a formula (a
   currency cell, say) takes a `"text"` key instead and is inserted verbatim. `apply` refuses while an entry is
   empty, naming the missing ones.

3. **Apply.**

   ```bash
   gdr-clean apply "My Report.md"                    # writes "My Report.clean.md" next to it
   gdr-clean apply "My Report.md" -o my-report.md   # explicit target; the input is never overwritten
   gdr-clean apply *.md --out-dir clean/ --report r.json
   ```

   Without an output flag each input is written next to itself as `name.clean.md`: the file name with `.clean`
   inserted before the last `.md`. `-o <file>`, `--out-dir <dir>`, `--in-place` and `--dry-run` win when given, at
   most one of them. A second run says `already clean` and changes nothing. An export without images needs no
   `extract`; one without a reference list is refused unless you pass `--no-refs`.

## Two exports: one command

If you exported the research twice — a **content export** (formulas as LaTeX, code in backticks, no citations and
no works cited) and a **doc export** (the raw format) — the pair needs no `math.json` and no vision step: the
content text decides which glued digit is a citation, so there is nothing to guess.

```bash
gdr-clean apply "My Report.docx.md"           # with "My Report.md" next to it; writes "My Report.docx.clean.md"
gdr-clean apply "My Report.md"                # the search is symmetric: with "My Report.docx.md" next to it
gdr-clean apply --text "My Report.md" "My Report.docx.md" -o my-report.md
```

The one without `.docx` is the content export in both directions. The output body is the content export with
`[^n]` footnotes where the doc export glues digits; the works cited is the doc export's list. The doc export's
images are not decoded, and the prose check proves that only footnotes changed. Two docx artifact tolerances are
reported, never silent — a lone `*`, `-` or `+` matches any of the others, and a doc token the docx export merged
from two or more content tokens matches them — each listed with its kind, line and text. Any other disagreement is
a refusal naming the first difference in both files.

## Citations that are not obvious

The tool never guesses.

- `--cite-style auto|word|tag` (default `auto`, the detection is reported): `word` converts digits glued to a
  letter, `)`, `%`, a closing `**` or a formula; `tag` converts digits after a claim-type tag
  (`\[Peer-Reviewed\]11`). Digits are citations only while 1 ≤ n ≤ the number of references, and `[cite: 5, 11]` is
  always converted.
- Names with digits (`Qwen3`, `SHA256`, `INT8`) are kept by a built-in list; extend it with `--keep <token>` or a
  `gdr-clean.json` next to the files (`{"keep": ["Llama3"]}`) — or the global one at
  `$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/…` when unset), which also takes `citeStyle` and
  `noRefs` (the config form of `--no-refs`). A converted word is listed as `name-like` when it is capitalised,
  already holds digits, or is one or two letters long (`v2`, `x4`, `k8`), so a `--keep` can undo it.
- A decimal that may have swallowed a citation (`Apache 2.014` is `Apache 2.0` + `[^14]`) is never split: the
  report lists it with the candidate splits. To apply one, write `<stem>.overrides.json` (next to the input, or in
  `--work-dir`) mapping literal text to its replacement, applied to the body and to the `[^n]:` lines:

  ```json
  {"Apache 2.014 ": "Apache 2.0[^14] "}
  ```

  A key that matches nothing is a refusal (the file is stale). Overrides can also redact; they are listed too.

## Home Manager

The flake carries a Home Manager module that installs the tool and writes the global configuration:

```nix
# flake.nix
inputs.gdr-clean.url = "github:GRBurst/gemini-research-cleanup";

# your home configuration
imports = [ gdr-clean.homeModules.default ];
programs.gdr-clean.enable = true;
programs.gdr-clean.settings = {
  keep = [ "Llama3" ];   # written to ~/.config/gdr-clean/gdr-clean.json
  citeStyle = "word";
};
```

The file is written only when `settings` is non-empty, and the command line always wins over it.

## The report

Per file, on stdout and (`--report <file>`) as JSON: references, cited and uncited ids, dangling footnotes (there
must be none), the citation style, every conversion with its context, ambiguous cases, overrides applied, the
remaining glued digits (once per distinct token, for an eyeball check), a publishing lint (e-mail addresses, home
paths, private addresses, LAN host names; report only) and the result of the prose check — which removes every
footnote the tool added and requires the rest to equal the input after the non-citation rules, exactly. A
difference is a refusal naming the first differing line.

Exit status: 0 done or skipped; 1 refusal (empty formula, no reference list, prose drift, dangling citation, stale
override); 2 usage error.

## Development

```bash
node --test test/*.test.mjs
```

[`scripts/replay.sh`](scripts/replay.sh) cleans a set of real exports with their sidecars and compares the result
with the reports already cleaned by hand ([`docs/replay.md`](docs/replay.md)); gaps found that way, with candidate
rules, are in [`docs/backlog.md`](docs/backlog.md). Tests come first, with synthetic fixtures only. The Nix checks
(`unit`, `leak`, `leak-selftest`, `format`, `hm`) and GitHub Actions, which runs the same five on every push and
pull request once the repository is public, are described in [`AGENTS.md`](AGENTS.md).

## License

MIT, see [`LICENSE`](LICENSE).