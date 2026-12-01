// gdr-clean.json: the per-file configuration (next to the files) and the global configuration
// ($XDG_CONFIG_HOME/gdr-clean/gdr-clean.json, or ~/.config/… when unset). Same schema for both:
// {"keep": string[], "citeStyle": "auto"|"word"|"tag", "noRefs": boolean} (spec §Configuration).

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
 * @returns {{ok: true, keep: string[], citeStyle: string|null, noRefs: boolean|null} | {ok: false, message: string}}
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
    let noRefs = null;
    if (cfg.noRefs !== undefined) {
      if (typeof cfg.noRefs !== "boolean") throw new Error('"noRefs" must be a boolean');
      noRefs = cfg.noRefs;
    }
    return { ok: true, keep, citeStyle, noRefs };
  } catch (e) {
    return { ok: false, message: `${path}: ${e.message}` };
  }
}

/** Read and validate one config file; a missing file is the default, not an error. */
function loadFile(path) {
  if (!existsSync(path)) return { ok: true, keep: [], citeStyle: null, noRefs: null };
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
