// Mixer effects (night-roll#62, docs/plans/2026-12-21-mixer-fx.md): the sound, measured. Every render here is the
// app's own Download audio path (renderSongOffline) on the browser's real OfflineAudioContext; nothing is played
// (audio output is disabled in playwright.config.mjs and play() is never called). Songs are scratch compositions
// made in the page (createComposition), voices are the plain `square` (deterministic), each render is a few seconds.
// Chromium only: the numbers are tuned on Chromium's compressor, and the save/reload half boots through OPFS.
// Run by exact path: npx playwright test tests/e2e/mixer-fx.spec.mjs --project=chromium --workers=1
// Each measurement prints one "FX:" line (the numbers in the PR and in src/audio/fx.js's header come from these).
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";

const OPFS = "/index.html?folder=opfs";

async function open(page) {
  await page.addInitScript(() => { try { localStorage.setItem("ff1roll-mode", "learning"); } catch (e) {} });
  await page.addInitScript(() => { window.__NR_EXPOSE = true; });
  await page.route(/^(?!.*localhost)/, r => r.abort());
  await page.goto(OPFS);
  await page.waitForFunction(() => { try { return !!song && typeof renderSongOffline === "function"; } catch (e) { return false; } }, null, { timeout: 15000 });
  await helpers(page);
}
async function helpers(page) {
  await page.evaluate(() => {
    // S's fields are mirrored on window two-way (src/devtools.js); S itself is not: one name for both
    window.S = new Proxy({}, { get: (t, k) => window[k], set: (t, k, v) => { window[k] = v; return true; } });
    // measuring helpers, in the page so a buffer never crosses into node
    window.__m = {
      chans: b => Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)),
      peak(b) { let p = 0; for (const d of this.chans(b)) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return p; },
      atCeil(b, ceil) { let n = 0, all = 0; for (const d of this.chans(b)) { all += d.length; for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) >= ceil - 1e-4) n++; } return n / all; },
      rmsDb(b, t0, t1) {
        const sr = b.sampleRate, i0 = Math.max(0, Math.round(t0 * sr)), i1 = Math.min(b.length, Math.round(t1 * sr));
        let s = 0, n = 0;
        for (const d of this.chans(b)) for (let i = i0; i < i1; i++) { s += d[i] * d[i]; n++; }
        return n && s > 0 ? 10 * Math.log10(s / n) : -Infinity;
      },
      // a 16-bit PCM WAV (base64, the bytes the Download audio button handed over) as a buffer the measures above read,
      // plus its int16 peak and how many samples sit at full scale
      fromWav(b64) {
        const bin = atob(b64), u = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
        const v = new DataView(u.buffer), nch = v.getUint16(22, true), sr = v.getUint32(24, true), frames = v.getUint32(40, true) / (2 * nch);
        const ch = Array.from({ length: nch }, () => new Float32Array(frames));
        let peak16 = 0, full = 0;
        for (let i = 0; i < frames; i++) for (let c = 0; c < nch; c++) {
          const s = v.getInt16(44 + (i * nch + c) * 2, true), a = Math.abs(s);
          if (a > peak16) peak16 = a;
          if (a >= 32767) full++;
          ch[c][i] = s / 32768;
        }
        return { numberOfChannels: nch, sampleRate: sr, length: frames, getChannelData: c => ch[c], peak16, full };
      },
      wavPeak16(b) { // the exported file's own samples
        const w = audioBufferToWav(b), v = new DataView(w.buffer, 44);
        let p = 0; for (let i = 0; i + 1 < v.byteLength; i += 2) p = Math.max(p, Math.abs(v.getInt16(i, true)));
        return p;
      },
      // power per band (dB) of channel 0 over [t0, t0 + N/sr), Hann window, radix-2 FFT
      bandsDb(b, t0, bands, N = 65536) {
        const d = b.getChannelData(0), sr = b.sampleRate, i0 = Math.round(t0 * sr);
        const re = new Float64Array(N), im = new Float64Array(N);
        for (let i = 0; i < N; i++) re[i] = (d[i0 + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
        for (let i = 1, j = 0; i < N; i++) { let bit = N >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
        for (let len = 2; len <= N; len <<= 1) {
          const a = -2 * Math.PI / len, wr = Math.cos(a), wi = Math.sin(a);
          for (let i = 0; i < N; i += len) {
            let cr = 1, ci = 0;
            for (let k = 0; k < len / 2; k++) {
              const ur = re[i + k], ui = im[i + k], xr = re[i + k + len / 2], xi = im[i + k + len / 2];
              const vr = xr * cr - xi * ci, vi = xr * ci + xi * cr;
              re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi;
              const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
            }
          }
        }
        return bands.map(([f0, f1]) => {
          let s = 0;
          for (let k = Math.ceil(f0 * N / sr); k <= Math.min(N / 2, Math.floor(f1 * N / sr)); k++) s += re[k] * re[k] + im[k] * im[k];
          return 10 * Math.log10(s + 1e-30);
        });
      },
    };
    // a scratch composition with these tracks: [{notes, vol, rev, eq, solo, ctl}], master {revsize, limiter}
    window.__song = (tracks, mix) => {
      if (!window.__made) { createComposition(120, 4, 4); window.__made = true; }
      S.song.tracks = tracks.map((t, i) => ({ name: "t" + i, notes: t.notes.map(n => ({ ...n, ch: 0 })), ...(t.ctl ? { ctl: t.ctl } : {}) }));
      S.song.rawNotes = null;
      S.trackState = tracks.map(() => ({ muted: false, solo: false }));
      S.trackGains = []; S.trackPanners = [];
      const dirs = tracks.map((t, i) => "track: t" + i + " voice=square" + (t.vol !== undefined ? " vol=" + t.vol : "") + (t.rev !== undefined ? " rev=" + t.rev : "") +
        (t.eq ? " eq=" + t.eq.join(",") : "") + (t.solo ? " solo=1" : ""));
      if (mix) dirs.push("mix:" + (mix.revsize !== undefined ? " revsize=" + mix.revsize : "") + (mix.limiter !== undefined ? " limiter=" + (mix.limiter ? 1 : 0) : ""));
      S.rollnotes = S.rollnotes.filter(n => !n.trackdir && !n.mixdir)
        .concat(deriveNoteTypes(dirs.map(text => ({ b1: 1, q1: 1, b2: null, q2: null, text, added: true }))).map(resolveNote));
      finalizeNotes(); computeSongEnd();
    };
    window.__render = async () => { const r = await renderSongOffline(); if (!r.ok) throw new Error(r.why); return r.buffer; };
  });
}
const note = (p, t, d, v = 110) => ({ t, d, p, v });
// File → Download audio… → Full mix → Download (script clicks on the row and the window's button, the menu itself is not opened): the file
// it hands over (a browser download), as base64. A .wav name means the offline bounce made it, not the real-time fallback.
async function downloadAudio(page) {
  const [d] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), page.evaluate(() => { document.getElementById("filedlaudio").click(); document.getElementById("daGo").click(); })]);
  expect(d.suggestedFilename()).toMatch(/\.wav$/);
  const bytes = readFileSync(await d.path());
  expect(bytes.toString("latin1", 0, 4) + bytes.toString("latin1", 8, 12)).toBe("RIFFWAVE");
  return bytes.toString("base64");
}

test.describe("mixer effects: measured", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "tuned on Chromium's compressor; OPFS boot");
  test.describe.configure({ timeout: 90000 });

  test("T7 limiter: a hot mix peaks over full scale with the switch off and at or under it with the switch on; a quiet mix is untouched", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const keep = S.masterVol;
      S.masterVol = 2;
      try {
        const hot = Array.from({ length: 6 }, () => ({ notes: [{ t: 0, d: 1920, p: 45, v: 127 }], vol: 1.5 }));
        window.__song(hot, null);
        const off = await window.__render();
        window.__song(hot, { limiter: true });
        const on = await window.__render();
        S.masterVol = 1;
        const quiet = [{ notes: [{ t: 0, d: 1920, p: 57, v: 127 }], vol: 1.5 }];
        window.__song(quiet, null);
        const qOff = await window.__render();
        window.__song(quiet, { limiter: true });
        const qOn = await window.__render();
        return { offPeak: window.__m.peak(off), onPeak: window.__m.peak(on), onWav: window.__m.wavPeak16(on), offWav: window.__m.wavPeak16(off), atCeil: window.__m.atCeil(on, 0.9886),
                 qPeakDb: 20 * Math.log10(window.__m.peak(qOff)), qOffRms: window.__m.rmsDb(qOff, 0, 2), qOnRms: window.__m.rmsDb(qOn, 0, 2) };
      } finally { S.masterVol = keep; }
    });
    console.log("FX: T7 limiter off peak " + r.offPeak.toFixed(3) + " (" + (20 * Math.log10(r.offPeak)).toFixed(1) + " dBFS), on peak " + r.onPeak.toFixed(4) +
      ", on WAV int16 peak " + r.onWav + ", at the ceiling " + (r.atCeil * 100).toFixed(3) + "%, quiet peak " + r.qPeakDb.toFixed(1) + " dBFS, quiet RMS on−off " + (r.qOnRms - r.qOffRms).toFixed(2) + " dB");
    expect(r.offPeak).toBeGreaterThan(1);
    expect(r.onPeak).toBeLessThanOrEqual(1);
    expect(r.onWav).toBeLessThan(32767);
    expect(r.atCeil).toBeLessThan(0.01);
    expect(Math.abs(r.qOnRms - r.qOffRms)).toBeLessThan(0.5);
  });

  test("T8 EQ: each band moves its own part of the spectrum and leaves the others", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const B = [[20, 200], [500, 2000], [5000, 16000], [700, 1400]];
      const one = eq => window.__song([{ notes: [{ t: 0, d: 3840, p: 33, v: 110 }], eq }], null);
      one(undefined); const flat = window.__m.bandsDb(await window.__render(), 0.3, B);
      one([12, 0, 0]); const low = window.__m.bandsDb(await window.__render(), 0.3, B);
      one([0, 0, -12]); const high = window.__m.bandsDb(await window.__render(), 0.3, B);
      one([0, 12, 0]); const mid = window.__m.bandsDb(await window.__render(), 0.3, B);
      const d = x => x.map((v, i) => v - flat[i]);
      return { low: d(low), high: d(high), mid: d(mid) };
    });
    const f = a => a.map(x => x.toFixed(1)).join(" / ");
    console.log("FX: T8 EQ dB change [<200, 500-2k, >5k, 700-1.4k]: low+12 " + f(r.low) + "; high-12 " + f(r.high) + "; mid+12 " + f(r.mid));
    expect(r.low[0]).toBeGreaterThanOrEqual(9);
    expect(Math.abs(r.low[1])).toBeLessThanOrEqual(2);
    expect(Math.abs(r.low[2])).toBeLessThanOrEqual(2);
    expect(r.high[2]).toBeLessThanOrEqual(-9);
    expect(Math.abs(r.high[0])).toBeLessThanOrEqual(2);
    expect(Math.abs(r.high[1])).toBeLessThanOrEqual(2);
    expect(r.mid[3]).toBeGreaterThanOrEqual(6);
  });

  test("T9 send: the tail after note-off grows with the send; the room's size sets its length, the file's length and a CC91 song's export; a bigger room is not louder", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const N = [{ t: 0, d: 240, p: 57, v: 127 }]; // 0.25 s at 120 bpm
      const tail = async (rev, mix) => { window.__song([{ notes: N, rev }], mix); const b = await window.__render(); return { b, len: b.length / b.sampleRate }; };
      // the impulse's noise is seeded (engine.js reverbNoise), so one render is the level: a repeat renders the same samples
      const tailDb = async rev => window.__m.rmsDb((await tail(rev, null)).b, 0.55, 1.05);
      const s0 = await tail(undefined, null);
      const t5 = await tailDb(0.5), t1 = await tailDb(1);
      const z04 = await tail(0.5, { revsize: 0.4 }), z30 = await tail(0.5, { revsize: 3 });
      // R1: a song whose only reverb is a file's CC91, no rev
      const cc = async mix => { window.__song([{ notes: N, ctl: [{ t: 0, ch: 0, c: 91, v: 127 }] }], mix); return await window.__render(); };
      const c04 = await cc({ revsize: 0.4 }), c30 = await cc({ revsize: 3 });
      // R2: the wet signal alone (send render minus dry render), same window, size 0.6 vs 3.6
      // a chord across four octaves (many partials): the room's level, not the impulse's luck with a few harmonics
      const CH = [33, 45, 52, 57, 64, 69, 76, 81].map(p => ({ t: 0, d: 240, p, v: 90 }));
      const wet = async size => {
        window.__song([{ notes: CH }], { revsize: size }); const dry = await window.__render();
        let s = 0; const T = Math.round(4.2 * dry.sampleRate);
        window.__song([{ notes: CH, rev: 1 }], { revsize: size }); const w = await window.__render();
        // one fixed window for both sizes (4.2 s holds the longest tail), so the two RMS values compare the rooms' energy
        for (let c = 0; c < 2; c++) { const a = w.getChannelData(c), d = dry.getChannelData(c); for (let i = 0; i < Math.min(T, a.length); i++) { const x = a[i] - (d[i] || 0); s += x * x; } }
        return 10 * Math.log10(s / (2 * T));
      };
      const w06 = await wet(0.6), w36 = await wet(3.6);
      return {
        t0: window.__m.rmsDb(s0.b, 0.55, 1.05), t5, t1,
        z04: window.__m.rmsDb(z04.b, 1.25, 1.75), z30: window.__m.rmsDb(z30.b, 1.25, 1.75), lenNoSend: s0.len, len04: z04.len, len30: z30.len,
        c04: window.__m.rmsDb(c04, 1.25, 1.75), c30: window.__m.rmsDb(c30, 1.25, 1.75), cLen04: c04.length / c04.sampleRate, cLen30: c30.length / c30.sampleRate,
        w06, w36, dry: window.__m.rmsDb(s0.b, 0, 0.25),
      };
    });
    const f = x => x === -Infinity ? "-inf" : x.toFixed(1);
    console.log("FX: T9 tail 0.3-0.8 s after note-off: send 0 " + f(r.t0) + " dBFS, 0.5 " + f(r.t5) + ", 1 " + f(r.t1) + "; 1.0-1.5 s after: size 0.4 " + f(r.z04) + ", size 3.0 " + f(r.z30) +
      "; length no send " + r.lenNoSend.toFixed(2) + " s, size 0.4 " + r.len04.toFixed(2) + ", 3.0 " + r.len30.toFixed(2) + "; CC91 only: size 0.4 " + f(r.c04) + ", 3.0 " + f(r.c30) +
      "; wet RMS size 0.6 " + f(r.w06) + ", 3.6 " + f(r.w36) + "; the dry note itself " + f(r.dry) + " dBFS");
    expect(r.t0).toBeLessThan(-80);
    expect(r.t5).toBeGreaterThan(-50);
    expect(r.t1).toBeGreaterThan(r.t5);
    expect(r.z04).toBeLessThan(-80);
    expect(r.z30).toBeGreaterThan(-60);
    expect(r.len30).toBeGreaterThan(r.len04);
    expect(r.len04).toBeCloseTo(r.lenNoSend, 2); // 0.4 + 0.3 < the 1 s pad
    expect(r.c04).toBeLessThan(-80);
    expect(r.c30).toBeGreaterThan(-60);
    expect(r.cLen30).toBeCloseTo(r.cLen04, 3); // no send: the file keeps its length
    expect(Math.abs(r.w06 - r.w36)).toBeLessThan(2);
  });

  test("T10 stems shape: a soloed track's render carries its own EQ and send", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const B = [[20, 200], [500, 2000], [5000, 16000]];
      const other = { notes: [{ t: 0, d: 3840, p: 69, v: 110 }] };
      window.__song([{ notes: [{ t: 0, d: 3840, p: 33, v: 110 }], solo: true }, other], null); const flat = window.__m.bandsDb(await window.__render(), 0.3, B);
      window.__song([{ notes: [{ t: 0, d: 3840, p: 33, v: 110 }], eq: [12, 0, 0], solo: true }, other], null); const low = window.__m.bandsDb(await window.__render(), 0.3, B);
      window.__song([{ notes: [{ t: 0, d: 240, p: 57, v: 127 }], rev: 1, solo: true }, other], null); const send = window.__m.rmsDb(await window.__render(), 0.55, 1.05);
      return { low: low[0] - flat[0], send };
    });
    console.log("FX: T10 soloed track: low +12 → " + r.low.toFixed(1) + " dB under 200 Hz; send 1 tail " + r.send.toFixed(1) + " dBFS");
    expect(r.low).toBeGreaterThanOrEqual(9);
    expect(r.send).toBeGreaterThan(-50);
  });

  test("T11 no effect = no change: every value at its default renders sample-identical to no keys, and builds no effect node", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const T = () => [{ notes: [{ t: 0, d: 960, p: 57, v: 110 }, { t: 960, d: 960, p: 64, v: 90 }] }, { notes: [{ t: 0, d: 1920, p: 33, v: 100 }] }];
      window.__song(T(), null); const a = await window.__render();
      const dflt = T().map(t => ({ ...t, rev: 0, eq: [0, 0, 0] }));
      window.__song(dflt, { revsize: 1.8, limiter: false }); const b = await window.__render();
      const text = S.rollnotes.filter(n => n.trackdir || n.mixdir).map(n => n.text);
      let max = 0;
      for (let c = 0; c < 2; c++) { const x = a.getChannelData(c), y = b.getChannelData(c); for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - y[i])); }
      ensureAudio(); S.trackGains = []; S.trackPanners = [];
      S.song.tracks.forEach((_, ti) => trackGain(ti)); updateTrackGains();
      const noFx = S.trackGains.every(g => g._fx === undefined) && !fxOut().curve;
      S.trackGains.forEach(g => { g.disconnect(); g._level.disconnect(); }); S.trackGains = []; S.trackPanners = [];
      return { max, len: [a.length, b.length], noFx, text, fields: S.song.tracks.map(t => [t.rev ?? null, t.eq ?? null]), mix: S.song.mix };
    });
    console.log("FX: T11 default vs no keys: max sample difference " + r.max + " over " + r.len[0] + " frames; directives " + JSON.stringify(r.text));
    expect(r.len[0]).toBe(r.len[1]);
    expect(r.max).toBe(0);
    expect(r.noFx).toBe(true);
    expect(r.fields).toEqual([[null, null], [null, null]]);
  });

  // AC3: the file itself. Each song is set in the page, then the real button bounces it and the browser downloads the
  // WAV; node reads the download and the page measures its samples.
  test("T12 the Download audio file: the limiter keeps a hot mix's file under full scale; EQ and send are in the file; every value at default is the same file byte for byte", async ({ page }) => {
    await open(page);
    const set = (tracks, mix, vol) => page.evaluate(([t, m, v]) => { if (v !== undefined) S.masterVol = v; window.__song(t, m); }, [tracks, mix, vol]);
    const measure = (fn, b64, arg) => page.evaluate(([f, b, a]) => (new Function("w", "a", "return (" + f + ")(w, a)"))(window.__m.fromWav(b), a), [fn.toString(), b64, arg]);
    const keep = await page.evaluate(() => S.masterVol);
    try {
      const hot = Array.from({ length: 6 }, () => ({ notes: [{ t: 0, d: 1920, p: 45, v: 127 }], vol: 1.5 }));
      const peak = w => ({ peak16: w.peak16, full: w.full, n: w.length * w.numberOfChannels });
      await set(hot, null, 2); const off = await measure(peak, await downloadAudio(page));
      await set(hot, { limiter: true }, 2); const on = await measure(peak, await downloadAudio(page));
      await page.evaluate(() => { S.masterVol = 1; });
      // one A1 square, 2 s: the low band over the held note, then the tail 0.3-0.8 s after note-off
      const B = [[20, 200], [500, 2000], [5000, 16000]];
      const fx = (w, B) => ({ bands: window.__m.bandsDb(w, 0.3, B), tail: window.__m.rmsDb(w, 2.3, 2.8), len: w.length / w.sampleRate });
      const A1 = { notes: [{ t: 0, d: 1920, p: 33, v: 110 }] };
      await set([A1], null); const dryB64 = await downloadAudio(page); const dry = await measure(fx, dryB64, B);
      await set([{ ...A1, eq: [12, 0, 0], rev: 1 }], null); const wet = await measure(fx, await downloadAudio(page), B);
      await set([{ ...A1, eq: [0, 0, 0], rev: 0 }], { revsize: 1.8, limiter: false }); const dfltB64 = await downloadAudio(page);
      const f = x => x === -Infinity ? "-inf" : x.toFixed(1);
      console.log("FX: T12 Download audio file: hot mix limiter off int16 peak " + off.peak16 + " (" + off.full + " samples at full scale), on " + on.peak16 + " (" + on.full +
        "); A1 low +12 & send 1: under 200 Hz " + f(wet.bands[0] - dry.bands[0]) + " dB, tail " + f(dry.tail) + " → " + f(wet.tail) + " dBFS, length " + dry.len.toFixed(2) + " → " + wet.len.toFixed(2) +
        " s; default values vs no keys: " + (dfltB64 === dryB64 ? "same bytes" : "DIFFERENT bytes") + " (" + dryB64.length + " base64 chars)");
      expect(off.full).toBeGreaterThan(0); // it is hot: the file clips with the switch off
      expect(on.peak16).toBeLessThan(32767);
      expect(on.full).toBe(0);
      expect(wet.bands[0] - dry.bands[0]).toBeGreaterThanOrEqual(9);
      expect(dry.tail).toBeLessThan(-80);
      expect(wet.tail).toBeGreaterThan(-50);
      expect(wet.len).toBeGreaterThan(dry.len);
      expect(dfltB64 === dryB64).toBe(true);
    } finally { await page.evaluate(k => { S.masterVol = k; }, keep); }
  });

  test("T13 stems: renderSongOffline({only}) renders one track with its own EQ, send and the limiter; the other track is not in it; default values change nothing; mute and solo stay", async ({ page }) => {
    await open(page);
    const r = await page.evaluate(async () => {
      const keep = S.masterVol;
      try {
        const stem = async ti => { const o = await renderSongOffline({ only: ti }); if (!o.ok) throw new Error(o.why); return o.buffer; };
        const B = [[20, 200], [430, 450]]; // A1 square: odd harmonics only, none at 440; the other track is A4 = 440 Hz
        const A1 = { notes: [{ t: 0, d: 3840, p: 33, v: 110 }] }, A4 = { notes: [{ t: 0, d: 3840, p: 69, v: 110 }] };
        window.__song([A1, A4], null);
        const ts = S.trackState, tsJson = JSON.stringify(ts);
        const mix = window.__m.bandsDb(await window.__render(), 0.3, B), flat = window.__m.bandsDb(await stem(0), 0.3, B);
        const same = S.trackState === ts && JSON.stringify(S.trackState) === tsJson;
        // the song's own mute and solo do not shape a stem: track 1 muted, track 2 soloed, track 1's stem is still track 1
        S.trackState = [{ muted: true, solo: false }, { muted: false, solo: true }];
        const live = window.__m.bandsDb(await stem(0), 0.3, B);
        window.__song([{ ...A1, eq: [12, 0, 0] }, A4], null); const low = window.__m.bandsDb(await stem(0), 0.3, B);
        window.__song([{ notes: [{ t: 0, d: 240, p: 57, v: 127 }], rev: 1 }, A4], null); const send = window.__m.rmsDb(await stem(0), 0.55, 1.05);
        window.__song([{ notes: [{ t: 0, d: 240, p: 57, v: 127 }] }, A4], null); const noSend = window.__m.rmsDb(await stem(0), 0.55, 1.05);
        // default values: the same samples as no keys
        window.__song([A1, A4], null); const a = await stem(1);
        window.__song([{ ...A1, rev: 0, eq: [0, 0, 0] }, { ...A4, rev: 0, eq: [0, 0, 0] }], { revsize: 1.8, limiter: false }); const b = await stem(1);
        let max = 0; for (let c = 0; c < 2; c++) { const x = a.getChannelData(c), y = b.getChannelData(c); for (let i = 0; i < x.length; i++) max = Math.max(max, Math.abs(x[i] - y[i])); }
        // a hot track by itself
        S.masterVol = 4;
        const hot = { notes: [45, 52, 57].map(p => ({ t: 0, d: 1920, p, v: 127 })), vol: 1.5 }; // one note alone sits at the safety compressor (0.997): a chord goes over
        window.__song([hot, A4], null); const hOff = window.__m.peak(await stem(0));
        window.__song([hot, A4], { limiter: true }); const hb = await stem(0); const hOn = window.__m.peak(hb), hOn16 = window.__m.wavPeak16(hb);
        return { liveLow: live[0] - flat[0], liveOther: mix[1] - live[1], other: mix[1] - flat[1], low: low[0] - flat[0], send, noSend, max, len: a.length, hOff, hOn, hOn16, same };
      } finally { S.masterVol = keep; }
    });
    const f = x => x === -Infinity ? "-inf" : x.toFixed(1);
    console.log("FX: T13 stem of track 1: 440 Hz band " + f(r.other) + " dB below the mix's (the other track left out); low +12 → " + f(r.low) + " dB under 200 Hz; send 1 tail " + f(r.send) +
      " dBFS (send 0 " + f(r.noSend) + "); default values vs no keys: max sample difference " + r.max + " over " + r.len + " frames; hot stem peak " + r.hOff.toFixed(3) + " off, " + r.hOn.toFixed(4) + " on (int16 " + r.hOn16 + ")");
    expect(r.same).toBe(true);
    expect(Math.abs(r.liveLow)).toBeLessThan(0.1);
    expect(r.liveOther).toBeGreaterThan(20);
    expect(r.other).toBeGreaterThan(20);
    expect(r.low).toBeGreaterThanOrEqual(9);
    expect(r.send).toBeGreaterThan(-50);
    expect(r.noSend).toBeLessThan(-80);
    expect(r.max).toBe(0);
    expect(r.hOff).toBeGreaterThan(1);
    expect(r.hOn).toBeLessThanOrEqual(1);
    expect(r.hOn16).toBeLessThan(32767);
  });
});

// ---- storage round trips in the browser (T5, T6) and the screenshots (T2)
const KEY = "albums/compositions/nightroll/e2e-fx.mid";
async function wipe(page) {
  await page.evaluate(async () => {
    if (!navigator.storage || !navigator.storage.getDirectory) return; // a skipped test never opened the app
    const root = await navigator.storage.getDirectory();
    for await (const [n] of root.entries()) await root.removeEntry(n, { recursive: true });
    for (const k of Object.keys(localStorage)) if (k.includes("e2e-fx")) localStorage.removeItem(k);
    for (const k of ["ff1roll-mixer-fx"]) localStorage.removeItem(k);
  });
}
// a scratch composition with music on two tracks, saved under KEY (yours: a local draft, editable)
async function ownSong(page) {
  await page.evaluate(async () => {
    localStorage.removeItem("ff1roll-ghtoken");
    createComposition(120, 4, 4);
    await saveSongAs("compositions/nightroll", "e2e-fx");
    song.tracks[0].notes.push({ t: 0, d: 1920, p: 45, v: 110 });
    song.tracks[1].notes.push({ t: 0, d: 960, p: 69, v: 100 });
    computeSongEnd(); saveDraft();
  });
  expect(await page.evaluate(() => songKey)).toBe(KEY);
}
const setRange = (page, aria, v) => page.evaluate(([a, x]) => {
  const el = document.querySelector('#mixerstrips input[aria-label="' + a + '"]');
  if (!el) throw new Error("no control " + a);
  el.value = String(x);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}, [aria, v]);
const readMixer = page => page.evaluate(() => {
  const q = a => { const el = document.querySelector('#mixerstrips [aria-label="' + a + '"]'); return el ? (el.tagName === "BUTTON" ? el.textContent : el.value) : null; };
  return { rev: q("pulse1 reverb send"), low: q("pulse1 EQ low"), high: q("pulse2 EQ high"), size: q("Master reverb size"),
           lim: (document.querySelector("#mixerstrips .mixerlim") || {}).textContent || null };
});
const fxTexts = page => page.evaluate(() => rollnotes.filter(n => n.trackdir || n.mixdir).map(n => n.text).sort());
async function reopen(page) {
  await page.goto(OPFS);
  await page.waitForFunction(() => { try { return !!song && Object.keys(CATALOG).length >= 0; } catch (e) { return false; } }, null, { timeout: 15000 });
  await page.evaluate(async k => { if (songKey !== k) await loadSong(k); if (song && song.notesReady) await song.notesReady; }, KEY);
  await page.waitForFunction(k => songKey === k && rollnotes.some(n => n.trackdir || n.mixdir), KEY, { timeout: 15000 });
  await helpers(page);
}
// goBackToVersion asks first (an in-app sheet, never a native dialog): answer it like a person would
async function goBack(page, idx) {
  const p = page.evaluate(([k, i]) => goBackToVersion(k, i), [KEY, idx]);
  await page.locator("#cfOk").click();
  await p;
  await page.waitForFunction(k => songKey === k && !!song, KEY);
  await page.evaluate(async () => { if (song && song.notesReady) await song.notesReady; });
}

test.describe("mixer effects: save, reload, Versions, publish", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "OPFS + OfflineAudioContext: chromium only");
  test.describe.configure({ timeout: 90000 });
  test.afterEach(async ({ page }) => { await wipe(page); });

  test("T5 set through the real controls → only the song's annotation and undo stores hold it → reload: the controls and the render come back", async ({ page }) => {
    await open(page);
    await wipe(page);
    await ownSong(page);
    await page.evaluate(() => { window.__ls0 = Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)])); openMixer(); });
    await setRange(page, "pulse1 reverb send", 0.35);
    await setRange(page, "pulse1 EQ low", 6);
    await setRange(page, "pulse2 EQ high", -4.5);
    await setRange(page, "Master reverb size", 2.4);
    await page.locator("#mixerstrips .mixerlim").click();
    const before = await readMixer(page);
    expect(before).toEqual({ rev: "0.35", low: "6", high: "-4.5", size: "2.4", lim: "Limiter: on" });
    expect(await fxTexts(page)).toEqual(["mix: revsize=2.4 limiter=1", "track: pulse1 rev=0.35 eq=6,0,0", "track: pulse2 eq=0,0,-4.5"]);
    const st = await page.evaluate(k => {
      const fx = /rev=|eq=|revsize|limiter|"rev"|"eq"/;
      const changed = Object.keys(localStorage).filter(x => localStorage.getItem(x) !== window.__ls0[x]);
      return { changed, holders: Object.keys(localStorage).filter(x => fx.test(localStorage.getItem(x) || "")), notes: songLS.getItem("ff1roll-notes-" + k) || "" };
    }, KEY);
    console.log("FX: T5 changed localStorage keys " + JSON.stringify(st.changed) + "; keys holding an effect value " + JSON.stringify(st.holders));
    expect(st.notes).toContain("rev=0.35");
    expect(st.notes).toContain("mix: revsize=2.4 limiter=1");
    for (const k of st.holders) expect(k === "ff1roll-notes-" + KEY || /undo/i.test(k)).toBe(true);
    // view-roll: this song's zoom and scroll on this device (viewPersistSoon, src/render/roll.js), written 400 ms after a
    // redraw, so only a slow machine sees it here. It holds no effect value (the holders check above would catch one).
    for (const k of st.changed) expect(k === "ff1roll-notes-" + KEY || k === "ff1roll-view-roll-" + KEY || /undo|usage|ts-|lastsong|recent|sync|draft|wm-open/i.test(k)).toBe(true);
    const B = [[20, 200], [500, 2000], [5000, 16000]];
    const bands = () => page.evaluate(async b => window.__m.bandsDb(await window.__render(), 0.2, b), B);
    const pre = await bands();
    await reopen(page);
    // the Mixer was open, so it comes back by itself, drawn with the song's saved values once its annotations load
    // (UI review 1: it showed 0 / 1.8 s / Limiter off until closed and opened again) — no openMixer() here
    await page.waitForFunction(() => mixerIsOpen(), null, { timeout: 10000 });
    expect(await readMixer(page)).toEqual(before);
    expect(await fxTexts(page)).toEqual(["mix: revsize=2.4 limiter=1", "track: pulse1 rev=0.35 eq=6,0,0", "track: pulse2 eq=0,0,-4.5"]);
    const post = await bands();
    const d = post.map((x, i) => x - pre[i]);
    console.log("FX: T5 save → reload → render: band change " + d.map(x => x.toFixed(2)).join(" / ") + " dB");
    for (const x of d) expect(Math.abs(x)).toBeLessThan(0.5);
  });

  test("T6 Versions and publish: go back restores every value and its text; publish writes them into the folder and a reopen reads them back; a published song goes back to A (R3)", async ({ page }) => {
    await open(page);
    await wipe(page);
    await ownSong(page);
    const setA = () => page.evaluate(() => {
      const t = song.tracks[0]; t.vol = 0.7; t.pan = -0.5; t.voice = "square25"; t.rev = 0.4; t.eq = [3, 0, 0];
      saveTrackFx(0); song.mix = { revsize: 2.5, limiter: true }; saveMixDir();
    });
    const setB = () => page.evaluate(() => {
      song.tracks[0].rev = 0.8; song.tracks[0].eq = [-6, 0, 0]; saveTrackFx(0); song.mix = { revsize: 1, limiter: false }; saveMixDir();
    });
    const A = ["mix: revsize=2.5 limiter=1", "track: pulse1 voice=square25 vol=0.7 pan=-0.5 rev=0.4 eq=3,0,0"];
    // never published: Save Version → change → go back
    await setA();
    expect(await fxTexts(page)).toEqual(A);
    await page.evaluate(k => pushVersion(k, "A"), KEY);
    const idxA = await page.evaluate(k => readVersions(k).length - 1, KEY);
    await setB();
    expect(await fxTexts(page)).toEqual(["mix: revsize=1", "track: pulse1 voice=square25 vol=0.7 pan=-0.5 rev=0.8 eq=-6,0,0"]);
    await goBack(page, idxA);
    expect(await fxTexts(page)).toEqual(A);
    expect(await page.evaluate(() => [song.tracks[0].rev, song.tracks[0].eq, song.mix])).toEqual([0.4, [3, 0, 0], { revsize: 2.5, limiter: true }]);
    // publish into the OPFS folder: the annotations file holds the values
    await page.evaluate(async () => { await publishSong(songKey, ghHeaders("folder"), () => {}); });
    const file = await page.evaluate(async () => (await (await folderRead("albums/compositions/nightroll/e2e-fx.rollnotes.json")).text()));
    expect(file).toContain('"rev":0.4');
    expect(file).toContain('"eq":[3,0,0]');
    expect(file).toContain('"type":"mix","revsize":2.5,"limiter":true');
    // the published case (R3): Save Version on the published song → change → go back: A's values and A's other track keys
    await page.evaluate(k => pushVersion(k, "A published"), KEY);
    const idxP = await page.evaluate(k => readVersions(k).length - 1, KEY);
    expect(await page.evaluate(() => rollnotes.filter(n => n.trackdir || n.mixdir).every(n => !n.added))).toBe(true); // the file's copies now
    await setB();
    await goBack(page, idxP);
    expect(await fxTexts(page)).toEqual(A);
    expect(await page.evaluate(() => [song.tracks[0].vol, song.tracks[0].pan, song.tracks[0].voice, song.tracks[0].rev, song.mix.limiter])).toEqual([0.7, -0.5, "square25", 0.4, true]);
    // reopen from the folder alone: every local copy of the song's state gone first
    await page.evaluate(k => { for (const p of ["ff1roll-draft-", "ff1roll-notes-", "ff1roll-ts-", "ff1roll-edits-", "ff1roll-versions-", "ff1roll-tombs-"]) { songLS.removeItem(p + k); localStorage.removeItem(p + k); } }, KEY);
    await reopen(page);
    expect(await fxTexts(page)).toEqual(A);
    expect(await page.evaluate(() => [editableSong(), song.tracks[0].rev, song.mix])).toEqual([false, 0.4, { revsize: 2.5, limiter: true }]); // heard, read-only
    console.log("FX: T6 Versions (unpublished and published) and publish → reopen: " + JSON.stringify(A));
  });

  test("T2 screenshots: owned with effects set, published read-only, a capture — iPad and phone sizes", async ({ page }) => {
    test.skip(!process.env.NR_FX_SHOTS, "set NR_FX_SHOTS=1 to write docs/plans/2026-12-21-mixer-fx-*.png");
    const out = n => new URL("../../docs/plans/2026-12-21-mixer-fx-" + n + ".png", import.meta.url).pathname;
    await open(page);
    await wipe(page);
    await ownSong(page);
    await page.evaluate(() => { const t = song.tracks[0]; t.rev = 0.35; t.eq = [3, 0, -10.5]; saveTrackFx(0); song.mix = { revsize: 2.4, limiter: true }; saveMixDir(); });
    const shoot = async name => {
      for (const [w, h, tag] of [[1194, 834, "ipad"], [390, 844, "phone"]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.evaluate(() => { closeMixer(); openMixer(); });
        await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); // two frames: the window lays out at the new size
        await page.locator("#mixersheet .sheet").screenshot({ path: out(name + "-" + tag) });
        // UI review r2: no effect label runs into its strip's edge ("High −10.5"), and the Reverb size slider's hit area
        // stays clear of the Limiter button
        const lay = await page.evaluate(() => {
          const over = [...document.querySelectorAll("#mixerstrips .mixerfxlbl")].filter(l => l.scrollWidth > l.clientWidth || l.getBoundingClientRect().right > l.closest(".mixerstrip").getBoundingClientRect().right - 4).map(l => l.textContent);
          const sz = document.querySelector('#mixerstrips input[aria-label="Master reverb size"]'), lim = document.querySelector("#mixerstrips .mixerlim");
          return { over, gap: sz && lim ? lim.getBoundingClientRect().top - sz.getBoundingClientRect().bottom : null };
        });
        expect(lay.over).toEqual([]);
        if (lay.gap !== null) expect(lay.gap).toBeGreaterThanOrEqual(0);
      }
    };
    await shoot("owned");
    // phone, scrolled to the far end: the MASTER strip's right border is inside the scroller, not clipped (UI review 7)
    const gap = await page.evaluate(() => {
      const w = document.getElementById("mixerstrips"); w.scrollLeft = w.scrollWidth;
      const m = w.lastElementChild.getBoundingClientRect(), r = w.getBoundingClientRect(), sh = w.closest(".sheet").getBoundingClientRect();
      return { scroller: r.right - m.right, sheet: sh.right - m.right, vw: window.innerWidth - m.right };
    });
    console.log("FX: T2 phone end gap " + JSON.stringify(gap));
    expect(Math.min(gap.scroller, gap.sheet, gap.vw)).toBeGreaterThanOrEqual(6); // was 2: the border sat on the scroller's edge
    await page.evaluate(async () => { await publishSong(songKey, ghHeaders("folder"), () => {}); });
    await page.evaluate(k => { songLS.removeItem("ff1roll-draft-" + k); localStorage.removeItem("ff1roll-draft-" + k); }, KEY);
    await reopen(page);
    expect(await page.evaluate(() => editableSong())).toBe(false);
    await shoot("readonly");
    await page.evaluate(() => { rollnotesOrigin = { kind: "capture" }; finalizeNotes(); }); // the same song read as a console capture (originOf reads the stored header first)
    await shoot("capture");
  });
});
