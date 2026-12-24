// Stems (night-roll#60, docs/plans/2026-12-24-stems-export.md): the files themselves, measured. File → Download
// audio…'s own buttons hand over the full mix (.wav) and the stems (.zip); node unzips the stems, adds them up sample
// by sample and compares with the mix file. Offline renders on the browser's real OfflineAudioContext: nothing plays
// (audio output is off in playwright.config.mjs, play() is never called). Songs are made here; the console capture is
// Lantern Keep (albums-demo/, Night Roll's own). Each measurement prints one "STEMS:" line.
// Run by exact path: npx playwright test tests/e2e/stems.spec.mjs --project=chromium --workers=1
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";

async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem("ff1roll-mode", "learning"); } catch (e) {} window.__NR_EXPOSE = true; });
  await page.route(/^(?!.*localhost)/, r => r.abort());
  await page.goto("/index.html?folder=opfs");
  await page.waitForFunction(() => { try { return !!song && typeof stemsExportRun === "function"; } catch (e) { return false; } }, null, { timeout: 15000 });
  await page.evaluate(async () => {
    window.S = new Proxy({}, { get: (t, k) => window[k], set: (t, k, v) => { window[k] = v; return true; } });
    // a scratch composition: tracks [{name, notes, dir (track: words), ctl, ch}], mix words
    window.__song = (tracks, mix) => {
      S.song.tracks = tracks.map(t => ({ name: t.name, notes: t.notes.map(n => ({ ...n, ch: t.ch || 0 })), ...(t.ctl ? { ctl: t.ctl } : {}) }));
      S.song.rawNotes = null;
      S.trackState = tracks.map(() => ({ muted: false, solo: false }));
      S.trackGains = []; S.trackPanners = [];
      const dirs = tracks.map(t => "track: " + t.name + " " + (t.dir || "voice=square"));
      if (mix) dirs.push("mix: " + mix);
      S.rollnotes = S.rollnotes.filter(n => !n.trackdir && !n.mixdir)
        .concat(deriveNoteTypes(dirs.map(text => ({ b1: 1, q1: 1, b2: null, q2: null, text, added: true }))).map(resolveNote));
      finalizeNotes(); computeSongEnd();
    };
    createComposition(120, 4, 4);
    await S.song.notesReady; // its own notes load a moment later and reset mute and hide
  });
}
function wav(b) { // 16-bit PCM or 32-bit float, stereo → {rate, frames, float, at(frame, channel)}
  expect(b.toString("latin1", 0, 4) + b.toString("latin1", 8, 12)).toBe("RIFFWAVE");
  const kind = b.readUInt16LE(20), nch = b.readUInt16LE(22), data = b.indexOf("data", 12, "latin1") + 8, w = kind === 3 ? 4 : 2;
  expect(nch).toBe(2);
  return { rate: b.readUInt32LE(24), frames: b.readUInt32LE(data - 4) / (w * nch), float: kind === 3,
    at: (i, c) => { const o = data + (i * nch + c) * w; return kind === 3 ? b.readFloatLE(o) : b.readInt16LE(o) / 32768; } };
}
function unzip(b) {
  const out = {};
  let e = b.length - 22; while (b.readUInt32LE(e) !== 0x06054b50) e--;
  let p = b.readUInt32LE(e + 16);
  for (let k = b.readUInt16LE(e + 10); k > 0; k--) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    const body = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), raw = b.subarray(body, body + size);
    out[b.toString("utf8", p + 46, p + 46 + nl)] = method === 8 ? inflateRawSync(raw) : raw;
    p += 46 + nl + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
async function grab(page, kind, all = false) { // the sheet's own buttons
  await page.evaluate(() => document.getElementById("filedlaudio").click());
  await page.click(kind === "mix" ? "#daMix" : "#daStems");
  if (all) await page.check("#daAll");
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), page.click("#daGo")]);
  const got = { name: d.suggestedFilename(), bytes: readFileSync(await d.path()) };
  await page.waitForFunction(() => !S.exporting && !S.stemsOut);
  await page.evaluate(() => document.getElementById("dlaudiosheet").classList.remove("on"));
  return got;
}
const files = zip => Object.keys(zip).map(n => n.split("/")[1]);
// the biggest difference between Σ stems and the mix, in 16-bit steps, and the mix's own peak
function compare(mix, stems) {
  let max = 0, peak = 0, alone = 0;
  for (let i = 0; i < mix.frames; i++) for (let c = 0; c < 2; c++) {
    let s = 0; for (const x of stems) s += x.at(i, c);
    const m = mix.at(i, c);
    max = Math.max(max, Math.abs(s - m)); peak = Math.max(peak, Math.abs(m)); alone = Math.max(alone, Math.abs(stems[0].at(i, c) - m));
  }
  return { steps: max * 32768, peak, firstAlone: alone * 32768 };
}
async function measure(page, label) {
  const m = wav((await grab(page, "mix")).bytes), z = await grab(page, "stems"), zip = unzip(z.bytes), stems = Object.values(zip).map(wav);
  for (const s of stems) { expect(s.frames).toBe(m.frames); expect(s.rate).toBe(m.rate); }
  const r = compare(m, stems);
  console.log(`STEMS: ${label}: ${stems.length} stems, ${(m.frames / m.rate).toFixed(1)} s, mix peak ${r.peak.toFixed(3)}, biggest difference of the sum ${r.steps.toFixed(2)} steps of 1/32768 (the first stem alone: ${r.firstAlone.toFixed(0)})`);
  expect(r.firstAlone).toBeGreaterThan(300); // the comparison can fail
  expect(r.steps).toBeLessThanOrEqual(stems.length + 1.01); // each file rounds to 16 bits
  return { ...r, zip, name: z.name, stems };
}
const run = (from, n, step, d, v = 110) => Array.from({ length: n }, (_, i) => ({ t: i * step, d, p: from + (i * 5) % 12, v }));
const BAND = [
  { name: "lead", notes: run(64, 16, 240, 220), dir: "voice=square eq=6,-4,3 pan=-0.4 rev=0.6" },
  { name: "bass/low", notes: run(33, 8, 480, 460), dir: "voice=triangle vol=1.2" },
  { name: "pluck", notes: run(52, 16, 240, 200), dir: "voice=pluck pan=0.5 rev=0.3" },
  { name: "drums", notes: [36, 42, 38, 42, 36, 46, 38, 49].map((p, i) => ({ t: i * 480, d: 120, p, v: 120 })), ch: 9, dir: "drums=1" },
  { name: "strings", notes: [{ t: 0, d: 3840, p: 60, v: 90 }, { t: 0, d: 3840, p: 67, v: 90 }], dir: "voice=strings" },
];

test.describe("stems: the files, measured", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "OPFS boot; one engine's numbers");
  test.describe.configure({ timeout: 180000 });

  test("AC1 AC3 a MIDI song: numbered and named files of one length that add up to the full mix, with EQ, sends and pan; limiter on; a mix that clips", async ({ page }) => {
    await open(page);
    await page.evaluate(b => window.__song(b), BAND);
    const before = await page.evaluate(() => JSON.stringify([S.song.tracks, S.trackState, S.rollnotes.length]));
    const a = await measure(page, "MIDI song, limiter off");
    expect(files(a.zip)).toEqual(["01 lead.wav", "02 bass-low.wav", "03 pluck.wav", "04 drums.wav", "05 strings.wav"]);
    expect(a.name).toMatch(/ stems\.zip$/);
    expect(await page.evaluate(() => JSON.stringify([S.song.tracks, S.trackState, S.rollnotes.length]))).toBe(before); // AC4: nothing in the song changed
    await page.evaluate(() => { S.masterVol = 4; });
    const hot = await measure(page, "the same at master 400% (the mix file clips)");
    expect(hot.peak).toBeGreaterThan(0.999);
    await page.evaluate(b => { window.__song(b, "limiter=1"); }, BAND);
    const lim = await measure(page, "the same, limiter on");
    expect(lim.peak).toBeLessThan(0.99);
  });

  test("AC2 a muted and a hidden track stay out unless All tracks is ticked; a stem over full scale is kept whole", async ({ page }) => {
    await open(page);
    await page.evaluate(b => { window.__song(b); S.trackState[1].muted = true; S.trackState[3].hidden = true; }, BAND);
    expect(files(unzip((await grab(page, "stems")).bytes))).toEqual(["01 lead.wav", "03 pluck.wav", "05 strings.wav"]);
    expect(files(unzip((await grab(page, "stems", true)).bytes)).length).toBe(5);
    await page.evaluate(b => { window.__song([b[4], { name: "loud", notes: [45, 52, 57].map(p => ({ t: 0, d: 1920, p, v: 127 })), dir: "voice=square vol=1.5" }]); S.trackState[1].muted = true; S.masterVol = 4; }, BAND);
    const z = unzip((await grab(page, "stems", true)).bytes);
    expect(Object.values(z).map(b => wav(b).float)).toEqual([false, true]);
  });

  test("AC1 AC3 a chip capture: one file per console voice, adding up to the full mix; at 75% speed with pitch kept too", async ({ page }) => {
    await open(page);
    const names = await page.evaluate(async () => {
      const bytes = new Uint8Array(await (await fetch("/albums-demo/lantern-keep.nsf")).arrayBuffer());
      await openChipImport("nsf", bytes, "lantern-keep.nsf");
      await impCapture(2);
      const key = S.nsfSess.rows[2].key;
      document.querySelectorAll(".overlay.on, #importsheet").forEach(o => o.classList.remove("on"));
      await openDraft(key);
      for (let i = 0; i < 600 && !chipActive(); i++) await new Promise(r => setTimeout(r, 100));
      return { tracks: S.song.tracks.map(t => t.name), voices: Object.keys(chip.buffers || chip.pcm || {}), stream: !!chip.stream, sec: tickToSec(S.song, S.songEndTick) };
    });
    console.log("STEMS: capture " + JSON.stringify(names));
    const a = await measure(page, "chip capture");
    console.log("STEMS: " + files(a.zip).join(", "));
    // an older capture has no track for the sample channel: it plays through noise, and still gets its own file
    await page.evaluate(() => { chip.buffers = { ...chip.buffers, dpcm: chip.buffers.pulse2 }; });
    const g = await measure(page, "chip capture with a sample channel and no track for it");
    expect(files(g.zip)).toEqual(["01 pulse1.wav", "02 pulse2.wav", "03 triangle.wav", "04 noise.wav", "04 dpcm.wav"]);
    expect(compare(g.stems[3], [a.stems[3]]).steps).toBeLessThan(4); // noise alone, without it (the mix, so its gain, is a hair different)
    for (const rate of [0.75, 1.25]) {
      await page.evaluate(r => { S.playRate = r; }, rate);
      const s = await measure(page, "chip capture at " + rate * 100 + "%");
      expect(Math.abs(s.stems[0].frames / s.stems[0].rate - (names.sec / rate + 1))).toBeLessThan(0.01); // the whole song at that speed
    }
  });

  test("AC4 the bar moves, Cancel stops it and nothing is handed over", async ({ page }) => {
    await open(page);
    await page.evaluate(b => window.__song(b.map(t => ({ ...t, notes: Array.from({ length: 40 }, (_, k) => t.notes.map(n => ({ ...n, t: n.t + k * 3840 }))).flat() }))), BAND);
    let got = 0; page.on("download", () => got++);
    await page.evaluate(() => document.getElementById("filedlaudio").click());
    await page.click("#daStems"); await page.click("#daGo");
    await page.waitForFunction(() => S.stemsOut && S.stemsOut.frac > 0.2 && /^Rendering 0/.test(S.stemsOut.line));
    const seen = await page.evaluate(() => [document.getElementById("daBar").getAttribute("aria-valuenow"), document.getElementById("daLine").textContent]);
    expect(+seen[0]).toBeGreaterThan(19); expect(seen[1]).toMatch(/^Rendering 0\d .* \(\d of 5\) · \d+%$/);
    const t0 = Date.now();
    await page.click("#daCancel");
    await page.waitForFunction(() => !S.exporting && !S.stemsOut, null, { timeout: 20000 });
    console.log("STEMS: cancelled a 320 s song in " + (Date.now() - t0) + " ms");
    await expect(page.locator("#daEnd")).toHaveText("Cancelled: nothing was saved");
    expect(got).toBe(0);
  });
});
