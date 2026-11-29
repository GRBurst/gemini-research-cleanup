// Slices of text for reports. The pipeline hides formulas, code and footnotes
// behind private-use brackets while it works; a slice must not cut one in two.

const PAIRS = [
  ["\uE000", "\uE001"], // formula placeholder
  ["\uE002", "\uE003"], // glued footnote marker
  ["\uE004", "\uE005"], // converted [cite: ...] marker
  ["\uE006", "\uE007"], // protected span
  ["\uE008", "\uE009"], // in-place [cite: …] marker (pair mode)
];

/** `s.slice(from, to)`, widened so that no bracket pair is cut. */
export function sliceWhole(s, from, to) {
  from = Math.max(0, from);
  to = Math.min(s.length, to);
  for (const [open, close] of PAIRS) {
    const before = from > 0 ? s.lastIndexOf(open, from - 1) : -1;
    if (before !== -1 && s.indexOf(close, before) >= from) from = before;
    const inside = to > 0 ? s.lastIndexOf(open, to - 1) : -1;
    if (inside !== -1 && inside >= from && s.indexOf(close, inside) >= to) to = s.indexOf(close, inside) + 1;
  }
  return s.slice(from, to);
}
