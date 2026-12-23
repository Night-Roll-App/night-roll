# Night Roll mascots

Josh's picks (Terminal #283–#285, 2026-10-08):

- **The mascot:** #6 in `sprites.json`, the wizard with the note-topped staff. He is the app icon and the
  mark beside NIGHT // ROLL (`tools/brand/make-icons.mjs` draws both from the sprite).
- **His name:** **Nocturno** ("Maybe Nocturno", #285; "For now yes", #286). He was "Maestro" on the
  sketch pages (`mascots.html`, `maestro-poses.*` keep that name as the record of what Josh saw).
- **His companion:** #20 Echo, the bat. Not used in the app yet (ideas: splash, loading, about).
- **High potential:** #1 Ember and #3 Vesper.

Files:
- `sprites.json`: the 20 original sketches as data (24×24 rows plus a palette).
- `sheet.png`: their contact sheet.
- `mascots.html`: the page Josh picked from.
- `maestro-poses.json` / `.png` / `.html`: 10 poses of the wizard with notes, plus the name ideas.

App icons for the native suite (Josh, 2026-10-12; candidates in `app-icons.json` / `app-icons.html`):
- **Night Roll Guitar:** G6, Nocturno with a red electric superstrat (pointy RG-style headstock) where his staff stood ("G6 is killer"). He asked for an electric: "the juxtaposition makes it funny."
- **Night Roll Tuner:** T1, Echo above a tuning fork ("I kind of like T1"; T3 and T4 "are cool" — kept).
- `tools/brand/app-icon-ios.mjs <id> <AppIcon.appiconset dir>` writes the 1024 px icon into an app.

Night Roll Retro Player (Josh, 2026-11-28):
- **Mascot: Spoony the bard** (replaces #12 Lark, whose drawing Josh didn't like; the name nods to "you spoony bard", the drawing is our own). Eight new bard sketches B1–B8 (plus B4a–B4d faces) in `bards.json` / `bards.png` / `bards.html`.
- **Icon: P27** (final) — bard B4d: Spoony with dark hair, a navy cavalier hat with a white plume, playing a gold harp, eyes open and singing; crescent moon and a gold note on the right. Josh prefers the harp to a lute ("easier to draw"). B4's face was redrawn (B4a–B4d) because the wink read as a punched eye. 1024 px: `spoony/P27-1024.png`. Kept as a runner-up: P23 (B1 with headphones, blue striped nightcap, lute), `spoony/P23-1024.png`. Candidates P1–P27 in `player-icons.json` / `.png` / `.html`.
- Every Spoony icon candidate is kept at 1024 px in `spoony/P1-1024.png` … `P27-1024.png`. The drawing scripts are in `tools/brand/spoony/` (`node bards.mjs && node player.mjs && node html.mjs`, run from a scratch folder — they write their outputs to the current directory).

## Dragon king (guitar)

An original dragon king playing electric guitar (Josh, 2026-11-28: "majestic … a dragon king playing guitar"). Our own design — gold spiked crown, swept horns, bat wings, gold belly; nothing from any game's dragon. Candidates D1–D9 at 1024 px in `dragon/`, contact sheet `dragon/dragons.png`/`.html`, pixel data `dragon/dragons.json` (32×32 grid). Rebuild: `tools/brand/dragon/` → `node icons.mjs && node html.mjs` from a scratch folder.

- **Fretworks app icon (Josh 2026-11-28: "we already had the wizard"). Final: D9s** (D9n without the moon — the centred moon read as a white afro at icon size; Josh: "just go with no moon at all"). Before that: D9n** (`dragon-king-D9n-1024.png`) — D9 (D4's violet king, mint eyes, wings spread, red superstrat, D5's moon halo) with a narrow wedge snout (D9j), real arms from D9m (fretting hand on the neck, strumming forearm across the body) and tiny fangs: two 1×2 upper, two 1-px lower. Josh 2026-11-28: "n! looks great".
- Iteration path: D9 → D9a–e (muzzles; "sad dog", "hippo") → D9f–j (narrow snouts) → D9k–m (arms; teeth too big) → D9n–p (tiny teeth).
- Also liked: D5 (black-and-gold, moon halo) and D7 (midnight king on a gold crescent).

## Keywing (piano) and Halloo (chat)

Josh, 2026-12-02: the piano app's mascot is **Keywing** (#4 in `sprites.json`) and NR Chat's is **Halloo** (#14); he asked for more and better versions of each. No pick yet.

- **Night Roll Piano:** P1–P8 in `piano-icons.json` / `.png` / `.html`. P7 is the original sketch; the rest are redrawn on a 32×32 grid (wings spread, at the keys, in flight, close-up, wings up, catching falling note bars, hatchling).
- **Josh likes P2** (#1464): "I like P2 for the piano app. I like the piano underneath and that his wings go up a little bit, but I wish he had feet like in P3, and there are also some music notes in P3 that I really like as well." P9–P14 are P2 with P3's feet and notes (P9 P2 unchanged plus both, P10 standing on the keys, P11 wings higher, P12 three-key wings, P13 sitting on the piano, P14 one foot tapping). Their own sheet: `piano-icons-p2.png`.
- **P14, then P15** (Josh #1465): "P14 is almost perfect. It's just the music note in the bottom right-hand corner that is kind of distorted." P15 is P14 with that note redrawn as a clean beamed pair, nothing else changed. Ready to apply, not installed: `piano/P15-ready/AppIcon.appiconset` and `piano/P15-ready/Mascot.imageset` (copy each over the piano app's `App/Assets.xcassets/`).
- **NR Chat:** C1–C8 in `chat-icons.json` / `.png` / `.html`. C1 is the original sketch; the rest add speech bubbles (calling, bubble from the horn, close-up, inside a bubble, horn only, call and answer, original + bubble).
- **Halloo is not human: his mouth is the horn** (Josh #1460, 2026-12-02, on C1–C8): "In the very original image of him, it looks like the horn is part of his mouth, and he's like some kind of weird Dr. Seuss character. I think that's actually kind of funny, that he's maybe not human, and I think that's even cooler than him being a plump-looking human with a hood and a horn. Like he has a giant horn mouth." C9–C16 draw that: a creature whose face runs out into a long gold horn-snout ending in a bell (C9 the original taken at its word, C10 with a bubble, C11 long S-curve snout, C12 looped snout, C13 close-up, C14 bell facing you, C15 two of them, C16 no hood). Their own sheet: `chat-icons-horn.png`.
- **The horn is the mouth, not the nose, and it is skin** (Josh #1462, on C9–C16): "I like a lot of these ideas, it's just that in some of them it kind of looks like the horn is a nose instead of the mouth, and we need to adjust that. Also make the horn the same colour as the rest of his skin, because it's part of his face. Take a look at that very original image that was created for him (C1). It's a different colour, but it's the idea I was having: imagine if that original image had the same colour." C17–C24 apply both: eyes and a small nose high on the face, the horn growing from the low face with no outline between them, peach skin with a darker underside and a dark bell mouth (C17 the original recoloured only, C18 redrawn, C19 with a bubble, C20 megaphone mouth, C21 long mouth, C22 looped, C23 close-up, C24 bell facing you). Their own sheet: `chat-icons-mouth.png`.
- Each candidate is kept at 1024 px in `piano/P<n>-1024.png` / `chat/C<n>-1024.png`, and as a transparent in-app mascot in `piano/P<n>.imageset/` / `chat/C<n>.imageset/` (copy one over an app's `Mascot.imageset`).
- Rebuild: `node tools/brand/piano/icons.mjs && node tools/brand/piano/html.mjs piano`; `node tools/brand/chat/icons.mjs && node tools/brand/piano/html.mjs chat`.
- Install a pick: `node tools/brand/app-icon-ios.mjs P3 <AppIcon.appiconset dir> piano-icons.json` (third argument = the candidate file; a sprite name works for `sprites.json`, e.g. `Halloo … sprites.json`). `mascot-imageset.mjs <id> <dir> 6 piano-icons.json` does the same for the in-app mascot.

## New apps (ear trainer, drums, sprite editor, game maker)

Josh #1656 (2026-12-18): candidates E1–E4, D1–D4, S1–S4, G1–G4, no pick yet. All on one page: `new-apps-overview.png` / `.html`; rules and the list in `new-apps.md`.

Round 2 (Josh #2065, 2026-12-22): he picked D2 (octopus, drums), S1 (chameleon, sprite editor) and G4 (beaver, game maker); variants D2a–d, S1a–d, G4a–d in `round2-overview.png` / `.html`, listed in `new-apps.md`. Ear trainer: no pick yet.
