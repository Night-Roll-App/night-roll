// Reference SPC render: blargg's Snes_Spc (game-music-emu) -> raw int16 stereo 32 kHz.
// usage: refspc file.spc seconds out.raw [mute_mask]
#include "Snes_Spc.h"
#include <cstdio>
#include <cstdlib>
#include <vector>

int main(int argc, char** argv) {
  if (argc < 4) { fprintf(stderr, "usage: refspc file.spc seconds out.raw [mute_mask]\n"); return 1; }
  FILE* f = fopen(argv[1], "rb");
  if (!f) { perror("open"); return 1; }
  std::vector<unsigned char> buf(1 << 20);
  size_t n = fread(buf.data(), 1, buf.size(), f);
  fclose(f);
  static Snes_Spc spc;
  if (spc.init()) { fprintf(stderr, "init failed\n"); return 1; }
  const char* err = spc.load_spc(buf.data(), (long) n);
  if (err) { fprintf(stderr, "load: %s\n", err); return 1; }
  spc.clear_echo();
  if (argc > 4) spc.mute_voices(atoi(argv[4]));
  double secs = atof(argv[2]);
  long total = (long) (secs * 32000) * 2;
  FILE* o = fopen(argv[3], "wb");
  std::vector<short> out(4096);
  while (total > 0) {
    long c = total < 4096 ? total : 4096;
    err = spc.play((int) c, out.data());
    if (err) { fprintf(stderr, "play: %s\n", err); return 1; }
    fwrite(out.data(), sizeof(short), c, o);
    total -= c;
  }
  fclose(o);
  return 0;
}
