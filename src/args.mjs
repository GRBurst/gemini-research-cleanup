// Option parsing for the commands. Unknown options are usage errors.

/** name -> {key, value: bool, many: bool} */
const OPTIONS = {
  "--work-dir": { key: "workDir", value: true },
  "-o": { key: "out", value: true },
  "--out": { key: "out", value: true },
  "--out-dir": { key: "outDir", value: true },
  "--in-place": { key: "inPlace" },
  "--dry-run": { key: "dryRun" },
  "--report": { key: "report", value: true },
  "--cite-style": { key: "citeStyle", value: true },
  "--keep": { key: "keep", value: true, many: true },
  "--no-refs": { key: "noRefs" },
  "--text": { key: "text", value: true },
};

/**
 * @param {string[]} argv
 * @param {string[]} allowed option names this command accepts
 * @returns {{ok: true, opts: object, files: string[]} | {ok: false, message: string}}
 */
export function parseArgs(argv, allowed) {
  const opts = {};
  const files = [];
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    if (arg === "--") {
      files.push(...argv.slice(i + 1));
      break;
    }
    if (!arg.startsWith("-") || arg === "-") {
      files.push(arg);
      continue;
    }
    let inline;
    const eq = arg.indexOf("=");
    if (arg.startsWith("--") && eq > 0) {
      inline = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }
    const spec = OPTIONS[arg];
    if (!spec || !allowed.includes(arg)) return { ok: false, message: `unknown option '${arg}'` };
    if (!spec.value) {
      opts[spec.key] = true;
      continue;
    }
    const value = inline ?? argv[++i];
    if (value === undefined) return { ok: false, message: `option '${arg}' needs a value` };
    if (spec.many) (opts[spec.key] ??= []).push(value);
    else opts[spec.key] = value;
  }
  return { ok: true, opts, files };
}
