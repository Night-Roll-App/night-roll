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
