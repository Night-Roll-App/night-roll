# Mascots for the new apps

Josh #1656 (2026-12-18): every new app needs a mascot. Candidates for four apps, 3–4 each, for him to pick from:

| App | Story | Ids | Folder |
|---|---|---|---|
| Ear trainer (`Night-Roll-App/ear-trainer`) | nr#13 | E1–E4 | `ear/` |
| Drums (`night-roll-drums`) | nr#8 | D1–D4 | `drums/` |
| Sprite editor (`sprite-editor`) | nr#14 | S1–S4 | `sprite-editor/` |
| Retro game maker (no repo yet) | nr#15 | G1–G4 | `game-maker/` |

The ids restart per app (the guitar's G1–G8 in `app-icons.json` and the dragons' D1–D9 live in other files);
inside each folder they are unique. All four sets side by side: `new-apps-overview.png` (and `.html`).

## Family rules (taken from the existing sets, followed by every new candidate)

Studied: `sprites.json` / `sheet.png` (the 20 originals), `app-icons.png` (Nocturno G1–G8, Echo T1–T4),
`piano-icons*.png` (Keywing), `chat-icons-mouth.png` (Halloo), `dragon/dragons.png`, `bards.png` (Spoony).

1. **Grid.** 32×32, the grid of every redraw since the dragon king (24×24 was the first sketches). One sprite
   pixel is one cell; nothing is drawn at a half cell.
2. **Outline.** A 1-px outline in ink `#080B16` around the whole silhouette (the kit's `outline()`), and ink for
   inner lines that must read: eyes, mouths, the gaps between keys or drum hoops. No anti-aliasing, no dithering.
3. **Shading.** Flat fills. Each material gets a base and at most one darker shade (fur `f`/`F`, wood, metal) and
   sometimes one light. Light from the upper left: the shade goes on the outer/lower edge.
4. **Palette.** The kit's shared colours first (`tools/brand/piano/kit.mjs` `C`): gold `#E4C36A` for music and
   magic (notes, stars, crowns, lit keys), white `#E8ECF8`, sky `#7FA8F5` for sound and air, violets and night blues
   for nocturnal creatures, red `#E0243A` for instruments. A creature brings its own 2–4 colours, warm on the night
   background. Gold is the brand accent in every set; never more than about a tenth of the sprite.
5. **Faces.** Front or three-quarter, big head, small body (chibi), eyes as dark 2×2 or 3×3 blocks with one white
   glint, or gold eyes on a dark creature (Echo, the dragon king). Friendly, never menacing.
6. **One idea per icon.** A creature plus one prop that names the app (Echo + tuning fork, Keywing + keys,
   Nocturno + guitar). At most two small gold notes or marks as decoration. It must read at 60 px.
7. **Framing.** On the app floor `#0D1120`, sprite at the largest whole scale inside 80% of the icon:
   1024 px icon = 25× (800 px sprite, 112 px margin), exactly as `tools/brand/app-icon-ios.mjs`.
8. **Scaling.** Whole multiples, nearest neighbour, never smoothed or redrawn (style guide). The in-app mascot is
   the transparent sprite at 6× (192 px, Tuner's size) in `<id>.imageset/`.
9. **Original.** Our own designs; nothing traced from a game's character.

## Candidates

Ear trainer: Echo the bat already holds the "best ears" slot (Tuner), so these are other famous listeners.

- **E1 Noct, barn owl** (sketch #16 Noct redrawn as a barn owl): heart-shaped face disc, the best-hearing bird; sound arcs.
- **E2 Fennec fox**: the biggest ears for its size of any canid, a note between them.
- **E3 Rabbit**: tall ears up, one turned toward a note.
- **E4 Greater wax moth**: the best hearing ever measured in an animal (up to 300 kHz); feathery antennae, sound arcs.

Drums:

- **D1 Thump** (sketch #13 redrawn): the little squire with the war drum.
- **D2 Octopus**: eight arms, so a stick in every one, over a drum.
- **D3 Gorilla**: on a big floor tom, sticks up.
- **D4 Woodpecker**: nature's drummer, clinging to a floor tom like a tree trunk, beak on the shell.

Sprite editor:

- **S1 Chameleon**: changes colour; its body is a patchwork of palette squares, a pixel brush in its tail.
- **S2 Coda** (sketch #18, the cat) in a beret with a palette and pixel brush.
- **S3 Peacock**: the tail fan is a palette of colour swatches.
- **S4 Snail**: its shell is a pixel grid; it leaves a trail of pixels.

Retro game maker:

- **G1 Hoard** (sketch #2 redrawn): the little dragon curled around a game cartridge.
- **G2 Robot**: a tiny builder bot with a game pad.
- **G3 Mimi** (sketch #19): the treasure chest, open, with game blocks and a star inside.
- **G4 Beaver**: the builder, in a gold hard hat, stacking level blocks.

Rebuild: `node tools/brand/ear/icons.mjs`, `drums/icons.mjs`, `sprite-editor/icons.mjs`, `game-maker/icons.mjs`
(each writes its folder: `icons.json`, `icons.png`, `icons.html`, `<id>-1024.png`, `<id>-180.png` (5×), `<id>-120.png` (3×), `<id>.imageset/`),
then `node tools/brand/new-apps-overview.mjs`. Install a pick:
`node tools/brand/app-icon-ios.mjs E2 <AppIcon.appiconset dir> ear/icons.json`.

## Round 2 (Josh #2065, 2026-12-22)

Josh picked three to develop: **D2** octopus for drums ("grumpy and theatrical", in the spirit of a stage-villain
octopus from an old RPG but clearly our own: no purple, no beak mouth, its own props), **S1** chameleon for the
sprite editor (it changes colour), **G4** beaver for the game maker (holding a game controller, bricks or a
game-world prop beside him). Ear trainer: no pick yet. Same 32×32 rules as above; ids are the pick plus a letter.
All on one page, each row led by the round-1 drawing: `round2-overview.png` (and `.html`).

Drums (`drums/round2/`):

- **D2a Grump at the snare**: coral, scowling, two sticks raised, two striking, four arms curled under the drum.
- **D2b The diva**: teal, tilted top hat, lids half shut in scorn, a stick flourished high over a bass drum.
- **D2c Solo fury**: orange, gritted teeth and a sweat drop, crash cymbals either side.
- **D2d The maestro**: navy, gold monocle and red bow tie, glaring over a copper kettle drum, stick raised like a baton.

Sprite editor (`sprite-editor/round2/`):

- **S1a Mid-change**: colour bands sweep from tail to head; the tongue reaches for a gold pixel.
- **S1b The painter**: a pixel brush in its curled tail; the half it has painted is a grid of colour pixels.
- **S1c On the palette**: standing on an artist's palette, turning the colours of the paints under it.
- **S1d Half-drawn**: head end finished, tail end still loose pixels; the tongue holds the pixel cursor.

Game maker (`game-maker/round2/`):

- **G4a Builder at play**: game pad in his paws, beside a brick tower topped by a star block.
- **G4b On the ground row**: sitting on a platform level's brick floor, a coin and a floating block above.
- **G4c Hard hat and flag**: round 1's gold hard hat, the pad, the level's goal flag on a brick.
- **G4d At the TV**: beside a little TV showing the level he is making.

Rebuild: `node tools/brand/drums/round2.mjs`, `sprite-editor/round2.mjs`, `game-maker/round2.mjs` (each writes
`<app>/round2/` in the same shape as round 1), then `node tools/brand/round2-overview.mjs`. Install a pick:
`node tools/brand/app-icon-ios.mjs D2a <AppIcon.appiconset dir> drums/round2/icons.json`.
