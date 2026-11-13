// The cleaning pipeline: raw export text in, an outcome object out. Pure.
import { normalizeEol, unescapeBody, debold, collapseBlanks, escapeDollars } from "./text.mjs";
import { splitReferences, refDef } from "./refs.mjs";

const refuse = (code, message) => ({ ok: false, code, message });

/**
 * @param {string} raw the export
 * @param {{noRefs?: boolean}} [opts]
 * @returns {{ok: true, output: string} | {ok: false, code: string, message: string}}
 */
export function cleanDocument(raw, opts = {}) {
  const text = normalizeEol(raw);
  const split = splitReferences(text);
  if (!split.ok) return split;
  if (split.refs === null && !opts.noRefs) {
    return refuse("no-refs", "no reference list (`#### **Works cited**`); rerun with --no-refs to clean the escapes and headings only");
  }
  let body = unescapeBody(split.body);
  body = collapseBlanks(debold(body));
  body = escapeDollars(body);
  const head = body.trimEnd();
  if (split.refs === null) return { ok: true, output: `${head}\n` };
  const defs = split.refs.map(refDef).join("\n");
  return { ok: true, output: `${head}\n\n## Works cited\n\n${defs}\n` };
}
