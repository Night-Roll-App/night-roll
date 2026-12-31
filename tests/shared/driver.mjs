// The web's player for the shared tests (parity/tests, format in tools/shared-tests.mjs, plan: nr
// docs/plans/2026-12-24-shared-tests.md). It plays the steps on the app's real modules in the vm harness: no browser,
// no sound card, a fake clock. The harness draws no page, so whether a control is on screen is answered from the markup
// in index.html, startsHidden in the list, and what the app itself has since done to the control.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp, pev } from "../harness.mjs";
import { webMarkup } from "../../tools/parity-check.mjs";
import { STEPS, WORDS, PPQ, SIXTEENTH, controlOn, cellOf, tickOf, lengthOf, songNotes, noteName, holds, say, readMidNotes } from "../../tools/shared-tests.mjs";

const ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const FOLDER = "albums/compositions/nightroll/"; // the test app's own memory, never a file
const STEP_MS = 20, SETTLE_MS = 1000, HOLD_MS = 800, GRAB_MS = 200; // GRAB_MS: past the app's hold-to-grab wait (input/gestures.js HOLD_MS)
const SHEETS = ["filesheet", "metsheet", "settingssheet", "confirmsheet"]; // on screen only while they carry the class "on"
const MADE = ["grouppop", "voicemenu", "trackbar"]; // what the app fills itself
const SHOULD = { "=": "be", has: "have", lacks: "not have", past: "be past", before: "be before", between: "be between" };
const EXPORTS = { "audio/midi": "midi", "audio/wav": "wav", "application/pdf": "pdf" };

/** the app did not do what the step says. Anything else thrown is a broken test or driver, and no `fails` mark excuses it */
export class StepFailed extends Error {}
const fail = why => { throw new StepFailed(why); };

/** an app with the test's songs in it, the first one open */
export async function openApp(test, { songs, list, root = ROOT }) {
  const app = await createApp({ intervals: true, root }), html = readFileSync(path.join(root, "index.html"), "utf8");
  const val = code => { const s = app.run(`JSON.stringify(${code})`); return s === undefined ? undefined : JSON.parse(s); };
  // the harness leaves document.querySelectorAll out so the page-only wiring at boot stays off; some click handlers use it
  // bare, so from here on both find the buttons the app itself put into a group ("#drstyle button", "#drstyle button.active",
  // the Drummer's and the Bassist's settings) and nothing else. gridchip is then looked into by syncDurSeg.
  const under = el => (el.children || []).flatMap(k => [k, ...under(k)]);
  app.context.__buttons = sel => { const m = /^#([\w-]+) button(\.active)?$/.exec(sel); return m ? under(app.el(m[1])).filter(k => !m[2] || k.classList.contains("active")) : []; };
  app.run("document.querySelectorAll = s => __buttons(s); document.querySelector = s => __buttons(s)[0] ?? null");
  app.el("gridchip").querySelector = () => null;
  app.el("dpdiv").value = "2"; // the squares per beat index.html marks as selected (8ths)
  const names = [test.song].flat();
  for (const name of names) {
    const s = songs.get(name), [num, den] = s.meter.split("/").map(Number);
    app.run(`createComposition(${s.tempo}, ${num}, ${den}); renameLocalKeys(S.songKey, ${JSON.stringify(FOLDER + name + ".mid")});`);
    app.run(`S.song.tracks[0].notes.push(...${JSON.stringify(songNotes(s).map(n => ({ ...n, v: 80 })))}); saveDraft();`);
  }
  if (test.steps.some(s => String(s[1]).includes("(SoundFonts)"))) ownFont(app);
  // a test of the Annotation window has it docked beside the roll, as on a wide screen
  if (test.steps.some(s => String(s[1]).startsWith("Annotation: "))) app.run(`window.innerWidth = 1000; S.wm = {right: {ids: ["noteeditor"], active: "noteeditor", w: 360, mode: "full"}}; document.getElementById("noteeditor").classList.add("on"); wmLayoutAll();`);
  await app.run(`openDraft(${JSON.stringify(FOLDER + names[0] + ".mid")})`); // as File > Open does it, so the whole song is framed on screen
  return new Player(app, val, html, list, songs);
}

/** a made-up SoundFont on this device and a made-up place at GitHub, signed in (the iPad's: NR_UITEST_OWNFONTS). No network; a write fails the step */
function ownFont(app) {
  Object.assign(app.context, {
    __font: { name: "Old piano", presets: [{ name: "Soft", bank: 0, program: 0 }], samples: {} },
    __github: async (url, o = {}) => {
      if ((o.method || "GET") !== "GET") { app.sent = `${o.method} ${url}`; return { ok: false, status: 500, json: async () => ({}) }; }
      return /contents\/soundfonts/.test(url) ? { ok: true, status: 200, json: async () => [] } : new Promise(() => {});
    },
  });
  app.run(`localStorage.setItem("ff1roll-sf2-index", JSON.stringify([{name: "Old piano", slug: "old-piano"}])); localStorage.setItem("ff1roll-ghtoken", "made-up");
    saveCfg({nsfRepo: "maya-example/sounds", nsfBase: "https://example.invalid/"}); cfg.c = null; sf2PlayModule = Promise.resolve({parseSf2: () => __font});
    idbSf2Get = () => Promise.resolve(new Uint8Array(24)); fetch = __github;`);
}

class Player {
  constructor(app, val, html, list, songs) {
    Object.assign(this, { app, val, html, list, songs, files: [] });
    this.markup = new Map(webMarkup(html).controls.map(c => [c.id, c]));
  }
  /** the seed file of the song that is open now ("seed" in a test means this one) */
  get song() { return this.songs.get(this.read("song")) ?? [...this.songs.values()][0]; }
  async wait(ms) { for (let t = 0; t < ms; t += STEP_MS) { this.app.tick(STEP_MS); await new Promise(r => setImmediate(r)); } }

  // ---- controls
  find(name) { const c = controlOn(this.list, name, "web"); return c.attr === "id" ? { id: c.value, el: this.app.el(c.value) } : typeof c === "string" ? { id: c, el: this.menuRow(c) ?? this.app.el(c) } : { ...c, id: c.in, el: this.app.el(c.in) }; }
  menuRow(id) { // a row of a control's own menu (groups.js openChipMenu), of a track's menu, or a track's ▾ is made by the app: not in index.html
    if (this.markup.has(id)) return undefined;
    const among = el => (el.children || []).flatMap(k => [k, ...among(k)]);
    for (const box of MADE) { const el = among(this.app.el(box)).find(k => k.id === id); if (el) return el; }
  }
  shown(name) {
    const { id, el } = this.find(name);
    if (this.boxesOf(id).some(b => (this.app.el(b).style.display ?? this.atRest(b)) === "none")) return false;
    const made = this.menuRow(id);
    if (made) { let top = made; while (top._parent && !MADE.some(b => this.app.el(b) === top)) top = top._parent; return top === this.app.el("trackbar") || top.classList.contains("on"); }
    if (!this.markup.has(id) && !this.find(name).in) return false; // the app makes it, and has not
    const sheet = this.markup.get(id)?.screen, d = el.style.display;
    if (SHEETS.includes(sheet) && !this.app.el(sheet).classList.contains("on")) return false;
    if (d !== undefined) return d !== "none"; // the app has set it since
    const tag = new RegExp(`<[^>]*\\sid="${id}"[^>]*>`).exec(this.html)?.[0] ?? "";
    return !/display\s*:\s*none/.test(tag) && !(this.list.startsHidden?.web ?? []).includes(id);
  }
  boxesOf(id) { // the rows with an id around a control: one of them hidden hides it too
    const html = this.html.replace(/<!--[\s\S]*?-->/g, ""), at = html.search(new RegExp(`\\sid="${id}"`)), open = [];
    if (at < 0) return [];
    for (const m of html.slice(0, html.lastIndexOf("<", at)).matchAll(/<(\/?)div\b((?:"[^"]*"|[^>"])*)>/g)) m[1] ? open.pop() : open.push(m[2]);
    return open.filter(a => /class="row"/.test(a)).map(a => /\sid="([^"]+)"/.exec(a)?.[1]).filter(Boolean);
  }
  atRest(id) { return new RegExp(`\\sid="${id}"[^>]*style="[^"]*display\\s*:\\s*none`).test(this.html) ? "none" : ""; }
  reach(name) { // what a finger could touch: a stub answers a click even when a person could not make it
    if (this.find(name).id === "filehelp" && !this.shown(name)) this.app.el("filesheetbtn").click(); // a line of the File menu here; the iPad has it in a menu of its own, and its driver opens that one
    if (this.find(name).id === "vmsoundfonts" && !this.shown(name)) // a track's menu opens inside the family of its sound here; the iPad's opens on the list of families
      (this.app.el("voicemenu").children ?? []).find(b => String(b.textContent).startsWith("‹ "))?.click();
    if (!this.shown(name)) fail(`${name} is not on screen`);
    const c = this.find(name);
    if (c.el.disabled) fail(`${name} is greyed out`);
    return c;
  }
  click(c) {
    if (!c.in) { c.el.click(); if (typeof c.el.onclick === "function") c.el.onclick({ type: "click", target: c.el }); return; } // the harness's click() leaves out onclick, which the question box uses
    const key = c.attr.replace(/^data-/, "").replace(/-(\w)/g, (_, x) => x.toUpperCase()), button = { dataset: { [key]: c.value } };
    this.app.dispatch(c.in, { type: "click", target: { closest: () => button } }); // no id of its own: its container hears the click, as in the page
  }
  label(name) { const { id, el } = this.find(name); return (el.textContent || this.markup.get(id)?.label || "").trim(); }

  // ---- the roll and the ruler (canvas points; the canvas is 800 by 600 and sits at 0,0)
  at(tick, pitch) {
    const p = this.val(`{x: S.RULER_W + (${tick} / S.song.ppq) * S.view.pxq - S.view.x, y: ${pitch === undefined ? "10" : `S.RULER_H + (topRow() - noteRow(0, ${pitch})) * S.view.rowH - S.view.y + S.view.rowH / 2`}, left: S.RULER_W, top: ${pitch === undefined ? 0 : "S.RULER_H"}}`);
    return { ...p, on: p.x >= p.left && p.x <= 800 && p.y >= p.top && p.y <= 600 };
  }
  spot(what, tick, pitch) { const p = this.at(tick, pitch); if (!p.on) fail(`${what} is not on screen`); return p; }
  finger(type, p) { this.app.dispatch("roll", pev(type, { pointerType: "touch", clientX: p.x, clientY: p.y })); }
  async drag(from, to, wait) {
    this.finger("pointerdown", from);
    await this.wait(wait);
    for (let i = 1; i <= 8; i++) this.finger("pointermove", { x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 });
    this.finger("pointerup", to);
  }
  note(place) {
    const c = cellOf(place, this.song), n = this.read("note list").find(x => x.t === c.t && x.p === c.p);
    return n ?? fail(`there is no note at ${place}`);
  }

  // ---- what the app says, as the canonical values of WORDS
  read(word) {
    const v = this.val;
    switch (word) {
      case "song": return v("(S.songKey || '').split('/').pop().replace(/\\.midi?$/i, '')");
      case "playing": return v("!!S.playing") ? "yes" : "no";
      case "position": return v("S.playing ? secToTick(S.song, heardSec()) : S.playCursor");
      case "metronome": return v("!!met.on") ? "on" : "off";
      case "loop": return v("S.rangeSel ? {a: S.rangeSel.a, b: S.rangeSel.b} : null");
      case "looping": return v("!!(S.rangeSel && S.rangeSel.cycle && !S.rangeSel.off)") ? "yes" : "no";
      case "note list": return v(`S.song.tracks.flatMap(tr => tr.notes.filter(n => !n.gone).map(n => ({t: n.t * ${PPQ} / S.song.ppq, p: n.p, d: n.d * ${PPQ} / S.song.ppq})))`);
      case "notes": return this.read("note list").length;
      case "selected": return v(`selEditItems().map(({n}) => ({t: n.t * ${PPQ} / S.song.ppq, p: n.p}))`);
      case "tool": return v("S.mode") ?? "none";
      case "note value": return v(`4 / S.pencilNV * S.pencilMod * ${PPQ}`);
      case "can undo": return v("S.editUndo.length > 0") ? "yes" : "no";
      case "can redo": return v("S.editRedo.length > 0") ? "yes" : "no";
      case "panel": return [["settingssheet", "settings"], ["helpsheet", "help"], ["filesub", "open"], ["metsheet", "metronome"], ["filesheet", "file menu"]].find(([id]) => this.app.el(id).classList.contains("on"))?.[1] ?? "none";
      case "audible notes": return v("(S.schedEvents || []).filter(e => trackAudible(e.ti)).length");
      case "exported": return EXPORTS[this.files.at(-1)?.type] ?? "none";
      case "exported note list": return this.midNotes ?? [];
    }
    throw new Error(`the web driver cannot read "${word}"`);
  }
  async readNow(word) { // a file's bytes arrive later than the click
    if (word === "exported note list") this.midNotes = this.read("exported") === "midi" ? readMidNotes(new Uint8Array(await this.files.at(-1).arrayBuffer())) : [];
    return this.read(word);
  }
  async claim(word, op, want, ms, always) {
    for (let t = 0; ; t += STEP_MS) {
      const now = await this.readNow(word), ok = holds(word, now, op, want, this.song);
      const line = () => `${word} should ${(always ? { ...SHOULD, "=": "stay", past: "stay past", before: "stay before", between: "stay between" } : SHOULD)[op]} ${want === "seed" ? "what the song file says" : Array.isArray(want) ? want.join(" and ") : want}, and it is ${say(word, now, this.song)}`;
      if (always ? !ok : ok) return always ? fail(line()) : undefined;
      if (t >= ms) return always ? undefined : fail(line());
      await this.wait(STEP_MS);
    }
  }

  async step([verb, ...a]) {
    const song = this.song;
    switch (verb) {
      case "tap": this.click(this.reach(a[0])); break;
      case "hold": { // a page sends the click after a long press too: a control with a hold must swallow it
        const c = this.reach(a[0]);
        c.el.dispatchEvent(pev("pointerdown", { target: c.el }));
        await this.wait(HOLD_MS);
        c.el.dispatchEvent(pev("pointerup", { target: c.el }));
        this.click(c);
        break;
      }
      case "type": { const { el } = this.reach(a[0]); el.value = a[1]; for (const type of ["input", "change"]) el.dispatchEvent({ type }); break; }
      case "choose": {
        if (a[0].endsWith(" > Soundfonts")) { // the fonts, once that line is open
          const row = (this.app.el("voicemenu").children ?? []).flatMap(k => k.children ?? []).find(b => b.textContent === a[1] + " ›");
          (row ?? fail(`"${a[1]}" is not in the list of SoundFonts`)).click();
          break;
        }
        if (a[0] !== "File menu: Open") throw new Error(`the web driver cannot pick from "${a[0]}" yet`);
        const title = this.val(`songTitleOf(${JSON.stringify(FOLDER + a[1] + ".mid")})`); // the list shows a song's title, made from its name
        const is = b => typeof b.textContent === "string" && b.textContent.replace(/\s+[✓·].*$/, "").trim() === title;
        const look = b => is(b) ? b : (b.children ?? []).map(look).find(Boolean);
        (look(this.app.el("filesub")) ?? fail(`"${a[1]}" is not in the list that Open shows`)).click();
        break;
      }
      case "tap-roll": {
        const c = cellOf(a[0], song), p = this.spot(a[0], c.t + this.read("note value") / 2, c.p);
        this.finger("pointerdown", p); this.finger("pointerup", p);
        break;
      }
      case "hold-note": { // the grab first (GRAB_MS), then the app's own wait for the menu (input/gestures.js NOTE_MENU_MS)
        const n = this.note(a[0]), p = this.spot(a[0], n.t + n.d / 2, n.p);
        this.finger("pointerdown", p);
        await this.wait(GRAB_MS + HOLD_MS);
        this.finger("pointerup", p);
        break;
      }
      case "grab": {
        const n = this.note(a[0]), to = cellOf(a[2], song);
        await this.drag(this.spot(a[0], n.t + n.d / 2, n.p), this.spot(a[2], to.t + n.d / 2, to.p), GRAB_MS);
        break;
      }
      case "stretch": {
        const n = this.note(a[0]), edge = n.t + n.d - 10; // just inside the end: the app's edge zone is 8 px
        await this.drag(this.spot(a[0], edge, n.p), this.spot(a[0], edge + lengthOf(a[2]) - n.d, n.p), GRAB_MS);
        break;
      }
      case "tap-ruler": case "double-tap-ruler": {
        const p = this.spot(`bar ${a[0]} on the ruler`, tickOf(a[0], song));
        for (let i = 0; i < (verb === "tap-ruler" ? 1 : 2); i++) { this.finger("pointerdown", p); this.finger("pointerup", p); }
        break;
      }
      case "drag-ruler": await this.drag(this.spot(`bar ${a[0]} on the ruler`, tickOf(a[0], song)), this.spot(`bar ${a[1]} on the ruler`, tickOf(a[1], song)), 0); break;
      case "act": {
        const r = await this.app.run(`runActions(${JSON.stringify([{ action: a[0], args: a[1] }])})`);
        if (r.failed) throw new Error(`the action ${a[0]} did not run: ${r.failed.message}`);
        break;
      }
      case "expect": return this.claim(...a, SETTLE_MS, false);
      case "until": return this.claim(a[0], a[1], a[2], a[3] * 1000, false);
      case "stays": return this.claim(a[0], a[1], a[2], a[3] * 1000, true);
      case "shows": if (!this.shown(a[0])) fail(`${a[0]} is not on screen`); return;
      case "hides": if (this.shown(a[0])) fail(`${a[0]} is on screen`); return;
      case "enabled": if (this.find(a[0]).el.disabled) fail(`${a[0]} is greyed out`); return;
      case "disabled": if (!this.find(a[0]).el.disabled) fail(`${a[0]} can be tapped`); return;
      case "label": if (this.label(a[0]) !== a[1]) fail(`${a[0]} should say "${a[1]}", and it says "${this.label(a[0])}"`); return;
      default: throw new Error(`the web driver has no step "${verb}"`);
    }
    if (this.app.sent) fail(`it sent something to GitHub: ${this.app.sent}`);
    await this.wait(STEP_MS * 3); // the app's click handlers are async
  }
}

/** play one test; throws StepFailed when the app does not do what a step says */
export async function playTest(test, world) {
  const p = await openApp(test, world), real = URL.createObjectURL; // the app's URL is Node's own (harness.mjs)
  URL.createObjectURL = blob => { if (EXPORTS[blob.type]) p.files.push(blob); return real.call(URL, blob); };
  try {
    const first = [test.song].flat()[0], got = p.read("note list");
    if (p.read("song") !== first || !holds("note list", got, "=", "seed", world.songs.get(first))) throw new Error(`the song "${first}" did not open as its file says: it has ${got.map(n => noteName(n, world.songs.get(first))).join(", ") || "no notes"}`);
    for (const [i, s] of test.steps.entries()) {
      try { await p.step(s); } catch (e) { e.message = `step ${i + 1} (${STEPS[s[0]].say(s.slice(1))}): ${e.message}`; throw e; }
    }
  } finally { URL.createObjectURL = real; }
}

/** play a test and judge it by its `fails` mark for this version: null when it passed, the mark when it failed as known */
export async function judge(test, side, play) {
  const mark = test.fails?.[side];
  try { await play(); } catch (e) { if (mark && e instanceof StepFailed) return { ...mark, how: e.message }; throw e; }
  if (mark) throw new Error(`passes now: remove the mark (fails.${side}, #${mark.todo}), then run node tools/shared-tests.mjs make`);
  return null;
}
