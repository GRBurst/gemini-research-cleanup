// Digits the citation pass left glued to something: for an eyeball check.
import { protect } from "./cite.mjs";
import { sliceWhole } from "./context.mjs";

const END = String.raw`(?=[\s.,;:!?)\d]|$)`;
// letters, %, ), } , a closing ** or quote (or a formula) followed by 1-4 digits: Qwen3, 90%7, (f)4, $x$28
const GLUED = new RegExp(
  String.raw`[A-Za-z0-9]{0,40}(?:[A-Za-z%)}]|(?<=[\w)%.,;:!?\]}"'\uE001])\*{1,3}|(?<=[\w.,;:!?)%}\]]\\?)"|\uE000\d+\uE001)\d{1,4}${END}`,
  "gm",
);
// a decimal after a word that a citation may have fused into: Apache 2.014
const DECIMAL = new RegExp(String.raw`(?<=[A-Za-z][\w-]* )\d+\.\d{2,4}${END}`, "gm");

const lineOf = (text, offset) => text.slice(0, offset).split("\n").length;

/**
 * @param {string} text body after the conversion (formulas as placeholders)
 * @returns {{token: string, line: number, context: string}[]} once per distinct token, in text order
 */
export function gluedSites(text) {
  const { masked, restore } = protect(text);
  const hits = [...masked.matchAll(GLUED), ...masked.matchAll(DECIMAL)].sort((a, b) => a.index - b.index);
  const seen = new Map();
  for (const m of hits) {
    const token = restore(m[0]);
    if (seen.has(token)) continue;
    const left = restore(sliceWhole(masked, m.index - 25, m.index)).replace(/\s+/g, " ");
    seen.set(token, { token, line: lineOf(masked, m.index), context: left });
  }
  return [...seen.values()];
}
