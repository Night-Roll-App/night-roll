#!/bin/zsh
# Builds the reference chip emulators tools/import-audit.mjs compares the app
# against, into ~/.night-roll-ref/ (outside the repo: their source is
# game-music-emu, LGPL, fetched at a pinned commit and never committed).
#   SNES: refspc — blargg's Snes_Spc/Spc_Dsp (the accurate DSP), driven by
#         refspc.cpp here: raw int16 stereo at 32 kHz, voices muted by mask.
#   NES, Game Boy: refgme — the same project's Nsf_Emu and Gbs_Emu (LGPL 2.1),
#         driven by refgme.cpp: the mix, then every voice alone.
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
mkdir -p "$OUT/obj"
( cd "$OUT/obj" && nice -n 15 clang -O2 -w -c "$G"/ext/*.c ) # the VRC7's FM chip (emu2413, MIT)
nice -n 15 clang++ -O2 -std=c++11 -w -I"$G" -DBLARGG_LITTLE_ENDIAN=1 -DVGM_YM2612_NUKED \
  "$HERE/refgme.cpp" "$G"/*.cpp "$OUT"/obj/*.o -o "$OUT/refgme"
echo "built $OUT/refgme"
