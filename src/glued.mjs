// Digits the citation pass left glued to something: for an eyeball check.
import { protect } from "./cite.mjs";
import { sliceWhole } from "./context.mjs";

const END = String.raw`(?=[\s.,;:!?)\d]|$)`;
// letters, %, ), } , a closing ** or quote (or a formula) followed by 1-4 digits: Qwen3, 90%7, (f)4, $x$28
const GLUED = new RegExp(
  String.raw`[A-Za-z0-9]{0,40}(?:[A-Za-z%)}]|(?<=[\w)%.,;:!?\]}"'\uE001])\*{1,3}|(?<=[\w.,;:!?)%}\]]\\?)"|\uE000\d+\uE001)\d{1,4}${END}`,
  "gm",
);
// a decimal with two or three fraction digits after a word, not part of a longer run: Apache 2.014
// (was \d+\.\d{2,4}: the four-plus case moves to DECIMAL_LONG, so no decimal is listed twice)
const DECIMAL = new RegExp(String.raw`(?<=[A-Za-z][\w-]* )\d+\.\d{2,3}(?!\d)${END}`, "gm");
// a decimal with four or more fraction digits, wherever it sits (amendment 40): 0.53324
const DECIMAL_LONG = new RegExp(String.raw`\d+\.\d{4,}${END}`, "gm");
// an integer after a label (amendment 40): Table 91 — exact case, the dot mandatory, the label as a
// standalone token, one space before the integer
const LABEL_INT = /(?<![A-Za-z0-9])(Table|Figure|Section|Eq\.|Fig\.) (\d+)/g;

const lineOf = (text, offset) => text.slice(0, offset).split("\n").length;

/**
 * @param {string} text body after the conversion (formulas as placeholders)
 * @param {number} [nrefs] the number of references, for the in-range splits (amendment 40)
 * @returns {{token: string, line: number, context: string, splits?: string[]}[]} once per distinct token, in text order
 */
export function gluedSites(text, nrefs = 0) {
  const { masked, restore } = protect(text);
  const inRange = (d) => d[0] !== "0" && Number(d) >= 1 && Number(d) <= nrefs;
  const decimalSplits = (token) => {
    const [int, frac] = token.split(".");
    const splits = [];
    for (let j = 1; j <= Math.min(3, frac.length - 1); j++) {
      const cite = frac.slice(frac.length - j);
      if (inRange(cite)) splits.push(`${int}.${frac.slice(0, frac.length - j)}+${cite}`);
    }
    return splits;
  };
  const labelSplits = (token) => {
    const i = token.indexOf(" ");
    const int = token.slice(i + 1);
    const splits = [];
    for (let j = 1; j <= Math.min(3, int.length - 1); j++) {
      const cite = int.slice(int.length - j);
      if (inRange(cite)) splits.push(`${token.slice(0, token.length - j)}+${cite}`);
    }
    return splits;
  };
  // the label scan needs every sibling in the file (code, URLs and footnotes are masked out)
  const labels = [...masked.matchAll(LABEL_INT)];
  const labelHits = labels.filter((m) => {
    const len = m[2].length;
    const others = labels.filter((o) => o !== m && o[1] === m[1]).map((o) => o[2].length);
    return len >= 3 || (len >= 2 && others.every((l) => len > l));
  });
  const candidates = [
    ...masked.matchAll(GLUED).map((m) => [m, null]),
    ...masked.matchAll(DECIMAL).map((m) => [m, null]),
    ...masked.matchAll(DECIMAL_LONG).map((m) => [m, "decimal"]),
    ...labelHits.map((m) => [m, "label"]),
  ].sort((a, b) => a[0].index - b[0].index);
  const seen = new Map();
  for (const [m, kind] of candidates) {
    const token = restore(m[0]);
    if (seen.has(token)) continue;
    const splits = kind === "decimal" ? decimalSplits(token) : kind === "label" ? labelSplits(token) : [];
    if (kind !== null && !splits.length) continue; // the new shapes are listed only with in-range splits
    const left = restore(sliceWhole(masked, m.index - 25, m.index)).replace(/\s+/g, " ");
    seen.set(token, { token, line: lineOf(masked, m.index), context: left, ...(kind !== null ? { splits } : {}) });
  }
  return [...seen.values()];
}
