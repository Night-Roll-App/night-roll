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
