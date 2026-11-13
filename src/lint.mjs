// The publishing lint: strings a public document should not carry. Report only.

const RULES = [
  ["email", /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g],
  ["home-path", /\/home\/[A-Za-z_][A-Za-z0-9._-]*/g],
  [
    "private-address",
    /(?<![\d.])(?:10(?:\.\d{1,3}){3}|172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}|192\.168(?:\.\d{1,3}){2})(?![\d.]*\d)/g,
  ],
  ["cgnat-address", /(?<![\d.])100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])(?:\.\d{1,3}){2}(?![\d.]*\d)/g],
  ["lan-host", /(?<![A-Za-z0-9.-])(?:[A-Za-z0-9-]+\.)+(?:local|lan|home\.arpa|ts\.net)(?![A-Za-z0-9-])/gi],
  // a URL whose host is one bare label (not localhost) names a machine on a private network
  ["lan-url", /\b(?:https?|wss?):\/\/[A-Za-z][A-Za-z0-9-]+(?::\d+)?(?![A-Za-z0-9.:-])/gi],
];

/**
 * @param {string} text
 * @returns {{line: number, kind: string, text: string}[]} in line order
 */
export function lintText(text) {
  const found = [];
  text.split("\n").forEach((line, i) => {
    const onLine = [];
    for (const [kind, re] of RULES) {
      for (const m of line.matchAll(re)) {
        if (kind === "lan-url" && /^[a-z]+:\/\/localhost(?::\d+)?$/i.test(m[0])) continue;
        onLine.push({ at: m.index, entry: { line: i + 1, kind, text: m[0] } });
      }
    }
    found.push(...onLine.sort((a, b) => a.at - b.at).map((x) => x.entry));
  });
  return found;
}
