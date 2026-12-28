// Reference NES / Game Boy render: game-music-emu's Nsf_Emu and Gbs_Emu (LGPL 2.1) -> raw int16 stereo.
// usage: refgme file track(1..) seconds rate out.raw
// Writes the mix, then every voice alone, one after another, each seconds*rate stereo frames; prints the voices' names.
#include "gme.h"
#include <cstdio>
#include <cstdlib>
#include <vector>

static int fail(const char* what, const char* err) { fprintf(stderr, "%s: %s\n", what, err); return 1; }

int main(int argc, char** argv) {
  if (argc < 6) { fprintf(stderr, "usage: refgme file track seconds rate out.raw\n"); return 1; }
  int track = atoi(argv[2]) - 1, rate = atoi(argv[4]);
  long total = (long) (atof(argv[3]) * rate) * 2;
  Music_Emu* emu = 0;
  const char* err = gme_open_file(argv[1], &emu, rate);
  if (err) return fail("open", err);
  gme_clear_playlist(emu);                 // the slot number is the file's own
  gme_ignore_silence(emu, 1);              // keep the silence before the first note
  gme_set_autoload_playback_limit(emu, 0);
  gme_set_stereo_depth(emu, 0);            // no added stereo: a Game Boy's own left and right stay
  gme_equalizer_t eq = {0, 16, 0, 0, 0, 0, 0, 0, 0, 0}; // flat: the plain output pin, no television or speaker
  gme_set_equalizer(emu, &eq);
  int voices = gme_voice_count(emu);
  FILE* o = fopen(argv[5], "wb");
  if (!o) { perror("out"); return 1; }
  std::vector<short> buf(4096);
  for (int v = -1; v < voices; v++) {
    err = gme_start_track(emu, track);
    if (err) return fail("track", err);
    gme_mute_voices(emu, v < 0 ? 0 : ~(1 << v));
    for (long left = total; left > 0;) {
      long c = left < 4096 ? left : 4096;
      err = gme_play(emu, (int) c, buf.data());
      if (err) return fail("play", err);
      fwrite(buf.data(), sizeof(short), c, o);
      left -= c;
    }
    if (v >= 0) printf("%s\n", gme_voice_name(emu, v));
  }
  fclose(o);
  gme_delete(emu);
  return 0;
}
