// The citation pass: glued digits and [cite: a, b] become footnotes. Pure.
//
// Footnotes made here are written as private-use markers first (G = digits
// that were glued, T = a converted [cite: ...]), so the prose check can undo
// exactly what this pass did; `finalize` turns them into `[^n]`.
import { sliceWhole } from "./context.mjs";

export const G_OPEN = "\uE002";
export const G_CLOSE = "\uE003";
export const T_OPEN = "\uE004";
export const T_CLOSE = "\uE005";
const P_OPEN = "\uE006";
const P_CLOSE = "\uE007";

const mark = (n) => `${G_OPEN}${n}${G_CLOSE}`;
const tagMark = (n) => `${T_OPEN}${n}${T_CLOSE}`;

// digits are a citation when followed by at most one mark of , . ; : ! ? ) ] or an em dash, and, when
// that mark is a closing bracket, by one FURTHER such mark or an em dash (the second mark is optional:
// the old single-bracket shape `word7) ` stays a site); then a space, | or the line end (amendment 38).
// The anchor side is unchanged: `latency)4 ` is still a site. `]` is escaped in the classes: in this
// V8 a `]` right after `[` is an empty class, not a member (`[])]` is rejected: Unmatched ')').
const END = String.raw`(?=(?:[,.;:!?]|\u2014|[\)\]](?:[,.;:!?)\]]|\u2014)?)?(?: |\||$))`;
// before the digits: a letter, ")", "%", "}" or a formula; a closing ** (or *) after a word character or punctuation (an
// opening ** follows a space or "|"); a closing quote after a word character or punctuation (an opening one follows a space or "(")
const GLUED_AFTER = String.raw`[A-Za-z)%}\uE001]|[A-Za-z0-9)%.,;:!?\]}"'\uE001]\*{1,3}|[A-Za-z0-9.,;:!?)%}\]]\\?"`;
const WORD_RE = new RegExp(String.raw`(?<=${GLUED_AFTER})(\d{1,3})${END}`, "gm");
const TAG_RE = new RegExp(String.raw`(\\?\[)([^\][\\\n]{1,80}?)(\\?\])(\d{1,3})(?!\d)`, "gm");
const BUILTIN_TAGS = new Set(["peer-reviewed", "preprint", "vendor or practitioner blog"]);
// "Apache 2.014": a version number that may have swallowed a citation
const DECIMAL_RE = /(?<=[A-Za-z][\w-]* )(\d+)\.(\d{2,3})(?=[,.;:)]?(?: |\||$))/gm;
const CITE_TAG_RE = /( ?)\\?\[cite: ?(\d{1,3}(?:, ?\d{1,3})*)\\?\]/g;

// an arXiv id with a version, \d{4}.\d{4,5}v\d+ (amendment 41): the site's digits end the id.
// Substring match — the id may sit after `arXiv:`, a URL or nothing.
const ARXIV_ID = /\d{4}\.\d{4,5}v\d+$/;
const isArxivSite = (s, offset, digits) => ARXIV_ID.test(s.slice(Math.max(0, offset - 14), offset + digits.length));

// spans the pass must never look into: code fences, inline code, URLs
const PROTECTED = [/^```[\s\S]*?^```[ \t]*$/gm, /`[^`\n]+`/g, /https?:\/\/[^\s<>()\]]+/g];

const lineOf = (text, offset) => {
  let line = 1;
  for (let i = text.indexOf("\n"); i !== -1 && i < offset; i = text.indexOf("\n", i + 1)) line++;
  return line;
};

export function protect(text) {
  const spans = [];
  let masked = text;
  for (const re of PROTECTED) {
    masked = masked.replace(re, (m) => `${P_OPEN}${spans.push(m) - 1}${P_CLOSE}`);
  }
  const restore = (s) => {
    let out = s;
    // spans can nest (a URL inside inline code): restore until none is left
    while (out.includes(P_OPEN)) out = out.replace(new RegExp(`${P_OPEN}(\\d+)${P_CLOSE}`, "g"), (_, i) => spans[Number(i)]);
    return out;
  };
  return { masked, restore };
}

/** Marker text as it reads in a report. */
const show = (s) =>
  s
    .replace(new RegExp(`[${G_OPEN}${T_OPEN}](\\d+)[${G_CLOSE}${T_CLOSE}]`, "g"), "[^$1]")
    .replace(/\s+/g, " ");

/**
 * @param {string} text body after the escape rules (formulas are placeholders)
 * @param {{nrefs: number, style?: string, keep?: Set<string>}} ctx
 * @returns {{text: string, reference: string, converted: object[], ambiguous: object[], style: {requested: string, used: string}}}
 */
export function citeBody(text, ctx) {
  const { nrefs, style = "auto", keep = new Set() } = ctx;
  const inRange = (digits) => digits[0] !== "0" && Number(digits) >= 1 && Number(digits) <= nrefs;
  const { masked, restore } = protect(text);
  const converted = [];
  const ambiguous = [];
  const context = (s, offset, len) => restore(sliceWhole(s, offset - 25, offset + len + 5));
  const record = (kind, digits, offset, s, len = digits.length, extra = {}) =>
    converted.push({ n: Number(digits), kind, line: lineOf(s, offset), context: show(context(s, offset, len)), ...extra });

  for (const m of masked.matchAll(DECIMAL_RE)) {
    const [, int, frac] = m;
    const splits = [];
    for (let j = 1; j < frac.length; j++) {
      const cite = frac.slice(frac.length - j);
      if (inRange(cite)) splits.push(`${int}.${frac.slice(0, frac.length - j)}+${cite}`);
    }
    if (splits.length) {
      const token = `${int}.${frac}`;
      ambiguous.push({ kind: "decimal", line: lineOf(masked, m.index), token, splits, context: show(context(masked, m.index, token.length)) });
    }
  }

  let out = masked.replace(CITE_TAG_RE, (m, space, list, offset, s) => {
    const ids = list.split(/, ?/);
    if (!ids.every(inRange)) return m;
    for (const id of ids) record("cite-tag", id, offset, s, m.length);
    return ids.map(tagMark).join("");
  });

  // what the text must read as once every marker is undone (the prose check compares against it)
  const reference = restore(masked.replace(CITE_TAG_RE, (m, space, list) => (list.split(/, ?/).every(inRange) ? "" : m)));

  // a bracket text is a claim tag when built in or followed by glued digits at least twice
  const tagCounts = new Map();
  for (const m of out.matchAll(TAG_RE)) tagCounts.set(m[2].toLowerCase(), (tagCounts.get(m[2].toLowerCase()) ?? 0) + 1);
  const isTag = (label) => BUILTIN_TAGS.has(label.toLowerCase()) || (tagCounts.get(label.toLowerCase()) ?? 0) >= 2;
  const tagSites = [...out.matchAll(TAG_RE)].filter((m) => isTag(m[2]) && inRange(m[4])).length;

  /** The run of letters and digits that ends in the glued digits, as a whole token. */
  const wordOf = (offset, digits, s) => /[A-Za-z0-9]*$/.exec(s.slice(Math.max(0, offset - 40), offset))[0] + digits;
  const wordSites = [...out.matchAll(WORD_RE)].filter((m) => inRange(m[1]) && !keep.has(wordOf(m.index, m[1], out)) && !isArxivSite(out, m.index, m[1])).length;

  // amendment 39: a word run read whole over the number of references is listed with its in-range splits
  // (the last one to three digits as the citation), never converted; a kept word or an arXiv id is not a
  // site at all, so it is not listed.
  for (const m of out.matchAll(WORD_RE)) {
    const digits = m[1];
    if (Number(digits) <= nrefs || keep.has(wordOf(m.index, digits, out)) || isArxivSite(out, m.index, digits)) continue;
    const token = wordOf(m.index, digits, out);
    const splits = [];
    for (let j = 1; j <= Math.min(3, digits.length - 1); j++) {
      const cite = digits.slice(digits.length - j);
      if (inRange(cite)) splits.push(`${token.slice(0, -j)}+${cite}`);
    }
    if (splits.length) {
      ambiguous.push({ kind: "long-run", line: lineOf(out, m.index), token, splits, context: show(context(out, m.index, digits.length)) });
    }
  }

  const used = style === "auto" ? (tagSites > wordSites ? "tag" : "word") : style;

  out = out.replace(TAG_RE, (m, open, label, close, digits, offset, s) => {
    if (!isTag(label) || !inRange(digits)) return m;
    record("tag", digits, offset, s, m.length);
    return `${open}${label}${close}${mark(digits)}`;
  });
  if (used === "word") {
    out = out.replace(WORD_RE, (m, digits, offset, s) => {
      if (!inRange(digits) || keep.has(wordOf(offset, digits, s)) || isArxivSite(s, offset, digits)) return m;
      record("word", digits, offset, s);
      const prefix = /[A-Za-z0-9]*$/.exec(s.slice(Math.max(0, offset - 40), offset))[0];
      // a capitalised or digit-holding word, or a word of one or two letters (amendment 42): v2, x4, k8 are
      // names far more often than citations. An empty prefix (the anchor was ), % or } or a quote) never lists.
      if (prefix.length >= 1 && (prefix.length <= 2 || /^[A-Z]/.test(prefix) || /\d/.test(prefix))) {
        ambiguous.push({ kind: "name-like", line: lineOf(s, offset), token: prefix + digits, context: show(context(s, offset, digits.length)) });
      }
      return mark(digits);
    });
  }
  ambiguous.sort((a, b) => a.line - b.line);
  return { text: restore(out), reference, converted, ambiguous, style: { requested: style, used } };
}

/** Markers to `[^n]`. */
export const finalize = (text) =>
  text.replace(new RegExp(`${G_OPEN}(\\d+)${G_CLOSE}|${T_OPEN}(\\d+)${T_CLOSE}`, "g"), (_, g, t) => `[^${g ?? t}]`);
