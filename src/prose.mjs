// The prose check: take the footnotes this tool added back out and compare.
import { G_OPEN, G_CLOSE, T_OPEN, T_CLOSE } from "./cite.mjs";

/** Undo the citation pass: glued digits come back, a converted `[cite: ...]` is gone. */
export const undoCitations = (marked) =>
  marked.replace(new RegExp(`${G_OPEN}(\\d+)${G_CLOSE}|${T_OPEN}\\d+${T_CLOSE}`, "g"), (_, glued) => glued ?? "");

const lineAt = (text, offset) => text.slice(0, offset).split("\n").length;

/**
 * Compare two texts; null when equal, else where they first differ.
 * @returns {null | {offset: number, line: number, expected: string, actual: string}}
 */
export function proseDrift(expected, actual) {
  if (expected === actual) return null;
  let i = 0;
  while (i < expected.length && i < actual.length && expected[i] === actual[i]) i++;
  return { offset: i, line: lineAt(expected, i), expected: expected.slice(i, i + 40), actual: actual.slice(i, i + 40) };
}
