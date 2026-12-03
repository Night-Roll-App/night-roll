#!/bin/zsh
# Builds the reference chip emulators tools/import-audit.mjs compares the app
# against, into ~/.night-roll-ref/ (outside the repo: their source is
# game-music-emu, LGPL, fetched at a pinned commit and never committed).
#   SNES: refspc — blargg's Snes_Spc/Spc_Dsp (the accurate DSP), driven by
#         refspc.cpp here: raw int16 stereo at 32 kHz, voices muted by mask.
# Run at background priority; no installs, only the system clang++.
set -e
OUT="${NR_REF_DIR:-$HOME/.night-roll-ref}"
GME_COMMIT=579fc3b64ae20fe3c1adbd4561c44c9f222136b9
HERE="${0:A:h}"
mkdir -p "$OUT"
if [[ ! -d "$OUT/gme/.git" ]]; then
  git clone -q https://github.com/libgme/game-music-emu.git "$OUT/gme"
fi
git -C "$OUT/gme" fetch -q --depth 1 origin "$GME_COMMIT" 2>/dev/null || true
git -C "$OUT/gme" checkout -q "$GME_COMMIT"
G="$OUT/gme/gme"
nice -n 15 clang++ -O2 -std=c++11 -w -I"$G" -DBLARGG_LITTLE_ENDIAN=1 \
  "$HERE/refspc.cpp" "$G/Snes_Spc.cpp" "$G/Spc_Cpu.cpp" "$G/Spc_Dsp.cpp" -o "$OUT/refspc"
echo "built $OUT/refspc"
