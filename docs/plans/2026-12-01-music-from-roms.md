# Music straight from ROMs (Josh #1348, Fable advisor, 2026-12-01)

Short answer: realistic for **N64, PS1, PS2** (their music data is self-describing and can be found by shape — generic, fits the no-per-game-hacks rule). **Not** realistic for NES, Game Boy, SNES, Genesis without per-game tables or a whole-game emulator (forbidden / out of scope) — rips stay the route there. Bonus: GBA (MP2k driver) and DS (SDAT) are the best ROM cases of all, but are new systems.

| System | Rip | ROM | Generic from ROM? |
|---|---|---|---|
| NES | NSF: driver + data + init/play header | whole game, banked | No — dozens of drivers, hand-ripped |
| Game Boy | GBS, same idea | whole game | No |
| SNES | SPC: sound-RAM snapshot while a song plays | compressed, uploaded by game code | No — must run the game (VGMTrans also reads SNES only from SPC) |
| Genesis | VGM: logged chip writes | driver families, per-game pointers | No |
| PS1 | PSF | CD image ~700 MB | Yes — SEQ/VAB, AKAO magic (we already scan: `scanMagic`, `scanAKAO`) |
| PS2 | PSF2 | DVD image 1–8 GB | Yes in principle; size is the problem |
| N64 | USF | cart 8–64 MB | Yes for engines we read (`locateEAD`) |

Tools: VGMTrans (zlib — usable with notice), SubDrag N64 tools (per-game offset list; ideas only), seq64, ValleyBell converters (Genesis per-game), emulator VGM logging (BlastEm, MAME `-vgmwrite`) — we already import VGM.

App Store: guideline 4.7 governs apps that offer/run games; an app that only reads music from a file the user picks should not fall under it (advisor's reading, not Apple's ruling). Risk: a reviewer may treat ROM file types as an emulator. Wording: "Open music files and game backups you own. Night Roll includes no game files and does not download or link to any." Keep "ROM" out of store headlines/screenshots. Not legal advice.

What Josh would see vs a rip set: one file = the whole soundtrack; N64 rows "Sequence 12" (no titles, no lengths); PS1 rows get disc file names; jingles/SFX sequences included; N64 songs the game steers live play in their default state.

| Stage | What | Effort | Catch |
|---|---|---|---|
| 1 | N64 ROM (.z64/.n64/.v64), engines we already read | 1–2 weeks | compressed ROMs / other engines → "engine not recognised" |
| 2 | PS1 disc image: walk the file system, scan SEQ/VAB + AKAO | 1–2 weeks | streamed reading on iPad; sequence↔bank pairing heuristic; streamed-audio games yield nothing |
| 3 | PS2 disc image | 1–2 weeks after 2 | multi-GB files; many games stream music |
| Never | NES / GB / SNES / Genesis from ROM | — | needs whole-game emulation or per-game tables |

Sources: https://developer.apple.com/app-store/review/guidelines/ · https://github.com/vgmtrans/vgmtrans · https://www.nesdev.org/wiki/NSF · https://vgmrips.net/wiki/Logging_VGMs · https://github.com/sauraen/seq64 · https://github.com/ValleyBell/MidiConverters · https://developer.apple.com/forums/thread/812910

Default (Q59): not started; after 1.1 ships, build stage 1 (N64) unless Josh says otherwise.
