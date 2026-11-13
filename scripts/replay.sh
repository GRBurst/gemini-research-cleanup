#!/usr/bin/env bash
# Replay: clean the originals of a pi-task-router checkout with its sidecars and compare the result with the
# tracked reports. Manual acceptance (not a flake check: the tool must not depend on the router).
#
#   scripts/replay.sh <router-checkout> [--out <dir>]
#
# Reads    <checkout>/docs/research/originals/*.md, <checkout>/docs/research/cleanup/<slug>.{math,overrides}.json
# Compares with <checkout>/docs/research/<slug>.md (an original without one is listed, not replayed).
# Writes   only to --out (default: a fresh temporary directory, printed at the end).
# Exit     0 all identical, 1 a difference or a refusal, 2 usage.
set -u

usage() {
  echo "usage: scripts/replay.sh <router-checkout> [--out <dir>]" >&2
  exit 2
}

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
checkout=""
out=""
while [ $# -gt 0 ]; do
  case $1 in
    --out) [ $# -ge 2 ] || usage; out=$2; shift 2 ;;
    -*) usage ;;
    *) [ -z "$checkout" ] || usage; checkout=$1; shift ;;
  esac
done
[ -n "$checkout" ] || usage

research="$checkout/docs/research"
if [ ! -d "$research/originals" ]; then
  echo "replay: no $research/originals (docs/research/originals)" >&2
  exit 2
fi
[ -n "$out" ] || out=$(mktemp -d "${TMPDIR:-/tmp}/gdr-replay.XXXXXX")
mkdir -p "$out"

slug() { printf '%s' "$1" | tr 'A-Z' 'a-z' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//'; }

status=0
for original in "$research"/originals/*.md; do
  [ -e "$original" ] || continue
  name=$(basename "$original" .md)
  s=$(slug "$name")
  tracked="$research/$s.md"
  if [ ! -e "$tracked" ]; then
    echo "$s.md: no tracked report, not replayed"
    continue
  fi
  if ! node "$root/bin/gdr-clean.mjs" apply "$original" --work-dir "$research/cleanup" --out-dir "$out" \
    --report "$out/$s.report.json" >"$out/$s.log" 2>&1; then
    echo "$s.md: refused ($(head -n 1 "$out/$s.log"))"
    status=1
    continue
  fi
  if cmp -s "$tracked" "$out/$s.md"; then
    echo "$s.md: identical"
  else
    echo "$s.md: differs"
    diff -u --label "tracked/$s.md" --label "replayed/$s.md" "$tracked" "$out/$s.md"
    status=1
  fi
done
echo "output: $out"
exit $status
