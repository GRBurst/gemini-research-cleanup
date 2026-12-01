// Pure text rules shared by the pipeline. No I/O.

/** Lower case, runs of other characters become "-" (the repository's slug rule). */
export function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const normalizeEol = (text) => text.replace(/\r\n?/g, "\n");

const ESCAPED = /\\([-+~.:=!()[\]#<>|])|(\w)\\_(?=\w)/g;

/**
 * The Markdown escapes Gemini adds to prose: \- \+ \~ \. \: \= \! \( \[ and word\_word always;
 * \) \] \# \< \> \| only where the plain character starts no Markdown or HTML (not \) after a list number,
 * \] before "(", \# or \> at the start of a line, \< before a letter, "/", "!" or "?", \| in a line that starts with a pipe: a table row or a drawn box).
 */
export function unescapeBody(text) {
  return text
    .split("\n")
    .map((line) => {
      const tableRow = /^\s*\\?\|/.test(line);
      return line.replace(ESCAPED, (m, c, w, at) => {
        if (w !== undefined) return `${w}_`;
        const before = line.slice(0, at);
        const next = line[at + 2] ?? "";
        const keep =
          (c === ")" && /^\s*\d+$/.test(before)) ||
          (c === "]" && next === "(") ||
          ((c === "#" || c === ">") && before.trim() === "") ||
          (c === "<" && /[A-Za-z/!?]/.test(next)) ||
          (c === "|" && tableRow);
        return keep ? m : c;
      });
    })
    .join("\n");
}

/** Reference titles are plain text, so \_ goes too; \< before a letter stays. */
export const unescapeTitle = (text) => text.replace(/\\([-+~.:=!_#>()[\]|])|\\<(?![A-Za-z/!?])/g, (m, c) => c ?? "<");

/** `## **Title**` becomes `## Title` (a heading that is one bold span). */
export const debold = (text) => text.replace(/^(#{1,6}) \*\*((?:(?!\*\*).)+)\*\*[ \t]*$/gm, "$1 $2");

export const collapseBlanks = (text) => text.replace(/\n{3,}/g, "\n\n");

/** `$5.99` would open math in a renderer: escape a `$` before a digit (a bolded digit included) outside
 * math. A whitespace-free numeric span is math and keeps its opener (amendment 23) ONLY when its closing
 * `$` is not escaped and the span does not end in `-` or `–` — the left half of a currency range, as in
 * `$300–$450`, or a mixed-escape line, as in `$300–\$**450**` (amendment 43): it is currency, not math.
 * It is masked, then restored. */
export const escapeDollars = (text) => {
  const spans = [];
  // two fixed-length lookbehinds on the CLOSER: a "last content char" class cannot express the dash rule
  // for a single-digit span ($0$: the \d consumes the only content char, [^\s$]* stays empty)
  const masked = text.replace(/(?<!\\)\$\d[^\s$]*(?<![–-])(?<!\\)\$(?!\d)/g, (m) => {
    spans.push(m);
    return `\u0000${spans.length - 1}\u0000`;
  });
  return masked
    .replace(/(?<!\\)\$(?=(\*\*)?\d)/g, "\\$") // a digit, or a BOLDED digit ($**450** — amendment 43)
    .replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)]);
};

/** The non-citation transform of the doc-only pipeline (spec §Two exports, property P1). */
export const nonCitationTransform = (t) => escapeDollars(collapseBlanks(debold(unescapeBody(t))));
