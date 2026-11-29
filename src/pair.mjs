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

// D = stem + digits(1-4) + suffix, C = stem + suffix, no digit in C (a citation site)
function splitSite(D, C) {
  const L = D.length - C.length;
  if (L < 1 || L > 4 || /\d/.test(C)) return null;
  for (let s = 0; s <= C.length; s++) {
    if (D.slice(0, s) + D.slice(s + L) === C && /^\d+$/.test(D.slice(s, s + L))) return { stemLen: s, digits: D.slice(s, s + L) };
  }
  return null;
}

// the same shape with a trailing run of 5+ digits: a refusal, not a site
function splitLong(D, C) {
  const L = D.length - C.length;
  if (L < 5 || /\d/.test(C)) return false;
  for (let s = 0; s <= C.length; s++) {
    if (D.slice(0, s) + D.slice(s + L) === C && /^\d+$/.test(D.slice(s, s + L))) return true;
  }
  return false;
}

// C = stem + [^d] + P, D = stem + d + P: the owner-asserted already-cited form (spec §Overrides)
function splitAlreadyCited(D, C) {
  const m = /\[\^(\d{1,4})\]/.exec(C);
  if (!m) return false;
  const stem = C.slice(0, m.index);
  const P = C.slice(m.index + m[0].length);
  return D === stem + m[1] + P && !/\d/.test(stem) && !/\d/.test(P);
}

// a doc token (minus its trailing 1-4 digit citation run, when present) equals the concatenation of
// >= 2 consecutive content tokens with all spaces removed (the docx export drops them; amendment 15)
function trySpan(D, content, j) {
  let a = D.length;
  while (a > 0 && !/\d/.test(D[a - 1])) a--;
  let b = a;
  while (b > 0 && /\d/.test(D[b - 1])) b--;
  let base = D;
  let digits = "";
  let suffix = "";
  if (b < a && a - b <= 4) {
    digits = D.slice(b, a);
    suffix = D.slice(a);
    base = D.slice(0, b) + suffix;
  }
  let acc = "";
  for (let m = j; m < content.length; m++) {
    acc += content[m].text.replace(/\s+/g, "");
    if (acc.length > base.length) break; // each added token lengthens the concatenation: at most one match
    if (acc === base && m - j + 1 >= 2) return { k: m - j + 1, last: m, digits, suffix };
  }
  return null;
}

/**
 * Walk the doc token stream against the content token stream (the alignment oracle, spec §Two exports).
 * @returns {{ ok: true, sites: {n: string, stemLen: number, contentIndex: number, docLine: number,
 *   docStart: number, docToken: string}[],
 *   groups: {ids: number[], group: string, contentIndex: number, docLine: number, docStart: number}[],
 *   inserts: {ids: number[], group: string, afterIndex: number, docLine: number, docStart: number,
 *   docToken: string, stemLen?: number}[],
 *   formulas: {n: number, docLine: number}[],
 *   artifacts: {kind: "list-marker"|"span", line: number, text: string}[] }
 * | { ok: false, code: "alignment", reason: string, docIndex: number, contentIndex: number,
 *   docLine: number, contentLine: number }}
 */
export function align(doc, content) {
  const sites = [];
  const groups = [];
  const inserts = [];
  const formulas = [];
  const artifacts = [];
  const lineAt = (toks, idx) => (idx < toks.length ? toks[idx].line : toks.length ? toks[toks.length - 1].line : 1);
  const refuse = (reason, di, ci) => ({
    ok: false,
    code: "alignment",
    reason,
    docIndex: di,
    contentIndex: ci,
    docLine: lineAt(doc, di),
    contentLine: lineAt(content, ci),
  });
  let i = 0;
  let j = 0;
  while (i < doc.length || j < content.length) {
    if (i >= doc.length) return refuse("extra content token", doc.length, j);
    const D = doc[i];
    // a group at the end of the doc body: the preceding content token is the last one
    if (D.type === "cite" && j >= content.length) {
      if (j === 0) return refuse("a cite group with no preceding token", i, 0);
      inserts.push({ ids: D.ids, group: D.text, afterIndex: j - 1, docLine: D.line, docStart: D.start, docToken: D.text });
      i++;
      continue;
    }
    if (j >= content.length) return refuse("extra doc token", i, content.length);
    const C = content[j];
    if (D.type === "cite") {
      // the content holds the same literal group: the tokens match and the group converts in place (spec §Two exports)
      if (C.type === "cite" && D.text === C.text) {
        groups.push({ ids: D.ids, group: C.text, contentIndex: j, docLine: D.line, docStart: D.start });
        i++;
        j++;
        continue;
      }
      if (j === 0) return refuse("a cite group with no preceding token", i, 0);
      inserts.push({ ids: D.ids, group: D.text, afterIndex: j - 1, docLine: D.line, docStart: D.start, docToken: D.text });
      i++;
      continue;
    }
    if (D.type === "image" && C.type === "math" || D.type === "math" && C.type === "math") {
      // (image, math) records the formula; (math, math) matches without text equality ("both are math spans")
      if (D.type === "image") formulas.push({ n: D.n, docLine: D.line });
      const mathIdx = j;
      i++;
      j++;
      // a citation glued to a formula: a pure 1-4 digit run next in the doc is a site at the math token's end (amendment 16)
      if (i < doc.length && doc[i].type === "run" && /^\d{1,4}$/.test(doc[i].text)) {
        sites.push({
          n: doc[i].text,
          stemLen: C.text.length,
          contentIndex: mathIdx,
          docLine: doc[i].line,
          docStart: doc[i].start,
          docToken: doc[i].text,
        });
        i++;
      }
      continue;
    }
    if (D.type === "rule" && C.type === "rule") {
      if (D.text === C.text) {
        i++;
        j++;
        continue;
      }
      return refuse("different token", i, j);
    }
    if (D.type === "list" && C.type === "list") {
      // a list marker matches any of * - + (amendment 15), reported, never silent
      artifacts.push({ kind: "list-marker", line: D.line, text: D.text });
      i++;
      j++;
      continue;
    }
    if (D.type === "run" && C.type === "run") {
      if (D.text === C.text) {
        i++;
        j++;
        continue;
      }
      const site = splitSite(D.text, C.text);
      if (site) {
        sites.push({ n: site.digits, stemLen: site.stemLen, contentIndex: j, docLine: D.line, docStart: D.start, docToken: D.text });
        i++;
        j++;
        continue;
      }
      if (splitLong(D.text, C.text)) return refuse("trailing run of 5+ digits", i, j);
      // a group after the run: C starts with D; the absorbed punctuation is compared against doc[i+2]
      if (i + 1 < doc.length && doc[i + 1].type === "cite" && C.text.startsWith(D.text)) {
        const P = C.text.slice(D.text.length);
        if (!/\d/.test(P)) {
          const g = doc[i + 1];
          const entry = { ids: g.ids, group: g.text, docLine: g.line, docStart: g.start, docToken: g.text };
          if (P === "") {
            inserts.push({ ...entry, afterIndex: j });
            i += 2;
            j += 1;
            continue;
          }
          if (i + 2 < doc.length && doc[i + 2].text === P) {
            inserts.push({ ...entry, afterIndex: j, stemLen: D.text.length });
            i += 3;
            j += 1;
            continue;
          }
        }
      }
      // the span is tried only after the single-token forms (site, long, group)
      const sp = trySpan(D.text, content, j);
      if (sp) {
        artifacts.push({ kind: "span", line: D.line, text: D.text });
        if (sp.digits) {
          const lastTok = content[sp.last];
          // a site on the span's last token, before its absorbed suffix (the subscriptions33. shape)
          sites.push({
            n: sp.digits,
            stemLen: lastTok.text.length - sp.suffix.length,
            contentIndex: sp.last,
            docLine: D.line,
            docStart: D.start,
            docToken: D.text,
          });
        }
        i++;
        j += sp.k;
        continue;
      }
      if (splitAlreadyCited(D.text, C.text)) {
        i++;
        j++;
        continue;
      }
      return refuse("different token", i, j);
    }
    // anything else (run↔math, image↔run, run↔cite on the content side, list↔run, …)
    return refuse("different token", i, j);
  }
  return { ok: true, sites, groups, inserts, formulas, artifacts };
}
