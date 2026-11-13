// Formula images: `![][imageN]` uses and `[imageN]: <data:image/...>` definitions.
// Substituted formulas live behind private-use placeholders, so no later rule
// (escapes, `$` before digits, citations) can touch them.

export const IMAGE_USE = /!\[\]\[image(\d+)\]/g;
const DEF_LINE = /^\[image(\d+)\]:/;
const DEF_DATA = /^\[image(\d+)\]:[ \t]*<?data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)>?[ \t]*$/;

export const PLACEHOLDER_OPEN = "\uE000";
export const PLACEHOLDER_CLOSE = "\uE001";

/**
 * Split the definitions off the text.
 * @returns {{ok: true, text: string, defs: {n: number, ext: string, bytes: Buffer}[], uses: number[]} | {ok: false, code: string, message: string}}
 */
export function parseImages(text) {
  const defs = [];
  const kept = [];
  for (const line of text.split("\n")) {
    if (!DEF_LINE.test(line)) {
      kept.push(line);
      continue;
    }
    const m = DEF_DATA.exec(line);
    if (!m) {
      return { ok: false, code: "bad-image-definition", message: `an image definition that is not a base64 data URI: ${JSON.stringify(line.slice(0, 60))}` };
    }
    defs.push({ n: Number(m[1]), ext: m[2] === "jpeg" ? "jpg" : m[2], bytes: Buffer.from(m[3], "base64") });
  }
  const used = new Set();
  for (const m of kept.join("\n").matchAll(IMAGE_USE)) used.add(Number(m[1]));
  return { ok: true, text: kept.join("\n"), defs, uses: [...used].sort((a, b) => a - b) };
}

const blank = (s) => typeof s !== "string" || s.trim() === "";

/**
 * Replace every use with a placeholder for its formula.
 * @param {string} text
 * @param {number[]} uses image numbers used in the text
 * @param {Record<string, {latex?: string, text?: string}> | undefined} math
 */
export function substituteImages(text, uses, math) {
  if (uses.length === 0) return { ok: true, text, values: [] };
  if (math === undefined) {
    return { ok: false, code: "formulas-missing", message: `${uses.length} formula image(s) and no math.json: run \`gdr-clean extract\` first and fill the formulas` };
  }
  const problems = [];
  const empty = [];
  const entries = new Map();
  for (const n of uses) {
    const e = math[String(n)];
    if (e === undefined || e === null || typeof e !== "object") {
      problems.push(`image${n}: no entry in math.json`);
      continue;
    }
    const hasLatex = !blank(e.latex);
    const hasText = !blank(e.text);
    if (!hasLatex && !hasText) empty.push(`image${n}`);
    else if (hasLatex && hasText) problems.push(`image${n}: both "latex" and "text" are set`);
    else if (hasLatex && (/^\s*\$/.test(e.latex) || /(?<!\\)\$\s*$/.test(e.latex))) {
      problems.push(`image${n}: "latex" must not include the $ delimiters`);
    } else entries.set(n, hasLatex ? `$${e.latex.trim()}$` : e.text);
  }
  if (empty.length) problems.unshift(`formulas still empty: ${empty.join(", ")}`);
  if (problems.length) return { ok: false, code: "formulas-missing", message: problems.join("; ") };
  const values = [];
  const out = text.replace(IMAGE_USE, (_, n) => `${PLACEHOLDER_OPEN}${values.push(entries.get(Number(n))) - 1}${PLACEHOLDER_CLOSE}`);
  return { ok: true, text: out, values };
}

/** Put the formulas back. */
export const restoreFormulas = (text, values) =>
  text.replace(new RegExp(`${PLACEHOLDER_OPEN}(\\d+)${PLACEHOLDER_CLOSE}`, "g"), (_, i) => values[Number(i)]);
