// Pure text rules shared by the pipeline. No I/O.

/** Lower case, runs of other characters become "-" (the repository's slug rule). */
export function slugify(name) {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const normalizeEol = (text) => text.replace(/\r\n?/g, "\n");

/** The Markdown escapes Gemini adds to prose: \- \+ \~ \. \: \= \! and word\_word. */
export const unescapeBody = (text) => text.replace(/\\([-+~.:=!])/g, "$1").replace(/(\w)\\_(?=\w)/g, "$1_");

/** Reference titles are plain text, so a wider set of escapes goes. */
export const unescapeTitle = (text) => text.replace(/\\([-+~.:=!_#<>()[\]|])/g, "$1");

/** `## **Title**` becomes `## Title` (a heading that is one bold span). */
export const debold = (text) => text.replace(/^(#{1,6}) \*\*((?:(?!\*\*).)+)\*\*[ \t]*$/gm, "$1 $2");

export const collapseBlanks = (text) => text.replace(/\n{3,}/g, "\n\n");

/** `$5.99` would open math in a renderer: escape a `$` before a digit. */
export const escapeDollars = (text) => text.replace(/(?<!\\)\$(?=\d)/g, "\\$");
