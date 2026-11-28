# Freely licensed game music in Night Roll's native import formats

Research date 2026-11-28. Web-only; nothing downloaded. Licenses come from the listing pages as fetched. An asterisk means I could not open the page directly (OpenGameArt returned 403), so the claim comes from search snippets. Re-read each page and save a copy of the license text before shipping. This is not legal advice.

## Formats Night Roll imports (from NIGHT-ROLL.md "chip" sections)
| System | Format | Notes |
|---|---|---|
| NES (+ expansion chips; 2A03 channels only) | .nsf (NESM magic), .m3u playlist | single file, many songs |
| Game Boy | .gbs | 0-based track numbers, .m3u per track |
| SNES | .spc | one file per track |
| Genesis / Mega Drive | .vgm / .vgz | per-file |
| PS1 | .minipsf + one .psflib | sequence-based |
| PS2 | .psf2 | streamed render |
| N64 | .miniusf + .usflib | needs the game's own audio bank |

## NES (NSF)
| Title | Author | Format | License | Commercial OK | Attribution | Notes / URL |
|---|---|---|---|---|---|---|
| Warlord's Realm, open-source NES soundtrack | TechEmporium | NSF, NSFe, FTM project files (NSF is a zip download) | "released to the public under the MIT license" and usable in proprietary projects "as long as due credit is given" | Yes | Credit required, form unspecified. MIT also needs the copyright and license notice kept. | Three-part FamiTracker soundtrack. Best verified pick. Copyright line reads "2008-2019 TechEmporium". https://_.tilde.club/~techemporium/warlord/ |
| 8-bit Chiptune series (After The Rain, Car Chase, Danger Streets and others) | shiru8bit (Shiru) | NSF + FTM + FLAC in each zip* | CC-BY 3.0, filed in OGA collection "Audio - Commercial use OK"* | Yes* | Credit "shiru8bit / Shiru" | Authentic FamiTracker NES tracks, good in a screenshot. Individual pages 403'd, so verify. https://opengameart.org/content/8-bit-chiptune-after-the-rain |
| 8 Bit Retro RPG Music Asset Pack | dancramp | WAV only | CC0 | Yes | None | No NSF. Not usable. https://dancramp.itch.io/8-bit-retro-rpg-music-asset-pack |
| NES Shooter Music | SketchyLogic | OGA, CC0*; NSF not confirmed | CC0* | Yes | None | Check the file list. https://opengameart.org/node/28624 |
| DO NOT USE: Book of Awakenings Soundtrack | Capital Prawn (Oak Thielbar) | NSF (VRC6), FTM, MP3 | "Creative Commons BY-NC 4.0" | NO | n/a | Non-commercial. https://capitalprawn.itch.io/book-of-awakenings-soundtrack |
| DO NOT USE: Space Raft NES | raftronaut | ROM + NSF | No license stated; $10 minimum | Unclear | n/a | https://raftronaut.itch.io/space-raft-nes |
| Avoid: Yancharkin NES Chiptunes Pack | yancharkin | MP3/OGG/WAV | CC BY-SA 4.0 | Share-alike risk, no NSF | | https://yancharkin.itch.io/nes-chiptunes-pack |

## Game Boy (GBS)
| Title | Author | Format | License | Commercial OK | Attribution | Notes / URL |
|---|---|---|---|---|---|---|
| Game Boy Music: Vol. -5 | Mute Audio | GBS (29 kB zip), UGE v2, WAV | CC BY-ND 4.0 | Yes, "including commercial ones", with credit | Credit "Mute Audio" | Only found pack with a native .gbs download. ND means no edits or remixes. Showing the unmodified import is fine. A piano-roll display is not obviously a derivative, but ND is the riskiest term here, so get a one-line written OK from the author. https://mute-audio.itch.io/volume-5 |
| Free UGE music pack | BeatScribe | UGE (hUGETracker) only | CC0 | Yes | None | No GBS. You would have to render a GBS via hUGETracker export, which is possible and legal under CC0. https://beatscribe.itch.io/beatscribes-free-uge-music-asset-pack |
| Game Boy Music Pack #1 | Yogi (Tronimal) | UGE | CC BY 4.0 | Yes | Credit | Needs GBS export. https://yogi-tronimal.itch.io/game-boy-music-pack |
| 8-Bit Gameboy Songs Vol 1 | TipTopTomCat | UGE | CC BY-SA 4.0 | ShareAlike, avoid | | https://tiptoptomcat.itch.io/8-bit-gameboy-songs-gb-studio |

## SNES (SPC)
No freely licensed pack distributed as .spc was found.
| Title | Author | Format | License | Commercial OK | Notes / URL |
|---|---|---|---|---|---|
| Super 16-bit Sounds (7 tracks) | Dylann Taylor | WAV/OGG only | CC0 1.0. Author asks you not to redistribute the raw audio as a standalone download. | Yes | Built around the SPC700 but no SPC files. https://dylanntaylor.itch.io/super-16bit-sounds |
| FREE Music Pack 8 / 10 | Retro Indie Josh | WAV/OGG | CC BY 4.0 | Yes, credit | Not SPC. https://retroindiejosh.itch.io/music-pack-8 |
| SNES songs music | phiiraco | Mentions SPC | No license shown | UNCLEAR, do not use | https://phiiraco.itch.io/snes |
| Super MIDI Pak collab | various | includes SPC, paid | No license shown | UNCLEAR, do not use | https://supermidipak.itch.io/super-midi-pak-collab |
Practical route: the SNESGSS and SNES Tracker tools (github.com/KungFuFurby/snesgss, github.com/bazz1tv/snestracker) export .spc. The only legal source today is the author's own music, or a CC0/CC-BY composer who agrees to supply an SPC. Ask Dylann Taylor (CC0) or Retro Indie Josh (CC BY) for SPC exports. Josh could also compose a short original SPC himself with SNESGSS (the cleanest answer).

## Genesis / Mega Drive (VGM)
| Title | Author | Format | License | Commercial OK | Attribution | Notes / URL |
|---|---|---|---|---|---|---|
| Free VGMs (main pack + 2 expansions, ~436 MB) | Safety Stoat Studios | .vgm + .wav + .dmf source (also a .bin jukebox ROM) | "CC0-licensed music"; page says use "for whatever you want" | Yes | None | Best Genesis pick. Native VGM, real YM2612, loops. Page has no license file, so screenshot the page. https://safetystoatstudios.itch.io/free-vgms |
| Public Domain Game Music albums | iamoneabe | "about 80 VGM tracks"; exact file type unstated (vgm tag; zips on OGA) | "ALL TRACKS ARE CREATIVE COMMONS ZERO / PUBLIC DOMAIN", "no credits needed" | Yes | None | Verify files are really .vgm. https://iamoneabe.itch.io/public-domain-vgm |
| Music Pack 9: Genesis | Retro Indie Josh | audio files | CC BY 4.0 per search; the page also says free for commercial | Yes | Credit | Likely WAV/OGG, not VGM. https://retroindiejosh.itch.io/music-pack-9 |
| Avoid | GenesisDoes tracks ("credit in your mods") unclear commercial; OGA "cyberpunk genesis full album" CC-BY-SA 3.0; Gun Nac MD tunes (Epilis) is a fan remake with no license | | | | |

## PS1 (PSF / minipsf), PS2 (PSF2), N64 (miniusf)
No freely licensed originals exist as PSF/PSF2/USF files. Those formats are rips of a commercial game's own sound driver or ROM. Homebrew PS1 (PSn00bSDK) and N64 (libdragon) games rarely ship sequenced music in these driver formats. Leads checked and rejected:
- ps_xmplay (github.com/Dobby233Liu/ps_xmplay): its 0BSD license covers the author's code only. Sony/SN Systems code in it is excluded, and the music is a SpongeBob game's. Not usable.
- Free PS1-style packs (Vinyl Ribbon Sound mini pack CC BY 4.0; elevchyt jungle pack CC BY 4.0; Lufus PSX Vibes): plain WAV/MP3, no PSF.
- "Ocarina of Nice" N64-style soundtrack (kbrecordzz.itch.io, CC0*): MP3 only.
Options: (a) show these three systems in screenshots with Josh's own original songs, or with no game audio (UI only); (b) have a composer build an original sequence, which is a large project; (c) get written permission from a rights holder. Do NOT use ripped commercial soundtracks (FFX, Zelda and the like) in the App Store listing.

## Best pick per system
- NES: Warlord's Realm (MIT, NSF/NSFe, credit TechEmporium). Second: Shiru's OGA NSF tracks (CC-BY 3.0).
- Game Boy: Mute Audio "Game Boy Music: Vol. -5" (CC BY-ND 4.0, native GBS). Safer-licensed alternative: BeatScribe UGE (CC0) exported to GBS.
- SNES: none native. Commission or make an original SPC; or CC0 Dylann Taylor if he supplies SPC.
- Genesis: Safety Stoat "Free VGMs" (CC0, native .vgm). Second: iamoneabe (CC0).
- PS1 / PS2 / N64: none. Use original or no content.

## Apple guideline points (https://developer.apple.com/app-store/review/guidelines/)
- 4.7: "retro game console and PC emulator apps can offer to download games" and "You are responsible for all such software offered in your app". The app is not an emulator that runs games, but it does run emulation cores to capture music. Be ready to explain that nothing is bundled and users import their own files. 4.7.1 to 4.7.5 (filtering, index of software, age rating) apply if reviewers treat the import as offering downloadable software. The app does not run games, so a clear reviewer note helps.
- 5.2: "Make sure your app only includes content that you created or that you have a license to use." 5.2.1: "Don't use protected third-party material such as trademarks, copyrighted works ... without permission". This covers screenshots, preview video and app icon. Do not show game titles, logos, or ripped commercial songs in marketing.
- 5.2.3: no facilitating illegal file sharing or downloading media from third parties. Do not link to Zophar or VGMRips rips from in-app or in marketing.
- Marketing hygiene: keep license pages archived; add attribution text in the app credits and the listing description; do not imply endorsement by the artists.
