// The reference list: `#### **Works cited**` then `> n. Title, [text](url)` lines.
import { unescapeTitle } from "./text.mjs";

export const WORKS_CITED_RAW = /^#{1,6} \*\*Works cited\*\*[ \t]*$/m;

// a link destination may hold escaped parentheses: ...\(/profile\)
const WITH_LINK = /^> (\d+)\. (.+?),? \[((?:\\.|[^\]])*)\]\(((?:\\.|[^)\s\\])+)\)\s*$/;
const LINK_ONLY = /^> (\d+)\. \[((?:\\.|[^\]])*)\]\(((?:\\.|[^)\s\\])+)\)\s*$/;
const unescapeUrl = (url) => url.replace(/\\([()])/g, "$1");

/** Parse one `> n. ...` line; null when it has no recognisable link. */
export function parseRefLine(line) {
  let m = LINK_ONLY.exec(line);
  if (m) return { n: Number(m[1]), title: unescapeTitle(m[2].trim()), url: unescapeUrl(m[3]) };
  m = WITH_LINK.exec(line);
  if (m) return { n: Number(m[1]), title: unescapeTitle(m[2].trim()), url: unescapeUrl(m[4]) };
  return null;
}

/**
 * Split an export at the bold heading. Returns {body, refs} or a refusal
 * (refs is null when there is no heading).
 */
export function splitReferences(text) {
  const m = WORKS_CITED_RAW.exec(text);
  if (!m) return { ok: true, body: text, refs: null };
  const body = text.slice(0, m.index);
  const lines = text.slice(m.index + m[0].length).split("\n");
  const refs = [];
  const stray = [];
  for (const line of lines) {
    if (line.trim() === "") continue;
    const ref = /^> \d+\. /.test(line) ? parseRefLine(line) : null;
    if (ref) refs.push(ref);
    else stray.push(line);
  }
  if (stray.length) {
    return {
      ok: false,
      code: "stray-refs",
      message: `unparsed lines after the Works cited heading (${stray.length}): ${stray
        .slice(0, 3)
        .map((l) => JSON.stringify(l))
        .join(" | ")}`,
    };
  }
  const seen = new Set();
  for (const r of refs) {
    if (seen.has(r.n)) return { ok: false, code: "duplicate-ref", message: `reference ${r.n} appears twice` };
    seen.add(r.n);
  }
  return { ok: true, body, refs };
}

export const refDef = (r) => `[^${r.n}]: ${r.title}, <${r.url}>`;
