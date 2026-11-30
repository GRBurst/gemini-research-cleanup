// How a report reads on the terminal. The JSON written by --report is the report object itself.

const GLUED_SHOWN = 40;

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * @param {string} file the input as the user gave it
 * @param {object} r report from cleanDocument
 * @returns {string} lines, ending in a newline
 */
export function formatReport(file, r) {
  const lines = [];
  if (r.paired) lines.push(`${file}: paired with: ${r.paired} (content export)`);
  if (r.noRefs) {
    // the doc-only wording names --no-refs, an option a pair cannot take (amendment 17)
    lines.push(r.paired ? `${file}: no reference list: body only` : `${file}: no reference list (--no-refs): escapes and headings only`);
  } else {
    const uncited = r.uncited.length ? ` (${r.uncited.join(", ")})` : "";
    lines.push(`${file}: ${plural(r.references, "reference")}, ${r.cited.length} cited, ${r.uncited.length} uncited${uncited}`);
    lines.push(`  cite style: ${r.cite.used} (requested ${r.cite.requested}), ${r.converted.length} converted`);
  }
  lines.push(`  ambiguous: ${r.ambiguous.length}`);
  for (const a of r.ambiguous) {
    const splits = a.splits ? ` (splits: ${a.splits.join(", ")})` : "";
    lines.push(`    line ${a.line} ${a.kind} ${a.token}${splits}: ${a.context}`);
  }
  lines.push(`  overrides: ${r.overrides.length}`);
  for (const o of r.overrides) lines.push(`    ${JSON.stringify(o.from)} -> ${JSON.stringify(o.to)} (${plural(o.matches, "match", "matches")})`);
  lines.push(`  remaining glued digits: ${r.glued.length}`);
  for (const g of r.glued.slice(0, GLUED_SHOWN))
    lines.push(`    line ${g.line}: ${g.context}  ⟨${g.token}⟩${g.splits ? ` (splits: ${g.splits.join(", ")})` : ""}`);
  if (r.glued.length > GLUED_SHOWN) lines.push(`    ... and ${r.glued.length - GLUED_SHOWN} more (all in --report)`);
  lines.push(`  lint: ${r.lint.length}`);
  for (const l of r.lint) lines.push(`    line ${l.line}: ${l.kind}: ${l.text}`);
  lines.push(`  prose check: ${r.noRefs ? "not applicable (no citations added)" : "ok"}`);
  if (r.artifacts && r.artifacts.length) {
    lines.push(`  artifacts: ${r.artifacts.map((a) => `${a.kind} @ doc line ${a.line}: ${JSON.stringify(a.text)}`).join(", ")}`);
  }
  if (r.target) lines.push(`  target: ${r.target}`);
  return `${lines.join("\n")}\n`;
}
