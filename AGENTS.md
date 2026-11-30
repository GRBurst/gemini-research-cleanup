# gdr-clean: rules for agents

`gdr-clean` turns Markdown exported from Gemini Deep Research ("Export to Docs", then Markdown) into readable,
citable Markdown. Specification: `docs/spec.md`. Plain Node (≥ 22), no npm dependencies; ImageMagick (`magick`) is
optional. Markdown lives under `docs/`, except this file and `README.md`.

Provenance: the spec comes from pi-economics 23b3cbc (`docs/prompts/research-cleanup-tool.md`), the seed scripts
(`docs/seed/`, never run, the rule reference) from pi-task-router a3bad40 (`docs/research/cleanup/`). Comments may
cite `spec §n`-style headings of `docs/spec.md` and the milestones `M0`–`M7` of the extraction design; the design
itself is not in this repository.

## Commands

    node --test test/*.test.mjs        # unit tests, plain node
    node bin/gdr-clean.mjs --help

If a sandbox denies `~/.cache/nix`, point `XDG_CACHE_HOME` and `XDG_DATA_HOME` at a writable cache directory before
running `nix`. The flake is read through git, so Nix sees only files in the index: `git add` a new file before
building.

Checks (`unit`, `leak`, `leak-selftest`, `format`, `hm`), one capped `nix build` each; never `nix flake check` without a
memory cap:

    F=git+file://$PWD o=(--option eval-cache false) cap=$((20 * 1024 * 1024))
    names=$( (ulimit -v $cap && exec timeout -s KILL 300 nix eval --json "$F#checks.x86_64-linux" --apply builtins.attrNames "${o[@]}") ) &&
      names=$(jq -er '.[]' <<<"$names") || echo "LISTING FAILED"
    for c in $names; do
      (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.$c" "${o[@]}") || echo "FAILED $c"
    done

Replay (manual acceptance, not a check): `scripts/replay.sh <pi-task-router checkout>` cleans the first eight
reports with their sidecars and diffs them against the tracked ones; `docs/replay.md` explains every delta.
`scripts/seed-sidecars.mjs` turns the seed scripts' tables into those sidecars.

Formatter: Alejandra. `nix build "$F#formatter.x86_64-linux" --no-link --print-out-paths`, then
`<out>/bin/alejandra <files>`. JavaScript has no formatter here: two-space indent, double quotes, semicolons.

Commits are unsigned: `git -c commit.gpgsign=false commit`, as `GRBurst` with GitHub's noreply address (the
repository's git config).

## Rules

- Tests first: every change starts with a failing test; a new check is seen red once (plant the violation, watch it
  fail, then fix). One task, one commit.
- No dependencies: only `node:` built-ins. `magick` is optional and found on `PATH`; tests use a shim, never the real one.
- Fixtures are synthetic. Never paste text of a real report into `test/fixtures/` or into a test.
- The tool never guesses: ambiguous digits are reported, not split (spec §Ambiguous digits); every refusal exits 1
  and says what to fix; usage errors exit 2.
- The prose check (spec §The prose check) is a hard failure, never a warning.
- The leak check scans every tracked file, without exclusion: no e-mail addresses (any case), home paths of named
  users (`/home/<name>`, quoted or not), `git+ssh` URLs, private (RFC 1918) or Tailscale (CGNAT /10) addresses, LAN
  host URLs (`http://<one-label host>`, not `localhost`) or names under `.local`, `.lan`, `.home.arpa`, `.ts.net`; a
  worktree's `.git` file is skipped. Fixtures use the user `u` and hosts `localhost`, `*.invalid` or one letter. The
  lint patterns in `src/lint.mjs` are regular expressions, never literal addresses.
- Images (`<stem>.images/`) are regenerable and never committed; sidecars (`math.json`, `overrides.json`) are data
  and are.
- `flake.lock` changes only when a task needs it. Version: `package.json` (the Nix derivation follows it).
