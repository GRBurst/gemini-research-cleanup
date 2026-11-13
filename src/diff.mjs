// A line diff in the unified format, for --dry-run. No dependencies.

const MAX_LINE = 200;
const MAX_CELLS = 16_000_000;

const splitLines = (text) => (text === "" ? [] : text.replace(/\n$/, "").split("\n"));

const shorten = (line) => (line.length > MAX_LINE ? `${line.slice(0, MAX_LINE - 20)}… (${line.length} chars)` : line);

/** Edit script [{op: " " | "-" | "+", text}] by a longest-common-subsequence table over the changed middle. */
function script(a, b) {
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tail = 0;
  while (tail < a.length - head && tail < b.length - head && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  const ma = a.slice(head, a.length - tail);
  const mb = b.slice(head, b.length - tail);
  const ops = a.slice(0, head).map((text) => ({ op: " ", text }));
  const n = ma.length;
  const m = mb.length;
  if ((n + 1) * (m + 1) > MAX_CELLS) {
    ops.push(...ma.map((text) => ({ op: "-", text })), ...mb.map((text) => ({ op: "+", text })));
  } else {
    // lcs[i][j]: length of the common subsequence of ma[i..] and mb[j..]
    const w = m + 1;
    const lcs = new Uint32Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        lcs[i * w + j] = ma[i] === mb[j] ? lcs[(i + 1) * w + j + 1] + 1 : Math.max(lcs[(i + 1) * w + j], lcs[i * w + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && ma[i] === mb[j]) {
        ops.push({ op: " ", text: ma[i++] });
        j++;
      } else if (i < n && (j === m || lcs[(i + 1) * w + j] >= lcs[i * w + j + 1])) ops.push({ op: "-", text: ma[i++] });
      else ops.push({ op: "+", text: mb[j++] });
    }
  }
  ops.push(...a.slice(a.length - tail).map((text) => ({ op: " ", text })));
  return ops;
}

/**
 * @param {string} before
 * @param {string} after
 * @param {{context?: number}} [opts]
 * @returns {string} hunks (`@@ -a,b +c,d @@` and the lines), "" when the texts are equal
 */
export function unifiedDiff(before, after, { context = 3 } = {}) {
  const ops = script(splitLines(before), splitLines(after));
  const changed = ops.flatMap((o, i) => (o.op === " " ? [] : [i]));
  if (changed.length === 0) return "";
  // line numbers (1-based) at the start of each op
  const at = [];
  let la = 1;
  let lb = 1;
  for (const o of ops) {
    at.push([la, lb]);
    if (o.op !== "+") la++;
    if (o.op !== "-") lb++;
  }
  const hunks = [];
  let from = Math.max(0, changed[0] - context);
  let to = changed[0];
  for (const c of changed.slice(1)) {
    if (c - to > 2 * context) {
      hunks.push([from, Math.min(ops.length - 1, to + context)]);
      from = c - context;
    }
    to = c;
  }
  hunks.push([from, Math.min(ops.length - 1, to + context)]);
  return hunks
    .map(([s, e]) => {
      const slice = ops.slice(s, e + 1);
      const lenA = slice.filter((o) => o.op !== "+").length;
      const lenB = slice.filter((o) => o.op !== "-").length;
      return [`@@ -${at[s][0]},${lenA} +${at[s][1]},${lenB} @@`, ...slice.map((o) => `${o.op}${shorten(o.text)}`)].join("\n");
    })
    .join("\n")
    .concat("\n");
}
