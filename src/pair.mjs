// Token streams and the alignment oracle for a content+doc pair. Pure.
//
// The walk is over {ch, off} chars, not source chars: `\x` contributes x at x's own
// source offset for ANY escaped char, including `\$` (text.mjs's ESCAPED set does not
// cover `$`, but the doc writes `\$8\.00` for the content's `$8.00`, and the token
// stream must be invariant under the non-citation transform — property P1). `*` and
// backtick are dropped from runs; a whole token of one of `*`, `-`, `+` is a list
// token (amendment 15), detected before any `*` dropping.

const IMAGE_RE = /^!\[\]\[image(\d+)\]/;
const CITE_RE = /^\[cite: ?(\d{1,3}(?:, ?\d{1,3})*) ?\]/;
const isSpace = (c) => c === " " || c === "\t" || c === "\n";
const isDigit = (c) => c >= "0" && c <= "9";

/**
 * Tokenize one export (EOL-normalized). Escapes, `**` and backticks are removed
 * token-wise; offsets and lines refer to the given text.
 * @returns {{tokens: {type: "math"|"image"|"cite"|"rule"|"list"|"run", text: string,
 *                    start: number, end: number, line: number, offs: number[],
 *                    display?: boolean, n?: number, ids?: number[]}[]}}
 */
export function tokenize(text) {
  const n = text.length;
  // the walk's chars: an escape pair contributes the escaped char at its own offset
  const chars = [];
  for (let i = 0; i < n; i++) {
    if (text[i] === "\\" && i + 1 < n) {
      chars.push({ ch: text[i + 1], off: i + 1 });
      i++;
    } else chars.push({ ch: text[i], off: i });
  }
  // raw line info per source offset: 1-based line number, first non-whitespace offset, raw line
  const info = new Array(n);
  {
    let no = 1;
    let ls = 0;
    for (let i = 0; i <= n; i++) {
      if (i === n || text[i] === "\n") {
        let first = -1;
        for (let j = ls; j < i; j++) {
          if (!isSpace(text[j])) {
            first = j;
            break;
          }
        }
        const raw = text.slice(ls, i);
        for (let j = ls; j < i; j++) info[j] = { no, first, raw, end: i };
        no++;
        ls = i + 1;
      }
    }
  }
  const tokens = [];
  const clen = chars.length;
  let k = 0;
  while (k < clen) {
    const { ch, off } = chars[k];
    if (isSpace(ch)) {
      k++;
      continue;
    }
    const line = info[off];
    // a table rule line (cells holding only - and :) is one token; the rule check wins over the list rule
    if (line.first === off && line.raw.includes("-") && /^[\s|:\-]+$/.test(line.raw)) {
      const trimmed = line.raw.trim();
      const offs = [];
      for (let j = 0; j < trimmed.length; j++) offs.push(line.first + j);
      tokens.push({ type: "rule", text: trimmed, start: line.first, end: line.first + trimmed.length, line: line.no, offs });
      while (k < clen && chars[k].off < line.end) k++; // the line's chars only (the newline has no info)
      continue;
    }
    const img = IMAGE_RE.exec(text.slice(off, off + 30));
    if (img) {
      const t = img[0];
      const offs = [];
      for (let j = 0; j < t.length; j++) offs.push(off + j);
      tokens.push({ type: "image", text: t, n: Number(img[1]), start: off, end: off + t.length, line: line.no, offs });
      k += t.length;
      continue;
    }
    const buf = [];
    for (let m = k; m < clen && m < k + 120; m++) buf.push(chars[m].ch);
    const cite = CITE_RE.exec(buf.join(""));
    if (cite) {
      const L = cite[0].length;
      const offs = [];
      for (let m = k; m < k + L; m++) offs.push(chars[m].off);
      tokens.push({ type: "cite", text: cite[0], ids: cite[1].split(/, ?/).map(Number), start: chars[k].off, end: offs[L - 1] + 1, line: line.no, offs });
      k += L;
      continue;
    }
    // a math span: a $ not before a digit, paired with the next such $ (inline) or the next $$ (display);
    // the span may hold lines (display) and keeps its inner whitespace: one token
    if (ch === "$") {
      const next = k + 1 < clen ? chars[k + 1].ch : "";
      if (!isDigit(next)) {
        const display = next === "$";
        let close = -1;
        for (let m = display ? k + 2 : k + 1; m < (display ? clen - 1 : clen); m++) {
          if (chars[m].ch !== "$") continue;
          const after = m + 1 < clen ? chars[m + 1].ch : "";
          if (display ? after === "$" : !isDigit(after)) {
            close = display ? m + 1 : m;
            break;
          }
        }
        if (close !== -1) {
          const offs = [];
          for (let m = k; m <= close; m++) offs.push(chars[m].off);
          tokens.push({
            type: "math",
            text: offs.map((o) => text[o]).join(""),
            display,
            start: chars[k].off,
            end: offs[close - k] + 1,
            line: line.no,
            offs,
          });
          k = close + 1;
          continue;
        }
        // no close: the rest is a run token (fall through)
      }
    }
    // the run's source span: maximal non-whitespace chars
    let span = 1;
    while (k + span < clen && !isSpace(chars[k + span].ch)) span++;
    // a lone list marker (amendment 15): a whole token of one of * - +, before any * dropping
    if (span === 1 && (ch === "*" || ch === "-" || ch === "+")) {
      tokens.push({ type: "list", text: ch, start: off, end: off + 1, line: line.no, offs: [off] });
      k++;
      continue;
    }
    const textChars = [];
    const offs = [];
    for (let m = k; m < k + span; m++) {
      const c = chars[m].ch;
      if (c === "*" || c === "`") continue;
      textChars.push(c);
      offs.push(chars[m].off);
    }
    if (textChars.length) {
      tokens.push({ type: "run", text: textChars.join(""), start: offs[0], end: chars[k + span - 1].off + 1, line: line.no, offs });
    }
    k += span;
  }
  return { tokens };
}
