// The command line: run(argv, io) -> exit status. io carries cwd and the two
// output sinks so that tests need no child process for the pure parts.

import { apply } from "./apply.mjs";
import { extract } from "./extract.mjs";

export const USAGE = `usage: gdr-clean <command> [options] <file.md>...

commands:
  extract   decode the formula images, write <stem>.math.json (and a sheet)
  apply     clean the files (refuses while a formula is empty)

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
