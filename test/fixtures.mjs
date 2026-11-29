// Synthetic Deep Research exports for the tests. Never real report text.
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { deflateSync } from "node:zlib";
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

/** A content export: the body as-is (LaTeX, code, tables, notes; no citations, no works cited). */
export const rawContent = (body) => `${body.replace(/\n+$/, "")}\n`;

/** A matching pair: `content` and `doc` are the two exports of one report; the doc side gets the
 *  bold-heading/works-cited/data-URI shell of `rawDoc`. */
export function rawPair({ content, doc, refs = ["Alpha"], images = 0 }) {
  return { content: rawContent(content), doc: rawDoc(doc, { refs, defs: imageDefs(images) }) };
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

function crc32(buf) {
  let c;
  let crc = ~0;
  for (const byte of buf) {
    c = (crc ^ byte) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return ~crc >>> 0;
}

/** A valid grey PNG of w x h pixels; `shade` varies the bytes. */
export function png(w = 4, h = 3, shade = 200) {
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 0; // grey
  const rows = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w, shade)])));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** `[imageN]: <data:image/png;base64,...>` definitions for images 1..n. */
export const imageDefs = (n) =>
  Array.from({ length: n }, (_, i) => `[image${i + 1}]: <data:image/png;base64,${png(4 + i, 3, 100 + i).toString("base64")}>`);

/** A shim `magick` (a shell script) that logs one argument per line and writes its last argument. */
export function magickShim(dir) {
  const bin = join(dir, "bin");
  write(
    bin,
    "magick",
    `#!/bin/sh\nprintf '%s\\n' "$@" > ${JSON.stringify(join(dir, "magick.log"))}\nfor last; do :; done\nprintf SHEET > "$last"\n`,
  );
  chmodSync(join(bin, "magick"), 0o755);
  return bin;
}
