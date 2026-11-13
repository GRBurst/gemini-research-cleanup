# Seed scripts

Copies, byte for byte, of the three one-off scripts that cleaned the first eight Deep Research reports:
`clean-batch1.mjs` (3 reports), `clean-batch2.mjs` (3 reports) and `clean-batch3.mjs` (2 reports; the
word-level prose check and the tag style come from here).

Provenance: pi-task-router a3bad40, `docs/research/cleanup/`. They stay there too, as the record of how those
reports were produced. Here they are the rule reference: every rule of `gdr-clean` that has a counterpart in
a seed script is checked against it by the replay (`scripts/replay.sh`, M5).

They are not run by any check and are not maintained.
