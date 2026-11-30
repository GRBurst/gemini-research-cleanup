// The command line: run(argv, io) -> exit status. io carries cwd and the two
// output sinks so that tests need no child process for the pure parts.

import { apply } from "./apply.mjs";
import { extract } from "./extract.mjs";

export const USAGE = `usage: gdr-clean <command> [options] <file.md>...

commands:
  extract   decode the formula images, write <stem>.math.json (and a sheet)
  apply     clean the files (refuses while a formula is empty)

options:
  extract: --work-dir <dir>   put <stem>.math.json and <stem>.images/ there (default: next to the file)
  apply:   -o <file> | --out-dir <dir> | --in-place | --dry-run   where the result goes (at most one;
                              --dry-run writes nothing and prints a diff). Without one of them, each
                              input is written next to itself as <name>.clean.md
           --work-dir <dir>   where <stem>.math.json and <stem>.overrides.json are
           --report <file>    write the report as JSON
           --cite-style auto|word|tag   how citations are recognised (default auto)
           --keep <token>     a name whose digits are not a citation (repeatable)
           --no-refs          accept an export without a reference list
           --text <file>      pair: the content export for the single doc export input — no math.json, no
                              vision step (also found automatically, both ways: X.docx.md next to X.md, or
                              X.md next to X.docx.md)

exit status: 0 done, 1 refused, 2 usage error`;

const COMMANDS = { extract, apply };

export async function run(argv, io) {
  const [command] = argv;
  if (command === "--help" || command === "-h") {
    io.stdout(`${USAGE}\n`);
    return 0;
  }
  if (command === undefined) {
    io.stderr(`${USAGE}\n`);
    return 2;
  }
  const handler = COMMANDS[command];
  if (!handler) {
    io.stderr(`gdr-clean: unknown command '${command}'\n${USAGE}\n`);
    return 2;
  }
  return handler(argv.slice(1), io);
}
