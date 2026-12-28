import { S } from "../state.js";
import { sysWord } from "../systems.js";
import { openConnectSheet } from "./connect.js";
import { CONNECT_PROVIDERS, connectProviderById } from "./connect-providers.js";
import { askAt, askLandTick, askBarLen, askBeatsPerBar, askFirstBar, askFrameArgs, askPosText, askHoldGrid, askBarsCount } from "../model/grid.js";
import { tickToSec } from "../midi/parse.js";
import { play } from "../audio/transport.js";
import { stop } from "../audio/transport.js";
import { seamStart, seamArm, seamLeave, loopSeamSpans } from "../audio/transport.js";
import { seamParsePos, seamSpansText } from "../audio/seam.js";
import { jumpToTick } from "../input/gestures.js";
import { jumpBarCap } from "../input/gestures.js";
import { playerSeek, playerSongLen, fmtClock, playerFavSet, playerListAdd, playerPlayList, playerPlaylistsOpen, playerBar, playerListCount } from "../player/player.js";
import { listsLoaded, listsSorted, listById, listNameCheck, listCreate } from "../player/lists.js";
import { PLAYER, SIMPLE_AI } from "../edition.js";
import { editUndoPop } from "../ui/note-editor.js";
import { editRedoPop } from "../ui/note-editor.js";
import { editorFollowSelection } from "../ui/note-editor.js";
import { drawImpl as draw } from "../ui/chrome.js";
import { askWritableGate } from "./tools.js";
import { askDrummer } from "./tools.js";
import { askBassist } from "./tools.js";
import { askWritePart } from "./tools.js";
import { askEditNotes } from "./tools.js";
import { askAddAnnotation } from "./tools.js";
import { askEditAnnotation } from "./tools.js";
import { askDeleteAnnotation } from "./tools.js";
import { askSongNote } from "./tools.js";
import { askPublishSong } from "./tools.js";
import { askListSongs } from "./tools.js";
import { askReadSong } from "./tools.js";
import { askReadNotes } from "./tools.js";
import { askReadBars } from "./tools.js";
import { askWriteNotes } from "./tools.js";
import { askCopyBars } from "./tools.js";
import { stemsSplitOpenSong, STEMS_MODELS, STEMS_DRUMS, STEMS_PRESETS } from "../import/stems.js";
import { exportReqFromWords, runExportRequest } from "../session/export-score.js";
import { audioStemsStart } from "../session/export-audio.js";
import { sunoOpen, sunoRefusal } from "../session/suno.js";
import { askFindTrackIndex } from "./tools.js";
import { askInsertBars } from "./tools.js";
import { askDeleteBars } from "./tools.js";
import { askSongPath } from "./tools.js";
import { askSetTrack } from "./tools.js";
import { askSetEffects } from "./tools.js";
import { askAddTrack } from "./tools.js";
import { askDeleteTrack } from "./tools.js";
import { askHearSound } from "./tools.js";
import { askMarkDrums } from "./tools.js";
import { askSelectTrackNotes } from "./tools.js";
import { askHideDrumTracks } from "./tools.js";
import { askSongVersion } from "./tools.js";
import { askGroupTracks, askShowGroup } from "./tools.js";
import { askView } from "./tools.js";
import { askKeepThat } from "./tools.js";
import { askRecordAudio } from "./tools.js";
import { askAlbum } from "./tools.js";
import { askSongFile } from "./tools.js";
import { askSetPref } from "./tools.js";
import { LINK_SONGS } from "../platform/base.js";
import { draftDirtyState } from "../ui/chrome.js";
import { songTitleOfImpl as songTitleOf } from "./context.js";
import { askStoreKey } from "./sheet.js";
import { askStore } from "./bridge.js";
import { askShotDisplayText } from "./shots.js";
import { coachCurrent } from "../model/coach-comments.js";
import { COACH_ENABLED } from "../model/coach-comments.js";
import { coachLine } from "../model/coach-comments.js";
import { coachImportText } from "../ui/coach-sheet.js";
import { countUsage } from "../platform/usage.js";
import { cloudPlugin, cloudSetOn, cloudRefresh, cloudReport, cloudStatusLine, cloudRowsRefresh, cloudDownloadAll } from "../player/cloud.js";
import { coversOn, coversSetOn, coversScan, coversLine, coverRegionSet, coversStart } from "../player/covers.js";

// ---- act: the one Ask tool every app action lives behind (docs/ai-parity.md
// §2; batch 1 of §5). Josh, #435: the menu sent with every message must not
// grow with each feature, and "go to bar 13 and play" must cost one short
// reply, not three. ASK_ACTIONS is the source of truth: the tool's
// description is ONE index line per action, built from it in name order, so
// the menu is byte-identical every message (prompt caches and small local
// windows both want that — a test pins it); an action's full text goes out
// only on demand (help) or in the error of a rejected call, so a wrong guess
// costs the one round help would and a right guess costs nothing.
//
// To add an action, push ONE entry: {name, args, gloss, spec, example, say,
// quiet?, song?, run(a) → one line}. The index, help, the errors, the
// general-chat variant, the Help sheet's "AI commands" rows
// (tools/build_ask_help.mjs) and the tests' stability pin all follow from it.
//   args    terse arg names for the index line ("bar beat?"; ? = optional)
//   gloss   3–6 words for the index line
//   spec    the full text, sent on demand: args, rules, what it answers
//   example one spoken phrase for the Help sheet; say = how to phrase it
//   quiet   navigation/playback/view: when every item of a call is quiet and
//           succeeds, the result line IS the reply (the AI library's {final}
//           protocol, vendor/ai/web/backends.js aiToolFinal) — no second
//           model round. Edits and questions are answered by the model.
//   song    default true = needs the open song; left out of the general
//           chat's index and refused there.
//   player  true = the Retro Player's own: offered only in that edition (the
//           Help page still lists it); the site's menu never pays for it.
//   ipadOnly true = the iPad app's own: never offered, run or listed in Help
//           here; tools/dump-ask-actions.mjs hands it to the iPad app.
//   run(a)  throws to reject (the model reads the message, then the spec);
//           returns a short factual line (Learning mode is the law: facts,
//           never a key, chord, meter or verdict). An action that edits
//           goes through askWritableGate() and lands ONE undo step.
// The registry runs without any model: runActions(items) (docs/ai-parity.md
// §7 — a cheap dispatcher model or a no-model fast path calls the same door).
const ASK_ACT_HEAD = "Do things in the app — one or several actions in ONE call, in order; it stops at the first failure and says which. Only what the user asked in THIS message, never on your own initiative. A call of only go_to/play/stop/select/open_song ends your turn: the app shows its result line. Actions (name args — what it does; ? = optional):";
const ASK_ACT_FOOT = "A rejected call's error carries that action's full text; so does help {name}. E.g. {\"do\":[{\"action\":\"go_to\",\"bar\":13},{\"action\":\"play\"}]}";
export const ASK_ACTIONS = [
  {name: "go_to", args: "bar beat?", gloss: "move the cursor there, scrolled into view", quiet: true,
   example: "Go to bar 13.", say: "Say the bar, and a beat if you mean one (\"bar 13 beat 3\").",
   spec: "go_to {bar, beat?}: moves the cursor to that bar (beat 1 unless given; fractions allowed) and brings it into view; while playing, playback restarts from there. bar counts on the ruler (bar 0 = the pickup, when the song has one), beat is the counted beat of the declared meter.",
   run(a) {
     const r = askActBarBeat(a, "bar", "beat", jumpBarCap());
     jumpToTick(r.tick);
     return "cursor at " + r.label;
   }},
  {name: "play", args: "from_bar? beat?", gloss: "play from the cursor, or from a bar", quiet: true,
   example: "Play from bar 17.", say: "\"Play\" alone plays from the cursor; name a bar (and beat) to start there.",
   spec: "play {from_bar?, beat?}: starts playback from the cursor, or from from_bar (beat 1 unless given). Sound must have been unlocked by one tap on Play this session — before that it answers with that ask instead of failing silently.",
   run(a) {
     if (!S.audio) throw new Error("sound isn't unlocked yet — the browser only starts audio from a tap: tap Play once, then ask again");
     let tick = S.playCursor, label = askActPosText(tick);
     if (askActGiven(a.from_bar)) { const r = askActBarBeat(a, "from_bar", "beat", askBarsCount()); tick = r.tick; label = r.label; }
     if (S.playing) stop();
     // not awaited, like the ▶ button: play() can sit for seconds behind a console
     // render or a sampled voice still decoding (its own status lines say so),
     // and the reply is the intent — a stop in the SAME call is nonsense anyway
     play(tickToSec(S.song, tick), {fromHere: true, noCountIn: true}).catch(() => {});
     return "▶ playing from " + label;
   }},
  {name: "seek", args: "at", gloss: "jump to a time in the song (the Retro Player's scrubber)", quiet: true,
   example: "Skip to 1:30.", say: "Say a time (\"1:30\", \"45 seconds\") or a share of the song (\"halfway\" = 50%).",
   spec: "seek {at}: moves the playhead to a time in the song, like dragging the scrubber at the bottom of the Retro Player: \"m:ss\", seconds (90), or a percent of the song's length (\"50%\"). While playing, playback continues from there; paused, ▶ resumes there. Clamped to the song's length.",
   run(a) {
     if (!S.song) throw new Error("no song is open");
     const len = playerSongLen(), v = String(a.at === undefined ? "" : a.at).trim();
     let sec;
     const mmss = /^(\d+):([0-5]?\d(?:\.\d+)?)$/.exec(v), pct = /^(\d+(?:\.\d+)?)\s*%$/.exec(v);
     if (mmss) sec = +mmss[1] * 60 + +mmss[2];
     else if (pct) sec = Math.min(100, +pct[1]) / 100 * len;
     else if (v !== "" && Number.isFinite(+v)) sec = +v;
     else throw new Error("at must be \"m:ss\", seconds, or a percent like \"50%\"");
     playerSeek(sec);
     return "at " + fmtClock(S.player.pausedAt) + (len ? " of " + fmtClock(len) : "");
   }},
  {name: "play_seam", args: "spans? bars? set? off?", gloss: "loop a seam: one span then the next, over and over", quiet: true,
   example: "Play the loop seam.", say: "\"Play the loop seam\" for the tail before the jump and the head after it; or name two spans (\"bars 25.1 to 27.3, then 3.1 to 5.1\"); \"set the loop seam, don't play\" only marks it on the ruler; \"clear the seam\" removes it.",
   spec: "play_seam {spans?, bars?, set?, off?}: plays the spans back to back with no gap, in order, forever — the way to hear a loop's join. spans = [{from, to}, …] in the ruler's bar.beat (\"25.1\" = bar 25 beat 1; to is where it stops, e.g. {\"from\":\"25.1\",\"to\":\"27.3\"},{\"from\":\"3.1\",\"to\":\"5.1\"}). No spans = around the song's loop: point: bars (default 2; \"three bars each side\" = 3) before the jump point, then the return point and the same number after it (refused when the song has no loop: point). set: true only marks the spans on the ruler (what the ⟲ button does) — nothing plays until Play. The seam stays set through stop; off: true clears it and stops. Playing needs sound unlocked by one tap on Play this session.",
   run(a) {
     if (askActTruthy(a.off)) { const had = !!S.seam; seamLeave(true); return had ? "seam off" : "no seam was on"; }
     const [bt, qt, T0] = askFrameArgs(); // the ruler's frame: the pickup frame, or a capture's own beat
     let spans;
     if (askActGiven(a.spans) && askActGiven(a.bars)) throw new Error("bars only applies to the loop's seam — with named spans, put the length in the spans");
     if (askActGiven(a.spans)) {
       if (!Array.isArray(a.spans) || !a.spans.length) throw new Error("spans must be a list of {from, to}, e.g. [{\"from\":\"25.1\",\"to\":\"27.3\"},{\"from\":\"3.1\",\"to\":\"5.1\"}]");
       spans = a.spans.map((s, i) => {
         const px = seamParsePos(s && s.from, bt, qt, T0), py = seamParsePos(s && s.to, bt, qt, T0), x = px === null ? null : Math.round(px), y = py === null ? null : Math.round(py);
         if (x === null || y === null) throw new Error("span " + (i + 1) + ": from and to are ruler positions like \"25.1\" (bar.beat, counted beat of the declared meter)");
         if (y <= x) throw new Error("span " + (i + 1) + ": to must be after from");
         if (x >= S.songEndTick) throw new Error("span " + (i + 1) + " starts past the end of the song (" + askBarsCount() + " bars)");
         return {a: x, b: Math.min(y, S.songEndTick)};
       });
     } else {
       const nb = askActGiven(a.bars) ? a.bars : undefined;
       if (nb !== undefined && !(typeof nb === "number" && nb >= 0.25 && nb <= 64)) throw new Error("bars is how many bars each side of the jump, e.g. 3");
       spans = loopSeamSpans(nb, askBarLen());
       if (!spans) throw new Error("this song has no loop: point to take the seam of — name the spans instead");
     }
     const kind = askActGiven(a.spans) ? "pair" : "loop";
     if (askActTruthy(a.set)) { seamArm(spans, kind); return "⟲ seam set, not playing: " + seamSpansText(spans, bt, qt, T0); }
     if (!S.audio) throw new Error("sound isn't unlocked yet — the browser only starts audio from a tap: tap Play once, then ask again");
     seamStart(spans, kind).catch(() => {}); // not awaited, like play: it can sit behind a console render
     return "⟲ seam: " + seamSpansText(spans, bt, qt, T0) + ", over and over";
   }},
  {name: "stop", args: "", gloss: "stop playback", quiet: true,
   example: "Stop.", say: "Just that.",
   spec: "stop {}: stops playback; the cursor stays where it stopped.",
   run() {
     const was = S.playing;
     stop(); // a loop seam stays set (play_seam off clears it)
     return (was ? "■ stopped at " : "already stopped — cursor at ") + askActPosText(S.playCursor);
   }},
  {name: "select", args: "from_bar to_bar? cycle? clear?", gloss: "ruler selection; ▶ loops it unless cycle: false", quiet: true,
   example: "Loop bars 5 to 12.", say: "Say the first and last bar; \"select\" instead of \"loop\", or \"no cycle\", marks them without looping; \"clear the selection\" drops it.",
   spec: "select {from_bar, to_bar?, cycle?, clear?}: selects whole bars on the ruler, from_bar..to_bar inclusive (to_bar omitted = that one bar; bar 0 = the pickup, when the song has one). cycle defaults to true — Play loops the selection, like a drag on the ruler; cycle: false only marks the range (the context block then follows it). clear: true drops the selection.",
   run(a) {
     if (askActTruthy(a.clear)) { const had = !!S.rangeSel; S.rangeSel = null; editorFollowSelection(); draw(); return had ? "selection cleared" : "no selection to clear"; }
     const nBars = askBarsCount();
     const from = askActInt(a.from_bar, "from_bar", askFirstBar(), nBars, nBars); // bar 0 = the pickup, selectable while one exists (#1192 §4)
     const to = askActGiven(a.to_bar) ? askActInt(a.to_bar, "to_bar", from, nBars, nBars) : from;
     const cycle = askActGiven(a.cycle) ? askActTruthy(a.cycle) : true;
     S.rangeSel = {a: askLandTick(from), b: Math.round(askAt(to + 1)), cycle}; // the ruler's lines, as a drag on it lands; bar 0 starts before the song: the span begins at tick 0
     editorFollowSelection(); // a docked annotation window follows it, as it follows a ruler drag
     draw(); // drawImpl persists the selection per song (rangeSelPersist), as a ruler drag does
     return "selected bar" + (from === to ? " " + from : "s " + from + " through " + to) + (cycle ? " — ▶ loops them" : "");
   }},
  {name: "undo", args: "steps? redo?", gloss: "undo the last edit(s); redo: true redoes", quiet: false,
   example: "Undo that.", say: "\"Undo the last three\" for several; \"redo\" to redo.",
   spec: "undo {steps?, redo?}: undoes the last edit step (steps = how many, default 1) and says what each one was; redo: true redoes instead. Only on an editable song.",
   run(a) {
     const gate = askWritableGate();
     if (gate) throw new Error(gate);
     const redo = askActTruthy(a.redo);
     const steps = askActGiven(a.steps) ? askActInt(a.steps, "steps", 1, 50) : 1;
     const stack = redo ? S.editRedo : S.editUndo;
     if (!stack.length) return redo ? "nothing to redo" : "nothing to undo";
     const done = [];
     for (let i = 0; i < steps && stack.length; i++) { const e = stack[stack.length - 1]; if (redo) editRedoPop(); else editUndoPop(); done.push(askUndoDescribe(e, redo)); } // the redo stack holds INVERTED entries (invertEdit): describe them flipped back
     return (redo ? "redid: " : "undid: ") + done.join("; ") + (done.length < steps ? " (the history ended there)" : "");
   }},
  {name: "edit_notes", args: "op from_bar to_bar|section tracks + op's own", gloss: "bulk-edit existing notes over bars + tracks (one undo): delete quantize velocity split join divide dedupe transpose move copy to_track shape",
   example: "Delete the notes on pulse 1 in bars 5 and 6.", say: "Say the op, the bars (or a section label) and the track(s) by name. Delete, quantize (grid \"1/16\", strength — default a hard snap), velocity (vel: 80, or +10/-10), split (at_bar/at_beat, else in half), join, divide (into: N), dedupe; \"move bars 9 to 12 on pulse 2 up an octave\" (transpose: semitones and/or octaves, or scale_steps in your declared key — no key declared, no in-key move); \"move it two beats later\" (move: bars/beats, negative = earlier); \"copy the pulse 1 line in bar 3 to pulse 2, an octave down\" (copy: at_bar, at_beat, to_track, semitones/octaves; labels: true brings the chord, section and text annotations over those bars along, chord labels shifted with the notes, as Paste to… does); to_track (move them onto another track); shape (the loudness inside each held note, no new attack: shape swell, fade, swell_fade or flat — flat clears it — or points [[beats after the note starts, level 0–127]…]).",
   spec: "edit_notes {op, from_bar, to_bar | section, tracks, …}: bulk-edits notes already written on named tracks (never the track selected in the app — an unknown or ambiguous name is an error naming the song's own tracks) over from_bar..to_bar inclusive, or ONE declared section label's span, as ONE undo step for the whole call. op is delete (removes them); quantize (snaps onsets to a grid — grid like \"1/16\", default the song's own current grid; strength 0–1 or a percent like \"75%\", default 1 = a hard snap; ends: true also resizes to match the quantized end); velocity (vel: an absolute 1–127, or relative +10/-10); split (at_bar/at_beat cuts any note spanning that point, else every note in the selection splits in half); join (merges same-pitch notes on the same track that touch or overlap into one); divide (into: 2 or more — each note becomes that many equal notes); dedupe (removes exact duplicate onsets in the range, keeping the longer one); transpose (semitones and/or octaves: a chromatic shift, refused if a note would leave the roll; or scale_steps — a whole number of steps in the key the USER declared, octaves may join it as 7 steps each; with no declared key over those notes it errors \"no key declared\" and does nothing — never estimate one, never name one; drum/noise tracks don't transpose); move (bars and/or beats, negative = earlier; refused if a note would land before the song's start; a note dragged past the end grows the song); copy (at_bar where the copy starts, at_beat default 1, to_track default each note's own track, semitones/octaves shift the copy; labels: true also copies the chord, section and text annotations spanning the bars, chord labels transposed by the same shift, and nothing else rides by default — exactly Paste to…: a note already there is skipped, one shifted off the roll is dropped, a destination past the song's end grows it, the user's clipboard is untouched, the cursor lands at the copy's end); to_track (to_track: move them onto that track, pitches kept; an audio track is refused); shape (a volume shape INSIDE each held note — velocity stays the attack, the level glides through the points on one sound, the last held to the end; shape: swell (rises to the end), fade (falls to a quarter), swell_fade (rises to the middle, falls to half), flat (clears the shape and any decay target) — each scaled to the note's length; or points: [[beats after the note starts, level 0–127]…] for exact values; levels are stored relative to velocity, so a later velocity change rescales them; describe points as numbers, never name the gesture with a musical term the user has not used). Only when the user explicitly asks; own editable songs only (refuses on a locked/capture song) — except copy: on a song whose notes are locked (a capture, a starter) copy still copies the chord, section and text annotations spanning the bars to at_bar (tracks optional, labels implied), never notes, one undo — copying a section's labels into its repeat.",
   run(a) { return askEditNotes(a).note; }},
  {name: "change_notes", args: "function amount? from_bar? to_bar?|section? tracks? instead?", gloss: "ready-made change to notes already there, exact, one undo: harmony (a third above), fit to key, make chords, turn over, strum, arpeggio, join up (legato), swing, looser (humanize), roll; no bars = the selected notes", ipadOnly: true,
   example: "Add a third above bars 5 through 8 on the lead.", say: "Say what to do, the bars (or a section label) and the track; or select notes first and say just \"harmonize this a third up\", \"make it swing\", \"strum these chords\".",
   spec: "change_notes {function, amount?, from_bar?, to_bar? | section?, tracks?, instead?}: does one of the ten functions of the iPad app's Change notes panel to notes that are there, by fixed rules, as ONE undo step — the same notes the button writes. Use it, never write_notes or edit_notes, whenever one of these is what the user asks for. function = one of the ten names (his own words for WHAT to do are read too; never put bars, counts or track names in it); amount = its setting, only if he said one. The ten: harmony (adds a second line beside his notes, 3rd above by default; to MOVE notes up or down use edit_notes transpose; amount: 3rd above | 3rd below | 5th above | 6th above | 6th below | octave above | octave below; one per action — for a third AND a fifth above send two change_notes in the same call, both go on his own notes); fit to key (wrong notes move one fret onto the key; amount: down (default) | up); make chords (on bass notes; amount: 3 notes (default) | 4 notes (7th) | power chord); turn over (chord inversion; amount: 1 to 3 turns up, -1 to -3 down); strum (amount: tight | normal | slow, and low notes first | high notes first); arpeggio (breaks chords up; amount: 8ths | triplets | 16ths, and up | down | up and down); join up (legato, no amount); swing (amount: 8ths | 16ths, and 0 to 100, default 60); looser (humanize; amount: 0 to 100, default 40); roll (quick hits in place of one; amount: 2 | 3 | 4 | 6 | 8 hits, and louder | quieter | even). Where: from_bar..to_bar inclusive, or section = one of his section labels, with tracks = the track name(s), or \"all\" for every track (\"all\" only when he said so). When he names no bars, send none: it then takes the notes he has selected, else the notes of the change just made (\"now strum them\"), else the bars selected on the ruler. Never fill in the cursor's bar or the bars in view. When it answers with a question, ask him just that, in one short sentence. Harmony (but not octaves), fit to key and make chords (but not power chords) go by the key the USER set at those notes (if he names another key, tell him which one is set and ask before changing it); with none set it changes nothing: ask him which key, never estimate or suggest one; once he has said it, write it with add_annotation kind key from bar 1 and call again. Swing, looser and roll work on drums too; the others leave drum hits alone. When he changes his mind about the change just made (\"make it a sixth instead\", \"a bit more swing\", \"slower\", \"second inversion\"): instead: true with the function and the new amount, no bars and no tracks — it takes the place of that change on the same notes, in the same Undo; never undo first. Your reply says what changed, where, and that one Undo takes it back, with the numbers it gives. Something else (backwards, upside down, echo, another scale) is not among the ten: say so. Only when the user asks; own editable songs only.",
   run() { throw new Error("change_notes is only in the iPad app"); }}, // the note functions are built there only (nr docs/plans/2026-12-26-note-functions.md §9); listed here because the iPad's action list is generated from this file
  {name: "drummer", args: "from_bar to_bar|section|bars from_beat? to_beat? energy? busy? hard? fills? feel? parts? follow? seed? style? cadence? pattern? ending4? ending8? grid? bass_drum? cymbals? backbone? add? take? take_number? panel?", gloss: "run the Drummer over bars, a section label, or only some beats of each bar (one undo); style march = a military cadence from the book (or your own pattern = an AI take); backbone = build around his own drum part; take next|back|keep|mine|simpler|busier|more|remove = audition; panel left|right|bottom|float|open|close = the Drummer window",
   example: "Drums for bars 5 to 12, a bit less energy, following pulse1 and pulse2.", say: "Say the bars or one of your section labels, then what you want: energy 1–5 (or busy/hard apart), fills, feel, which parts, what the kick follows; beats (from_beat through to_beat) to rewrite only part of each bar and keep the rest; style march for a military cadence (each next is a different one from the book; simpler, busier and \"more like this\" change the same one); for a groove, \"that one again, quieter\" works because the reply names the seed.",
   spec: "drummer {from_bar, to_bar | section | bars, from_beat?, to_beat?, energy?, busy?, hard?, fills?, feel?, parts?, follow?, seed?, style?, cadence?, pattern?, ending4?, ending8?, grid?, bass_drum?, cymbals?, backbone?, add?, take?, take_number?, panel?}: runs the app's own drum generator over those bars (to_bar inclusive) or over ONE of the user's section labels (section = its exact text), or over a list of bars (bars: [2, 4, 6, 8]), and replaces those drum hits as one undo step — the default for a drum part or groove when the user doesn't say how; specific hits he asks for (a snare on 3.2, a kick on every 1) go on the drum track through write_notes instead. from_beat/to_beat rewrite only that part of EACH targeted bar (counted beats; to_beat is the last beat rewritten, inclusive — vary beats 3 and 4 = from_beat 3, to_beat 4): a hit starting outside the window stays exactly as it was. energy 1–5 sets busy and hard together (default 3); busy/hard 1–5 apart; fills 0–5 (0 = none, default 3); feel normal|half|double; parts = a list of kick, snare, hats, fills to reroll only those; follow = track names the kick listens to (e.g. [\"pulse1\",\"pulse2\"]), or [\"chords\"] or [\"off\"] (default the bass); seed = same seed, same take (the reply names it); style groove (default) | march — march is the way to do ANY military / marching-band / drum-cadence request: it plays a cadence from a hand-written book (one repeated snare figure, a changed ending at bar 4 and a bigger one at bar 8, a bass drum line and crashes); next walks the book (only cadences that fit the meter and the tempo), never repeating until every one was heard; a cadence by name walks its own variations from its written form; cadence = one by name (street beat, flam street beat, roll-off, quick-march singles, parade roll cadence, call and answer, long-short-short-short, triplet gallop, long-short swing march, two-step march, drag pickup, slow dirge, triplet dirge, muffled funeral beat, processional); busy 1–5 (default 3) is how much of the figure plays (1 = bare, 5 = every tap); bass_drum: false / cymbals: false leave those out; fills, feel, follow, hard and parts do not apply. An AI take: pattern = YOUR OWN cadence in its notation — one group of slots per beat, separated by spaces, every group the same length, at most as many groups as the bar holds (grid = slots a pulse; the pulse is the beat in 2/4, 3/4, 4/4 — there 4 = 16ths, 6 = triplet 8ths/16ths, 2 = 8ths — a dotted quarter in 6/8, 9/8, 12/8 — there 3 = 8ths, 6 = 16ths — and two 8ths in 5/8, 7/8 — there 2 = 8ths, 4 = 16ths); a figure of rests only is refused; slots: . rest, A accent, x stroke, g soft tap, F flam, f soft flam, D drag, ~ roll on into the next slot, 2-5 a tap that plays from that busy up; ending4 / ending8 = the bar-4 and bar-8 endings (the last beats of the bar), e.g. pattern \"A.x2 x.x2\", ending8 \"x.xx F~~~\"; it is checked and played as a take in the same list (next returns to the book). backbone snare|kick|hats|auto (style around) = Around my part: the user's own hits on that kit piece are NEVER deleted or moved; it adds around them — add = a list of bass_drum, cymbals, shape (louder/softer of HIS hits only), ornaments (flams and drags on the snare's other key, placed in milliseconds) — default all four; each new take is a different combination, never repeating within an audition. take next|back|keep|mine|simpler|busier|more drives the audition (the same as the sheet's buttons): next = another take of the same kind over the same bars (every take of one audition is ONE undo step; it loops the bars and plays from their first bar), back = the previous take, keep = keep this one, mine = put back exactly what was there before the first take, simpler / busier = the same take one busy step down / up, more = more like this (March: the same cadence, another variation — another ending, bass drum line, cymbal plan or ornament, each different; when a cadence has none left the reply says so; Groove: a new seed, same settings); a step that would play the very same hits is skipped, and when nothing differs the reply says why and the take stays; remove = take a take out of the list (take_number = which, 1-based; default the one playing): the one playing gives way to its neighbour, the last one left puts back what was there, still one undo step. panel = the Drummer window itself: left / right / bottom dock it (beside the roll, so the drum lanes stay in sight), float = a floating window at the top of the roll, open = open it where it was, close = close it (an open audition puts back what was there, like mine). Only when the user asks; own editable songs only (refuses on a locked/capture song).",
   run(a) { return askDrummer(a).note; }},
  {name: "bassist", args: "from_bar to_bar|section track? style? busy? octave? follow? seed?", gloss: "run the Bassist over bars or a section label (one undo)",
   example: "Bass line for bars 1 to 16, busy 2, follow the drums.", say: "Say the bars or one of your section labels, then what you want: style (chug, pump, arp, walk, riff), busy 1–5, octave 1–3, what it follows (drums, chords, or a track name); name a track to pick where the bass goes, else it uses your bass track or makes one. \"that one again, quieter\" works because the reply names the seed.",
   spec: "bassist {from_bar, to_bar | section, track?, style?, busy?, octave?, follow?, seed?}: runs the app's own bass generator (the Bassist sheet) over those bars (to_bar inclusive) or over ONE of the user's section labels (section = its exact text) and replaces that range's notes on the bass track as one undo step — the default for a bass line when the user doesn't say how (takes from the note model or Claude to audition: write_part); notes he dictates, or asks you to write yourself, go through write_notes. track = an existing track by name, or \"new\" for a fresh one; omitted picks the song's detected bass track when nothing of its own sounds in that range already, else makes a new one. style chug|pump|arp|walk|riff (default riff when the song has a drum track, else chug). busy 1–5 (default 3); octave 1–3 (default 2). follow = auto (default), chords, drums, or a track name — what supplies the line's rhythmic cue (pitch always comes from the chord/key ladder below, never from what it follows). seed = same seed, same take (the reply names it). Reads the song's own chord-band annotations where present; where none exist it sketches harmony internally from the melody — that sketch is never shown, written or named in the reply (Learning mode is the law: it states only what it replaced and the seed, never a chord or key it inferred). Only when the user asks; own editable songs only (refuses on a locked/capture song).",
   run(a) { return askBassist(a).note; }},
  {name: "write_part", args: "track from_bar to_bar|section writer? takes? hint? take? take_number?", gloss: "note-model/Claude takes of a part to audition",
   example: "Write a bass part on the triangle for bars 1 through 8, one take from each writer.", say: "Say the track and the bars (or one of your section labels), and who writes: both (the default), the note model, or Claude Sonnet, Opus or Fable. Takes arrive in about a minute; then \"next take\", \"back\", \"keep\" or \"mine\".",
   spec: "write_part {track, from_bar, to_bar | section, writer?, takes?, hint?, take?, take_number?}: asks the Mac for takes of ONE part on the named track (matched like write_notes' track) over those bars (to_bar inclusive, at most 16 bars) or over ONE of the user's section labels, written by writer = both (default: one take from the note model, a free music model on the Mac, and one from Claude Sonnet), note_model, claude_sonnet, claude_opus or claude_fable; takes 1–3 per writer (default 1); hint = a few of the user's own words for the part (bass, counter-melody, busy) — passed to the Claude writer only. It answers at once with what was started; takes arrive in about 10 to 80 seconds, land in the takes list labelled with who wrote them, and the first plays over the looping bars. Every take replaces those bars on that track as ONE undo step. take next|back|keep|mine|remove drives the audition (the sheet's own buttons; take_number = which, for remove): keep keeps the playing take and records which writer won; mine puts back exactly what was there. Use this when the user says write part, asks for takes, names the note model or a writer, or wants to compare writers; a bass line with no such word is still bassist, and notes he dictates or asks YOU to write are still write_notes. Checked for every writer alike: notes outside the bars or the track's range and stacked notes on a one-voice channel are fixed or dropped, and the take's line says how many. The reply and the list carry counts and writer names only — never name a key, a meter, a chord or a pitch from a take. Refused on a locked song, on a drum or audio track, past 16 bars, and without the Mac bridge; own editable songs only.",
   run(a) { return askWritePart(a).note; }},
  {name: "open_song", args: "song then?", gloss: "open another song — the chat moves there; put it LAST", quiet: true, song: false,
   example: "Open Graveyard and play it from bar 9.", say: "Name the song (its title, file name or path); whatever you asked for after that is sent again in that song's chat, in your words. If two songs share the name it asks which.",
   spec: "open_song {song, then?}: opens that song — song is a title, file name or path from the catalog or this device's drafts; an ambiguous name is an error listing the matches, never a guess — the way File → Open Recent does, AFTER this reply has landed; the chat then moves to that song's own history with a ↪ line naming where it came from. then = the rest of the user's request in THEIR words (\"play it from bar 9\"), sent as their next message in the new song's chat, where its notes are in view. It must be the LAST item of the call: nothing after it runs, and nothing else in this reply may touch the song being left. Opening is not editing — a locked or capture song opens fine (its edits refuse there as usual).",
   run(a) { return askOpenSongQueue(a); }},
  // ---- the twelve standalone tools of 2026-09-26…10-02, folded in 2026-10-05
  // (docs/ai-parity.md §5 batch 3): the same functions in src/ask/tools.js,
  // the same gates and undo steps; only the schema went. Their rule texts
  // live in `spec` now — sent on help and in a rejected call's error.
  {name: "add_annotation", args: "kind text bar beat end_bar? end_beat? until? comment? roman? no5? topic? stack? pedal?", gloss: "write one annotation in the user's words",
   example: "Put an F#m chord on bar 21.", say: "Say the kind (chord, section, key, tempo, loop, meter, chop, pickup, note), the text in your words, the bar and beat. For a pickup: \"bar 1 starts at bar 2 beat 1\" or \"the pickup is one beat\".",
   spec: "add_annotation {kind, text, bar, beat, end_bar?, end_beat?, until?, comment?, roman?, no5?, topic?, stack?, pedal?}: writes ONE annotation at bar.beat exactly as the user asked — kind chord (a symbol: F#m, G7/B), section (a form label: Intro, A, B'), key (F#m, Bb, A#/Bb? for tonic-only), tempo (bpm), loop (the return point as bar.beat, placed at the jump point), meter (3/4), chop (start or end), pickup (the song's pickup / anacrusis: either bar + beat = where bar 1 — the first full bar — starts in the CURRENT numbering, or text = its length in counted beats, \"1\"; the notes before it become bar 0, every bar renumbers and every annotation is re-expressed to keep its music, one undo; at most one bar; ONLY when the user says where bar 1 starts — never suggest that a song has a pickup or where its bar 1 should be), note (plain prose); text in the user's words; bar 0 is the pickup bar when the song has one; end_bar/end_beat make it span (end_beat is the last beat the band covers, whole beats); until = [bar, beat] (or \"4.4\"), chord only, = the exact beat the band ENDS AT (exclusive) when the user wants it to stop off a whole beat (\"Am7 from 4.3.5 to 4.4\" → bar 4, beat 3.5, until [4, 4]); comment is a note attached to it; on a chord, roman = the Roman numeral the user dictated, exactly as said (bVII, vi, ii°, V7, V/V), and no5: true = their “no fifth” mark — one of your own only when the user asks you to work it out (in Learning mode under THE RULE: a hint first, then do it when he insists); otherwise leave both out unless the user said them. topic = the Analysis-sheet prompt the user asked to FILE this under (form.sections, form.phrases, form.pairing, harmony.chords, harmony.numerals, harmony.cadences, harmony.bass, harmony.tension, melody.degrees, melody.shape, melody.motifs) — on a note, chord, section or key only; choose one yourself only when he asks you to file it and leaves the prompt to you. stack: true (chord only) = keep the chord already on that exact span and write this one as another layer over it (the user's \"chords within chords\": a chord over a held bass, a polychord — which reading it is stays theirs); without it a new chord replaces one with the identical span, as before. pedal: true (chord only) = a bass pedal point, not a chord: text is the held note's root (A, F#), the band is written as \"A ped.\" and draws on its own row UNDER every chord row (the chords over it stay); a pedal never replaces a chord on the same span nor a chord a pedal; only when the user says pedal / pedal point / pedal tone. Only when the user explicitly asks to annotate, mark, label or write something.",
   run(a) { const r = askAddAnnotation(a); return "written " + r.at + " " + r.text.split("\n")[0] + " — on this device until Publish (the Publish sheet can discard it)"; }},
  {name: "edit_annotation", args: "id|bar beat match_text? text comment? roman? no5? pedal? topic? new_bar? new_beat? new_end_bar? new_end_beat? until?", gloss: "change an existing annotation's text or place",
   example: "Change the chord at 14.1 to G7.", say: "Say which one (its bar and beat, or its text) and the new text or place.",
   spec: "edit_annotation {id | bar, beat, match_text?; text, comment?, roman?, no5?, pedal?, topic?, new_bar?, new_beat?, new_end_bar?, new_end_beat?, until?}: changes an EXISTING annotation's text (and, if asked, where it sits) — never a duplicate beside it. Target it by id exactly as this turn's context block lists it (stale after an earlier edit in the SAME reply re-sorts them — then use bar+beat), or by its current bar and beat (+ match_text when more than one annotation shares that spot); an ambiguous target is an error, never a guess. text = the new symbol, label, key, bpm, bar.beat or prose in the user's words (on a chord it may be left out when only roman or no5 changes); comment replaces the attached note (omit to keep it); on a chord, roman replaces its Roman numeral with the one the user dictated (an empty string clears it; omit to keep it) and no5 true/false sets or clears their “no fifth” mark (omit to keep it) — one of your own only when the user asks you to work it out; until = [bar, beat] (chord only) moves its exact exclusive end as add_annotation describes (omit to keep it); pedal true/false turns a chord band into a bass pedal point (\"A ped.\", its row under the chords) or back (omit to keep it); topic re-files it under another Analysis-sheet prompt id as add_annotation lists them (\"\" un-files; omit to keep it). Only when the user explicitly asks to edit, change, rename, move or correct one. Structural directives (meter, chop, track, audio, lane) are the editor's; a pickup's text is its new length in beats (the frame converts as for add_annotation).",
   run(a) { const r = askEditAnnotation(a); return "edited in place: " + r.at + " " + r.text.split("\n")[0]; }},
  {name: "delete_annotation", args: "id|bar beat match_text?", gloss: "remove one existing annotation",
   example: "Delete the note at bar 16.", say: "Say which one — bar and beat, plus its text if two share the spot.",
   spec: "delete_annotation {id | bar, beat, match_text?}: removes ONE existing annotation — by id from this turn's context block, or by its current bar and beat (+ match_text when more than one shares the spot); an ambiguous target is an error, never a guess. Only when the user explicitly asks to delete, remove or take back one. A meter, chop or pickup the user dictated goes the same way (removing the pickup renumbers from the first note again, every annotation re-expressed); track/audio/lane directives are the editor's.",
   run(a) { const r = askDeleteAnnotation(a); return "deleted " + r.at + " " + r.text; }},
  {name: "song_note", args: "op title new_title? text? kind?", gloss: "add|edit|delete a titled song note (general or open question)",
   example: "Add a song note called Sway: long-short-long is the strongest, see bars 5 and 12.", say: "Say add, edit or delete, the note's title, and its words; \"rename Sway to Lilt\" changes the title; \"as an open question\" (or \"mark Sway as an open question\") makes it one.",
   spec: "song_note {op, title, new_title?, text?, kind?}: the user's song notes — titled ideas about the whole song, not tied to a bar (the context lists each as \"songnote: Title — body\"). add: a new one, title short and unique in this song (a title already used is an error), text = the body in the user's words. kind: \"general\" (the default) or \"question\" — an open question the user still has to solve (the context lists those as \"songnote (question): Title — body\"). edit: finds it by title (any case) and replaces the body with text, the title with new_title and/or the kind with kind (\"mark Sway as an open question\", \"Sway is answered, make it general\"); what isn't given is kept. Asked for the open questions, list those titles and bodies as written — never answer one, hint at an answer or rank them unless the user asks you to work on that question. delete: removes it. One undo step. Only when the user explicitly asks — a note in your own words only when he asks you to write one; refuses on a song viewed from a link or locked by a newer Night Roll.",
   run(a) { return askSongNote(a).note; }},
  {name: "publish_song", args: "", gloss: "publish the open song (the footer's Publish)",
   example: "Publish.", say: "Just that; it runs the footer's Publish and reports what happened.",
   spec: "publish_song {}: publishes the open song — the same Publish the footer button runs (song + annotations for the user's own song, annotations only for a locked capture). Only when the user explicitly says to publish. Refuses, saying why, when the device isn't connected (no GitHub token, no folder) or nothing here can be published.",
   async run() { return (await askPublishSong()).message; }},
  {name: "list_songs", args: "", gloss: "the songs here: albums, titles, paths", song: false,
   example: "What songs are there?", say: "It lists albums, titles and paths — the ones on this device too.",
   spec: "list_songs {}: lists every song in this Night Roll — album by album, title and path — plus the songs that exist only on this device. Use it when the user names a song you can't place; read_song / read_notes / open_song take the path or the title.",
   run() { return askListSongs(); }},
  {name: "read_song", args: "path from_bar? to_bar?", gloss: "read another song's notes (optional bar range)", song: false,
   example: "Compare this to Ambush.", say: "Name the other song; add bars (\"bars 1 to 8 of Ambush\") to keep it short.",
   spec: "read_song {path, from_bar?, to_bar?}: reads another song's notes (a title or path; an ambiguous name errors with the candidates) in the same text format as the context block, a bar range optional, capped at 12000 characters. Use it — never the repo's files — for any song the user names: it sees this device's drafts and unsaved copies too. To compare, read the WHOLE song: a cut reply ends with the rest: from_bar N — call again from there until no cut line; a song split into parts lists its other parts at the end — read those as well, and say which part and bars you read. Only when the user asks about another song; then answer under THE RULE as usual.",
   run(a) { return askReadSong(a); }},
  {name: "read_notes", args: "path", gloss: "read another song's annotations", song: false,
   example: "What did I write in Graveyard's notes?", say: "Name the song.",
   spec: "read_notes {path}: reads another song's saved annotations (the user's own analysis of it) as \"[bar.beat - bar.beat] kind: value — note\" lines. Only when the user asks about another song.",
   run(a) { return askReadNotes(a); }},
  {name: "read_bars", args: "from_bar to_bar? tracks?", gloss: "read more bars of THIS song, live state",
   example: "What's on the triangle in bars 40 to 48?", say: "Say the bars, and tracks if you want fewer.",
   spec: "read_bars {from_bar, to_bar?, tracks?}: reads bars of the OPEN song beyond what the context block's window shows — the same compact note rows, from LIVE app state (unsaved edits included); tracks limits it to those tracks by number (\"1\") or name. Ask for this instead of guessing what an out-of-view bar holds, or saying you cannot see it; a bar shown as \"as sent earlier\" you already have from this chat. The span is capped at 32 bars; a truncated reply says where to continue from.",
   run(a) { if (askActGiven(a.tracks)) { a.tracks = askActJSON(a.tracks); if (typeof a.tracks === "string") a.tracks = a.tracks.split(/\s*,\s*/).filter(Boolean); } return askReadBars(a); }},
  {name: "write_notes", args: "track notes[{pitch bar beat dur_beats vel?}] replace{from_bar from_beat? to_bar? to_beat?}?", gloss: "write notes on a named track, drum hits too (one undo)",
   example: "On pulse 2, write C5 at bar 3 beat 1, an eighth, then D5 on beat 1.5.", say: "Say the track, then every note: pitch (a drum's name on a drum track), bar, beat, length — or ask me to write or vary them myself (a \"gallop\" must be spelled out as its three notes).",
   spec: "write_notes {track, notes: [{pitch, bar, beat, dur_beats, vel?}], replace?: {from_bar, from_beat?, to_bar?, to_beat?}}: writes notes onto an EXISTING track named as the user said it (matched against this song's own track names — never the one selected in the app; an unknown or ambiguous name is an error naming the song's tracks). Spell out every note yourself: pitch like C4 / F#3 / Bb2 (C4 = middle C) or a MIDI number, the ruler's bar, the counted beat (fractions allowed), dur_beats > 0, vel 1–127 optional — a shorthand like \"gallop\" means nothing here (it is an eighth plus two sixteenths: write all three). replace first removes that range's existing notes (by onset) on the same track. Only when the user explicitly asks to write, insert, add, fill in, vary or rework notes: the notes he dictates, or — when he asks you to write, vary or iterate on them yourself — notes you choose; never on your own initiative. Every note is validated before anything is written (one bad note, nothing lands); up to 256 notes a call; on a drum track it places exactly the hits asked for (pitch = the drum's name — kick, snare, closed hat, open hat, crash, ride, low tom — or its key number as read_bars shows it: 36 kick, 38 snare, 42 closed hat; replace with from_beat/to_beat clears just those beats first) — the way to do specific hits, the Drummer stays the default for a whole groove; one undo step; own editable songs only (refuses on a locked/capture song, naming ✎ Edit).",
   run(a) {
     a.notes = askActJSON(a.notes); a.replace = askActJSON(a.replace);
     const num = v => (typeof v === "string" && v.trim() !== "" && Number.isFinite(+v) ? +v : v); // a local model's "3" for 3 (the validator stays strict about everything else)
     if (Array.isArray(a.notes)) a.notes = a.notes.map(n => n && typeof n === "object" ? {...n, bar: num(n.bar), beat: num(n.beat), dur_beats: num(n.dur_beats), ...(askActGiven(n.vel) ? {vel: num(n.vel)} : {})} : n);
     return askWriteNotes(a).note;
   }},
  {name: "copy_bars", args: "from_bar to_bar at_bar", gloss: "repeat bars: open a gap, copy the music into it (one undo)",
   example: "Repeat bars 5 and 6 right after themselves.", say: "Say the bars to copy and where the copy lands.",
   spec: "copy_bars {from_bar, to_bar, at_bar}: repeats, duplicates or copies bars that already exist — inserts (to_bar − from_bar + 1) bars at at_bar on EVERY track (the same shift as Edit ▾ → Insert bars…: every later note AND annotation slides later), then copies bars from_bar..to_bar (every track, drums included) into the gap; to repeat bars 5–6 right after themselves, at_bar is 7. The way to repeat existing music — far shorter and safer than spelling the same notes out in write_notes. Annotations inside the copied range are never duplicated (the user's own analysis), only shifted. Only when the user explicitly asks; one undo step; own editable songs only.",
   run(a) { return askCopyBars(a).note; }},
  {name: "insert_bars", args: "at_bar count", gloss: "insert empty bars; everything later slides right (one undo)",
   example: "Insert two empty bars at bar 9.", say: "Say where, and how many.",
   spec: "insert_bars {at_bar, count}: inserts count empty bars at at_bar — the same operation as Edit ▾ → Insert bars…: every later note AND annotation (sections, chords, loop, key/tempo/meter) slides later to make room. For repeating music that exists, copy_bars instead. Only when the user explicitly asks; one undo step; own editable songs only.",
   run(a) { return askInsertBars(a).note; }},
  {name: "delete_bars", args: "from_bar count", gloss: "delete bars; everything later slides left (one undo)",
   example: "Delete bars 30 to 32.", say: "Say the first bar and how many (or the last bar).",
   spec: "delete_bars {from_bar, count}: removes count bars starting at from_bar on EVERY track — the inverse of insert_bars (Edit ▾ → Delete bars…): a note starting inside is deleted, one sustaining across the cut is clipped there, and everything after slides earlier to close the gap, annotations too; an annotation anchored inside the span moves to the cut point, one straddling it shrinks — none is destroyed. Only when the user explicitly asks to delete or remove bars; one undo step; own editable songs only.",
   run(a) { return askDeleteBars(a).note; }},
  // ---- set_track / add_track / delete_track / keep_that / album (docs/
  // ai-parity.md §5 batch 7, 2026-10-05): tracks and albums. set_track lands
  // every setting through saveTrackDir, the SAME "track:" annotation the
  // mixer fader, M/S/H chips and voice menu already write — never
  // localStorage; add/delete_track are the ＋ chip and the voice menu's ✕
  // Delete track, compositions only (a local draft can reconfigure a track
  // through set_track but not grow or shrink the song's track count).
  {name: "set_track", args: "track mute? solo? hide? volume? pan? voice? patch? color? name? octave? group?", gloss: "mute, solo, hide, volume, pan, voice or patch, color, group, rename or octave-shift a track (one undo)",
   example: "Mute the noise channel.", say: "Say the track and what to change: mute/solo/hide (true/false), volume (0–1.5), pan (-1 left to 1 right), voice (a name from the voice menu — unknown names list the choices), patch (a preset like Chip lead, or changes like attack=0.02 vib_depth=0.4), color (a hex code), name (rename it), or octave (1 or -1).",
   get spec() { return "set_track {track, mute?, solo?, hide?, volume?, pan?, voice?, patch?, color?, name?, octave?}: changes one or more of a track's own settings, by name (never the track selected in the app — an unknown or ambiguous name is an error naming the song's own tracks). mute/solo/hide take true/false. volume is 0–1.5 (1 = unity, the mixer fader's own range). pan is -1 (left) to 1 (right). voice is matched against the voice menu's built-in list (" + sysWord("nes") + " waves + sampled instruments) by name — an unknown name errors listing every choice; game/soundfont library voices aren't reachable here, only through the voice menu itself. patch is the voice menu's Patches family (a synth wave + ADSR + delayed vibrato saved in the song): a preset name (Pluck, Soft pad, Lead + vibrato, Bass, Chip lead, Organ), or changes as key=value words — wave (pulse 50%/pulse 25%/pulse 12.5%/triangle/sine/saw/organ), attack/decay/release seconds, sustain 0–1, vib_rate Hz, vib_depth semitones, vib_delay seconds, or env=A,D,S,R and vib=rate,depth,delay — on top of a leading preset word, else the track's current patch; out-of-range values error. voice and patch together is an error. color is a hex code like #4488ff. name renames the track (your own songs only — captures' names come from the pipeline). octave is 1 or -1, a whole-track octave shift (refused on a drum/noise track, or where a note would leave the roll). group puts the track in a track group (a name, spaces fine; none takes it out) — group_tracks does several tracks at once and also works on captures. Every field given lands as ONE undo step. Only when the user explicitly asks; own editable songs only (refuses on a locked/capture song)."; }, // a getter: the names are filled in when read (check.mjs rule 4)
   run(a) { return askSetTrack(a).note; }},
  {name: "set_effects", args: "track? reverb? eq_low? eq_mid? eq_high? reverb_size? limiter?", gloss: "track reverb and EQ, master room size and limiter",
   example: "Put some reverb on the lead and turn the limiter on.", say: "Say the track and its reverb (0 to 1) or EQ (low, mid, high in dB, −12 to 12); or the master's reverb size (0.3 to 4 seconds) or limiter (on/off).",
   spec: "set_effects {track?, reverb?, eq_low?, eq_mid?, eq_high?, reverb_size?, limiter?}: the Mixer's Effects rows. With track (a name; an unknown or ambiguous one is an error naming the song's tracks): reverb is the track's send into the song's one reverb, 0 to 1 (0.35 = 35%, 0 = none — a fraction, not a percent); eq_low / eq_mid / eq_high are dB, −12 to 12 in 0.5 steps (0 = flat; low shelf 200 Hz, mid peak 1 kHz, high shelf 4 kHz). Without a track: reverb_size is the master reverb's length in seconds, 0.3 to 4 (1.8 = the default room; it also sizes a file's own CC91 reverb), limiter true/false switches the master limiter that keeps the mix at or under full scale. Every field of one call lands as ONE undo step, saved as the track: annotation's rev= / eq= and the song's mix: annotation (never localStorage); out-of-range values are errors and change nothing. Only when the user explicitly asks; own editable songs only (a console capture plays as recorded and refuses).",
   run(a) { return askSetEffects(a).note; }},
  {name: "add_track", args: "name voice?", gloss: "add a track (one undo removes it)",
   example: "Add a track called pad.", say: "Say the name, and a voice if you want one picked now (else it starts auto).",
   spec: "add_track {name, voice?}: adds a new, empty track at the end, named as given (a name already in use is an error) — the SAME ＋ the track bar's own chip adds. voice, if given, is matched against the voice menu's built-in list exactly as set_track's; omitted leaves it auto. Only when the user explicitly asks; one undo step; own compositions only (an import or capture can't grow its track count — song_file save_as makes an editable copy first).",
   run(a) { return askAddTrack(a).note; }},
  {name: "delete_track", args: "track", gloss: "delete a track (one undo brings it back)",
   example: "Delete the empty track.", say: "Say which track.",
   spec: "delete_track {track}: removes a track by name (never the track selected in the app — an unknown or ambiguous name is an error naming the song's own tracks) — the SAME ✕ Delete track the voice menu offers. Refused when it is the song's last track (a song needs at least one), saying so. Only when the user explicitly asks; one undo step; own compositions only.",
   run(a) { return askDeleteTrack(a).note; }},
  {name: "hear_sound", args: "track", gloss: "play one note of a track in the game's own voice",
   example: "Let me hear the voice5 sound.", quiet: true, say: "Say which track.",
   get spec() { return "hear_sound {track}: plays ONE note of the named track (its most common pitch, taken from a real note) in the GAME's own voice — the SAME ▶ Hear sound the track's voice menu has. " + sysWord("ps1") + "/" + sysWord("n64") + " songs ask the live renderer, " + sysWord("snes") + "/" + sysWord("nes") + "/" + sysWord("gb.mid") + " slice the song's own game-sound render; a track with its own game/soundfont/synth voice plays that voice. If the game sound is not ready it plays nothing and says so (try again in a moment) — never a synth stand-in. An unknown or ambiguous name is an error naming the song's tracks. Changes nothing in the song."; }, // a getter: the names are filled in when read (check.mjs rule 4)
   async run(a) { return (await askHearSound(a)).note; }},
  {name: "select_track_notes", args: "track", gloss: "select every note of a track, as a lasso would",
   example: "Select all the notes on voice7.", quiet: true, say: "Say which track.",
   spec: "select_track_notes {track}: selects every note of the named track exactly as a lasso drawn around them would — the SAME Select all notes the track's voice menu has: Lasso comes on, the notes light up, and the status line reads what a lasso reads (the pitch names, the count, the track; one note reads like a tap). Any song, a locked capture too; it writes nothing and names no key or chord. An unknown or ambiguous name is an error naming the song's tracks; a recording has no notes to select.",
   run(a) { return askSelectTrackNotes(a).note; }},
  {name: "mark_drums", args: "track drums", gloss: "mark a track as drums, not drums, or back to auto (one undo)",
   example: "These are drums on voice5.", say: "Say the track and yes (these are drums), no (not drums) or auto.",
   spec: "mark_drums {track, drums}: drums is yes (the voice menu's Drums checkbox ticked), no (unticked) or auto (back to what the file says) — the SAME mark the checkbox writes, saved as the track: annotation's drums field (the .mid is never touched; works on a capture too). A track marked as drums leaves the chord readout, the facts and the lasso transpose and plays as a kit; no on a detected kit track shows the game's own keys again. An unknown or ambiguous track name is an error naming the song's tracks. One undo.",
   run(a) { return askMarkDrums(a).note; }},
  // ---- track groups (Josh #1345; ui/groups.js, docs/plans/2026-12-01-track-groups.md)
  {name: "group_tracks", args: "group tracks", gloss: "put several tracks in a named group, or take them out (one undo)",
   example: "Put the lead and the harmony in a group called Melody.", say: "Say the group's name (spaces are fine) and which tracks; none takes them out of their group.",
   get spec() { return "group_tracks {group, tracks}: tracks is a list of track names (or one comma-separated string), each matched like set_track's track — an unknown or ambiguous name is an error naming the song's tracks. group is a name, 1 to 32 characters, spaces allowed, no double quote, e.g. Melody, Lead Guitar, Drums; none (or empty) takes the tracks out of any group. A track is in at most one group, so this moves it from its old one. The SAME Group… the track bar's select mode does (the ☐ chip, or Select several in a chip's menu; tick more, Group…): saved as group=<name> (group=\"<name>\" when it has spaces) on each track's track: annotation — never the notes, so it works on a locked capture too. A song with two or more drum tracks and no saved Drums group shows them as an automatic Drums group (saved only once changed). A " + sysWord("snes") + " or " + sysWord("n64") + " game capture also opens with automatic instrument groups named after the number every program change on those tracks holds (Sample 23 on " + sysWord("snes") + ", Instrument 44 on " + sysWord("n64") + "), and a " + sysWord("ps1") + " / " + sysWord("ps2") + " capture with groups named after the program its capture marked on each track (Program 60): that number is the game's own instrument number in the file, NOT General MIDI — never name an instrument or a sound from it. Naming one of these saves it whole; none on its tracks keeps it gone (group=none). Only when the user explicitly asks; one undo step."; }, // a getter: the names are filled in when read (check.mjs rule 4)
   run(a) { return askGroupTracks(a).note; }},
  {name: "show_group", args: "group? only? hide? solo?", gloss: "show only one group (a view, never saved), hide it, hear it alone, or show every track again",
   example: "Show me just the counter-melody group.", say: "Say the group, and only (the default), hide, or hear it alone; or say show everything.",
   spec: "show_group {group?, only?, hide?, solo?}: acts on a track group by name (an unknown name is an error listing the song's groups). only yes (the default when nothing else is given) shows ONLY that group's tracks in the roll — the others are dimmed and still play, the SAME as the O on the group's chip; it is a view for this session, never saved and never an undo step, and opening a song clears it; only no shows every track again (group may be left out for that). hide yes/no hides or shows just that group's tracks. solo yes hears ONLY that group (its tracks soloed, every other solo off — the chip menu's Hear only); solo no clears the solos. Hidden is never muted. hide and solo are saved on the tracks' track: annotations like H, M and S (one undo step); works on a capture too.",
   run(a) { return askShowGroup(a).note; }},
  {name: "view", args: "as? part?", gloss: "show the roll, tracks or score; one instrument or all", quiet: true,
   example: "Show me just the guitar in the score.", say: "Say roll, tracks or score, and which instrument; or say the full score.",
   spec: "view {as?, part?}: what the screen shows; nothing in the song changes and it is never an undo step. as = roll | tracks | score, the SAME as View ▾ → View type; left out, the view stays. part = one instrument by its track name (or a list of them; an unknown name is an error listing the instruments), or full for every instrument again: the SAME as Show only under Select several tracks, for this session, in the roll and the score. The others still play. To move to a bar use go_to; to print or save the score use export with formats: pages. The score scrolls here: turning pages, staff size, full screen and as: pages are only in the iPad app, so say that when he asks for them.",
   run(a) { return askView(a).note; }},
  {name: "hide_drum_tracks", args: "on?", gloss: "hide (or show) every drum track for this session",
   example: "Hide the drum tracks.", say: "Say hide or show the drum tracks (or leave it and I flip it).",
   spec: "hide_drum_tracks {on?}: on is yes (hide every drum track from the roll, score and lanes), no (show them again), or left out to flip the switch — the SAME \"Hide drum tracks\" switch as View ▾ → Display. It lasts this session only and covers songs opened later; it writes no annotation and changes nothing in the song (a track's own H, saved with the song, is separate). Drum tracks are the ones the app treats as drums (a kit, channel 10, or the Drums checkbox ticked in its voice menu). Still plays unless a track is muted.",
   run(a) { return askHideDrumTracks(a).note; }},
  {name: "song_version", args: "version", gloss: "switch a song between its 8-bit and 16-bit version", quiet: true,
   example: "Play me the 8-bit version.", say: "Say 8-bit or 16-bit.",
   spec: "song_version {version}: version = 8-bit | 16-bit, on a song whose tracks are in two versions: the SAME as the switch 8-bit | 16-bit beside Play. One version is heard and shown at a time, also while it plays; nothing in the song changes, it is not saved and never an undo step. A song with one version has no switch, and its note says so. Making a second version is only in the iPad app (File, Add an 8-bit or 16-bit version).",
   run(a) { return askSongVersion(a).note; }},
  {name: "coach_comments", args: "op? text?", gloss: "read the coach's comments on this song, or import pasted ones",
   example: "What did she say about bar 5?", say: "Ask for her comments (\"what did the coach say?\"), or paste what she sent and say \"import these\".",
   spec: "coach_comments {op?, text?}: op read (the default) lists the open song's coach comments exactly as she wrote them — \"bar.beat · name · time: text\", one per line; op import adds the pasted text to them (lines like \"bar 12: text\", or the JSON of the share page; duplicates are skipped; nothing already there is changed). They are HERS, kept in <song>.comments.json beside the song and never in his annotations, and they are NOT in your context block: use this ONLY when the user asks what she said or asks you to import them. Then relay her words as written — add your own view, chord name, key or answer only when the user asks for it (in Learning mode under THE RULE: a hint first, then say it when he insists).",
   run(a) {
     if (!COACH_ENABLED) return "Coach comments are switched off for now";
     const op = String(askActGiven(a.op) ? a.op : "read").toLowerCase();
     if (op === "import") { if (!askActGiven(a.text)) throw new Error("import needs text — her comments as pasted"); return coachImportText(String(a.text)).message; }
     if (op !== "read") throw new Error("op is read or import");
     const list = coachCurrent();
     return list.length ? list.length + " coach comment" + (list.length === 1 ? "" : "s") + ":\n" + list.map(coachLine).join("\n") : "no coach comments on this song";
   }},
  {name: "keep_that", args: "track?", gloss: "write the last ~60s you noodled on the keys, at the cursor (one undo)",
   example: "Keep that on pulse 1.", say: "Say which track if it isn't the one already selected.",
   spec: "keep_that {track?}: writes whatever was just played on the on-screen keys or a MIDI keyboard — the rolling buffer 🎹 Keep that already keeps, up to the last 60 seconds — onto the named track (or the one already selected, if track is omitted) at the playhead, timed against the song's tempo exactly as the button does. One undo step, exactly like a take from Record. Refused while ● Record is running, on an audio track, or when nothing was played; own editable songs only.",
   run(a) { return askKeepThat(a).note; }},
  {name: "record_audio", args: "track? stop?", gloss: "ready or stop a mic take",
   example: "Get ready to record my guitar on the gtr track.", say: "Say which audio track, or stop to end a take.",
   spec: "record_audio {track?, stop?}: readies a microphone take — selects the named audio track (∿; a note track is an error) and answers \"ready: tap ● to start\". It never starts the take itself: the count-in and the microphone wait for the user's own tap on ● (the browser asks for a tap before it opens the mic). With no audio track it says to tap ＋∿ → Record with the microphone, which makes one. stop true ends a running take, as ● does, and says where it is being stored (one undo removes it). Refused at a speed other than 100% and on a song that isn't the user's own. The recording's sound is never sent to you. Only when the user asks.",
   run(a) { return askRecordAudio(a).note; }},
  {name: "album", args: "op album? song?", gloss: "play|next|prev|leave an album run", quiet: true,
   example: "Play the FF1 album.", say: "Name the op: play (name the album, and a song in it to start from), next, prev, or leave.",
   spec: "album {op, album?, song?}: op is play (starts an album run — album names it, from the catalog; an ambiguous name lists the matches; song optionally picks where in it to start, in the album's own shown order — game order or A–Z, whichever is in effect), next, prev (move within the running album), or leave (ends the run; this song keeps playing on its own). next/prev/leave refuse when no album is running. Sound must have been unlocked by one tap on Play this session, same as play.",
   async run(a) { return (await askAlbum(a)).note; }},
  // ---- song_file / set_pref (docs/ai-parity.md §5 batch 8, 2026-10-05):
  // song files and device prefs. Both reuse the File menu's / Settings
  // sheet's own functions — never a parallel path, no native dialogs (a
  // name collision that would otherwise pop appConfirm() is checked first
  // and errors instead of waiting on a tap that will never come).
  {name: "song_file", args: "op title? folder? label?", gloss: "new, save_version, versions, save_as, rename, or share_link", song: false,
   example: "Save a version called before drums.", say: "Say the op: new (a title, and a folder if you want one besides the default), save_version (a label, else \"Version N\"), versions (lists them), save_as (a title, and a folder), rename (the new name), or share_link.",
   spec: "song_file {op, title?, folder?, label?}: op new creates a fresh song (the File menu's ＋ New song, 120bpm/4-4 — bpm and meter aren't settable here) and immediately names it with title (and folder, else the last-used one) — errors instead of asking to replace when a local copy of that name already exists (the one case the real form would need a tap for). save_version snapshots this device's working copy + annotations, dated, under label (default \"Version N\"); own compositions only, and only once the song has a name (not an Untitled song — song_file new or save_as first). versions lists every saved version, newest first (restoring one needs your tap — not this action). save_as makes an editable copy of whatever is open (own songs, captures, anything) under title in folder (default the last-used one). rename changes the song's name — an uncommitted local draft renames its file; anything already saved gets a title override everywhere the dropdown shows it (needs a GitHub token). share_link gives the link your own song already has, once it's been published — a song that only lives on this device says so instead of a dead link. Only when the user explicitly asks.",
   async run(a) { return (await askSongFile(a)).note; }},
  {name: "set_pref", args: "name value", gloss: "a device preference: album_order, octave_numbers, debug_log, chip_stream, keep_pitch, sound, beat_subdivisions, volume_slider, publish_button, text_jump, auto_groups, or text_size", quiet: true, song: false,
   example: "Turn the debug log on.", say: "Say the name and the value: album_order (game or az), octave_numbers (on/off), debug_log (on/off), chip_stream (auto = console songs start right away, the rest loads while you listen; on = always in pieces, for testing; off = load the whole console song first), keep_pitch (on/off — off = tape-style: slower is lower), sound (chip or midi — what you hear), beat_subdivisions (true/false — the counter's e/&/a and +NN%), text_jump (true/false — whether the app may put the cursor in a text box by itself, which raises the iPad keyboard), volume_slider (true/false — the top bar's 🔊 master volume), publish_button (true/false — the footer Publish button), auto_groups (true/false — View › Display \"Instrument groups\": a game capture's automatic instrument groups), or text_size (small/default/large/larger).",
   get spec() { return "set_pref {name, value}: changes one device-local preference, same as the matching Settings-sheet control — never song state. name is album_order (game or az — the album strip's own order switch), octave_numbers (true/false — the 8va ‹›  readout), debug_log (true/false), chip_stream (on/off/auto — Settings › Other › Chip stream: auto, the default, starts a console song after its first couple of seconds and loads the rest while it plays; on always plays console songs in pieces, for testing; off loads the whole console song before it plays), keep_pitch (true/false — Settings › Other 'Keep pitch when the speed changes': a game song's console audio and recordings are time-stretched at any speed but 100%; false = tape-style, slower is lower), sound (chip or midi — what you hear), beat_subdivisions (true/false — the counter's e/&/a and +NN%), volume_slider (true/false — the top bar's 🔊 master volume), publish_button (true/false — the footer Publish button), text_jump (true/false — the app may put the cursor in a text box by itself; off by default on touch, where that raises the on-screen keyboard), auto_groups (true/false — View › Display \"Instrument groups\", on by default: a " + sysWord("snes") + ", " + sysWord("n64") + ", " + sysWord("ps1") + " or " + sysWord("ps2") + " capture opens with tracks grouped by the program number the file holds, Sample N / Instrument N / Program N, the game's own number and not General MIDI; the automatic Drums group is not affected), or text_size (small/default/large/larger, or 0.9/1/1.15/1.3). Learning mode is NOT on this list and never will be — it is a setting only the user flips himself, never through Ask. An unknown name errors listing the choices."; }, // a getter: the names are filled in when read (check.mjs rule 4)
   run(a) { return askSetPref(a).note; }},
  // ---- connect_ai: opens Connect your AI (src/ask/connect.js) only. A key is never an argument: the person pastes it themself.
  {name: "connect_ai", args: "provider?", gloss: "open Connect your AI (a key of their own)", quiet: true, song: false,
   example: "Connect your AI to OpenAI.", say: "Say which company if you know it: anthropic, openai, google or openrouter.",
   spec: "connect_ai {provider?}: opens the Connect your AI sheet: Paste a key (provider anthropic, openai, google or openrouter opens that company's key link and paste box), This device, or Other server. Never takes, reads or repeats a key: the user pastes it into the sheet and taps Test. An unknown provider errors listing the four.",
   run(a) {
     const id = askActGiven(a.provider) ? String(a.provider).toLowerCase().replace(/[^a-z]/g, "") : "";
     const p = id ? connectProviderById(id) : null;
     if (id && !p) throw new Error("provider is one of " + CONNECT_PROVIDERS.map(q => q.id).join(", "));
     openConnectSheet(p ? p.id : undefined);
     return "opened Connect your AI" + (p ? " on " + p.name : "") + ". Paste the key there and tap Test";
   }},
  // ---- icloud (nr docs/plans/2026-12-04-icloud-sync.md slices 2-4, 3): the Retro Player's Settings › iCloud
  {name: "icloud", args: "op", gloss: "Retro Player: keep the library in iCloud — on, off, status, report or download", quiet: true, song: false,
   example: "Turn on iCloud.", say: "Say on, off, status, report (the sync report to send when iCloud seems stuck), or download (Download all: every game only in iCloud comes onto this device).",
   spec: "icloud {op}: the Retro Player's Settings › iCloud, \"Keep my library in iCloud\". on: each game imported is also kept in the user's own private iCloud, and the games already in the Library go up one at a time while the app is open (resumable; a game removed from the Library is never sent); off: nothing more goes up — what is already in iCloud stays, nothing is deleted anywhere; status: the status line (off, putting your Library in iCloud · N of M games, sending N games, everything is in iCloud · N games, or why iCloud is not available); report: the sync report's text (counts, device ids and dates, the Library backup's counts, never a game's name); download: Settings › iCloud › Download all — every game only in iCloud (put there from his other iPhone or iPad) is asked for and comes in one at a time by itself, quietly, except games he removed from this device (each comes back by its own tap on its cloud row in the Library). Status also says how many games are only in iCloud. Small games (under 50 MB, with 5 GB left free) come down by themselves once the Library is up; removing a game here never removes it from iCloud. With iCloud on, the loop count, fade, sound-effects choices (Settings and each game's), By system / A–Z, the Song / Effect marks he set and loop points set by hand follow him to his other iPhone or iPad (newest change wins, the other kept in his iCloud); repeat, shuffle, Up next, Recent and List / Grid stay per device; the report counts them. Only in the Retro Player app on iPhone and iPad; anywhere else it errors.",
   async run(a) {
     const op = String(a.op == null ? "" : a.op).trim().toLowerCase();
     if (!["on", "off", "status", "report", "download"].includes(op)) throw new Error("op must be on, off, status, report or download");
     if (!cloudPlugin()) throw new Error("iCloud is only in the Retro Player app on iPhone and iPad (Settings › iCloud)");
     if (op === "report") return await cloudReport();
     if (op === "download") {
       await cloudRowsRefresh();
       const n = await cloudDownloadAll();
       return "iCloud: " + (n ? n + " game" + (n === 1 ? "" : "s") + " asked for — they come in one at a time" : "nothing only in iCloud to download");
     }
     const st = op === "status" ? await cloudRefresh() : await cloudSetOn(op === "on");
     const rows = op === "status" ? await cloudRowsRefresh() : null;
     return "iCloud: " + cloudStatusLine(st) + (rows && rows.length ? " · " + rows.length + " game" + (rows.length === 1 ? "" : "s") + " only in iCloud, not on this device" : "");
   }},
  // ---- covers (retro-player docs/plans/2026-12-12-cover-art.md step 6): the Retro Player's Settings › COVERS
  {name: "covers", args: "op", gloss: "games' box art", quiet: true, song: false,
   example: "Find covers for my games.", say: "Say find (look up games with no cover yet), again (look again for every game), status, on or off; or a region for every game's box: usa, japan, europe, or default.",
   get spec() { return "covers {op}: Settings › COVERS (the Retro Player's Settings, and Night Roll's Settings › Other, where the box art shows in File → Open: a game's folder opens on its covers — swipe for another region's box, tap for full screen — and a system folder's games carry a small one). Each game's box art is looked up on this device by its name and system in a free public box-art database (about 0.5 MB of data per game, once; a small copy stays on the device; nothing about the user is sent), and shown in its real shape (" + sysWord("snes") + " boxes wide, " + sysWord("nes") + " and " + sysWord("gb.mid") + " tall). find: games with no cover yet, and those that found none more than 30 days ago; again: every game again, keeping each picture until a new one is found; status: the count line (games, covers, none found, waiting for internet, or the pass in progress); on / off: the switch — off makes no request at all and keeps the pictures already found. A cover the user picked himself (a game's … › Choose a cover…) or the drawn cover he chose is never replaced by any of these. usa / japan / europe / default: Settings › Covers › Covers for all games — every game gets that country's box where the database has one (Europe also takes a European country's) and keeps its cover where it has none; default puts the usual box back (USA, then World, Europe, Japan); a box he swiped to on a game's page is replaced, his own picture from Files, a match he corrected and the drawn cover he chose stay; later imports follow it. In Night Roll a plain lookup covers only the games File → Open has shown; find, again and a region cover every game."; }, // a getter: the names are filled in when read (check.mjs rule 4)
   async run(a) {
     const op = String(a.op == null ? "" : a.op).trim().toLowerCase();
     if (!["find", "again", "status", "on", "off", "usa", "japan", "europe", "default"].includes(op)) throw new Error("op must be find, again, status, on, off, usa, japan, europe or default");
     await coversStart(); // Night Roll starts covers with its first File → Open: the rows must be read before a count or a pass
     if (op === "on" || op === "off") { coversSetOn(op === "on"); return "Covers: " + (op === "on" ? "on — " + coversLine() : "off, nothing is asked of the internet; pictures already found stay"); }
     if (op === "status") return "Covers: " + (coversOn() ? "" : "off · ") + coversLine();
     if (!coversOn()) throw new Error("covers are off in Settings › Covers (covers {op: on} turns them on)");
     if (["usa", "japan", "europe", "default"].includes(op)) { const n = coverRegionSet(op === "default" ? "" : op); return "Covers for all games: " + (op === "default" ? "Default" : op === "usa" ? "USA" : op[0].toUpperCase() + op.slice(1)) + " · looking at " + n + " game" + (n === 1 ? "" : "s") + " · " + coversLine(); }
     const n = coversScan(op);
     return "Covers: " + (n ? "looking up " + n + " game" + (n === 1 ? "" : "s") : "nothing to look up") + " · " + coversLine();
   }},
  // ---- playlist (retro-player#14, docs/plans/2026-12-21-retro-playlists.md): Favorites and his own playlists. Rename,
  // reorder and delete are not here: on-screen edits, and a delete is asked in the app's own sheet
  {name: "playlist", args: "op name?", gloss: "Favorites and playlists", quiet: true, song: false, player: true, // the Retro Player's own: the site and the iPad app never offer it
   example: "Add this song to my Road trip playlist.", say: "Say favorite or unfavorite (the playing song), add with a playlist's name (the playing song goes in it), new with a name, play or shuffle (Favorites, or a playlist by name), list, or show (Favorites, or a playlist by name).",
   spec: "playlist {op, name?}: the Retro Player's Favorites and playlists, kept on this device only. favorite / unfavorite: the playing song's heart; add {name}: puts the playing song in that playlist (the name as listed; \"Favorites\" = favorite); new {name}: makes an empty playlist (at most 60 characters, a name not taken); play / shuffle {name?}: Favorites (no name, or \"Favorites\") or that playlist becomes Up next and plays (Next, Previous, Repeat stay inside it); list: Favorites and every playlist with its song count; show {name?}: opens the Playlists tab, or that playlist's page. A name matches whole, letter case ignored. Renaming, reordering, removing a song and deleting a playlist are done on the screen (Edit, its …). Only in the Retro Player; elsewhere it errors.",
   run(a) {
     const op = String(a.op == null ? "" : a.op).trim().toLowerCase();
     if (!["favorite", "unfavorite", "add", "new", "play", "shuffle", "list", "show"].includes(op)) throw new Error("op must be favorite, unfavorite, add, new, play, shuffle, list or show");
     if (!PLAYER) throw new Error("playlists are only in the Retro Player");
     if (!listsLoaded()) throw new Error("the playlists are still loading — ask again in a moment");
     const name = String(a.name == null ? "" : a.name).trim(), favName = !name || name.toLowerCase() === "favorites";
     const find = () => { // "fav" or a playlist's id
       if (favName) return "fav";
       const l = listsSorted().find(x => x.name.toLowerCase() === name.toLowerCase());
       if (!l) throw new Error("no playlist is called " + JSON.stringify(name) + "; there are: Favorites" + listsSorted().map(x => ", " + x.name).join(""));
       return l.id;
     };
     const cur = () => { if (!S.currentPath) throw new Error("no song is playing"); return S.currentPath; };
     if (op === "favorite" || op === "unfavorite") { const p = cur(); playerFavSet(p, op === "favorite"); playerBar(); return (op === "favorite" ? "added to" : "removed from") + " Favorites"; }
     if (op === "add") {
       const p = cur(), id = find();
       if (id === "fav") { playerFavSet(p, true); playerBar(); return "added to Favorites"; }
       const r = playerListAdd(id, p);
       return (r === "already" ? "already in " : "added to ") + listById(id).name;
     }
     if (op === "new") {
       const why = listNameCheck(name);
       if (why) throw new Error(why);
       const id = listCreate(name);
       if (!id) throw new Error("the playlist could not be made");
       return "made " + name + " (empty)";
     }
     if (op === "play" || op === "shuffle") {
       const id = find();
       if (!playerPlayList(id, 0, op === "shuffle")) throw new Error(id === "fav" ? "no favorites to play" : "nothing in this playlist to play");
       return (op === "shuffle" ? "shuffling " : "playing ") + (id === "fav" ? "Favorites" : listById(id).name);
     }
     if (op === "list") return ["Favorites · " + playerListCount("fav"), ...listsSorted().map(l => l.name + " · " + playerListCount(l.id))].join("\n"); // the songs on this device, as the tab counts them
     playerPlaylistsOpen(name ? find() : null);
     return "showing " + (name ? (favName ? "Favorites" : listById(find()).name) : "Playlists");
   }},
  // ---- split_stems (docs/plans/stem-splitter.md §5.3): the open song's
  // recording → a stems + notes job on the Mac bridge; no song edit (no gate,
  // no undo) — the result is a NEW local draft that opens when the Mac is done.
  {name: "split_stems", args: "model? drums? preset? onset? frame? min_note_ms? mix? attach?", gloss: "split the open song's recording into stems on the Mac and make a new song of their notes",
   example: "Split this recording into stems and notes.", say: "Say it; add a model (htdemucs, htdemucs_6s, htdemucs_ft), a drum map (kit or frame), a preset (clean, default, detail) or the raw thresholds if you want them.",
   spec: "split_stems {model?, drums?, preset?, onset?, frame?, min_note_ms?, mix?, attach?}: takes the open song's recording (its first audio track — a song with none is refused: import the recording first), uploads it to the Mac bridge and starts the stems job (drums, bass, vocals, other — htdemucs_6s adds guitar and piano — plus the whole mix as a fifth track when mix is on, default on); when done, a NEW song opens with one track of notes per stem — notes only, no key, chord or meter labels — and the recording under them when attach is on (default on). drums is kit (kick/snare/hat), frame (frame drums, no hats) or off; preset is default, clean (drones and reverb tails: fewer tail-notes) or detail; onset and frame are 0–1, min_note_ms the shortest note kept. Answers with where to watch it (⏳ in the footer). Refuses while another split runs, and without the Mac bridge.",
   async run(a) {
     const o = {};
     if (askActGiven(a.model)) { if (!STEMS_MODELS.includes(String(a.model))) throw new Error("model must be one of " + STEMS_MODELS.join(", ")); o.model = String(a.model); }
     if (askActGiven(a.drums)) { if (!STEMS_DRUMS.includes(String(a.drums))) throw new Error("drums must be kit, frame or off"); o.drums = String(a.drums); }
     if (askActGiven(a.preset)) { if (!STEMS_PRESETS.includes(String(a.preset))) throw new Error("preset must be default, clean or detail"); o.preset = String(a.preset); }
     for (const k of ["onset", "frame"]) if (askActGiven(a[k])) { const v = +a[k]; if (!(v > 0 && v <= 1)) throw new Error(k + " must be a number between 0 and 1"); o[k] = v; }
     if (askActGiven(a.min_note_ms)) { const v = +a.min_note_ms; if (!(v > 0 && v <= 5000)) throw new Error("min_note_ms must be a number of milliseconds, 1–5000"); o.min_note_ms = v; }
     if (askActGiven(a.mix)) o.mix = askActTruthy(a.mix);
     if (askActGiven(a.attach)) o.attach = askActTruthy(a.attach);
     const job = await stemsSplitOpenSong(o);
     return "splitting " + job.name + " on the Mac — ⏳ in the footer shows progress; the new song (" + job.slug + "-stems) opens when it's done";
   }},
  // ---- export (docs/plans/2026-11-27-score-tab-export.md §5, phase 1): File ▾ →
  // Export score / tab… as an action. Song scope only — album/folder refuse
  // out loud until phase 2 (never silently export the song instead).
  {name: "export", args: "what? album? formats? parts? split? tab_for? in_staff? tuning? capo? annotations? paper?", gloss: "export pages, MusicXML, tab, MIDI or notes: song, album or folder (one zip if several)", song: false,
   example: "Export tab and MusicXML for this whole album, each part its own file.", say: "Say what (this song, its album, its folder, or an album by name), which formats (pages, MusicXML, tab, MIDI, notes text — the default is pages, MusicXML and tab), which parts (as shown, all, or track names), whether each part gets its own file, which tracks get tab, whether the pages draw TAB under the staff, the tab's tuning and capo, whether to include your own sections and chords, and Letter or A4.",
   spec: "export {what?, album?, formats?, parts?, split?, tab_for?, in_staff?, tuning?, capo?, annotations?, paper?}: exports the way File → Export score / tab… does. One file goes out as itself; more than one (several formats, per-part files, an album) goes out as ONE zip (\"<Song> – export.zip\" / \"<Album> – export.zip\", a folder per song inside). what = song (default — the open song) | album (the open song's album, or the album named by album=, which needs no open song) | folder (the open local song's folder). An album or folder runs as a ⏳ job: it opens each song in turn (the screen flips through them; the song that was open comes back at the end), adds an index.html and a manifest.json, and says where the zip landed. formats = a list of pages (the printable score), musicxml (opens in Guitar Pro, MuseScore and the guitar app; carries a TAB staff for the tab_for tracks), tab (one ASCII .txt per melodic part — 24 frets, strings and frets picked by the guitar app's fingering model, notes off the neck folded by an octave and starred), midi, notes (the .notes.txt text dump) — default pages, musicxml, tab. parts = shown (default — exactly the tracks the score view shows; per song for an album) | all | a list of track names (one song only). split = together (default — one file per format) | per_part (one file per chosen track; the kit stays one staff). tab_for = melodic (default — every chosen non-drum track) | a list of track names (one song only). in_staff = true draws a TAB staff under each tab_for staff on the pages (default: the remembered setting, off at first). tuning = standard | half-step-down | full-step-down | drop-d | drop-c-sharp | drop-c | open-g | open-d | open-e | dadgad (the tab, the MusicXML TAB staff and TAB on the pages follow it; default: the remembered setting, standard at first). capo = a fret 0-12 (0 = none; frets are then counted from the capo; default: the remembered setting). annotations = true adds the user's OWN section labels and chord annotations (never ✦ estimates) to the files — MusicXML rehearsal marks and chord symbols, a line above each tab system, text above the pages' top staff; default false, every time. paper = letter | a4 (the remembered device setting otherwise). Never changes a song; the files carry nothing the user didn't declare — a key signature only where a key: annotation governs, meter digits only when a timesig: annotation does, chord or section names only his own and only with annotations = true (Learning mode is the law). Only when the user asks to export.",
   async run(a) {
     const req = exportReqFromWords(a, askFindTrackIndex);
     const out = await runExportRequest(req);
     if (out && out.refused) throw new Error(out.refused);
     if (!out) throw new Error(S.statusHistory.length ? S.statusHistory[S.statusHistory.length - 1].text : "nothing exported"); // the refusal the run put on the status line
     return out.line;
   }},
  // ---- Stems out (night-roll#60, docs/plans/2026-12-24-stems-export.md): no song edit, so no gate and no undo
  {name: "export_stems", args: "all?", gloss: "one WAV per track or console voice, as a zip",
   example: "Export the stems of this song.", say: "Say it; add \"all tracks\" to include the muted and hidden ones.",
   spec: "export_stems {all?}: exports the open song the way File → Download audio… → Stems does: one WAV per track, or per console voice on a game recording, all as long as the full mix and starting with it, named with the track's number and name, in ONE zip (\"<song> stems.zip\"). The tracks heard now go in: muted, not-soloed and hidden ones are left out unless all is true. Each stem carries its fader, pan, EQ and reverb; together they add up to the full mix. Answers at once: the Download audio window opens with the progress and Cancel, and the zip goes to the share sheet (iPad) or downloads (browser) when it is done; a long song takes a while, and play waits until then. The song is not changed. Not split_stems, which takes a RECORDING apart into notes on the Mac.",
   run(a) { return audioStemsStart(askActGiven(a.all) && askActTruthy(a.all)); }},
  // ---- Remix with Suno (docs/plans/2026-12-27-suno-remix.md): opens the window, never sends: a send spends the person's Suno credits
  {name: "remix", args: "style?", gloss: "open Remix with Suno for this song",
   example: "Remix this with Suno as a metal band.", say: "Say it, with the style you want; you tap Send to Suno yourself.",
   spec: "remix {style?}: opens File → Remix with Suno… for the open song with the style filled in (a few words: genre, instruments, mood). It sends NOTHING: a remix uses the user's own Suno credits, so only the user's tap on Send to Suno starts one. Say that the window is open and that the tap is theirs. Only the user's own songs can go. Needs the Suno helper running on their computer; the window says how. Only when the user asks for a remix or names Suno.",
   run(a) { if (SIMPLE_AI || PLAYER) throw new Error("this version has no Suno remix"); const no = sunoRefusal(); if (no) throw new Error(no); sunoOpen(askActGiven(a.style) ? String(a.style).slice(0, 1000) : ""); return "Remix with Suno is open — nothing is sent until the user taps Send to Suno"; }},
  // ---- import a folder (nr plans/2026-12-04-import-folder.md 4.3): the iPad app's Import › Choose a folder… — the system's
  // folder picker needs his tap, so this only opens it. The web has no folder import in the editor yet: it opens Import….
  {name: "import_folder", args: "", gloss: "open Import a folder… — the user picks the folder", song: false,
   example: "Import a folder.", say: "Just that; the folder picker opens and you pick the folder (or several).",
   spec: "import_folder {}: opens Import a folder… — the system's folder picker (Files on the iPad). The user picks one folder or several; every music file Night Roll imports in them comes in, each folder that holds music its own album (Disc 1 / Disc 2 folders stay one album, each .zip its own), pictures, notes, recordings and other files left alone and counted; console rips capture in turn in ⏳ Jobs, MIDI folders open one albums sheet with each folder's name filled in. You cannot pick the folder yourself: say that the picker is open. Nothing in the folder is changed and no song is touched. On the web app, which has no folder import in the editor yet, it opens Import… instead, where a folder's files can be picked together. Only when the user asks to import a folder.",
   run() {
     const hub = typeof document !== "undefined" && document.getElementById("fileimporthub");
     if (!hub) throw new Error("the Import window isn't available here");
     hub.click();
     return "Import… is open — the web app has no folder import yet: pick the folder's files together with Choose files… (Import a folder… is in the iPad app)";
   }},
  {name: "help", args: "name?", gloss: "the action list, or one action's full text", song: false,
   example: "What can you do?", say: "That lists them; \"help with drummer\" gives one action's details.",
   spec: "help {name?}: without name, the index of every action available in this chat; with one, that action's full text (args, rules, what it answers).",
   run(a) { const n = [a.name, a.about, a.action, a.topic].find(askActGiven); return askActGiven(n) ? askActSpec(n) : askActIndex(!!S.askGeneral) + "\nhelp {name} gives one action's full text."; }},
];
export function askActList(general, everyEdition) { // the registry in index order (by name — stable across sessions and songs); the general chat gets only what needs no open song; a player: true entry only in the Retro Player (everyEdition: the Help page's full list)
  return ASK_ACTIONS.filter(d => !d.ipadOnly && (!general || d.song === false) && (everyEdition || !d.player || PLAYER)).slice().sort((x, y) => (x.name < y.name ? -1 : x.name > y.name ? 1 : 0));
}
export function askActFind(name, general) { const n = String(name === undefined || name === null ? "" : name).trim().toLowerCase(); return askActList(general).find(d => d.name === n) || null; }
export function askActOffered(name) { return askActList(!!S.askGeneral).some(d => d.name === String(name)); } // is this action in the open chat's index? (the tests' question; what ASK_SONG_ONLY_TOOLS answered before batch 3)
export function askActLine(d) { return d.name + (d.args ? " " + d.args : "") + " — " + d.gloss; }
export function askActIndex(general) { return askActList(general).map(askActLine).join("\n"); }
export function askActDump() { // what the iPad app generates its own action list from: every entry but the Retro Player's, in name order, the ipadOnly ones too
  const all = ASK_ACTIONS.filter(d => !d.player).slice().sort((x, y) => (x.name < y.name ? -1 : 1)), t = askActTool(false).function;
  return {head: ASK_ACT_HEAD, foot: ASK_ACT_FOOT, index: all.map(askActLine), actions: all.map(d => ({name: d.name, args: d.args, gloss: d.gloss, quiet: !!d.quiet, song: d.song !== false, example: d.example, say: d.say, spec: d.spec})), params: t.parameters};
}
export function askActSpec(name) {
  const d = askActFind(name, false);
  if (!d) return "no action named \"" + name + "\" — actions:\n" + askActIndex(!!S.askGeneral);
  return d.spec + (d.quiet ? " Quiet: its result line is the whole reply." : "");
}
export function askActTool(general) { // the ONE declaration: fixed header, the index, fixed footer — nothing per-message in it; null when the variant has no actions
  if (!askActList(general).length) return null;
  return {type: "function", function: {name: "act", description: ASK_ACT_HEAD + "\n" + askActIndex(general) + "\n" + ASK_ACT_FOOT,
    parameters: {type: "object", properties: {do: {type: "array", description: "the actions, in order; each item is {action, ...its args}",
      items: {type: "object", properties: {action: {type: "string"}}, required: ["action"]}}}, required: ["do"]}}};
}
// ---- the call, as a model (or anything else) sends it. Forgiving on
// purpose (Josh via Ask #443: LM Studio / Ollama models emit sloppier JSON
// and have small windows — the error, not a refusal, is where they learn):
// a JSON string where an object or list was meant; one item where a list
// was; a list nested one deep where one item was; args under args /
// arguments / params / input, or flat beside action, or a one-item list; an
// item that is a bare action name. Each tolerance has a test.
export function askActJSON(v) { // a JSON string where a value was meant → the value; anything else as it came
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!/^[[{]/.test(t)) return v;
  try { return JSON.parse(t); } catch (err) { return v; }
}
export function askActItems(input) { // → [{action, args}], or throws naming the shape wanted
  const shape = "send {\"do\": [{\"action\": \"<name>\", ...its args}]}";
  const parsed = askActJSON(input);
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed._parse_error) throw new Error("the call's arguments weren't valid JSON (" + parsed._parse_error + ") — " + shape);
  let list = parsed;
  if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
    if (parsed.do !== undefined) list = askActJSON(parsed.do);
    else if (parsed.actions !== undefined) list = askActJSON(parsed.actions);
    else list = Object.keys(parsed).length ? [parsed] : [];
  }
  if (typeof list === "string") list = [list];
  if (!Array.isArray(list)) list = list && typeof list === "object" ? [list] : [];
  list = list.flat(Infinity).map(askActJSON);
  if (!list.length) throw new Error("nothing to do — " + shape);
  const ARGKEYS = ["args", "arguments", "params", "parameters", "input"];
  return list.map((it, i) => {
    if (typeof it === "string") it = {action: it};
    if (!it || typeof it !== "object" || Array.isArray(it)) throw new Error("item " + (i + 1) + " isn't an action: " + JSON.stringify(it) + " — " + shape);
    const nameKey = ["action", "name", "tool"].find(k => askActGiven(it[k])); // name/tool stand in for action only when action is absent — help's own `name` arg must survive
    const action = nameKey ? String(it[nameKey]).trim() : "";
    if (!action) throw new Error("item " + (i + 1) + " names no action: " + JSON.stringify(it) + " — " + shape);
    const args = {};
    for (const k of ARGKEYS) if (it[k] !== undefined) {
      const v = askActJSON(it[k]);
      if (Array.isArray(v)) { if (v.length === 1 && v[0] && typeof v[0] === "object") Object.assign(args, v[0]); }
      else if (v && typeof v === "object") Object.assign(args, v);
    }
    for (const [k, v] of Object.entries(it)) if (k !== nameKey && !ARGKEYS.includes(k)) args[k] = v;
    return {action, args};
  });
}
// ---- open_song's first half (docs/ai-parity.md §4): find the song, remember
// the switch, answer — and open NOTHING here. The AI library runs tool rounds
// inside one exchange and stores the whole reply under the chat it started
// in; a switch mid-reply would read the new song's context into the old
// song's chat. askLanded (src/ask/client.js) runs the second half once the
// reply has landed. The lookup is askSongPath's (catalog + this device's
// drafts, an ambiguous name errors with the candidates — never a guess).
export function askOpenSongQueue(a) {
  if (LINK_SONGS) throw new Error("this song is being viewed from a link to another repo — open_song only opens songs from this Night Roll's own list");
  if (S.askTerminal) throw new Error("the ✦ Claude tab goes to Claude Code on the Mac — nothing opens from here");
  if (S.songLoading) throw new Error("still opening the last song — ask again when it's in");
  if (S.askHopKey && S.askHopKey === askStoreKey()) throw new Error("a carried-over request can't open another song — ask for that yourself in this chat");
  if (S.askSwitch) throw new Error("the song is changing — ask again in " + S.askSwitch.title + "'s chat");
  const path = askSongPath([a.song, a.path, a.title, a.name].find(askActGiven));
  const title = songTitleOf(path);
  const then = askActGiven(a.then) ? String(a.then).trim() : "";
  if (path === S.songKey && !S.askGeneral && !then) return title + " is already open";
  const from = askStoreKey();
  const inFlight = askStore(from).msgs.filter(m => m.role === "user" && m.pending).pop(); // the message that asked, as the user typed it — the ↪ line quotes it
  S.askSwitch = {path, title, then, from, fromTitle: S.askGeneral ? "the general chat" : songTitleOf(S.songKey || ""), said: inFlight ? askShotDisplayText(inFlight.content) : "", t: Date.now()};
  const notes = [];
  if (path === S.songKey) notes.push("already open");
  if (S.albumRun && path !== S.songKey) notes.push("the album run ends");
  if (S.songKey && path !== S.songKey && draftDirtyState(S.songKey)) notes.push(songTitleOf(S.songKey) + "'s changes are kept");
  return "opening " + title + (notes.length ? " — " + notes.join("; ") : "") + (then ? " · then: " + then : "");
}
export async function runActions(items, general) { // the model-free door: [{action, args}] in order, stopping at the first failure → {lines, quiet, failed}
  const lines = [];
  let quiet = true;
  for (let i = 0; i < items.length; i++) {
    const it = items[i] || {};
    const def = askActFind(it.action, false);
    const fail = (message, unknown) => ({lines, quiet: false, failed: {step: i + 1, action: String(it.action), message, unknown: !!unknown}});
    if (!def) return fail("no action named \"" + it.action + "\"", true);
    if (S.askSwitch && def.name !== "open_song") return fail("the song is changing — ask again in " + S.askSwitch.title + "'s chat"); // open_song ran (in this call or earlier in this reply): it is the last thing that happens here (docs/ai-parity.md §4)
    if (def.song !== false && general) return fail("\"" + def.name + "\" works in a song's ♪ chat, not here");
    if (def.song !== false && !S.song) return fail("no song open");
    countUsage("ask.act." + def.name.toLowerCase().replace(/[^a-z0-9_]/g, "_")); // the registry name only, never the args
    try { lines.push(String(await def.run(it.args || {}))); } catch (err) { return fail(String(err && err.message || err)); }
    if (!def.quiet) quiet = false;
  }
  return {lines, quiet, failed: null};
}
export async function askAct(input) { // the tool entry (askRunTool "act"): normalize, run, word the outcome for the model
  const general = !!S.askGeneral;
  let items;
  try { items = askActItems(input); } catch (err) { throw new Error(err.message + "\nactions:\n" + askActIndex(general)); }
  const release = askHoldGrid(); // one frame from the first action to the last (review A4): an action that declares a meter does not renumber the next one's bars
  let r;
  try { r = await runActions(items, general); } finally { release(); }
  const done = r.lines.map((l, i) => (items.length > 1 ? (i + 1) + ". " : "") + l);
  if (r.failed) {
    const f = r.failed;
    throw new Error((items.length > 1 ? "step " + f.step + " (" + f.action + ") failed: " : "") + f.message +
      (done.length ? "\ndone before it: " + done.join("; ") : "") +
      "\n\n" + (f.unknown ? "actions:\n" + askActIndex(general) : askActSpec(f.action)));
  }
  const text = done.join("\n");
  return r.quiet ? {final: text} : text; // {final}: the AI library ends the exchange with this text, no second model round
}
// ---- shared validation: every message names the bad arg and the range,
// nothing runs until every arg of the item is good
export function askActGiven(v) { return v !== undefined && v !== null && v !== ""; }
export function askActTruthy(v) { return v === true || v === 1 || /^(true|yes|on|1)$/i.test(String(v === undefined || v === null ? "" : v).trim()); }
export function askActInt(v, name, lo, hi, nBars) {
  const n = Math.round(+v);
  if (!Number.isFinite(+v) || String(v).trim() === "" || n < lo || n > hi) throw new Error(name + " must be a whole number " + lo + "–" + hi + (nBars ? " (this song has " + nBars + " bar" + (nBars === 1 ? "" : "s") + ")" : ""));
  return n;
}
export function askActBarBeat(a, barKey, beatKey, cap) { // → {bar, beat, tick, label} — ruler bar, counted beat of the declared meter; bar 0 = the pickup bar while one exists (#1192)
  const nBars = askBarsCount();
  const bar = askActInt(a[barKey], barKey, askFirstBar(), cap, nBars);
  const beats = askBeatsPerBar();
  let beat = 1;
  if (askActGiven(a[beatKey])) { beat = +a[beatKey]; if (!(beat >= 1 && beat < beats + 1)) throw new Error(beatKey + " must be ≥ 1 and < " + (beats + 1) + " (" + beats + " beats per bar)"); }
  const tick = askLandTick(bar, beat); // bar 0's early beats lie before the song, and bar 1 beat 1 is the song start: land on it
  return {bar, beat, tick, label: bar + "." + askActBeatText(beat)};
}
export function askActBeatText(q) { return (Math.round(q * 100) / 100).toString(); }
export function askActPosText(tick) { return askPosText(tick); } // "13.1" for a tick, the ruler's own bar.beat (the pickup frame: "0.4" inside a pickup; a capture's own beat)
export function askUndoDescribe(e, flipped) { // what an undo entry did, by counting its leaves — "12 notes added, 3 changed"; flipped = the entry is an invertEdit of the edit (the redo stack), so added and erased trade places
  const c = {added: 0, erased: 0, changed: 0}, other = [];
  const walk = v => {
    if (!v) return;
    if (v.kind === "group") { if (v.what) { other.push(v.what); return; } (v.entries || []).forEach(walk); return; } // a labelled group says it in its own words (a mic take: "the take on mic 1 (a new track)")
    if (v.kind === "add") c.added++;
    else if (v.kind === "erase") c.erased++;
    else if (v.kind === "addBatch") c.added += (v.items || []).length;
    else if (v.kind === "eraseBatch") c.erased += (v.items || []).length;
    else if (v.kind === "mod") c.changed += (v.items || []).length;
    else if (v.kind === "anno") other.push(v.what || "the annotation layer"); // editor Save/Delete and band-edge drags name theirs (annoUndoEntry)
    else if (v.kind === "trackRemove") other.push("a track removed");
    else if (v.kind === "trackInsert") other.push("a track added");
    else if (v.kind === "trackReorder") other.push("tracks reordered");
    else other.push(String(v.kind));
  };
  walk(e);
  if (flipped) [c.added, c.erased] = [c.erased, c.added];
  const n = (k, word) => k + " note" + (k === 1 ? "" : "s") + " " + word;
  const parts = [];
  if (c.added) parts.push(n(c.added, "added"));
  if (c.erased) parts.push(n(c.erased, "erased"));
  if (c.changed) parts.push(n(c.changed, "changed"));
  parts.push(...new Set(other));
  return parts.join(", ") || "an edit";
}
// ---- the Help sheet's "AI commands" rows (Josh via Ask #451): generated
// from the registry so the sheet never drifts from what Ask can do. tools/
// build_ask_help.mjs writes this between help/help.html's ask-commands
// markers; a vm test compares the file against this function.
export function askHelpCommandsHTML() {
  const esc = s => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rows = [];
  rows.push("<dt>AI commands</dt><dd>Everything you can tell Ask, one row each — a phrase that works, then how to phrase your own. Several at once run in order (\"go to bar 13 and play\"); a quick one (go to, play, stop, select) answers with its one line and nothing more. Ask only ever does what you asked in that message. Generated from the app's own action list, so this is exactly what it can do today.</dd>");
  for (const d of askActList(false, true)) rows.push("<dt>Ask: " + esc(d.gloss) + "</dt><dd><b>“" + esc(d.example) + "”</b> " + esc(d.say) + " <i>(act: " + esc(d.name + (d.args ? " " + d.args : "")) + ")</i></dd>");
  return rows.join("\n      ");
}
