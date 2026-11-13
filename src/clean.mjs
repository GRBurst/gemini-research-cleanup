// The cleaning pipeline: raw export text in, an outcome object out. Pure.
import { normalizeEol, unescapeBody, debold, collapseBlanks, escapeDollars } from "./text.mjs";
import { splitReferences, refDef, WORKS_CITED_RAW } from "./refs.mjs";
import { citeBody, finalize } from "./cite.mjs";
import { proseDrift, undoCitations } from "./prose.mjs";
import { lintText } from "./lint.mjs";
import { gluedSites } from "./glued.mjs";
import { keepSet } from "./keep.mjs";
import { parseImages, substituteImages, restoreFormulas } from "./images.mjs";

// What only a raw export has: image references and definitions, the bold heading.
const RAW_MARKERS = [/!\[\]\[image\d+\]/, /^\[image\d+\]:/m, WORKS_CITED_RAW];
const CLEAN_REFS = /^## Works cited[ \t]*\n+\[\^\d+\]: /m;
const alreadyClean = (text) => !RAW_MARKERS.some((re) => re.test(text)) && CLEAN_REFS.test(text);

const refuse = (code, message) => ({ ok: false, code, message });

/**
 * @param {string} raw the export
 * @param {{noRefs?: boolean, citePass?: typeof citeBody}} [opts] citePass is a seam for the tests
 * @returns {{ok: true, output: string} | {ok: false, code: string, message: string}}
 */
export function cleanDocument(raw, opts = {}) {
  const text = normalizeEol(raw);
  if (alreadyClean(text)) return { ok: true, skipped: "already-clean", output: raw };
  if (/[\uE000-\uE007]/.test(text)) return refuse("private-use", "the text holds private-use characters (U+E000 to U+E007), which the tool uses internally");
  const imgs = parseImages(text);
  if (!imgs.ok) return imgs;
  const subst = substituteImages(imgs.text, imgs.uses, opts.math);
  if (!subst.ok) return subst;
  const split = splitReferences(subst.text);
  if (!split.ok) return split;
  if (split.refs === null && !opts.noRefs) {
    return refuse("no-refs", "no reference list (`#### **Works cited**`); rerun with --no-refs to clean the escapes and headings only");
  }
  const overrides = Object.entries(opts.overrides ?? {});
  if (overrides.some(([from]) => from === "")) return refuse("empty-override", "an override with an empty key");
  const matches = overrides.map(() => 0);
  const overridden = (s) => {
    overrides.forEach(([from, to], i) => {
      const parts = s.split(from);
      matches[i] += parts.length - 1;
      s = parts.join(to);
    });
    return s;
  };

  let body = overridden(unescapeBody(split.body));
  body = collapseBlanks(debold(body));
  body = escapeDollars(body);
  let converted = [];
  let ambiguous = [];
  let cite = { requested: opts.citeStyle ?? "auto", used: "none" };
  if (split.refs !== null) {
    const cited = (opts.citePass ?? citeBody)(body, { nrefs: split.refs.length, style: opts.citeStyle, keep: keepSet(opts.keep) });
    const drift = proseDrift(cited.reference, undoCitations(cited.text));
    if (drift) {
      return refuse(
        "prose-drift",
        `the prose check failed at line ${drift.line} (offset ${drift.offset}): expected ${JSON.stringify(drift.expected)}, got ${JSON.stringify(drift.actual)}`,
      );
    }
    body = finalize(cited.text);
    converted = cited.converted;
    ambiguous = cited.ambiguous;
    cite = cited.style;
  }
  const head = body.trimEnd();
  const defs = (split.refs ?? []).map((r) => overridden(refDef(r)));
  const stale = overrides.filter((_, i) => matches[i] === 0).map(([from]) => JSON.stringify(from));
  if (stale.length) return refuse("stale-override", `overrides that match nothing (the overrides file is stale): ${stale.join(", ")}`);
  const formulas = (s) => restoreFormulas(s, subst.values);
  const withContext = (items) => items.map((i) => (i.context === undefined ? i : { ...i, context: formulas(i.context) }));
  const refIds = (split.refs ?? []).map((r) => r.n);
  const citedIds = [...new Set([...head.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  const dangling = citedIds.filter((n) => !refIds.includes(n));
  if (dangling.length) {
    return refuse("dangling-citation", `dangling footnotes (no reference): ${dangling.map((n) => `[^${n}]`).join(", ")}; the list has ${refIds.length} entries`);
  }
  const report = {
    noRefs: split.refs === null,
    references: split.refs === null ? null : refIds.length,
    cited: citedIds,
    uncited: refIds.filter((n) => !citedIds.includes(n)),
    dangling,
    cite,
    converted: withContext(converted),
    ambiguous: withContext(ambiguous),
    overrides: overrides.map(([from, to], i) => ({ from, to, matches: matches[i] })),
    glued: gluedSites(head).map((g) => ({ ...g, token: formulas(g.token), context: formulas(g.context) })),
    lint: [],
    prose: { ok: true },
  };
  if (split.refs === null) {
    const output = formulas(`${head}\n`);
    // no markers and no list: a file the rules leave unchanged is clean already
    return output === raw ? { ok: true, skipped: "already-clean", output: raw } : { ok: true, output, report: { ...report, lint: lintText(output) } };
  }
  const output = formulas(`${head}\n\n## Works cited\n\n${defs.join("\n")}\n`);
  return { ok: true, output, report: { ...report, lint: lintText(output) } };
}
