// Sidecar files: <stem>.math.json, <stem>.overrides.json, <stem>.images/ next to
// the input (or in --work-dir). <stem> is the slug of the input's file name.
import { existsSync, readFileSync } from "node:fs";
import { basename, dirname, extname, join, resolve } from "node:path";
import { slugify } from "./text.mjs";

export const stemOf = (file) => slugify(basename(file, extname(file)));

/** Directory holding the sidecars of `file`. */
export const workDirOf = (file, cwd, workDir) => (workDir ? resolve(cwd, workDir) : dirname(resolve(cwd, file)));

export const sidecarPath = (dir, stem, suffix) => join(dir, `${stem}${suffix}`);

/** Read a JSON sidecar; {ok: true, value: undefined} when it does not exist. */
export function loadJson(path) {
  if (!existsSync(path)) return { ok: true, value: undefined };
  try {
    return { ok: true, value: JSON.parse(readFileSync(path, "utf8")) };
  } catch (e) {
    return { ok: false, message: `${path}: ${e.message}` };
  }
}
