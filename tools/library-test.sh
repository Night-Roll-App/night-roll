#!/bin/zsh
# tools/library-test.sh <run|exact> <albums folder> [library-test.mjs options]
# library-test.mjs in slices until nothing is left. Each slice asks for its own turn (LIGHT: a wrapper that runs one
# heavy job at a time, none = plain nice), so other jobs of this Mac get theirs in between. One process at a time;
# stopped at any moment it goes on where it was. The nightly call is this same line: only changed code or new albums run.
here="${0:A:h}"
light=(nice -n 15)
[[ -n "$LIGHT" && -x "$LIGHT" ]] && light=("$LIGHT")
while true; do
  "${light[@]}" node "$here/library-test.mjs" "$@"
  code=$?
  # 3: more to do. A slice that died (a song that ate the memory) is named in running.json and goes on; two in a row stop here.
  if (( code == 3 )); then bad=0
  elif (( code > 128 || code == 1 || code == 134 )); then (( ++bad >= 3 )) && exit $code
  else exit $code; fi
  sleep 2
done
