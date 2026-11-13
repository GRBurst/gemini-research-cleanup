// `gdr-clean extract`: decode the images, write <stem>.math.json, make a sheet.
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { parseArgs } from "./args.mjs";
import { parseImages } from "./images.mjs";
import { loadJson, sidecarPath, stemOf, workDirOf } from "./sidecars.mjs";
import { normalizeEol } from "./text.mjs";

const blank = (s) => typeof s !== "string" || s.trim() === "";

/** About 140 characters around the first use of image n. */
function contextOf(text, n) {
  const at = text.indexOf(`![][image${n}]`);
  if (at === -1) return "";
  const from = Math.max(0, at - 80);
  const to = Math.min(text.length, at + `![][image${n}]`.length + 60);
  const snippet = text.slice(from, to).replace(/\s+/g, " ").trim();
  return `${from > 0 ? "... " : ""}${snippet}${to < text.length ? " ..." : ""}`;
}

function makeSheet(paths, sheet) {
  const args = ["montage", "-label", "%t", ...paths, "-filter", "Lanczos", "-resize", "300%", "-tile", "4x", "-geometry", "+16+16", "-background", "white", sheet];
  const r = spawnSync("magick", args, { encoding: "utf8" });
  if (r.error?.code === "ENOENT") return { ok: false, message: "magick not found: no sheet (install ImageMagick, or read the single images)" };
  if (r.status !== 0) return { ok: false, message: `magick failed (${r.status}): no sheet${r.stderr ? `: ${r.stderr.trim().split("\n")[0]}` : ""}` };
  return { ok: true };
}

export async function extract(argv, io) {
  const parsed = parseArgs(argv, ["--work-dir"]);
  if (!parsed.ok) {
    io.stderr(`gdr-clean extract: ${parsed.message}\n`);
    return 2;
  }
  const { opts, files } = parsed;
  if (files.length === 0) {
    io.stderr("gdr-clean extract: no input file\n");
    return 2;
  }
  for (const f of files) {
    if (!existsSync(resolve(io.cwd, f))) {
      io.stderr(`gdr-clean extract: no such file: ${f}\n`);
      return 2;
    }
  }
  let status = 0;
  for (const f of files) {
    const text = normalizeEol(readFileSync(resolve(io.cwd, f), "utf8"));
    const imgs = parseImages(text);
    if (!imgs.ok) {
      io.stderr(`gdr-clean: ${f}: ${imgs.message}\n`);
      status = 1;
      continue;
    }
    const numbers = [...new Set([...imgs.defs.map((d) => d.n), ...imgs.uses])].sort((a, b) => a - b);
    if (numbers.length === 0) {
      io.stdout(`${f}: no images\n`);
      continue;
    }
    const dir = workDirOf(f, io.cwd, opts.workDir);
    const stem = stemOf(f);
    const imagesDir = join(dir, `${stem}.images`);
    mkdirSync(imagesDir, { recursive: true });
    const paths = [];
    for (const d of imgs.defs) {
      const path = join(imagesDir, `image${d.n}.${d.ext}`);
      writeFileSync(path, d.bytes);
      paths.push(path);
    }
    const mathPath = sidecarPath(dir, stem, ".math.json");
    const old = loadJson(mathPath);
    if (!old.ok) {
      io.stderr(`gdr-clean: ${old.message}\n`);
      status = 1;
      continue;
    }
    const math = {};
    for (const n of numbers) {
      const prev = old.value?.[String(n)];
      math[n] = { ...(prev && typeof prev === "object" ? prev : { latex: "" }), context: contextOf(text, n) };
    }
    writeFileSync(mathPath, `${JSON.stringify(math, null, 2)}\n`);
    const left = numbers.filter((n) => blank(math[n].latex) && blank(math[n].text));
    io.stdout(`${f}: ${numbers.length} images in ${imagesDir} (regenerable, do not commit)\n`);
    io.stdout(`${f}: ${left.length} left to fill in ${mathPath}${left.length ? `: ${left.map((n) => `image${n}`).join(", ")}` : ""}\n`);
    const sheetPath = join(imagesDir, "sheet.png");
    const sheet = makeSheet(paths, sheetPath);
    io.stdout(sheet.ok ? `${f}: sheet ${sheetPath}\n` : `${f}: ${sheet.message}\n`);
  }
  if (status === 0) {
    io.stdout("next: read <stem>.images/sheet.png, fill <stem>.math.json with inline LaTeX (\"latex\", no $ delimiters; \"text\" for Markdown), using each entry's context to resolve ambiguity, then run `gdr-clean apply`\n");
  }
  return status;
}
