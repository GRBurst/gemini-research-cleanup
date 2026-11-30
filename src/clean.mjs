// The cleaning pipeline: raw export text in, an outcome object out. Pure.
import { normalizeEol, unescapeBody, debold, collapseBlanks, escapeDollars } from "./text.mjs";
import { splitReferences, refDef, WORKS_CITED_RAW } from "./refs.mjs";
import { citeBody, finalize } from "./cite.mjs";
import { proseDrift, undoCitations } from "./prose.mjs";
import { lintText } from "./lint.mjs";
import { gluedSites } from "./glued.mjs";
import { keepSet } from "./keep.mjs";
import { parseImages, substituteImages, restoreFormulas } from "./images.mjs";
import { tokenize, align, buildPairBody, undoPair, finalizePair, PRIVATE_USE } from "./pair.mjs";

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
  if (PRIVATE_USE.test(text)) return refuse("private-use", "the text holds private-use characters (U+E000 to U+E009), which the tool uses internally");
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
    glued: gluedSites(head, split.refs === null ? 0 : split.refs.length).map((g) => ({ ...g, token: formulas(g.token), context: formulas(g.context) })),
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

/**
 * The paired pipeline (spec §Two exports): the doc export is read for its citation sites and its
 * reference list only (its images are never decoded: no math.json, no extract); the output body is
 * the content export with `[^n]` inserted where the doc glues digits, and the works cited is the
 * doc's list. The image-def lines are stripped and validated before the reference list is parsed
 * (amendment 17).
 * @param {string} docRaw the doc export
 * @param {string} contentRaw the content export
 * @param {{overrides?: Record<string, string>}} [opts]
 * @returns {{ok: true, output: string, report: object} | {ok: false, code: string, message: string}}
 */
export function cleanPair(docRaw, contentRaw, { overrides = {} } = {}) {
  const doc = normalizeEol(docRaw);
  const rawC = normalizeEol(contentRaw);
  if (PRIVATE_USE.test(doc) || PRIVATE_USE.test(rawC)) {
    return refuse("private-use", "the text holds private-use characters (U+E000 to U+E009), which the tool uses internally");
  }
  const imgs = parseImages(doc); // def lines are stripped and validated before the list is parsed; never decoded
  if (!imgs.ok) return imgs;
  const split = splitReferences(imgs.text); // stray-refs / duplicate-ref refusals, as doc-only
  if (!split.ok) return split;
  const overrideEntries = Object.entries(overrides);
  if (overrideEntries.some(([from]) => from === "")) return refuse("empty-override", "an override with an empty key");
  const matches = overrideEntries.map(() => 0);
  const overridden = (s) => {
    overrideEntries.forEach(([from, to], i) => {
      const parts = s.split(from);
      matches[i] += parts.length - 1;
      s = parts.join(to);
    });
    return s;
  };
  let c = overridden(unescapeBody(rawC)); // overrides applied to the unescaped content text, as in doc-only
  c = escapeDollars(collapseBlanks(debold(c)));
  const docTok = tokenize(split.body); // the raw doc body: physical file lines for the report
  const conRawT = tokenize(rawC); // the raw content: physical file lines for refusal messages
  const conT = tokenize(c); // the transformed content: insertion offsets (P1: same token stream as conRawT)
  const al = align(docTok.tokens, conT.tokens, split.body);
  if (!al.ok) {
    const dTok = al.docIndex < docTok.tokens.length ? docTok.tokens[al.docIndex] : null;
    const cTok = al.contentIndex < conRawT.tokens.length ? conRawT.tokens[al.contentIndex] : null;
    const cLine = cTok ? cTok.line : conRawT.tokens.length ? conRawT.tokens[conRawT.tokens.length - 1].line : 1;
    const before = (text, off) => text.slice(Math.max(0, off - 25), off).replace(/\s+/g, " ");
    const docSide = dTok ? `${JSON.stringify(dTok.text)} (…${before(split.body, dTok.start)})` : `(end at doc line ${al.docLine})`;
    const contentSide = cTok ? `${JSON.stringify(cTok.text)} (…${before(rawC, cTok.start)})` : `(end at content line ${cLine})`;
    return refuse(
      "alignment",
      `alignment failed: ${al.reason} at doc line ${al.docLine} vs content line ${cLine}: doc ${docSide} | content ${contentSide}`,
    );
  }
  const nrefs = split.refs === null ? 0 : split.refs.length;
  const built = buildPairBody(c, conT.tokens, al, { nrefs, docText: split.body });
  if (!built.ok) return built;
  const drift = proseDrift(c, undoPair(built.marked)); // the works-cited block is built afterwards; not part of the check
  if (drift) {
    return refuse(
      "prose-drift",
      `the prose check failed at line ${drift.line} (offset ${drift.offset}): expected ${JSON.stringify(drift.expected)}, got ${JSON.stringify(drift.actual)}`,
    );
  }
  const head = finalizePair(built.marked).trimEnd();
  const citedIds = [...new Set([...head.matchAll(/\[\^(\d+)\]/g)].map((m) => Number(m[1])))].sort((a, b) => a - b);
  const refIds = (split.refs ?? []).map((r) => r.n);
  const dangling = citedIds.filter((n) => !refIds.includes(n));
  if (dangling.length) {
    return refuse("dangling-citation", `dangling footnotes (no reference): ${dangling.map((n) => `[^${n}]`).join(", ")}; the list has ${refIds.length} entries`);
  }
  const defs = (split.refs ?? []).map((r) => overridden(refDef(r)));
  const stale = overrideEntries.filter((_, i) => matches[i] === 0).map(([from]) => JSON.stringify(from));
  if (stale.length) return refuse("stale-override", `overrides that match nothing (the overrides file is stale): ${stale.join(", ")}`);
  const output = split.refs ? `${head}\n\n## Works cited\n\n${defs.join("\n")}\n` : head + "\n";
  const report = {
    noRefs: split.refs === null,
    references: split.refs === null ? null : refIds.length,
    cited: citedIds,
    uncited: refIds.filter((n) => !citedIds.includes(n)),
    dangling: [],
    cite: { requested: "paired", used: "paired" },
    converted: built.converted,
    artifacts: al.artifacts,
    ambiguous: [],
    overrides: overrideEntries.map(([from, to], i) => ({ from, to, matches: matches[i] })),
    glued: gluedSites(head, nrefs),
    lint: lintText(output),
    prose: { ok: true },
  };
  return { ok: true, output, report };
}
