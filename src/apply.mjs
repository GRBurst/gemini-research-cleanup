// `gdr-clean apply`: read, clean, write.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "./args.mjs";
import { cleanDocument } from "./clean.mjs";
import { slugify } from "./text.mjs";

const ALLOWED = ["-o", "--out", "--out-dir", "--in-place", "--dry-run", "--work-dir", "--report", "--cite-style", "--keep", "--no-refs"];

const usage = (io, message) => {
  io.stderr(`gdr-clean apply: ${message}\n`);
  return 2;
};

export async function apply(argv, io) {
  const parsed = parseArgs(argv, ALLOWED);
  if (!parsed.ok) return usage(io, parsed.message);
  const { opts, files } = parsed;
  if (files.length === 0) return usage(io, "no input file");
  if (!opts.out && !opts.outDir && !opts.inPlace && !opts.dryRun) {
    return usage(io, "give one of -o <file>, --out-dir <dir>, --in-place or --dry-run (the input is never overwritten by default)");
  }
  if (opts.out && files.length > 1) return usage(io, "-o takes one input; use --out-dir for several");
  for (const f of files) {
    if (!existsSync(resolve(io.cwd, f))) return usage(io, `no such file: ${f}`);
  }
  let status = 0;
  for (const f of files) {
    const path = resolve(io.cwd, f);
    const result = cleanDocument(readFileSync(path, "utf8"), { noRefs: opts.noRefs });
    if (!result.ok) {
      io.stderr(`gdr-clean: ${f}: ${result.message}\n`);
      status = 1;
      continue;
    }
    if (result.skipped) io.stdout(`${f}: already clean\n`);
    const target = opts.out
      ? resolve(io.cwd, opts.out)
      : opts.outDir
        ? join(resolve(io.cwd, opts.outDir), `${slugify(basename(f, extname(f)))}.md`)
        : opts.inPlace
          ? path
          : null;
    if (target) {
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, result.output);
    }
  }
  return status;
}
