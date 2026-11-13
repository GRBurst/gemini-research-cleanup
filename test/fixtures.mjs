// Synthetic Deep Research exports for the tests. Never real report text.
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A fresh scratch directory (honours TMPDIR). */
export function scratch() {
  return mkdtempSync(join(tmpdir(), "gdr-"));
}

export function write(dir, name, text) {
  const path = join(dir, name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
}

export const read = (path) => readFileSync(path, "utf8");
export { existsSync, join };

/** `> n. Title, [https\://x](https://x)  ` as Gemini writes it. */
export function refLine(n, title, url = `https://e${n}.invalid/p`) {
  const shown = url.replace(/:/g, "\\:");
  return `> ${n}. ${title}, [${shown}](${url})  `;
}

/** A raw export: body, then the bold heading, then the reference lines. */
export function rawDoc(body, { refs = ["Alpha"], defs = [], eol = "\n" } = {}) {
  const lines = refs.map((t, i) => (t.startsWith("> ") ? t : refLine(i + 1, t)));
  const text = [body.replace(/\n+$/, ""), "", "#### **Works cited**", "", ...lines, "", ...defs, ""].join("\n");
  return eol === "\n" ? text : text.replace(/\n/g, eol);
}

/** The cleaned form of a reference list made by `rawDoc` with plain titles. */
export function cleanRefs(titles) {
  return `## Works cited\n\n${titles.map((t, i) => `[^${i + 1}]: ${t}, <https://e${i + 1}.invalid/p>`).join("\n")}\n`;
}

/**
 * Raw exports the property tests run over; each is [name, rawText, options].
 * Later milestones add citations, images and tags.
 */
export const FIXTURES = [
  ["plain", rawDoc("# **Title**\n\nA\\-B claim\\. It costs $5.99.\n\n\n\nSecond.\n"), {}],
  ["crlf", rawDoc("# **Title**\n\nLine  \nnext\n", { eol: "\r\n", refs: ["One", "Two"] }), {}],
  ["no-refs", "# **Title**\n\nText\\: here\\.\n", { noRefs: true }],
];
