// The citation pass: glued digits and [cite: a, b] become footnotes. Pure.
//
// Footnotes made here are written as private-use markers first (G = digits
// that were glued, T = a converted [cite: ...]), so the prose check can undo
// exactly what this pass did; `finalize` turns them into `[^n]`.

export const G_OPEN = "\uE002";
export const G_CLOSE = "\uE003";
export const T_OPEN = "\uE004";
export const T_CLOSE = "\uE005";
const P_OPEN = "\uE006";
const P_CLOSE = "\uE007";

const mark = (n) => `${G_OPEN}${n}${G_CLOSE}`;
const tagMark = (n) => `${T_OPEN}${n}${T_CLOSE}`;

// digits are a citation when followed by at most one punctuation mark and then a space, | or the line end
const END = String.raw`(?=[,.;:!?)\]]?(?: |\||$))`;
const WORD_RE = new RegExp(String.raw`(?<=[A-Za-z)%*\uE001])(\d{1,3})${END}`, "gm");
const CITE_TAG_RE = /( ?)\\?\[cite: ?(\d{1,3}(?:, ?\d{1,3})*)\\?\]/g;

// spans the pass must never look into: code fences, inline code, URLs
const PROTECTED = [/^```[\s\S]*?^```[ \t]*$/gm, /`[^`\n]+`/g, /https?:\/\/[^\s<>()\]]+/g];

const lineOf = (text, offset) => {
  let line = 1;
  for (let i = text.indexOf("\n"); i !== -1 && i < offset; i = text.indexOf("\n", i + 1)) line++;
  return line;
};

function protect(text) {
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
 * @param {{nrefs: number}} ctx
 * @returns {{text: string, converted: object[]}}
 */
export function citeBody(text, ctx) {
  const { nrefs } = ctx;
  const inRange = (digits) => digits[0] !== "0" && Number(digits) >= 1 && Number(digits) <= nrefs;
  const { masked, restore } = protect(text);
  const converted = [];
  const context = (s, offset, len) => restore(s.slice(Math.max(0, offset - 25), offset + len + 5));

  let out = masked.replace(CITE_TAG_RE, (m, space, list, offset, s) => {
    const ids = list.split(/, ?/);
    if (!ids.every(inRange)) return m;
    for (const id of ids) converted.push({ n: Number(id), kind: "cite-tag", line: lineOf(s, offset), context: show(context(s, offset, m.length)) });
    return ids.map(tagMark).join("");
  });

  out = out.replace(WORD_RE, (m, digits, offset, s) => {
    if (!inRange(digits)) return m;
    converted.push({ n: Number(digits), kind: "word", line: lineOf(s, offset), context: show(context(s, offset, digits.length)) });
    return mark(digits);
  });
  return { text: restore(out), converted };
}

/** Markers to `[^n]`. */
export const finalize = (text) =>
  text.replace(new RegExp(`${G_OPEN}(\\d+)${G_CLOSE}|${T_OPEN}(\\d+)${T_CLOSE}`, "g"), (_, g, t) => `[^${g ?? t}]`);
