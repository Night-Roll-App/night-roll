# Free fixtures — real chip files we may redistribute

Real files for import tests (Retro Player plan 2026-12-02-easy-legal-import.md, step 0). Every music file
here is CC0 or MIT; the licence statements were re-read on 2026-12-02 and a copy of each page or licence
file is saved under `licenses/`. Nothing here is a game rip. Do not add a file without a row below.

| File (nsf/) | Title in header | Author | Licence | Source page (saved copy) |
|---|---|---|---|---|
| BattleTheme.nsf | Battle | Ted Kerr (OpenGameArt: Wolfgang_) | CC0-1.0 (page licence field) | opengameart.org/content/8-bit-battle-loop (licenses/opengameart-8-bit-battle-loop.html) |
| Cave.nsf | Cave | Ted Kerr | CC0-1.0 | opengameart.org/content/8-bit-cave-loop (licenses/opengameart-8-bit-cave-loop.html) |
| RPGBattleTheme-Min.nsf | RPGBattleTheme | Ted Kerr | CC0-1.0 | opengameart.org/content/8-bit-rpg-battleencounter-theme (licenses/opengameart-8-bit-rpg-battleencounter-theme.html) |
| victory.nsf | VictoryLoop | Ted Kerr | CC0-1.0 | opengameart.org/content/8-bit-victory-loop (licenses/opengameart-8-bit-victory-loop.html) |
| another new soundtrack.nsf | Spring OST (7 songs) | Aeitia (OpenGameArt: Spring Spring) | CC0-1.0 (the page offers CC-BY 3.0, OGA-BY 3.0, CC0, CC-BY-SA 3.0; we take CC0) | opengameart.org/content/a-few-famitracks, "Spring OST_0.zip" (licenses/opengameart-a-few-famitracks.html) |
| Warlord's Realm.nsf | Warlord's Realm (27 songs) | TechEmporium | MIT — "(C) 2009-2013 by TechEmporium", full notice in licenses/warlords-realm-license.txt (the download's own license.txt) | tilde.club/~techemporium/warlord/ (licenses/techemporium-warlord-page.html; its footer also says "All Rights Reserved" — the licence file in the download is what we rely on) |

All six are plain 2A03 (header byte 0x7B = 0). Warlord's Realm parts 2 and 3 are left out (expansion chips;
part 3 holds two tracks by another author).

sha256:
```
3a324f9bbeb5bff902bb2515290a6d63085836f4588055f38d61ba40982a21d6  another new soundtrack.nsf
b52a06be5410c32f1f3aa0542111d92aef1a5bbbb1092c1d9b21a7f5a1438f61  BattleTheme.nsf
64769a9cb342b878e36d5f382f2c2f5375a08933743d324c2a9524caf9dd2af8  Cave.nsf
0650993d4029b82142f4bb436c7044748a26998ae859f47d5bd858ea85e63ac7  RPGBattleTheme-Min.nsf
ab16cb5ade2677923433d5ffec6ed5725e7707cb34605b30918fc81c286957ed  victory.nsf
7cda935440b2e2f66486354276d72744094129d4fa1d8bac420a90c4d8e52866  Warlord's Realm.nsf
```

Built from those files (2026-12-02):
- `starter-nes.zip` — `starter-nes/Ted Kerr/` (4), `starter-nes/Spring OST/`, `starter-nes/Warlord's Realm/` (+ its license.txt).
- `tree/starter-nes/` — the same, unpacked: what Files makes when that zip is tapped.
- `with-m3u.zip` — the Spring OST file and a playlist naming songs 3, 1, 2 in that order.
- `no-music.zip` (one readme.txt), `empty.zip` (no entries).

## archives/ — 7z and RAR files for the archive import (retro-player#15, 2026-12-18)

Built here from the files above (bsdtar 3.7, `--format 7zip`), so the same licences apply:
- `starter-nes.7z` (LZMA) and `starter-nes-lzma2.7z` (LZMA2) — `tree/starter-nes/` packed: the same files as `starter-nes.zip`.
- `cut.7z` — the first 2,000 bytes of `starter-nes.7z`: a damaged archive.
- `dot-names.7z` — one text file "ゼルダ/01 Überwelt.txt" (the words "not music"), packed as `./…`: UTF-8 names and the ./ prefix.
- `solid-skip.7z` — three 256 KB files of random nibbles (generated here, no content): a solid 7z where skipping an entry breaks later reads.
- `ppmd-small-mem.7z` — the first 60,000 bytes of this repo's own docs/HELP.md, packed by 7-Zip (7zz) with PPMd (order 32, 64 KB of model memory, `-mhc=off`): checks the solid RAR reader's PPM model (tools/rar-solid.mjs) under memory pressure.

From libarchive's own test suite (libarchive 3.7.2, BSD 2-Clause, `licenses/libarchive-COPYING.txt`), renamed:
- `rar4.rar` ← test_read_format_rar.rar · `rar5.rar` ← test_read_format_rar5_compressed.rar · `rar5-stored.rar` ← test_read_format_rar5_stored.rar
- `password-rar4.rar` ← test_read_format_rar_encryption_data.rar · `password-rar5.rar` ← test_read_format_rar5_encrypted.rar · `password-header.7z` ← test_read_format_7zip_encryption_header.7z
- `bad.rar` ← test_read_format_rar_invalid1.rar

Stored RAR 5 files are also built in memory by `tests/helpers/rar-store.mjs` (no RAR tool involved).

sha256:
```
f4de1dd1618c48ca91c8a0f0b0353cba7a26fd7182153de54ba83a8c7007e6fe  bad.rar
c72432d03d35b52a5c0691b8fe26f9a985115511d067c43f29ab8cfc08c72fc4  cut.7z
e646d761ad08e0266ee84ab53fba52e2e99dff03cb6db53c3a07636b853ff9ec  dot-names.7z
6d91af6a1632666d014ea44736074b77a6722c820c8400d14e036f3b6f4538ac  password-header.7z
84ba9afcf0673aab0d1421d931e76a19294b12117483879c4b58598d3d71e83e  password-rar4.rar
72b69a1d5f5757511e683a9207166c60e91ce0846ae446b8b332b085f9e0ba48  password-rar5.rar
6c5307c19208e9427e6f748a3bf261d14f5d00dea36636c9c3be319815210787  ppmd-small-mem.7z
d421b86f6290aefad61b2a36737253b2b30fe27c156bd95abfc230f24fe0307e  rar4.rar
35d75e315d164d2e329afc28f7d844f013271b4fcffd4ddd78efcdd114a383a7  rar5-stored.rar
68f9d7e2662cd5bc5607ba9c6bf1edbf121cf3b08011a7d8643091791750a7c8  rar5.rar
0f7bf982a3aff24739bbab0ce934cd681e0c3675054476cb74e11d4e8bee7e97  solid-skip.7z
0a0d02204390bf03300e0b67b10dc6c0775d20890078bff085f38e99d36a06fb  starter-nes-lzma2.7z
b95f0142d9e572326c53d6a31a395a25562d8752ea3d44a21aa73594860ac509  starter-nes.7z
```

## Format tests (tests/formats.test.mjs; Josh #1935, to-do #1993)

One real-file test per format the Retro Player accepts. Where a file here or in the repo is used:
- `nsf` Cave.nsf, `zip` starter-nes.zip, `7z` starter-nes.7z: the CC0/MIT files above.
- `rar` rar4.rar, `rsn` rar5-stored.rar: libarchive's own BSD-licensed test archives (made-up bytes, no music).
- `nsfe` albums-demo/lantern-keep.nsfe, `gbs` albums-demo/pocket-tides.gbs, `spc` albums-demo/glass-meridian.zip (3 .spc),
  `m3u8` albums-demo/pocket-tides.m3u: OUR demo albums (tools/demo-albums, Josh's songs, ours to ship).
- `mid` albums/starters/*.mid (the starter album already in the repo: Bach, Beethoven, Satie), `m3u` tests/fixtures/m3u/ (text of real playlists, no chip bytes).
- `.rsn` made of real SNES sets: retro-player tools/real-archives-test.mjs (snesmusic.org, fetched).

Game rips are others' music and are NOT committed (tools/no-game-data.mjs). These tests read them from Zophar's Domain
in HTTP ranges (a zip's end, then only the entries needed), cache them in the OS temp folder, and SKIP when offline.
No plainly redistributable (public domain / CC) file of these formats was found; none is vendored:

| Format | Set read (Zophar's Domain, "(EMU)" download) | Files |
|---|---|---|
| vgm, vgz | sega-mega-drive-genesis/atomic-robo-kid | "01 - Main Theme ~ BGM A.vgm" (.vgz = that file gzipped) |
| psf, minipsf, psflib | playstation-psf/aoki-ookami-to-shiroki-mejika-genchou-hishi | 01.psf (a mini naming SLPS01579.psflib), SLPS01579.psflib |
| psf2, minipsf2, psf2lib | playstation2-psf2/atelier-judie-gramnad-no-renkinjutsushi | RPK_00000292.psf2 (a mini), ZZZ_JNA1.psf2lib |
| usf, miniusf, usflib | nintendo-64-usf/super-mario-64 | 04 Opening.miniusf, NUS-NSME-USA.usflib |
| spc (extra, beside our own) | nintendo-snes-spc/4-nin-shougi | 01 Title.spc |
| gbs (extra, beside our own) | gameboy-gbs/alleyway | DMG-AWA.gbs |

.minipsf / .minipsf2 / .m3u8 / .midi / .smf / .kar / .rmi have no files of their own in the wild that differ from the
base format: the same bytes are tested under the alias name (the importer reads the header, not the name).
