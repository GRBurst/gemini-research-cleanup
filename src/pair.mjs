// Token streams and the alignment oracle for a content+doc pair. Pure.

export const PAIR_OPEN = "\uE008"; // in-place [cite: …] marker: carries the original group text
export const PAIR_CLOSE = "\uE009";
// The PAIR pair (U+E008/U+E009) is distinct from cite.mjs's module-private P_OPEN/P_CLOSE (U+E006/U+E007):
// never reuse their names or code points.
export const PRIVATE_USE = /[\uE000-\uE009]/; // cleanPair and cleanDocument refuse inputs holding these
//
// A backtick code span is code (amendment 47): the content export keeps its code in backticks, so a `$`
// inside one never opens or closes a math span (`$CMD $ARGS` is two words, not the formula `$CMD $`).
// The doc export escapes both its backticks and its dollars, so its stream is unchanged (property P1).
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
const isLetter = (c) => (c >= "a" && c <= "z") || (c >= "A" && c <= "Z");

/**
 * Tokenize one export (EOL-normalized). Escapes, `**` and backticks are removed
 * token-wise; offsets and lines refer to the given text.
 * @returns {{tokens: {type: "math"|"image"|"cite"|"rule"|"list"|"run", text: string,
 *                    start: number, end: number, line: number, offs: number[],
 *                    display?: boolean, n?: number, ids?: number[]}[]}}
 */
export function tokenize(text) {
  const n = text.length;
  // the walk's chars: an escape pair contributes the escaped char at its own offset, flagged escaped
  // (an escaped $ is currency in the doc export and never opens a math span; amendment 22)
  const chars = [];
  for (let i = 0; i < n; i++) {
    // a backslash before a newline is a line continuation, not an escape (amendment 31)
    if (text[i] === "\\" && i + 1 < n && text[i + 1] !== "\n") {
      chars.push({ ch: text[i + 1], off: i + 1, esc: true });
      i++;
    } else chars.push({ ch: text[i], off: i });
  }
  // code spans (amendment 47): an unescaped backtick run opens one, the next run of the same length
  // closes it; a run of another length is literal text inside the open span. An escaped backtick (the
  // doc's \`) opens nothing.
  const inCode = new Array(chars.length).fill(false);
  {
    let openAt = -1;
    let openLen = 0;
    for (let i = 0; i < chars.length; i++) {
      if (chars[i].ch !== "`" || chars[i].esc) continue;
      let j = i;
      while (j < chars.length && chars[j].ch === "`" && !chars[j].esc) j++;
      if (openAt === -1) {
        openAt = i;
        openLen = j - i;
      } else if (j - i === openLen) {
        for (let m = openAt; m < j; m++) inCode[m] = true;
        openAt = -1;
      }
      i = j - 1;
    }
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
    const { ch, off, esc } = chars[k];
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
    // a math span: an unescaped $ opens only before a $ (display), a letter, a digit, or a {
    // (the docx's corrupted spans, as in ${K}^{=}0$, amendment 24a); a $ before a digit opens only
    // when the span it closes holds no whitespace (a one-token number as math, as in $0$); an escaped
    // $ (the doc's currency) or a $ before any other character (the lone unit in ($), the rate in
    // $/MTok) is a run (amendments 20-22). The close is the next $ not before a digit (inline) or the
    // next $$ (display); the span may hold lines (display) and keeps its inner whitespace: one token
    if (ch === "$" && !esc && !inCode[k]) {
      const next = k + 1 < clen ? chars[k + 1].ch : "";
      if (next === "$" || next === "{" || next === "(" || isLetter(next) || isDigit(next)) {
        const display = next === "$";
        let close = -1;
        for (let m = display ? k + 2 : k + 1; m < (display ? clen - 1 : clen); m++) {
          if (chars[m].ch !== "$" || inCode[m]) continue; // a $ inside a code span closes nothing
          const after = m + 1 < clen ? chars[m + 1].ch : "";
          if (display ? after === "$" : !isDigit(after)) {
            // skip the candidate close: the span holds whitespace, or the closer is escaped, or the
            // span ends in - or – (the left half of a currency range, as in $300–$450, or the
            // mixed-escape line $300–\$**450** — amendments 20–22, 43)
            if (
              isDigit(next) &&
              (chars.slice(k + 1, display ? m + 1 : m).some(({ ch }) => isSpace(ch)) ||
                chars[m].esc ||
                chars[m - 1].ch === "-" ||
                chars[m - 1].ch === "–")
            )
              continue;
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
    // a span (image, cite group, math) glued to punctuation still starts a token of its own:
    // "(![][image2])" is "(" + image + ")", "($x$)" is "(" + math + "). The run splits at the
    // first such start; the main loop then tokenizes the span and the remaining run.
    {
      let p = k + 1;
      let found = false;
      while (p < k + span && !found) {
        const cp = chars[p];
        if (IMAGE_RE.test(text.slice(cp.off, cp.off + 30))) {
          found = true;
        } else if (cp.ch === "$" && !cp.esc && !inCode[p]) {
          const nx = p + 1 < clen ? chars[p + 1].ch : "";
          if (nx === "$" || nx === "{" || nx === "(" || isLetter(nx) || isDigit(nx)) {
            const disp = nx === "$";
            for (let m = disp ? p + 2 : p + 1; m < (disp ? clen - 1 : clen); m++) {
              if (chars[m].ch !== "$" || inCode[m]) continue;
              const after = m + 1 < clen ? chars[m + 1].ch : "";
              if (disp ? after === "$" : !isDigit(after)) {
                // the digit-open rule of the main loop (amendments 20-21, 43)
                if (
                  isDigit(nx) &&
                  (chars.slice(p + 1, disp ? m + 1 : m).some(({ ch }) => isSpace(ch)) ||
                    chars[m].esc ||
                    chars[m - 1].ch === "-" ||
                    chars[m - 1].ch === "–")
                )
                  continue;
                found = true; // the math span starts at p and closes at m
                break;
              }
            }
          }
        } else {
          const buf = [];
          for (let m = p; m < clen && m < p + 120; m++) buf.push(chars[m].ch);
          if (CITE_RE.test(buf.join(""))) found = true;
        }
        if (!found) p++;
      }
      if (found && p > k && p < k + span) {
        // emit the run prefix (same text rules as a run: * and ` are dropped)
        const preText = [];
        const preOffs = [];
        for (let m = k; m < p; m++) {
          const c = chars[m].ch;
          if (c === "*" || c === "`") continue;
          preText.push(c);
          preOffs.push(chars[m].off);
        }
        if (preText.length) {
          tokens.push({ type: "run", text: preText.join(""), start: preOffs[0], end: chars[p - 1].off + 1, line: line.no, offs: preOffs });
        }
        k = p;
        continue;
      }
    }
    // a lone list marker (amendment 15): a whole token of one of * - +, before any * dropping.
    // an escaped * (the docx's \*, a star pushed outside a corrupted span) is not a list marker
    // and contributes no token (amendment 24b): it falls to the run, whose text drops the star
    if (span === 1 && !esc && (ch === "*" || ch === "-" || ch === "+")) {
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

// the number of cells (columns) of a table rule line
const ruleCells = (text) => text.split("|").filter((c) => c.trim() !== "").length;

// the doc's raw text immediately before offset `start` (past whitespace) is the escaped form of marker `ch`
function escapedMarkerBefore(raw, start, ch) {
  let k = start - 1;
  while (k >= 0 && /\s/.test(raw[k])) k--;
  return k >= 1 && raw[k] === ch && raw[k - 1] === "\\";
}

// D = stem + digits(1-4) + suffix, C = stem + suffix, no digit in C (a citation site)
function splitSite(D, C) {
  const L = D.length - C.length;
  if (L < 1 || L > 4 || /\d/.test(C)) return null;
  // s starts at 1: a citation is never glued before the word (doc-only's GLUED_AFTER needs a
  // preceding character), and a digit run never starts with 0 (inRange rejects it)
  for (let s = 1; s <= C.length; s++) {
    const d = D.slice(s, s + L);
    if (d[0] !== "0" && D.slice(0, s) + D.slice(s + L) === C && /^\d+$/.test(d)) return { stemLen: s, digits: d };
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

// C = stem + [^d] + P, D = stem + d + P: the owner-asserted already-cited form (spec §Overrides).
// No no-digit guard on the stem: this is the spec's named fix for exactly the version-like names the
// site guard refuses ("the fix is an override in the content text"); the owner asserts the split, so the
// tool never guesses. The suffix must still hold no digit (an asserted [^d] must absorb the doc's run
// exactly).
function splitAlreadyCited(D, C) {
  const m = /\[\^(\d{1,4})\]/.exec(C);
  if (!m) return false;
  const stem = C.slice(0, m.index);
  const P = C.slice(m.index + m[0].length);
  return D === stem + m[1] + P && !/\d/.test(P);
}

// a doc token (minus a 1-4 digit citation run, when present) equals the concatenation of
// >= 2 consecutive content tokens with all spaces removed (the docx export drops them; amendment 15)
function trySpan(D, content, j) {
  const tryMatch = (base, digits, suffix) => {
    let acc = "";
    for (let m = j; m < content.length; m++) {
      acc += content[m].text.replace(/\s+/g, "");
      if (acc.length > base.length) break; // each added token lengthens the concatenation: at most one match
      if (acc === base && m - j + 1 >= 2) return { k: m - j + 1, last: m, digits, suffix };
    }
    return null;
  };
  // the no-citation form first: the doc token is exactly the concatenation. This must be tried before
  // the run scan, which would otherwise mistake a digit run inside the text (the 200 of "$200/mo)")
  // for a citation run (amendment 15).
  const none = tryMatch(D, "", "");
  if (none) return none;
  // the citation run (amendment 30): the docx may drop the code backticks that keep the run away from
  // the punctuation ("4be4cb4)9."), so it is searched among ALL 1-4 digit runs of the token. Exactly
  // one run may reproduce the content concatenation; none or several is a refusal.
  const matches = [];
  for (let b = 0; b < D.length; b++) {
    if (!/\d/.test(D[b])) continue;
    let a = b;
    while (a < D.length && /\d/.test(D[a])) a++;
    if (a - b > 4) continue;
    const hit = tryMatch(D.slice(0, b) + D.slice(a), D.slice(b, a), D.slice(a));
    if (hit) {
      matches.push(hit);
      if (matches.length > 1) return null;
    }
    b = a - 1;
  }
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Walk the doc token stream against the content token stream (the alignment oracle, spec §Two exports).
 * @returns {{ ok: true, sites: {n: string, stemLen: number, contentIndex: number, docLine: number,
 *   docStart: number, docToken: string}[],
 *   groups: {ids: number[], group: string, contentIndex: number, docLine: number, docStart: number}[],
 *   inserts: {ids: number[], group: string, afterIndex: number, docLine: number, docStart: number,
 *   docToken: string, stemLen?: number}[],
 *   formulas: {n: number, docLine: number}[],
 *   artifacts: {kind: "list-marker"|"span"|"doc-only-image"|"blockquote"|"escape", line: number, text: string}[] }
 * | { ok: false, code: "alignment", reason: string, docIndex: number, contentIndex: number,
 *   docLine: number, contentLine: number }}
 * @param {string} [docRaw] the raw doc body (with escapes): the oracle for escaped markers (amendment 33)
 */
export function align(doc, content, docRaw = "") {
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
    if (D.type === "image" && C.type !== "math") {
      // a doc-only image (amendment 26): a chart the content export dropped. A glued 1-4 digit run
      // would be a citation with no anchor (refuse); otherwise report and skip.
      const nxt = i + 1 < doc.length ? doc[i + 1] : null;
      if (nxt && nxt.type === "run" && /^\d{1,4}(\D|$)/.test(nxt.text)) {
        return {
          ok: false,
          reason: `alignment failed: doc line ${D.line}: ${D.text} has no counterpart in the content and a glued digit run ("${nxt.text}") that would be a citation with no anchor; fix: add the missing formula (or the cited sentence) to the content file`,
        };
      }
      artifacts.push({ kind: "doc-only-image", line: D.line, text: D.text });
      i++;
      continue;
    }
    if (D.type === "image" && C.type === "math" || D.type === "math" && C.type === "math") {
      // (image, math) records the formula; (math, math) matches without text equality ("both are math spans")
      if (D.type === "image") formulas.push({ n: D.n, docLine: D.line });
      const mathIdx = j;
      i++;
      j++;
      // a citation glued to a formula: a 1-4 digit run next in the doc is a site at the math token's end
      // (amendment 16); the run may carry a punctuation suffix inside the token (amendment 27), which
      // must equal the next content token and is consumed on both sides
      const nxt = i < doc.length ? doc[i] : null;
      const m = nxt && nxt.type === "run" ? /^\d{1,4}(\D.*)?$/.exec(nxt.text) : null;
      if (m) {
        const digits = m[0].slice(0, /^\d+/.exec(m[0])[0].length);
        const suffix = m[0].slice(digits.length);
        if (!suffix || (j < content.length && content[j].type === "run" && content[j].text === suffix)) {
          sites.push({
            n: digits,
            stemLen: C.text.length,
            contentIndex: mathIdx,
            docLine: nxt.line,
            docStart: nxt.start,
            docToken: nxt.text,
          });
          i++;
          if (suffix) j++;
        }
      }
      continue;
    }
    if (D.type === "rule" && C.type === "rule") {
      // a rule line is one token; the exports render the same table's rule with different padding and
      // alignment colons (amendment 19). The invariant is the cell count — the table's columns:
      // equal counts match, a different count is a different table.
      if (ruleCells(D.text) === ruleCells(C.text)) {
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
    if (
      ((D.type === "list" && C.type === "run") || (D.type === "run" && C.type === "list")) &&
      D.text === C.text &&
      D.text.length === 1
    ) {
      // an escaped marker (the doc's \+, a run) against the other export's bare list token (amendment 25)
      artifacts.push({ kind: "list-marker", line: D.line, text: D.text });
      i++;
      j++;
      continue;
    }
    if (C.type === "list" && D.type === "run" && docRaw && escapedMarkerBefore(docRaw, D.start, C.text)) {
      // a content list marker the doc escaped (a code operator, no doc token) is an artifact (amendment 33)
      artifacts.push({ kind: "list-marker", line: D.line, text: C.text });
      j++;
      continue;
    }
    if (D.type === "run" && D.text === ">" && !(C.type === "run" && C.text === ">")) {
      // a lone doc > is a blockquote marker (the doc's numbered lists are wrapped, amendment 29)
      artifacts.push({ kind: "blockquote", line: D.line, text: ">" });
      i++;
      continue;
    }
    if (D.type === "run" && C.type === "run") {
      if (D.text === C.text) {
        i++;
        j++;
        continue;
      }
      // the docx double-escapes: a stray escaped backslash in the doc (the doc's \\x vs the content's \x) is an artifact (amendment 32)
      if (D.text.replace(/\\/g, "") === C.text || C.text.replace(/\\/g, "") === D.text) {
        artifacts.push({ kind: "escape", line: D.line, text: D.text });
        i++;
        j++;
        continue;
      }
      // a numbered list item the docx renumbered (doc > 3. vs content 1.) is an artifact (amendment 34)
      if (
        /^\d{1,2}\.$/.test(D.text) &&
        /^\d{1,2}\.$/.test(C.text) &&
        (i === 0 || doc[i - 1].text === ">" || D.line > doc[i - 1].line) &&
        (j === 0 || C.line > content[j - 1].line) &&
        i + 1 < doc.length &&
        j + 1 < content.length &&
        doc[i + 1].text === content[j + 1].text
      ) {
        artifacts.push({ kind: "list-marker", line: D.line, text: D.text });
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
          // P is always non-empty here: the D.text === C.text fast path above already advanced
          // identical tokens, so a mid-sentence group (P === "") is reached through the (cite, other)
          // branch instead. The only live form is the absorbed punctuation below (B2).
          const g = doc[i + 1];
          const entry = { ids: g.ids, group: g.text, docLine: g.line, docStart: g.start, docToken: g.text };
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

// the offset after the first k chars of a token, from the walk's source offsets — never
// `start + k` over the stripped text, which can land on a backslash (an escaped char)
const insOff = (tok, k) => (k < tok.text.length ? tok.offs[k] : tok.end);

/**
 * Insert the pair's citation markers into the transformed content text (spec §Two exports).
 * @param {string} contentT the non-citation transform of the content export (overrides applied)
 * @param {object[]} contentTokens tokenize(contentT).tokens
 * @param {object} al the ok result of align
 * @param {{nrefs: number, docText: string}} ctx the reference count and the doc body (for the 25+5 context)
 * @returns {{ok: true, marked: string, converted: {n: number, kind: "paired"|"group"|"cite-group",
 *   line: number, token: string, context: string}[]} | {ok: false, code: "out-of-range", message: string}}
 */
export function buildPairBody(contentT, contentTokens, al, { nrefs, docText }) {
  for (const s of al.sites) {
    const num = Number(s.n);
    if (num < 1 || num > nrefs) {
      const stem = contentTokens[s.contentIndex].text.slice(0, s.stemLen);
      return {
        ok: false,
        code: "out-of-range",
        message: `out-of-range citation: doc line ${s.docLine} glues ${s.n} but the list has ${nrefs} references; fix: an override in the content text ({"${stem}": "${stem}[^${s.n}]"}) or in the source`,
      };
    }
  }
  const context = (docStart, token) =>
    docText.slice(Math.max(0, docStart - 25), Math.min(docText.length, docStart + token.length + 5)).replace(/\s+/g, " ");
  const events = [];
  for (const s of al.sites) {
    events.push({
      off: insOff(contentTokens[s.contentIndex], s.stemLen),
      out: `\uE002${s.n}\uE003`,
      entries: [{ n: Number(s.n), kind: "paired", line: s.docLine, token: s.docToken, docStart: s.docStart }],
    });
  }
  for (const g of al.groups) {
    // the in-range guard (doc-only behaviour): an out-of-range group stays in the body untouched
    if (!g.ids.every((id) => id >= 1 && id <= nrefs)) continue;
    const tok = contentTokens[g.contentIndex];
    events.push({
      off: tok.start,
      end: tok.end,
      replace: true,
      out: `${PAIR_OPEN}${g.group}${PAIR_CLOSE}`, // the whole token span, the group text carried
      entries: g.ids.map((id) => ({ n: id, kind: "group", line: g.docLine, token: g.group, docStart: g.docStart })),
    });
  }
  for (const ins of al.inserts) {
    const tok = contentTokens[ins.afterIndex];
    // a cite-form insert (no stemLen) lands at the token's end; a group-form insert (with stemLen)
    // lands after the stem, before the absorbed punctuation
    events.push({
      off: insOff(tok, ins.stemLen ?? tok.text.length),
      out: ins.ids.map((id) => `\uE004${id}\uE005`).join(""),
      entries: ins.ids.map((id) => ({ n: id, kind: "cite-group", line: ins.docLine, token: ins.docToken, docStart: ins.docStart })),
    });
  }
  // right-to-left by source offset; at one offset the walk order is left to right
  let marked = contentT;
  const ordered = events.map((e, seq) => ({ e, seq })).sort((x, y) => y.e.off - x.e.off || y.seq - x.seq);
  for (const { e } of ordered) {
    marked = e.replace ? marked.slice(0, e.off) + e.out + marked.slice(e.end) : marked.slice(0, e.off) + e.out + marked.slice(e.off);
  }
  const converted = [];
  for (const e of events) for (const en of e.entries) converted.push({ ...en, context: context(en.docStart, en.token) });
  return { ok: true, marked, converted };
}

/** Undo a pair's insertion exactly: the paired prose check compares against the transformed content. */
export const undoPair = (s) =>
  s.replace(/\uE002(\d+)\uE003/g, "").replace(/\uE004(\d+)\uE005/g, "").replace(/\uE008([^\uE009]*)\uE009/g, "$1");

/** Markers to `[^n]`; an in-place group becomes its ids. */
export const finalizePair = (s) =>
  s.replace(/\uE002(\d+)\uE003|\uE004(\d+)\uE005/g, (_, g, t) => `[^${g ?? t}]`)
    .replace(/\uE008(\[cite: [^\uE009]*)\uE009/g, (_, group) => group.match(/\d+/g).map((n) => `[^${n}]`).join(""));
