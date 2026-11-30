// tools/video/ios/video-hook.js — loaded first by the VIDEO copy of the player bundle only (run.mjs injects it into
// that copy's index.html; nothing ships with it). Two jobs:
//  1. Silence. Every audio node that would reach the speakers is routed through one gain-0 node per context, and
//     every media element plays muted. This is the third layer: run.mjs also pins the simulator's output to the
//     virtual BlackHole device at volume 0, and refuses to record otherwise.
//  2. The probe. What is playing (song key, song second) as runs of steady playback with wall-clock start times,
//     published as the accessibility label of a 2 px invisible element, where the UI test reads it — the soundtrack
//     (rendered offline, tools/video/audio.mjs) is laid exactly where the app played it.
(function () {
  window.__NR_EXPOSE = true; // src/devtools.js mirrors app state onto window (currentPath, playing, playSec, …)

  const connect = AudioNode.prototype.connect;
  const mutes = new WeakMap();
  AudioNode.prototype.connect = function (dest, ...rest) {
    if (typeof AudioDestinationNode !== "undefined" && dest instanceof AudioDestinationNode) {
      let g = mutes.get(dest);
      if (!g) { g = dest.context.createGain(); g.gain.value = 0; connect.call(g, dest); mutes.set(dest, g); }
      connect.call(this, g, ...rest);
      return dest;
    }
    return connect.apply(this, [dest, ...rest]);
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { this.muted = true; this.volume = 0; return play.apply(this, arguments); };

  const runs = [];
  let cur = null, prev = null;
  const sample = () => {
    let key = "", on = false, sec = 0, len = 0;
    try { key = window.currentPath || ""; on = !!window.playing; sec = on ? window.playSec() : 0; len = window.playerSongLen ? window.playerSongLen() : 0; } catch (e) { /* not booted yet */ }
    const t = Date.now();
    const steady = cur && prev && on && key === prev.key && Math.abs((sec - prev.sec) - (t - prev.t) / 1000) < 0.25;
    if (!steady) { if (cur) runs.push(cur); cur = on ? { key, at: t, from: +sec.toFixed(3), until: t } : null; }
    if (cur) cur.until = t;
    prev = { key, sec, t };
    return { key, on, sec, len };
  };
  let el = null, last = "";
  const publish = now => {
    if (!document.body) return;
    if (!el) {
      el = document.createElement("div");
      el.id = "vid-state"; el.setAttribute("role", "img");
      el.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:2147483647";
      document.body.appendChild(el);
    }
    // the visible buttons by text → their rect in CSS px (= screen points: the web view fills the screen). WebKit's
    // accessibility tree can miss a sheet that opens over a dialog (the import screen's Done, 2026-11-30), so the
    // test taps by these rects when an element query finds nothing
    const buttons = {};
    for (const b of document.querySelectorAll("button")) {
      const r = b.getBoundingClientRect(), text = (b.textContent || "").trim();
      if (text && text.length <= 40 && r.width > 0 && r.height > 0 && b.checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) !== false)
        buttons[text] = [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    }
    const label = "vidstate " + JSON.stringify({ now: { key: now.key, on: now.on, sec: +now.sec.toFixed(2), len: +now.len.toFixed(2) }, buttons, runs: cur ? runs.concat([cur]) : runs });
    if (label !== last) { el.setAttribute("aria-label", label); last = label; }
  };
  let n = 0;
  setInterval(() => { const now = sample(); if (++n % 5 === 0) publish(now); }, 50);
})();
