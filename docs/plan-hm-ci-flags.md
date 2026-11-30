# Plan: hm-ci-flags (global configuration, default output target, symmetric complement search, Home Manager module, CI)

Spec: `docs/spec.md` §Commands, §Configuration, §Two exports, §Done means (amendments 35–37). Branch
`hm-ci-flags`, base `f049118`.

**owner decisions (the design is decided — the tasks implement it, they do not re-litigate it):**
symmetric complement search (36); default output target `<name>.clean.md` — the file name with `.clean`
inserted before the last `.md` — with the report naming the targets (35); global configuration at
`$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/…` when unset), same schema as the per-file
config plus `citeStyle`, under per-file and under the flags, a present-but-invalid file a usage error
naming the file (37); the Home Manager module's `settings` ARE the global config file (written only when
non-empty); all four systems (incl. darwin) stay; CI = capped native check builds per check (NOT
`nix flake check`) with the private-repo guard.

**motivation** — today `apply` demands an explicit output flag, pairs only in one direction (an input
`X.docx.md` finds its `X.md`), and reads settings only from a `gdr-clean.json` next to the files. After
the Home Manager install a user should be able to type `gdr-clean apply "My Report.docx.md"` and get
`My Report.docx.clean.md` next to it — no flags, no config — with machine-wide defaults (`keep`,
`citeStyle`) coming from `~/.config/gdr-clean/gdr-clean.json`, and a CI gate that runs the same capped
checks as AGENTS.md on every push.

**approach** — T1 adds `src/config.mjs` (pure path resolution + schema validation + two loaders) and
wires it into `src/apply.mjs`: the global config loads once per command (a usage error even for a
pair-only run, like the flag validation), the per-file config keeps its one-per-file spot, `keep` merges
global → per-file → flag (the flag stays last, as today), `citeStyle` resolves flag → per-file → global
→ `auto`. T2 changes `targetOf`'s fallback from "nowhere (usage error)" to the default target and drops
the no-output-flag usage error; the report gains a `target` line (terminal) and key (JSON). T3 extends
the auto-pair block to the symmetric candidate; roles are by name (the one without `.docx` is the
content export), the report's `file` is always the doc export and the output target always derives from
the single input as passed. T4 moves the package derivation into `packages/gdr-clean.nix` (one
definition, two consumers), adds the `home-manager` input, `homeModules.default` and the
`programs.gdr-clean` module, plus a new `hm` check that evaluates the module set at flake-eval time with
a leak-safe mock home config and asserts the enabled/disabled/empty-settings behaviour. T5 adds the CI
workflow, the README sections, the version bump and closes the plan.

## Decisions made

| choice | rationale | alternative rejected and why |
| --- | --- | --- |
| new module `src/config.mjs` (path, parse, both loaders); `apply.mjs` keeps the call sites | config I/O + validation is one concern; the pure `parseConfig`/`globalConfigPath` are unit-testable without I/O | inlining into `apply.mjs` — two loaders plus homedir logic in the pipeline file; the pure tests would need a module import that pulls the whole CLI |
| absent `citeStyle` = `null` in the loaders; the chain `opts.citeStyle ?? perFile.citeStyle ?? global.citeStyle ?? "auto"` is resolved at the one `cleanDocument` call site | one precedence chain in one place; the loaders report what the file actually says | loaders returning `"auto"` for absent — the `??` chain breaks (`"auto"` is not nullish), the global could never lose to the per-file |
| `keep` merges as `[...global.keep, ...config.keep, ...(opts.keep ?? [])]` at the existing call site | the spec's order ("global, then per-file, then the flag"); today's flag-last order preserved; `keepSet` dedupes downstream | a new merge utility — one call site, nothing to reuse |
| an invalid global file is a usage error (exit 2, names the file) ONCE per command, before the per-file loop, also for pair-only invocations | command-level validation is consistent with the existing flag validation (`--cite-style bold` with a pair already exits 2); spec 37: "a present but invalid global file is a usage error naming the file" | lazy per doc-only file — a pair run with an invalid global config would pass, which is surprising; two code paths for one file |
| the RESOLVED style is passed to `cleanDocument`; the report's `requested` = the resolved style | the report says what actually ran; no-config runs are byte-identical to today (the existing `requested "auto"` pins hold — they run without any config file) | keep `requested` = flag only — the report would hide a config-driven style |
| `test/helpers.mjs` sets `process.env.XDG_CONFIG_HOME` to a fresh empty scratch dir at import (one line) | once T4 lands and the owner installs the Home Manager module, a real `~/.config/gdr-clean/gdr-clean.json` exists and would leak into every existing `apply` test; one line keeps the whole suite hermetic | change every existing test; accept non-hermetic tests (the suite would break on the owner's own machine after install) |
| report names the target as the last terminal line `  target: <path>` and a `target` key in the JSON (both modes; absent for dry-run and refusals) | spec 35: "the report names the targets"; one shape for doc-only and pair | per-flag naming (the user already knows their `-o` value; the default is the one that must be told back) |
| a non-`.md` input name gets `name + ".clean.md"` (append) | `apply` accepts any file name today (no extension check); the spec is silent; appending is the least-surprising total function | a usage error for non-`.md` — a behaviour change the spec does not ask for |
| complement search: `statSync(neighbor).isFile()` (a symlink to a regular file counts), only when `--text` is absent | spec 36: "exists as a regular file next to the input"; `stat` (following links) matches the existing `existsSync` semantics of the docx direction | `lstatSync` — symlinks would be excluded, a stricter rule the spec does not state |
| swapped-role pair (input is the content side): report `file` = the doc NEIGHBOR, `paired` = the input; the output target still derives from the input as passed | spec §Two exports: "the report's `file` is the doc export"; the owner's T2 decision: target from the single input as passed (open question 4 asks the owner to confirm the reading) | `file` = always the input — violates the spec's letter |
| the package derivation moves to `packages/gdr-clean.nix` (callPackage; `version = (lib.importJSON ../package.json).version` inside) | owner decision: one definition, two consumers (flake `packages` and the module `package` default) | duplicating the derivation into `modules/` — guaranteed drift |
| the module writes `home.file.".config/gdr-clean/gdr-clean.json"` with `text = builtins.toJSON cfg.settings`, no trailing newline, only when `settings != {}` | owner decision; the tool `JSON.parse`s either; `toJSON` sorts attrset keys, so the text is deterministic | always write — the owner decided `settings = {}` writes no file |
| the `hm` check: eval-time `lib.assertMsg` assertions, forced through the check derivation's `passthru`; the derivation itself is a trivial `touch $out` | the assertions must fire at evaluation of `checks.<sys>.hm`; `passthru` is part of the derivation object, so building the attrset forces it; the check build stays trivially cheap | a runCommand that shells out to nix-in-nix — a second nix inside the check: slow, and sandbox friction in the capped CI |
| CI: one capped `nix build` per check, the five checks named explicitly (`unit leak leak-selftest format hm`), NOT `nix flake check` | the flake has four systems incl. two darwin; a Linux runner cannot cross-build them — owner decision, mirroring the AGENTS.md loop | `nix flake check --keep-going` — would try to build the darwin derivations on the runner and fail |

## Files to read first

- `docs/spec.md` — §Commands, §Configuration, §Two exports, §Done means, amendments 35–37
- `src/apply.mjs` — `targetOf`, `loadConfig`, the per-file loop, the auto-pair block, the report pushes
- `src/args.mjs` — `parseArgs`, the `OPTIONS` table (context only; no new flags in this wave)
- `src/cli.mjs` — the `USAGE` text (T2/T3 change two lines)
- `src/report.mjs` — `formatReport` (where the `target:` line goes)
- `src/clean.mjs` — `cleanDocument`'s options, esp. line 54 (`citeStyle`, `keep`)
- `src/sidecars.mjs` — `stemOf`/`workDirOf` (used by the pair branch in T3)
- `test/helpers.mjs` — `runCli` (its `env` parameter), `ROOT`/`BIN`
- `test/fixtures.mjs` — `scratch`/`write`/`rawDoc`/`rawContent`/`rawPair`/`cleanRefs`
- `test/apply.test.mjs`, `test/pair.test.mjs`, `test/cli.test.mjs`, `test/report.test.mjs`,
  `test/readme.test.mjs` — the test style and the existing pins (the `PAIR`/`EXPECTED` constants in
  `test/pair.test.mjs` are reused by T2/T3)
- `flake.nix` — the inline package derivation (to move), the `checks` attrset
- `checks/leak/default.nix` — what the leak check scans (every tracked file, no exclusions)
- `AGENTS.md` — the commands, the capped check loop, the commit rules
- `docs/plan-two-exports.md` — style reference (its T8/T9 are the closest analog of T2/T3)

## Type checking strategy

No typechecker: plain JS, no npm dependencies (AGENTS.md). For the JS tasks the unit suite
(`node --test test/*.test.mjs`) is the checker; JSDoc comments on the new functions state the shapes
(the snippets below carry them). It is expected to reject: a wrong config path (the `config.path.*`
tests), a missed precedence level (the `cli.config.*` tests), a target that overwrites the input (the
default-target tests assert the input is byte-identical), and a complement search that pairs on a
directory (the `cli.pair.auto-dir-not-file` test). For the Nix task the checker is flake evaluation
itself: `nix build "$F#checks.x86_64-linux.hm"` evaluates the module set and fires the `lib.assertMsg`
assertions; the `format` check (Alejandra) checks the new `.nix` files.

## Testing strategy

- **pure (direct import)**: `src/config.mjs` — `globalConfigPath` (XDG set / unset / empty) and
  `parseConfig` (schema, messages) in `test/config.test.mjs`. No I/O.
- **CLI (subprocess via `runCli`)**: T1 `cli.config.*` (precedence, invalid files, home fallback),
  T2 default-target tests (doc-only and pair), T3 symmetric-search tests. Each `cli.config.*` case sets
  and restores `process.env.XDG_CONFIG_HOME` around the call (helper below; no env leakage between
  tests); the home-fallback case additionally overrides `HOME` through `runCli`'s `env` parameter.
- **properties**: P1–P6 below; P1–P4 in the JS suite, P5 in the `hm` check, P6 in the T2 tests.
- **nix evaluation (`hm` check, T4)**: the Home Manager module against a mock home config
  (username `u`, `homeDirectory /home/u` — leak-safe); assertions at eval, not at run.
- **acceptance (manual, not a check)**: a real export run in the one-command form (the owner); a real
  Home Manager install on the owner's machine after the branch lands; the CI job on GitHub (only once
  the repository is public — see coverage gap).

## Scenario coverage

| spec scenario | executed by |
| --- | --- |
| 35: no output flag, no `--dry-run` → each input written next to itself as `<name>.clean.md` | T2 `cli.apply.default-target` |
| 35: `.clean` inserted before the LAST `.md` (`My Report.docx.md` → `My Report.docx.clean.md`; `notes.md` → `notes.clean.md`) | T2 `cli.apply.default-target-naming` |
| 35: the input is never overwritten | T2 `cli.apply.default-target` (input byte-identical) + the pre-existing `--in-place` test |
| 35: the report names the targets (terminal + JSON) | T2 `cli.apply.default-target` (`target:` line; `--report` JSON key) |
| 35: multiple inputs each get their own target | T2 `cli.apply.default-target-multiple` |
| 35: `-o`/`--out-dir`/`--in-place` still win when given (at most one, as today) | pre-existing `cli.outputs.*` tests (unchanged) |
| 35: pair mode gets the same rule (target from the single input as passed) | T2 `cli.pair.default-target` |
| 36: single input `X.md` with `X.docx.md` next to it → pair mode, roles by name (the one without `.docx` is the content export) | T3 `cli.pair.auto-content-side` |
| 36: report `file` = the doc export, `paired` = the content export (both directions) | T3 `cli.pair.auto-content-side-report` + pre-existing `cli.pair.auto` |
| 36: input `X.docx.md` with `X.md` next to it (the existing direction) | pre-existing `cli.pair.auto` (unchanged) |
| 36: the complement must be a regular file next to the input (a directory does not pair) | T3 `cli.pair.auto-dir-not-file` (planted violation) |
| 36: `--text` remains the explicit form and wins over the complement | T3 `cli.pair.auto-text-wins` |
| 36: without a complement, single-file behaviour unchanged; a content-only export still refuses without `--no-refs` | T3 `cli.pair.auto-no-complement-content` + pre-existing `cli.pair.docx-alone` |
| §Configuration: global config read from `$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` | T1 `config.path.xdg`, `cli.config.global-keep` |
| §Configuration: unset `XDG_CONFIG_HOME` → `~/.config/gdr-clean/gdr-clean.json` (empty is treated as unset) | T1 `config.path.unset`, `config.path.empty`, `cli.config.home-fallback` |
| §Configuration: same schema for both files — `keep` list + `citeStyle` one of `auto`/`word`/`tag` | T1 `config.schema.*`, `cli.config.per-file-invalid` |
| §Configuration: a missing global file is the default, not an error | T1 `cli.config.missing-is-default` |
| §Configuration: `--keep` extends the lists (global, then per-file, then the flag) | T1 `cli.config.merge-order` |
| §Configuration: `--cite-style` wins; without the flag the per-file value, then the global, then `auto` | T1 `cli.config.cite-style-precedence` |
| 37: invalid JSON or schema in the global file is a usage error (exit 2) naming the file | T1 `cli.config.global-invalid-json`, `cli.config.global-invalid-schema` |
| 37: same rule for the per-file file (pre-existing behaviour, now pinned) | T1 `cli.config.per-file-invalid` |
| Done means: README names the one-command invocation without an output flag (complement searched next to the single input; the output is `name.clean.md`) | T5 `readme.default-target` |
| Done means: README names the Home Manager module (`programs.gdr-clean`, whose `settings` are written to the global configuration) | T5 `readme.hm` |
| HM: enabled → package on `home.packages` + config file with the settings JSON; disabled → neither; `settings = {}` → no file | T4 `hm` check (five `lib.assertMsg`) |
| AGENTS.md loop mirrored in CI (all five checks, capped, native) | T5 `.github/workflows/check.yml` (verified by inspection; see coverage gap) |

## Properties

- **P1 (config precedence)**: ∀ global `g`, per-file `p`, flag `f`: the resolved `citeStyle` is the
  first of `f, p.citeStyle, g.citeStyle` that is present, else `"auto"`; the effective keep set contains
  every token of `g.keep ∪ p.keep ∪ f` (derived from the same fixture tokens — the tests assert the
  tokens stay literals in the output, not by regex over the report). (T1 `cli.config.merge-order`,
  `cli.config.cite-style-precedence`.)
- **P2 (default target)**: ∀ input name ending in `.md`: target = the name with `".clean"` inserted
  before the last `".md"`, in the same directory; target ≠ input; after the run the input is
  byte-identical. (T2 `cli.apply.default-target*`, `cli.pair.default-target`; P6.)
- **P3 (complement involution)**: complement(`X.md`) = `X.docx.md` and complement(`X.docx.md`) =
  `X.md` — each computed by inserting/removing `.docx`/`.md` before the last `.md`; the search fires
  only for a regular file in the input's directory. (T3 RED cases; the two directions are the same
  candidate rule composed.)
- **P4 (pair invariance under config)**: in pair mode the output is byte-identical with and without any
  global or per-file config (`keep`/`citeStyle` have no effect — plan-two-exports decision, amendment
  17); the global config is still VALIDATED (an invalid file is a usage error even for a pair run).
  (T1 `cli.config.global-invalid-json` on a paired invocation; T3 `cli.pair.auto-content-side` with a
  global config present.)
- **P5 (module)**: enabled ⇒ `package ∈ home.packages` and `file.text = toJSON(settings)` iff
  `settings ≠ {}`; disabled ⇒ gdr-clean contributes no package and no config file (home-manager
  injects its own defaults into every config, so the assertions test the ABSENCE of gdr-clean's
  contribution, never empty lists — review B2). (T4 `hm` check — the expected text is derived from
  the same attrset via `toJSON`, not a pasted literal.)
- **P6 (idempotence of the default target)**: a second flagless `apply` on the same input rewrites the same
  target byte-identically. (A raw input is never `already clean` — that detection runs on the input, which the
  default target never overwrites; `already clean` is pinned by the in-place idempotence test.) (T2
  `cli.apply.default-target` second-run assertion.)

## Planted violations

The executable check is the unit suite (T1–T3) and the `hm` eval check (T4); each new behaviour is
planted red once and seen fail. Boxes are ticked when the red was actually observed.

| behaviour | violation planted | must FAIL as | box |
| --- | --- | --- | --- |
| global config loaded + validated (T1) | the global loader never reads/validates (returns the default) | `cli.config.global-invalid-json` exits 0 instead of 2; `cli.config.global-keep` converts the kept token | ☑ |
| keep merge order (T1) | the global list is not merged at all (merge only per-file + flag) | `cli.config.global-keep` fails (the kept token is converted) | ☑ |
| citeStyle precedence (T1) | global wins over per-file (swap the `??` chain) | `cli.config.cite-style-precedence` reports `requested word` where the per-file `tag` must stand | ☑ |
| XDG empty → homedir fallback (T1) | an empty `XDG_CONFIG_HOME` treated as a directory | `cli.config.home-fallback` — the keep in the homedir config is ignored | ☑ |
| default target (T2) | `targetOf`'s fallback returns the input path (in-place) | `cli.apply.default-target` — the input is overwritten / no `r.clean.md` | ☑ |
| `.clean` insertion (T2) | append `.clean.md` instead of inserting before the last `.md` | `cli.apply.default-target-naming` — `notes.md.clean.md` instead of `notes.clean.md` | ☑ |
| report names the targets (T2) | drop the `target` field from the report objects | `cli.apply.default-target` — no `target:` line in stdout | ☑ |
| symmetric search (T3) | drop the `else if (base.endsWith(".md"))` branch (one-directional only) | `cli.pair.auto-content-side` — exit 1, the doc-only refusal naming `--no-refs` | ☑ |
| regular-file guard (T3) | drop the `.isFile()` check (use `existsSync`) | `cli.pair.auto-dir-not-file` — `readFileSync` on a directory throws (EISDIR, non-zero exit) | ☑ |
| `--text` wins over the complement (T3) | run the complement search even when `opts.text` is set | `cli.pair.auto-text-wins` — the report names the neighbor instead of `S.md` | ☑ |
| hm: enabled puts the package (T4) | remove the `home.packages = [ cfg.package ];` line | `nix build …hm` fails at eval with `hm: enabled puts the package on home.packages` | ☑ |
| hm: settings gate (T4) | drop the `mkIf (cfg.settings != { })` (always write the file) | `nix build …hm` fails with `hm: empty settings write no config file` | ☑ |

## Coverage gap

- **The CI workflow itself**: it runs only on GitHub, and the private-repo guard means it will not run
  at all until the repository is public. It is verified by inspection against the sibling shape
  (nix-terminal/pi-setup/agent-skills) and by the fact that its run step is the AGENTS.md loop; no
  local runner exists for Actions.
- **A real Home Manager install**: the `hm` check is an eval-time assertion; it installs nothing. The
  owner installs on a real machine (from the git path or after publish) and runs `gdr-clean --help`
  there; the module's `makeWrapper` PATH handling on a real system is not exercised by the check.
- **A real `XDG_CONFIG_HOME`**: tests use scratch dirs (plus the hermetic guard in `helpers.mjs`); the
  owner's real `~/.config` is exercised only by manual runs.
- **darwin systems**: the package/app and the `hm` derivation for the two darwin systems are
  EVALUATED (the check attr is built for all four systems) but not built on the Linux CI (no
  cross-build); the owner's darwin machine is the only builder.
- **Nix sandbox**: if the sandbox denies `~/.cache/nix`, point `XDG_CACHE_HOME`/`XDG_DATA_HOME` at a
  writable dir before any `nix` command (AGENTS.md); the capped commands below assume that was done.

## Snippets

### `src/config.mjs` (new; T1)

```js
// gdr-clean.json: the per-file configuration (next to the files) and the global configuration
// ($XDG_CONFIG_HOME/gdr-clean/gdr-clean.json, or ~/.config/… when unset). Same schema for both:
// {"keep": string[], "citeStyle": "auto"|"word"|"tag"} (spec §Configuration).

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const CITE_STYLES = ["auto", "word", "tag"];

/**
 * The global configuration path: $XDG_CONFIG_HOME/gdr-clean/gdr-clean.json, or
 * ~/.config/gdr-clean/gdr-clean.json when XDG_CONFIG_HOME is unset or empty.
 * @param {object} [env] environment to read (defaults to process.env)
 * @returns {string}
 */
export function globalConfigPath(env = process.env) {
  const xdg = env.XDG_CONFIG_HOME ?? "";
  const base = xdg === "" ? join(env.HOME ?? homedir(), ".config") : xdg;
  return join(base, "gdr-clean", "gdr-clean.json");
}

/**
 * Validate one configuration document (already-parsed JSON).
 * @param {string} path for the error messages
 * @param {unknown} cfg
 * @returns {{ok: true, keep: string[], citeStyle: string|null} | {ok: false, message: string}}
 */
export function parseConfig(path, cfg) {
  try {
    if (typeof cfg !== "object" || cfg === null || Array.isArray(cfg))
      throw new Error("the top level must be an object");
    const keep = cfg.keep ?? [];
    if (!Array.isArray(keep) || !keep.every((k) => typeof k === "string"))
      throw new Error('"keep" must be a list of strings');
    let citeStyle = null;
    if (cfg.citeStyle !== undefined) {
      if (!CITE_STYLES.includes(cfg.citeStyle))
        throw new Error(`"citeStyle" must be one of ${CITE_STYLES.join(", ")}`);
      citeStyle = cfg.citeStyle;
    }
    return { ok: true, keep, citeStyle };
  } catch (e) {
    return { ok: false, message: `${path}: ${e.message}` };
  }
}

/** Read and validate one config file; a missing file is the default, not an error. */
function loadFile(path) {
  if (!existsSync(path)) return { ok: true, keep: [], citeStyle: null };
  try {
    return parseConfig(path, JSON.parse(readFileSync(path, "utf8")));
  } catch (e) {
    return { ok: false, message: `${path}: ${e.message}` };
  }
}

/** The global configuration (spec §Configuration, amendment 37). */
export const loadGlobalConfig = (env = process.env) => loadFile(globalConfigPath(env));

/** The per-file configuration: `gdr-clean.json` next to the files. */
export const loadPerFileConfig = (dir) => loadFile(join(dir, "gdr-clean.json"));
```

`src/apply.mjs` (T1): import `CITE_STYLES`, `loadGlobalConfig`, `loadPerFileConfig` from
`./config.mjs` (drop the local `CITE_STYLES` and the private `loadConfig`); after the flag
validation, before the per-file loop:

```js
const global = loadGlobalConfig();
if (!global.ok) return usage(io, global.message);
```

per doc-only file: `const config = loadPerFileConfig(dirname(path)); if (!config.ok) return
usage(io, config.message);` and

```js
const result = cleanDocument(raw, {
  noRefs: opts.noRefs,
  citeStyle: opts.citeStyle ?? config.citeStyle ?? global.citeStyle ?? "auto",
  keep: [...global.keep, ...config.keep, ...(opts.keep ?? [])],
  overrides: overrides.value,
  math: math.value,
});
```

`test/helpers.mjs` (T1, one line after the imports):

```js
// amendment 37: apply reads the global config from $XDG_CONFIG_HOME; point it at an empty
// scratch dir so a config installed on the machine (e.g. via the Home Manager module) never
// leaks into the tests.
process.env.XDG_CONFIG_HOME = mkdtempSync(join(tmpdir(), "gdr-hermetic-"));
```

(`mkdtempSync`/`join`/`tmpdir` already imported there or added alongside.)

`withXdg` helper (top of the `cli.config.*` tests in `test/apply.test.mjs`):

```js
function withXdg(dir, fn) {
  const prev = process.env.XDG_CONFIG_HOME;
  process.env.XDG_CONFIG_HOME = dir;
  try {
    return fn();
  } finally {
    if (prev === undefined) delete process.env.XDG_CONFIG_HOME;
    else process.env.XDG_CONFIG_HOME = prev;
  }
}
```

### `targetOf` + report target (T2)

```js
// src/apply.mjs
/** The default target (amendment 35): the file name with `.clean` inserted before the last `.md`. */
function defaultTarget(path) {
  const name = basename(path);
  const i = name.lastIndexOf(".md");
  const next = i === -1 ? `${name}.clean.md` : `${name.slice(0, i)}.clean${name.slice(i)}`;
  return join(dirname(path), next);
}

/** Where the cleaned text goes; null when nowhere (--dry-run wins over every other choice). */
function targetOf(opts, file, path, cwd) {
  if (opts.dryRun) return null;
  if (opts.out) return resolve(cwd, opts.out);
  if (opts.outDir) return join(resolve(cwd, opts.outDir), `${slugify(basename(file, extname(file)))}.md`);
  if (opts.inPlace) return path;
  return defaultTarget(path);
}
```

- DELETE the block `if (!opts.out && !opts.outDir && !opts.inPlace && !opts.dryRun) return usage(io,
  "give one of …")` (amendment 35 makes the flag optional); KEEP the at-most-one check and the
  `-o takes one input` check.
- In BOTH per-file branches (doc-only and pair), compute `const target = targetOf(opts, f, path,
  io.cwd);` BEFORE the report push, then `io.stdout(formatReport(file, { target, ...result.report }))`
  and `reports.push({ file, target, ... })` (the pair branch keeps its `paired` field; `file` is the
  doc export, as in T3).
- `src/report.mjs` `formatReport`, last line before the join:

```js
if (r.target) lines.push(`  target: ${r.target}`);
```

- `src/cli.mjs` usage text, the apply line becomes (T2; T3 updates the `--text` line):

```
  apply:   -o <file> | --out-dir <dir> | --in-place | --dry-run   where the result goes (at most one;
                              --dry-run writes nothing and prints a diff). Without one of them, each
                              input is written next to itself as <name>.clean.md
```

### Complement search (T3)

`src/apply.mjs`, replacing the current auto-pair block (and `let textGiven = opts.text ?? null;`):

```js
// pair mode (spec §Two exports): an explicit --text, or automatically by complement search
// (amendment 36, symmetric): X.docx.md -> X.md, or X.md -> X.docx.md — a regular file next to
// the input. Roles by name: the one without .docx is the content export. The report's `file`
// is the doc export; the output target derives from the input as passed.
let textGiven = opts.text ?? null;
let docName = f;
if (!textGiven) {
  const base = basename(f);
  let neighbor = null;
  if (base.endsWith(".docx.md")) neighbor = join(dirname(f), base.slice(0, -8) + ".md");
  else if (base.endsWith(".md")) neighbor = join(dirname(f), base.slice(0, -3) + ".docx.md");
  if (neighbor) {
    let isFile = false;
    try {
      isFile = statSync(neighbor).isFile();
    } catch {
      // missing: no complement
    }
    if (isFile) {
      if (base.endsWith(".docx.md")) textGiven = neighbor; // input is the doc, neighbor the content
      else {
        docName = neighbor; // input is the content, neighbor the doc
        textGiven = f;
      }
    }
  }
}
```

The pair branch then uses `docName` where it used `f` for the doc: `const stem = stemOf(docName);`,
`const docPath = resolve(io.cwd, docName);`, `readFileSync(docPath, …)`, and the report entry
`{ file: docName, paired: textGiven, … }`. In the existing (unswapped) case `docName === f`, so
today's behaviour is byte-identical. Import `statSync` from `node:fs`. `src/cli.mjs` usage text,
the `--text` line becomes: `(also found automatically, both ways: X.docx.md next to X.md, or
X.md next to X.docx.md)`.

### `packages/gdr-clean.nix` (new; T4)

```nix
{ lib, stdenvNoCC, makeWrapper, nodejs_22, imagemagick }:

stdenvNoCC.mkDerivation {
  pname = "gdr-clean";
  version = (lib.importJSON ../package.json).version;
  src = ./..;
  nativeBuildInputs = [ makeWrapper ];
  dontBuild = true;
  installPhase = ''
    runHook preInstall
    mkdir -p $out/lib/gdr-clean $out/bin
    cp -r bin src package.json $out/lib/gdr-clean/
    makeWrapper ${lib.getExe nodejs_22} $out/bin/gdr-clean \
      --add-flags $out/lib/gdr-clean/bin/gdr-clean.mjs \
      --suffix PATH : ${lib.makeBinPath [ imagemagick ]}
    runHook postInstall
  '';
  meta.mainProgram = "gdr-clean";
}
```

### `flake.nix` (T4, the diff)

```nix
  inputs.nixpkgs.url = "github:nixos/nixpkgs/nixos-unstable";
  inputs.home-manager.url = "github:nix-community/home-manager";
  inputs.home-manager.inputs.nixpkgs.follows = "nixpkgs";

  outputs = { self, nixpkgs, home-manager }: let
    ...
  in {
    packages = forAll (pkgs: {
      # nodejs_22 and a wrapper; imagemagick comes last on PATH, so a `magick`
      # of the user's system wins.
      default = pkgs.callPackage ./packages/gdr-clean.nix { };
    });

    # Home Manager module: installs the tool and writes the global configuration
    # (spec §Configuration).
    homeModules.default = {
      key = "gdr-clean#homeModules.default";
      imports = [ ./modules ];
    };
    ...
```

and inside the existing `checks = forAll (pkgs: let leak = …; in { … })`, add:

```nix
      # The Home Manager module is evaluated at flake evaluation (the assertions fire there);
      # the derivation only seals it. The mock user is leak-safe (the user "u").
      hmEval =
        settings:
        enable:
        home-manager.lib.homeManagerConfiguration {
          inherit pkgs;
          modules = [
            self.homeModules.default
            ({ ... }: {
              home.username = "u";
              home.homeDirectory = "/home/u";
              home.stateVersion = "24.11";
              programs.gdr-clean.enable = enable;
              programs.gdr-clean.settings = settings;
            })
          ];
        };
      enabled = hmEval { keep = [ "Llama3" ]; citeStyle = "word"; } true;
      disabled = hmEval { } false;
      empty = hmEval { } true;
      fileKey = ".config/gdr-clean/gdr-clean.json";
      pkg = pkgs.callPackage ./packages/gdr-clean.nix { };
      # Review B1: Nix never forces a derivation's passthru (a failing assertMsg in
      # passthru still builds, exit 0 — verified), so the assertions are bound in the let
      # and forced into the build string: evaluating the check runs them; the build
      # itself is a touch.
      # Review B2: home-manager injects its own defaults into every config (packages and
      # files), so the negative assertions test the ABSENCE of gdr-clean's contribution.
      assertions = [
        (lib.assertMsg (builtins.elem pkg enabled.config.home.packages) "hm: enabled puts the package on home.packages")
        (lib.assertMsg (enabled.config.home.file.${fileKey}.text == (builtins.toJSON { keep = [ "Llama3" ]; citeStyle = "word"; })) "hm: the settings are written to the global config as JSON")
        (lib.assertMsg (!(builtins.elem pkg disabled.config.home.packages)) "hm: disabled installs nothing")
        (lib.assertMsg (!(builtins.elem fileKey (builtins.attrNames disabled.config.home.file))) "hm: disabled writes no config file")
        (lib.assertMsg (!(builtins.elem fileKey (builtins.attrNames empty.config.home.file))) "hm: empty settings write no config file")
      ];
    in {
      ...
      hm = pkgs.runCommand "hm" { } "${builtins.toJSON assertions}\ntouch $out";
    };
```

### `modules/default.nix` (new; T4)

```nix
{ config, lib, pkgs, ... }:

let
  cfg = config.programs.gdr-clean;
in
{
  options.programs.gdr-clean = {
    enable = lib.mkEnableOption "the gdr-clean Markdown cleaner";

    package = lib.mkOption {
      type = lib.types.package;
      default = pkgs.callPackage ../packages/gdr-clean.nix { };
      defaultText = lib.literalExpression "pkgs.callPackage ../packages/gdr-clean.nix { }";
      description = "The gdr-clean package to install.";
    };

    settings = lib.mkOption {
      type = lib.types.attrs;
      default = { };
      description = ''
        Global configuration for the tool, written to
        ``$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json`` (or ``~/.config/gdr-clean/gdr-clean.json``
        when unset). Schema: ``keep`` (a list of name tokens whose digits are never split) and
        ``citeStyle`` (``auto``, ``word`` or ``tag``). The command line always wins.
      '';
    };
  };

  config = lib.mkIf cfg.enable {
    home.packages = [ cfg.package ];

    # The file IS the tool's global config (spec §Configuration); written only when non-empty.
    home.file.".config/gdr-clean/gdr-clean.json" = lib.mkIf (cfg.settings != { }) {
      text = builtins.toJSON cfg.settings;
    };
  };
}
```

### `.github/workflows/check.yml` (new; T5)

House shape (siblings nix-terminal, pi-setup, agent-skills); the run step deviates deliberately
(capped explicit check builds, because this flake has four systems incl. darwin, which a Linux
runner cannot cross-build):

```yaml
name: check
on: [push, pull_request]
permissions:
  contents: read
jobs:
  check:
    # CI runs once the repository is public
    if: ${{ !github.event.repository.private }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: cachix/install-nix-action@v31
      - name: Allow unprivileged user namespaces (precaution, as the siblings)
        run: sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0
      - name: Run the checks (native builds, capped; mirroring AGENTS.md)
        run: |
          F=git+file://$PWD
          o=(--option eval-cache false)
          cap=$((15 * 1024 * 1024))
          for c in unit leak leak-selftest format hm; do
            (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.$c" "${o[@]}") || exit 1
          done
```

### README (T5)

- Workflow step 3, the apply block and the flag sentence become:

```
       gdr-clean apply "My Report.md"                     # writes "My Report.clean.md" next to it (the report names it)
       gdr-clean apply "My Report.md" -o my-report.md     # explicit target; the input is never overwritten
       gdr-clean apply *.md --out-dir clean/ --report r.json   # files get their slug names

   Without an output flag, each input is written next to itself as `name.clean.md` (the input's file name with `.clean`
   inserted before the last `.md`); `-o <file>` (one input), `--out-dir <dir>`, `--in-place` and
   `--dry-run` win when given (at most one of them). A second run on a cleaned file says
   `already clean` and changes nothing.
```

- "Two exports: one command" gains the symmetric form and the flagless invocation:

```
    gdr-clean apply "My Report.docx.md"              # with "My Report.md" next to it; writes "My Report.docx.clean.md"
    gdr-clean apply "My Report.md"                   # the search is symmetric: with "My Report.docx.md" next to it
    gdr-clean apply --text "My Report.md" "My Report.docx.md" -o my-report.md
```

  (one line: the one without `.docx` is the content export in both directions.)
- New "Home Manager" section after "Install and run":

```
## Home Manager

The flake carries a Home Manager module that installs the tool and writes the global configuration:

    # flake.nix
    inputs.gdr-clean.url = "github:GRBurst/gemini-research-cleanup";

    # your home configuration
    imports = [ gdr-clean.homeModules.default ];
    programs.gdr-clean.enable = true;
    programs.gdr-clean.settings = {
      keep = [ "Llama3" ];     # written to ~/.config/gdr-clean/gdr-clean.json
      citeStyle = "word";
    };

`settings` is the tool's global configuration (spec §Configuration): `keep`, a list of name
tokens whose digits are never split, and `citeStyle` (`auto`, `word` or `tag`). The file is
written only when `settings` is non-empty, and the command line always wins over it.
```

- The "Citations that are not obvious" `gdr-clean.json` bullet gains the global path: "… or the
  global one at `$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/…` when unset), which
  also takes `citeStyle`."
- Development section, one line: "GitHub Actions runs the same checks as
  [`AGENTS.md`](AGENTS.md) — `unit`, `leak`, `leak-selftest`, `format`, `hm` — on every push and
  pull request, once the repository is public."

`test/readme.test.mjs` (T5, additions; the whitespace-collapse helper already exists):

```js
test("readme.default-target: names the one-command form and the default target", () => {
  for (const part of ["name.clean.md", "inserted before the last"]) assert.ok(readme.includes(part), part);
});

test("readme.hm: names the Home Manager module, enable and the settings as the global config", () => {
  for (const part of ["homeModules", "programs.gdr-clean.enable", "settings", "gdr-clean.json"]) assert.ok(readme.includes(part), part);
});

test("readme.development: says CI runs the same checks as AGENTS.md", () => {
  assert.ok(/GitHub Actions/i.test(readme), readme);
  assert.ok(readme.includes("AGENTS.md"), readme);
});
```

`package.json` (T5): `"version": "0.3.0"` (the Nix derivation follows it; `flake.lock` untouched).

## Tasks

One task = one commit = one RED→GREEN→CLEAN step; commit with `git -c commit.gpgsign=false commit`.
Every task ends with flipping its own status in THIS file to `done` and ticking its
planted-violation boxes (the plan tracks its own tasks, like `docs/plan-two-exports.md`); the flip
rides in the same commit. Check command for the JS tasks: `node --test test/*.test.mjs` (all green
before the commit). Existing tests are preserved; the only pre-existing test that changes is
`cli.apply.mode` in `test/apply.test.mjs` (T2, replaced because amendment 35 makes "no output
flag" legal). Order: T1→T5. T4 is independent of T1–T3 in files (flake.nix, packages/, modules/),
but T5's README documents T1–T3 and its CI names the T4 check, so T5 stays last.

### T1 — global configuration (status: done)

- **goal**: the global config at `$XDG_CONFIG_HOME/gdr-clean/gdr-clean.json` (or `~/.config/…` when
  unset/empty); same schema as the per-file config plus `citeStyle`; precedence flag > per-file >
  global > `auto` for `citeStyle`, global → per-file → flag for `keep`; a present-but-invalid global
  file is a usage error (exit 2) naming the file; a missing file is the default.
- **files**: `src/config.mjs` (new), `src/apply.mjs`, `test/config.test.mjs` (new),
  `test/apply.test.mjs` (+`cli.config.*`, +`withXdg`), `test/helpers.mjs` (hermetic XDG line).
- **RED (write first)**:
  - `test/config.test.mjs` (pure, imports `src/config.mjs`): `config.path.xdg`
    (`globalConfigPath({ XDG_CONFIG_HOME: "/x/y", HOME: "/h" })` = `"/x/y/gdr-clean/gdr-clean.json"`),
    `config.path.unset` (no `XDG_CONFIG_HOME` → `"/h/.config/gdr-clean/gdr-clean.json"`),
    `config.path.empty` (`XDG_CONFIG_HOME: ""` → same homedir fallback), `config.schema.ok`
    (valid `keep`+`citeStyle`; absent fields → `keep []`, `citeStyle null`; unknown keys ignored),
    `config.schema.keep` (`"keep": "nope"` and a non-string member → the message ends
    `"keep" must be a list of strings`, prefixed by the path), `config.schema.citeStyle`
    (`"bold"` → a message naming `citeStyle`; `tag` ok).
  - `test/apply.test.mjs` (`cli.config.*`, each wrapped in `withXdg`):
    `cli.config.global-keep` (global `{"keep": ["Foo2"]}`; body `Foo2 and Zorbo3.\n` with 3 refs →
    exit 0; `Foo2` stays a literal, `Zorbo3` becomes `[^3]`), `cli.config.merge-order` (global
    `Foo2`, per-file `Bar3`, flag `Baz4`; body `Foo2 and Bar3 and Baz4.\n`, 5 refs → all three stay
    literals), `cli.config.cite-style-precedence` (body with 3 refs: (a) global `word` → stdout
    holds `(requested word)`; (b) + per-file `tag` → `(requested tag)`; (c) + flag
    `--cite-style auto` → `(requested auto)`), `cli.config.missing-is-default` (XDG points at an
    empty scratch dir → exit 0, `(requested auto)`), `cli.config.global-invalid-json` (global file
    `{oops` → exit 2, stderr contains the full config path), `cli.config.global-invalid-schema`
    (`{"keep": "nope"}` → exit 2 naming the file; `{"citeStyle": "bold"}` → exit 2 naming
    `citeStyle`), `cli.config.per-file-invalid` (per-file `{"keep": 3}` → exit 2 naming the
    per-file path; `{"citeStyle": "bold"}` → exit 2), `cli.config.home-fallback` (runCli
    `env: { XDG_CONFIG_HOME: "", HOME: homeDir }`; the config at `<homeDir>/.config/gdr-clean/
    gdr-clean.json` with `keep ["Foo2"]` → the token stays a literal).
  - **expected RED**: `node --test test/config.test.mjs` → `Cannot find module '…/src/config.mjs'`;
    `node --test test/apply.test.mjs` → the `cli.config.*` cases fail on behaviour: e.g.
    `cli.config.global-invalid-json` gets status 0 (the file is not read) where 2 is expected, and
    `cli.config.global-keep` converts `Foo2` where it must stay.
- **GREEN**: implement `src/config.mjs` per the snippet; wire `apply.mjs` (global load before the
  loop; `loadPerFileConfig` per doc-only file; the `keep` merge and the `citeStyle` chain at the
  `cleanDocument` call; import `CITE_STYLES` from `./config.mjs`); the hermetic XDG line in
  `test/helpers.mjs`; the `withXdg` helper.
- **CLEAN**: suite green; planted-violation sweep per the table (global loader never reads; global
  `keep` not merged; the `citeStyle` chain with global winning; empty-XDG treated as a directory).
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `hm-ci-flags: global configuration at $XDG_CONFIG_HOME/gdr-clean/gdr-clean.json (amendment 37)`

### T2 — default output target `<name>.clean.md` (status: done)

- **goal**: no output flag and no `--dry-run` → each input written next to itself as
  `<name>.clean.md` (`.clean` before the last `.md`); the report names the targets; the input is
  never overwritten; the explicit flags still win; pair mode gets the same rule.
- **files**: `src/apply.mjs` (`defaultTarget`, `targetOf`, the deleted usage block, the `target`
  field in both report branches), `src/report.mjs` (the `target:` line), `src/cli.mjs` (usage text),
  `test/apply.test.mjs` (REPLACE `cli.apply.mode` — it asserts the now-illegal usage error;
  amendment 35 makes flagless apply legal — with the tests below), `test/pair.test.mjs`
  (+`cli.pair.default-target`).
- **RED (write first)**:
  - `cli.apply.default-target`: `runCli(["apply", f])` with `f = <d>/r.md` → exit 0;
    `read(<d>/r.clean.md)` = the cleaned text; `read(f)` byte-identical (the input is never
    overwritten); stdout contains `  target: <d>/r.clean.md`; `--report` JSON holds the same
    `target`; a SECOND flagless run rewrites the target byte-identically (P6).
  - `cli.apply.default-target-naming`: inputs `notes.md` and `My Report.docx.md` → `notes.clean.md`
    and `My Report.docx.clean.md` (the insertion is before the LAST `.md`).
  - `cli.apply.default-target-multiple`: two inputs, no flags → two targets, both inputs
    untouched.
  - `cli.pair.default-target` (in `test/pair.test.mjs`, reusing `PAIR`/`EXPECTED`): the canonical
    pair as `R.docx.md` + `R.md`, `runCli(["apply", p])` (no flags) → exit 0;
    `read(<d>/R.docx.clean.md)` = `EXPECTED`; both inputs byte-identical.
  - **expected RED**: every one of these gets status 2 with stderr
    `gdr-clean apply: give one of -o <file>, --out-dir <dir>, --in-place or --dry-run (the input is
    never overwritten by default)` (asserted new behaviour vs. today's usage error); the replaced
    `cli.apply.mode` is deleted in this task.
- **GREEN**: implement per the snippet (delete the no-flags usage block; `defaultTarget`; compute
  `target` before the report push in both branches; the `formatReport` line; the usage text).
- **CLEAN**: suite green; planted-violation sweep (fallback returns the input path; append instead
  of insert; the `target` field dropped).
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `hm-ci-flags: default output target <name>.clean.md next to the input (amendment 35)`

### T3 — symmetric complement search (status: done)

- **goal**: a single input `X.md` pairs with `X.docx.md` next to it (roles by name: the one without
  `.docx` is the content export), as well as the existing `X.docx.md` → `X.md` direction; the
  complement must be a regular file; `--text` still wins; without a complement the single-file
  behaviour is unchanged (a content-only export still refuses without `--no-refs`).
- **files**: `src/apply.mjs` (the complement block, `docName` in the pair branch, the `statSync`
  import), `src/cli.mjs` (the `--text` usage line), `test/pair.test.mjs` (+tests).
- **RED (write first)** (in `test/pair.test.mjs`, reusing `PAIR`/`EXPECTED`):
  - `cli.pair.auto-content-side`: `c = write(d, "R.md", PAIR.content)`,
    `p = write(d, "R.docx.md", PAIR.doc)`; `runCli(["apply", c, "-o", o])` → exit 0;
    `read(o)` = `EXPECTED`; stdout contains `paired with: <c> (content export)`; both inputs
    untouched.
  - `cli.pair.auto-content-side-report`: the same pair with `--report r.json` →
    `reports[0].file === p` (the doc export) and `reports[0].paired === c` (the input).
  - `cli.pair.auto-dir-not-file`: `c = write(d, "R.md", rawDoc("# **T**\n\nA claim.\n"))`
    (a DOC-format export, so doc-only mode succeeds) plus `mkdirSync(<d>/R.docx.md)` (a
    DIRECTORY) → exit 0, doc-only output (no pair). (Passes before the fix — it pins the
    `isFile` guard; the planted violation below must make it fail.)
  - `cli.pair.auto-no-complement-content`: a lone `C.md` holding `PAIR.content`-shaped text
    (no works cited), no neighbor, no `--no-refs` → exit 1, stderr names `--no-refs`
    (unchanged single-file behaviour). (Passes before the fix — regression pin.)
  - `cli.pair.auto-text-wins`: the pair `R.docx.md` + `R.md` plus a separate content file
    `S.md` (= `PAIR.content`); `runCli(["apply", p, "--text", S, "-o", o])` → exit 0, stdout
    names `S` in `paired with:`, not `R.md`. (Passes before the fix — regression pin.)
  - **expected RED**: `cli.pair.auto-content-side` gets status 1 (the content text runs doc-only:
    the refusal names `--no-refs`) where 0 is expected; `cli.pair.auto-content-side-report`
    fails the same way.
- **GREEN**: implement per the snippet (the symmetric candidate; the `isFile` guard; `docName`
  through the pair branch: `stemOf(docName)`, the doc read, the report `file`; the usage line).
- **CLEAN**: suite green; planted-violation sweep (drop the `.md` branch; drop `.isFile()`; search
  even when `--text` is set).
- **acceptance**: `node --test test/*.test.mjs`.
- **commit**: `hm-ci-flags: symmetric complement search (X.md next to X.docx.md pairs too) (amendment 36)`

### T4 — Home Manager module, packages/ restructure, the hm eval check (status: done)

- **goal**: one package definition in `packages/gdr-clean.nix` (flake `packages` and the module
  default both `callPackage` it); the `home-manager` input and `homeModules.default`;
  `programs.gdr-clean` with `enable`/`package`/`settings`; the settings written to
  `.config/gdr-clean/gdr-clean.json` only when non-empty; a new flake check `hm` (all four
  systems) that evaluates the module set at eval time with a leak-safe mock home config and
  asserts the enabled/disabled/empty-settings behaviour; `flake.lock` gains the input (allowed:
  this task needs it).
- **files**: `packages/gdr-clean.nix` (new), `modules/default.nix` (new), `flake.nix`, `flake.lock`.
- **RED (write first)**:
  1. **refactor, evidence first**: record `nix build "$F#packages.x86_64-linux.default"
     --print-out-paths` (the capped form), then move the derivation to `packages/gdr-clean.nix`
     and switch the flake to `pkgs.callPackage ./packages/gdr-clean.nix { }`; `git add -A`;
     rebuild → `diff -r` of the recorded and rebuilt `$out` trees is EMPTY (behaviour
     equivalent; review B4: the out PATH changes anyway, because the flake reads through the
     git index and the `git add` between record and rebuild moves the source store path). Add
     the `home-manager` input (`url github:nix-community/home-manager`,
     `inputs.nixpkgs.follows = "nixpkgs"`) and `homeModules.default`; `git add -A`;
     `nix flake update home-manager` (updates `flake.lock`).
  2. **the check goes red**: add the `hm` check (full snippet) plus a STUB
     `modules/default.nix` containing `{ }`; `git add -A`;
     `nix build --no-link -L "$F#checks.x86_64-linux.hm" "${o[@]}"` (capped) → **expected RED**
     (review N1: the stub has no option tree, so evaluation fails FIRST on the mock's option —
     `The option `programs.gdr-clean.enable` does not exist` — and the assertion fires only once
     the module defines the options, which is exactly the CLEAN sweep's planted violation below).
     This is the planted violation seen red.
- **GREEN**: write the real `modules/default.nix` per the snippet; rebuild the `hm` check →
  green (all five `lib.assertMsg` hold at evaluation — they are forced through the build string,
  review B1); rebuild `packages.x86_64-linux.default` (its `$out` tree still `diff -r`-equal to
  the recorded one, review B4).
- **CLEAN**: planted-violation sweep (remove the `home.packages` line → the enabled assertion
  fails; drop the `mkIf (cfg.settings != { })` gate → the empty-settings assertion fails); the
  new `.nix` files must satisfy Alejandra (if the `format` check complains, run the formatter per
  AGENTS.md — not a separate task).
- **acceptance** (after `git add` of every new/changed file — the flake reads through git; if the
  sandbox denies `~/.cache/nix`, point `XDG_CACHE_HOME`/`XDG_DATA_HOME` at a writable dir first):

  ```sh
  F=git+file://$PWD o=(--option eval-cache false) cap=$((20 * 1024 * 1024))
  (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.hm" "${o[@]}")
  (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#packages.x86_64-linux.default" "${o[@]}")
  (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.format" "${o[@]}")
  ```

- **commit**: `hm-ci-flags: Home Manager module (programs.gdr-clean), packages/ restructure and the hm eval check`

### T5 — CI workflow, README, version 0.3.0 (status: done)

- **goal**: `.github/workflows/check.yml` in the house shape (capped native check builds per check,
  the private-repo guard, the sysctl precaution); the README documents the one-command form, the
  symmetric search, the Home Manager module and the CI; the version bumps 0.2.0 → 0.3.0; the plan
  closes.
- **files**: `.github/workflows/check.yml` (new), `README.md`, `package.json`,
  `test/readme.test.mjs` (+3 tests).
- **RED (write first)**: the three `readme.*` tests per the snippet —
  **expected RED**: `node --test test/readme.test.mjs` fails: `readme.default-target` misses
  `name.clean.md`/`inserted before the last`, `readme.hm` misses `homeModules`
  (`programs.gdr-clean.enable`, …), `readme.development` misses `GitHub Actions`.
- **GREEN**: the README changes per the snippet; the CI yml per the snippet; `"version": "0.3.0"`.
- **CLEAN**: suite green.
- **acceptance**: `node --test test/*.test.mjs`; then the FULL capped AGENTS.md loop (all five
  checks `unit leak leak-selftest format hm` — the plan file, the README, the yml and
  `package.json` are all tracked, so the leak check and Alejandra see them):

  ```sh
  F=git+file://$PWD o=(--option eval-cache false) cap=$((20 * 1024 * 1024))
  names=$( (ulimit -v $cap && exec timeout -s KILL 300 nix eval --json "$F#checks.x86_64-linux" --apply builtins.attrNames "${o[@]}") ) &&
    names=$(jq -er '.[]' <<<"$names") || echo "LISTING FAILED"
  for c in $names; do
    (ulimit -v $cap && exec timeout -s KILL 900 nix build --no-link -L "$F#checks.x86_64-linux.$c" "${o[@]}") || echo "FAILED $c"
  done
  ```

- **commit**: `hm-ci-flags: CI workflow (capped native check builds), README one-command form and Home Manager section, version 0.3.0`
  (the commit also flips T5 and the remaining statuses to `done` — the plan closes here.)

## Open questions (all resolved by the owner, 2026-11-30)

1. **The home-manager eval-check idiom** — RESOLVED: use the proposed
   `home-manager.lib.homeManagerConfiguration { inherit pkgs; modules = [ self.homeModules.default
   (<mock lambda>); ]; }` with the assertions forced via the check derivation's `passthru`; if the
   locked home-manager revision lacks `lib.homeManagerConfiguration`, fall back to the import idiom
   in T4 GREEN (the RED sequence is unaffected). `stateVersion "24.11"` stands (the TDD RED/GREEN of
   the `hm` check proves the idiom works).
2. **Empty `XDG_CONFIG_HOME`** — RESOLVED: an empty string is treated as unset (the XDG Base
   Directory spec: default `~/.config`); the `config.path.empty` and `cli.config.home-fallback`
   tests stand.
3. **Non-`.md` input names** — RESOLVED: the default target appends `.clean.md`; no usage error.
4. **The swapped-role report header** — RESOLVED: the header names the doc neighbor (the report's
   `file` is the doc export, per §Two exports) while the target derives from the input as passed.
5. **CI timeouts** — RESOLVED: 900 s per check, mirroring AGENTS.md; if `hm` times out on a fresh
   runner, raise that one check's timeout (a one-line yml change).
