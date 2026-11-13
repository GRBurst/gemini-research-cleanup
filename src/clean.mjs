// The cleaning pipeline: raw export text in, an outcome object out. Pure.
import { normalizeEol, unescapeBody, debold, collapseBlanks, escapeDollars } from "./text.mjs";
import { splitReferences, refDef, WORKS_CITED_RAW } from "./refs.mjs";
import { citeBody, finalize } from "./cite.mjs";
import { keepSet } from "./keep.mjs";

// What only a raw export has: image references and definitions, the bold heading.
const RAW_MARKERS = [/!\[\]\[image\d+\]/, /^\[image\d+\]:/m, WORKS_CITED_RAW];
const CLEAN_REFS = /^## Works cited[ \t]*\n+\[\^\d+\]: /m;
const alreadyClean = (text) => !RAW_MARKERS.some((re) => re.test(text)) && CLEAN_REFS.test(text);

const refuse = (code, message) => ({ ok: false, code, message });

/**
 * @param {string} raw the export
 * @param {{noRefs?: boolean}} [opts]
 * @returns {{ok: true, output: string} | {ok: false, code: string, message: string}}
 */
export function cleanDocument(raw, opts = {}) {
  const text = normalizeEol(raw);
  if (alreadyClean(text)) return { ok: true, skipped: "already-clean", output: raw };
  const split = splitReferences(text);
  if (!split.ok) return split;
  if (split.refs === null && !opts.noRefs) {
    return refuse("no-refs", "no reference list (`#### **Works cited**`); rerun with --no-refs to clean the escapes and headings only");
  }
  let body = unescapeBody(split.body);
  body = collapseBlanks(debold(body));
  body = escapeDollars(body);
  let converted = [];
  let cite = { requested: opts.citeStyle ?? "auto", used: "none" };
  if (split.refs !== null) {
    const cited = citeBody(body, { nrefs: split.refs.length, style: opts.citeStyle, keep: keepSet(opts.keep) });
    body = finalize(cited.text);
    converted = cited.converted;
    cite = cited.style;
  }
  const head = body.trimEnd();
  if (split.refs === null) {
    const output = `${head}\n`;
    // no markers and no list: a file the rules leave unchanged is clean already
    return output === raw ? { ok: true, skipped: "already-clean", output: raw } : { ok: true, output, report: { cite, converted } };
  }
  const defs = split.refs.map(refDef).join("\n");
  return { ok: true, output: `${head}\n\n## Works cited\n\n${defs}\n`, report: { cite, converted } };
}
