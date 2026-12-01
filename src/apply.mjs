// `gdr-clean apply`: read, clean, write.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { normalizeEol, slugify } from "./text.mjs";
import { parseArgs } from "./args.mjs";
import { cleanDocument, cleanPair } from "./clean.mjs";
import { formatReport } from "./report.mjs";
import { unifiedDiff } from "./diff.mjs";
import { loadJson, sidecarPath, stemOf, workDirOf } from "./sidecars.mjs";
import { CITE_STYLES, loadGlobalConfig, loadPerFileConfig } from "./config.mjs";

const ALLOWED = ["-o", "--out", "--out-dir", "--in-place", "--dry-run", "--work-dir", "--report", "--cite-style", "--keep", "--no-refs", "--text"];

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
  const global = loadGlobalConfig();
  if (!global.ok) return usage(io, global.message);
  let status = 0;
  const reports = [];
  for (const f of files) {
    const path = resolve(io.cwd, f);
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
    if (textGiven) {
      // no math.json; the per-file config is read for noRefs only (amendment 44) — keep and
      // citeStyle keep having no effect in a pair (the content text decides what a digit is)
      const config = loadPerFileConfig(dirname(path));
      if (!config.ok) return usage(io, config.message);
      if (opts.noRefs ?? config.noRefs ?? global.noRefs ?? false) {
        return usage(io, "--no-refs does not apply to a pair: the doc export's reference list is used");
      }
      const stem = stemOf(docName);
      const workDir = workDirOf(f, io.cwd, opts.workDir);
      const overrides = loadJson(sidecarPath(workDir, stem, ".overrides.json"));
      if (!overrides.ok) return usage(io, overrides.message);
      const docRaw = readFileSync(resolve(io.cwd, docName), "utf8");
      const contentRaw = readFileSync(resolve(io.cwd, textGiven), "utf8");
      const result = cleanPair(docRaw, contentRaw, { overrides: overrides.value });
      if (!result.ok) {
        io.stderr(`gdr-clean: ${f}: ${result.message}\n`);
        reports.push({ file: docName, refused: { code: result.code, message: result.message } });
        status = 1;
        continue;
      }
      const target = targetOf(opts, f, path, io.cwd);
      io.stdout(formatReport(docName, { target, paired: textGiven, ...result.report }));
      reports.push({ file: docName, target, paired: textGiven, ...result.report });
      if (opts.dryRun) {
        // the output body derives from the content export: that is the diff that proves footnotes only
        const diff = unifiedDiff(normalizeEol(contentRaw), result.output);
        io.stdout(diff === "" ? "no changes\n" : `--- ${textGiven}\n+++ ${textGiven} (cleaned)\n${diff}`);
      }
      if (target) {
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, result.output);
      }
      continue;
    }
    const config = loadPerFileConfig(dirname(path));
    if (!config.ok) return usage(io, config.message);
    const stem = stemOf(f);
    const workDir = workDirOf(f, io.cwd, opts.workDir);
    const overrides = loadJson(sidecarPath(workDir, stem, ".overrides.json"));
    if (!overrides.ok) return usage(io, overrides.message);
    const math = loadJson(sidecarPath(workDir, stem, ".math.json"));
    if (!math.ok) return usage(io, math.message);
    const raw = readFileSync(path, "utf8");
    const result = cleanDocument(raw, {
      noRefs: opts.noRefs ?? config.noRefs ?? global.noRefs ?? false,
      citeStyle: opts.citeStyle ?? config.citeStyle ?? global.citeStyle ?? "auto",
      keep: [...global.keep, ...config.keep, ...(opts.keep ?? [])],
      overrides: overrides.value,
      math: math.value,
    });
    if (!result.ok) {
      io.stderr(`gdr-clean: ${f}: ${result.message}\n`);
      reports.push({ file: f, refused: { code: result.code, message: result.message } });
      status = 1;
      continue;
    }
    const target = targetOf(opts, f, path, io.cwd);
    if (result.skipped) {
      io.stdout(`${f}: already clean\n`);
      reports.push({ file: f, target, skipped: result.skipped });
    } else {
      io.stdout(formatReport(f, { target, ...result.report }));
      reports.push({ file: f, target, ...result.report });
      if (opts.dryRun) {
        const diff = unifiedDiff(normalizeEol(raw), result.output);
        io.stdout(diff === "" ? "no changes\n" : `--- ${f}\n+++ ${f} (cleaned)\n${diff}`);
      }
    }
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
