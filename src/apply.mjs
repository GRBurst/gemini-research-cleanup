// `gdr-clean apply`: read, clean, write.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { normalizeEol, slugify } from "./text.mjs";
import { parseArgs } from "./args.mjs";
import { cleanDocument, cleanPair } from "./clean.mjs";
import { formatReport } from "./report.mjs";
import { unifiedDiff } from "./diff.mjs";
import { loadJson, sidecarPath, stemOf, workDirOf } from "./sidecars.mjs";

const ALLOWED = ["-o", "--out", "--out-dir", "--in-place", "--dry-run", "--work-dir", "--report", "--cite-style", "--keep", "--no-refs", "--text"];

const CITE_STYLES = ["auto", "word", "tag"];

/** `gdr-clean.json` next to the input: {"keep": ["Llama3"]}. */
function loadConfig(dir) {
  const path = join(dir, "gdr-clean.json");
  if (!existsSync(path)) return { ok: true, keep: [] };
  try {
    const cfg = JSON.parse(readFileSync(path, "utf8"));
    const keep = cfg.keep ?? [];
    if (!Array.isArray(keep) || !keep.every((k) => typeof k === "string")) throw new Error('"keep" must be a list of strings');
    return { ok: true, keep };
  } catch (e) {
    return { ok: false, message: `${path}: ${e.message}` };
  }
}

/** Where the cleaned text goes; null when nowhere (--dry-run wins over every other choice). */
function targetOf(opts, file, path, cwd) {
  if (opts.dryRun) return null;
  if (opts.out) return resolve(cwd, opts.out);
  if (opts.outDir) return join(resolve(cwd, opts.outDir), `${slugify(basename(file, extname(file)))}.md`);
  return opts.inPlace ? path : null;
}

const usage = (io, message) => {
  io.stderr(`gdr-clean apply: ${message}\n`);
  return 2;
};

export async function apply(argv, io) {
  const parsed = parseArgs(argv, ALLOWED);
  if (!parsed.ok) return usage(io, parsed.message);
  const { opts, files } = parsed;
  if (files.length === 0) return usage(io, "no input file");
  if (opts.text && files.length !== 1) {
    return usage(io, "--text names the content export paired with the single doc export input; give exactly one input");
  }
  let textPath = null;
  if (opts.text) {
    textPath = resolve(io.cwd, opts.text);
    if (!existsSync(textPath)) return usage(io, `no such file: ${opts.text}`);
    if (textPath === resolve(io.cwd, files[0])) return usage(io, "--text names the input itself; the content export is a different file");
  }
  if (opts.text && opts.noRefs) {
    return usage(io, "--no-refs does not apply to a pair: the doc export's reference list is used");
  }
  if (!opts.out && !opts.outDir && !opts.inPlace && !opts.dryRun) {
    return usage(io, "give one of -o <file>, --out-dir <dir>, --in-place or --dry-run (the input is never overwritten by default)");
  }
  if ([opts.out, opts.outDir, opts.inPlace].filter(Boolean).length > 1) {
    return usage(io, "only one of -o, --out-dir and --in-place");
  }
  if (opts.out && files.length > 1) return usage(io, "-o takes one input; use --out-dir for several");
  if (opts.citeStyle && !CITE_STYLES.includes(opts.citeStyle)) {
    return usage(io, `--cite-style must be one of ${CITE_STYLES.join(", ")}`);
  }
  for (const f of files) {
    if (!existsSync(resolve(io.cwd, f))) return usage(io, `no such file: ${f}`);
  }
  let status = 0;
  const reports = [];
  for (const f of files) {
    const path = resolve(io.cwd, f);
    // pair mode (spec §Two exports): an explicit --text, or automatically when the input ends
    // .docx.md and the file with the same name minus .docx sits next to it
    let textGiven = opts.text ?? null;
    if (!textGiven && basename(f).endsWith(".docx.md")) {
      const neighbor = join(dirname(f), basename(f).slice(0, -8) + ".md");
      if (existsSync(neighbor)) textGiven = neighbor;
    }
    if (textGiven) {
      if (opts.noRefs) {
        return usage(io, "--no-refs does not apply to a pair: the doc export's reference list is used");
      }
      // no config, no math.json; the overrides come from the doc stem
      const stem = stemOf(f);
      const workDir = workDirOf(f, io.cwd, opts.workDir);
      const overrides = loadJson(sidecarPath(workDir, stem, ".overrides.json"));
      if (!overrides.ok) return usage(io, overrides.message);
      const docRaw = readFileSync(path, "utf8");
      const contentRaw = readFileSync(resolve(io.cwd, textGiven), "utf8");
      const result = cleanPair(docRaw, contentRaw, { overrides: overrides.value });
      if (!result.ok) {
        io.stderr(`gdr-clean: ${f}: ${result.message}\n`);
        reports.push({ file: f, refused: { code: result.code, message: result.message } });
        status = 1;
        continue;
      }
      io.stdout(formatReport(f, { paired: textGiven, ...result.report }));
      reports.push({ file: f, paired: textGiven, ...result.report });
      if (opts.dryRun) {
        // the output body derives from the content export: that is the diff that proves footnotes only
        const diff = unifiedDiff(normalizeEol(contentRaw), result.output);
        io.stdout(diff === "" ? "no changes\n" : `--- ${textGiven}\n+++ ${textGiven} (cleaned)\n${diff}`);
      }
      const target = targetOf(opts, f, path, io.cwd);
      if (target) {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, result.output);
      }
      continue;
    }
    const config = loadConfig(dirname(path));
    if (!config.ok) return usage(io, config.message);
    const stem = stemOf(f);
    const workDir = workDirOf(f, io.cwd, opts.workDir);
    const overrides = loadJson(sidecarPath(workDir, stem, ".overrides.json"));
    if (!overrides.ok) return usage(io, overrides.message);
    const math = loadJson(sidecarPath(workDir, stem, ".math.json"));
    if (!math.ok) return usage(io, math.message);
    const raw = readFileSync(path, "utf8");
    const result = cleanDocument(raw, {
      noRefs: opts.noRefs,
      citeStyle: opts.citeStyle,
      keep: [...config.keep, ...(opts.keep ?? [])],
      overrides: overrides.value,
      math: math.value,
    });
    if (!result.ok) {
      io.stderr(`gdr-clean: ${f}: ${result.message}\n`);
      reports.push({ file: f, refused: { code: result.code, message: result.message } });
      status = 1;
      continue;
    }
    if (result.skipped) {
      io.stdout(`${f}: already clean\n`);
      reports.push({ file: f, skipped: result.skipped });
    } else {
      io.stdout(formatReport(f, result.report));
      reports.push({ file: f, ...result.report });
      if (opts.dryRun) {
        const diff = unifiedDiff(normalizeEol(raw), result.output);
        io.stdout(diff === "" ? "no changes\n" : `--- ${f}\n+++ ${f} (cleaned)\n${diff}`);
      }
    }
    const target = targetOf(opts, f, path, io.cwd);
    if (target) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, result.output);
    }
  }
  if (opts.report) {
    const target = resolve(io.cwd, opts.report);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, `${JSON.stringify(reports, null, 2)}\n`);
  }
  return status;
}
