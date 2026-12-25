// Which clef the player of a part reads (to-do #3179), from the track's
// instrument: the General MIDI program of its sound, else its name. The iPad's
// PartClef.swift is the same table; both are held to tests/fixtures/clefs.json.
// Nothing is transposed: an octave is written in the clef (the small 8 below),
// so the page always shows what sounds. Pure.

// The clefs a staff can have. top: the note on the top line, in diatonic steps
// from C-1 (every way from a pitch to its place and back goes through it);
// vex/octave: VexFlow's clef and its 8 below; rest: where a rest's key stands;
// xml: MusicXML's <clef>, where <pitch> stays the sounding one.
const G = "<sign>G</sign><line>2</line>", F = "<sign>F</sign><line>4</line>", DOWN = "<clef-octave-change>-1</clef-octave-change>";
export const CLEFS = {
  treble: {vex: "treble", octave: 0, top: 38, rest: "b/4", xml: G},
  bass: {vex: "bass", octave: 0, top: 26, rest: "d/3", xml: F},
  alto: {vex: "alto", octave: 0, top: 32, rest: "c/4", xml: "<sign>C</sign><line>3</line>"},
  treble8: {vex: "treble", octave: -1, top: 31, rest: "b/4", xml: G + DOWN},
  bass8: {vex: "bass", octave: -1, top: 19, rest: "d/3", xml: F + DOWN},
  percussion: {vex: "percussion", octave: 0, top: 38, rest: "b/4", xml: "<sign>percussion</sign><line>2</line>"},
};

// null: read by height, as a synth, a piano, a harp or an ensemble is.
export function clefOfProgram(p) {
  const is = (...list) => list.some(x => Array.isArray(x) ? p >= x[0] && p <= x[1] : p === x);
  return is([24, 31], 105) ? "treble8"             // guitars, banjo
    : is([32, 39], 43) ? "bass8"                       // double bass, bass guitars, synth basses
    : is(41) ? "alto"                              // viola
    : is(42, 47, 57, 58, 70) ? "bass"              // cello, timpani, trombone, tuba, bassoon
    : is(40, 110, [52, 54], 56, 59, 60, [64, 69], [71, 79]) ? "treble" // violin, fiddle, voices, trumpets, horn, saxes, woodwinds
    : null;
}
// The first that fits. A bass clarinet or a bass voice is no bass; a "Bass guitar" is no guitar.
const NAMES = [
  ["bass (clarinet|sax\\w*|flute|oboe|voice|vocals?|singer|drum)|bari(tone)?( sax\\w*)?", null],
  ["trombones?|tubas?|euphonium|(contra)?bassoons?|timpani|(violon)?cell[oi]s?", "bass"],
  ["violas?", "alto"],
  ["(contra)?bass(es)?", "bass8"],
  ["guitars?|gtr|banjo", "treble8"],
  ["violins?|fiddle|flutes?|piccolo|oboes?|english horn|clarinets?|recorders?|sax\\w*|trumpets?|cornet|horns?|vocals?|vox|soprano|alto|tenor|choir", "treble"],
].map(([words, clef]) => [new RegExp("(^|[^a-z])(" + words + ")(?![a-z])", "i"), clef]);
export function clefOfName(name) {
  const hit = NAMES.find(([re]) => re.test(name || ""));
  return hit ? hit[1] : null;
}
// The sampled voices (audio/voices.js SF_VOICES) as General MIDI programs; one that is not here is read by height.
const VOICE_PROGRAM = {"sf-guitar": 24, "sf-steel": 25, "sf-eguitar": 27, "sf-banjo": 105, "sf-abass": 32, "sf-ebass": 33,
  "sf-violin": 40, "sf-viola": 41, "sf-cello": 42, "sf-contrabass": 43, "sf-flute": 73, "sf-piccolo": 72, "sf-clarinet": 71, "sf-oboe": 68,
  "sf-altosax": 65, "sf-tenorsax": 66, "sf-trumpet": 56, "sf-trombone": 57, "sf-horn": 60, "sf-tuba": 58, "sf-choir": 52};
// The app's own waves and synth patches: no instrument a player reads for.
const SYNTH = /^(square|square25|square12|triangle|nesTri|sine|sawtooth|piano|pluck|strings|organ|bell)$|^patch:/;

// What the track's sound says it is, whatever its name; the name where the
// sound says nothing (none chosen, a game's, a soundfont's). null = by height.
export function clefOfTrack(tr) {
  const v = tr.voice;
  if (v && v !== "auto") return v.startsWith("sf-") ? clefOfProgram(VOICE_PROGRAM[v]) : SYNTH.test(v) ? null : clefOfName(tr.name);
  // the file's own programs, on the channel of the first note; one that changes between two clefs is read by height. A capture's (tr.inst)
  // count the game's own sounds, not General MIDI's
  const ch = tr.notes.length ? tr.notes[0].ch : null;
  const own = tr.inst != null || ch == null ? [] : (tr.ctl || []).filter(e => e.c === "pg" && e.ch === ch).map(e => clefOfProgram(e.v));
  return !own.length ? clefOfName(tr.name) : own.every(c => c === own[0]) ? own[0] : null;
}
// The clef of a part. average: how high its notes are, null = none yet. A part
// far out of its clef is read by height: a bass voice, a cello solo up high.
export function partClef(tr, average) {
  const own = clefOfTrack(tr);
  if (average === null) return own || (/tri|bass/i.test(tr.name || "") ? "bass" : "treble");
  if (own && !(own === "treble" && average < 53) && !(own === "bass" && average > 67)) return own;
  return average < 58 ? "bass" : "treble";
}
