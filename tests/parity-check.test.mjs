// tools/parity-check.mjs: the web version and the iPad app against the one list of what is on screen
// (parity/list.json). The same file in both repos (night-roll tests/, night-roll-ipad tools/); the last test is the
// gate itself: this repo's code and the list agree. Throwaway repos per case; no network.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOL = existsSync(join(HERE, "parity-check.mjs")) ? join(HERE, "parity-check.mjs") : join(HERE, "../tools/parity-check.mjs");
const ROOT = dirname(dirname(TOOL));
const P = await import(pathToFileURL(TOOL).href);

const mk = files => {
  const d = mkdtempSync(join(tmpdir(), "nr-parity-"));
  for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), c); }
  return { d, done: () => rmSync(d, { recursive: true, force: true }) };
};
const WEB = {
  "src/main.js": `const b = document.createElement("button"); b.id = "madebtn"; x.innerHTML = '<button class="k">k</button>';`,
  "index.html": `<html><body><!-- <button id="ghost">no</button> --><div id="shell"><header id="bar">
    <button id="playbtn">Play</button><button id="metcfg" aria-label="Metronome settings"><svg><path d="M1"/></svg></button>
    <input type="hidden" id="secret"><input id="bpm" placeholder="bpm"><button data-mode="pencil">Pencil</button></header></div>
    <div id="filesheet"><button id="filenew">New song…</button><select id="fmt"><option>a</option></select></div>
    <script>var s = '<button id="inscript">';</script></body></html>`,
};
const IPAD = {
  "project.yml": "name: X\n",
  "Sources/TransportBar.swift": `struct T: View { var body: some View {
    Button { play() } label: { Text("Play") }.accessibilityIdentifier("play-stop")
    // Button { old() }.accessibilityIdentifier("ghost")
    Button { showSettings.toggle() } label: { Image(systemName: "gearshape") }.accessibilityLabel("Metronome settings").accessibilityIdentifier("metronome-settings")
    Slider(value: $v).accessibilityIdentifier("speed-\\(n)")
  } }`,
  "Sources/Menu.swift": `struct M: View {
    var body: some View { VStack {
      item("vm-roll", "Roll", on: true) { go() }
      icon("scissors", "cut", enabled: true) { cut() }
      NRMenuItem(id: "fm-new", label: "New song") { new() }
    } }
    private func item(_ id: String, _ label: String, on: Bool, _ action: @escaping () -> Void) -> some View { Button(action: action) { Text(label) } }
    private func icon(_ sym: String, _ id: String, enabled: Bool, _ act: @escaping () -> Void) -> some View { Button(action: act) { Image(systemName: sym) } }
  }`,
};
const ids = found => found.controls.map(c => c.id).sort();
const listFor = (web, ipad, rows) => ({ unsortedMax: 0, counts: { web: web.counts, ipad: ipad.counts }, rows });
const ROWS = [
  { name: "Play", state: "both", web: ["playbtn"], ipad: ["play-stop"] },
  { name: "Metronome settings", state: "both", web: ["metcfg"], ipad: ["metronome-settings"], differs: "both keep a gear", right: "neither" },
  { name: "New song", state: "both", web: ["filenew"], ipad: ["fm-new"] },
  { name: "Tempo box", state: "web-only", web: ["bpm"], right: "by-design" },
  { name: "Format", state: "web-only", web: ["fmt"], right: "by-design" },
  { name: "Made in script", state: "web-only", web: ["madebtn"], right: "web" },
  { name: "Speed", state: "ipad-only", ipad: ["speed-\\(n)"], right: "ipad" },
  { name: "Roll", state: "ipad-only", ipad: ["vm-roll"], right: "ipad" },
  { name: "Cut", state: "ipad-only", ipad: ["cut"], right: "ipad" },
];

test("parity: the web side reads ids, screens and controls with no id; comments, scripts and hidden inputs do not count", () => {
  const r = P.webMarkup(WEB["index.html"]);
  assert.deepEqual(r.controls.map(c => c.id), ["playbtn", "metcfg", "bpm", "filenew", "fmt"]);
  assert.equal(r.unnamed, 1, "the Pencil button has no id");
  assert.deepEqual(r.controls.map(c => c.screen), ["bar", "bar", "bar", "filesheet", "filesheet"], "shell is skipped for the next id down");
  assert.equal(r.controls[1].label, "Metronome settings", "an icon button is named by its aria-label");
  assert.equal(P.webScriptCount(WEB["src/main.js"]), 2);
  assert.deepEqual(P.webScriptIds(WEB["src/main.js"]), ["madebtn"]);
});

test("parity: the iPad side reads identifiers, id: arguments and a helper's id argument wherever it sits; comments do not count", () => {
  const t = P.ipadFile(IPAD["Sources/TransportBar.swift"]);
  assert.deepEqual(t.ids.map(c => c.id), ["play-stop", "metronome-settings", "speed-\\(n)"]);
  assert.equal(t.count, 3, "two buttons and a slider; the commented one is not there");
  const m = P.ipadFile(IPAD["Sources/Menu.swift"]);
  assert.deepEqual(m.ids.map(c => c.id).sort(), ["cut", "fm-new", "vm-roll"]);
  assert.equal(m.count, 5, "NRMenuItem, the two helper bodies' buttons, and one call of each helper");
  assert.equal(m.ids.find(c => c.id === "vm-roll").label, "Roll");
});

test("parity: a repo in step passes; a control gone, a new control and a changed count each fail, naming the control", () => {
  const w = mk(WEB), i = mk(IPAD);
  try {
    const web = P.scan(w.d), ipad = P.scan(i.d);
    assert.equal(web.side, "web"); assert.equal(ipad.side, "ipad");
    assert.deepEqual(ids(web), ["bpm", "filenew", "fmt", "madebtn", "metcfg", "playbtn"]);
    const list = listFor(web, ipad, ROWS);
    assert.deepEqual(P.compare(list, web), []);
    assert.deepEqual(P.compare(list, ipad), []);
    // gone: the gear is removed on the iPad only
    writeFileSync(join(i.d, "Sources/TransportBar.swift"), IPAD["Sources/TransportBar.swift"].replace(/\n.*gearshape.*\n/, "\n"));
    const gone = P.compare(list, P.scan(i.d));
    assert.ok(gone.some(b => /gone from the code: "metronome-settings" \(row "Metronome settings"\)/.test(b)), gone.join("\n"));
    assert.ok(gone.some(b => /TransportBar\.swift: 2 in the code, the list says 3/.test(b)), gone.join("\n"));
    // new: a button with an id nobody listed
    writeFileSync(join(w.d, "index.html"), WEB["index.html"].replace(`<button id="filenew">`, `<button id="filemic">Record the microphone…</button><button id="filenew">`));
    const added = P.compare(list, P.scan(w.d));
    assert.deepEqual(added.length, 1);
    assert.match(added[0], /not in the list: "filemic" in filesheet \("Record the microphone…"\)/);
    // new, with no id at all: only the count moves
    writeFileSync(join(w.d, "index.html"), WEB["index.html"].replace(`<button id="filenew">`, `<button class="x">New thing</button><button id="filenew">`));
    assert.match(P.compare(list, P.scan(w.d)).join("\n"), /index\.html: 2 in the code, the list says 1\. Something new needs an id and a row/);
    // a new row in an iPad menu drawn by a helper: no Button( is added, the id and the count still move
    writeFileSync(join(i.d, "Sources/TransportBar.swift"), IPAD["Sources/TransportBar.swift"]);
    writeFileSync(join(i.d, "Sources/Menu.swift"), IPAD["Sources/Menu.swift"].replace(`item("vm-roll"`, `item("vm-new", "New row", on: false) { }\n      item("vm-roll"`));
    const helper = P.compare(list, P.scan(i.d)).join("\n");
    assert.match(helper, /not in the list: "vm-new" in Menu \("New row"\)/);
    assert.match(helper, /Menu\.swift: 6 in the code, the list says 5/);
  } finally { w.done(); i.done(); }
});

test("parity: the list is checked too: states, sides, doubles, a difference with no verdict", () => {
  const ok = { unsortedMax: 0, rows: [{ name: "a", state: "both", web: ["x"], ipad: ["y"] }] };
  assert.deepEqual(P.lintList(ok), []);
  const bad = rows => P.lintList({ unsortedMax: 0, rows }).join("\n");
  assert.match(bad([{ name: "a", state: "same", web: ["x"] }]), /state must be one of/);
  assert.match(bad([{ name: "a", state: "both", web: ["x"] }]), /state both but no ipad id/);
  assert.deepEqual(P.lintList({ unsortedMax: 0, rows: [{ name: "a", state: "both", web: ["x"], where: { ipad: { file: "Sources/X.swift", has: "seg(inst-play)" } } }] }), [], "where says which code draws the side with no id");
  assert.match(bad([{ name: "a", state: "both", web: ["x"], where: { ipad: "somewhere in Sources" } }]), /where\.ipad must be \{file, has\}/);
  assert.match(bad([{ name: "a", state: "web-only", web: ["x"] }]), /only one version has it, so say which is right/);
  assert.match(bad([{ name: "a", state: "web-only", web: ["x"], ipad: ["y"] }]), /state web-only but it lists ipad ids/);
  assert.match(bad([{ name: "a", state: "web-only", web: ["x"], right: "web" }, { name: "b", state: "web-only", web: ["x"], right: "web" }]), /web id "x" is already in "a"/);
  assert.match(bad([{ name: "a", state: "web-only", web: ["x"], right: "web" }, { name: "a", state: "web-only", web: ["z"], right: "web" }]), /name is used twice/);
  assert.match(bad([{ name: "a", state: "both", web: ["x"], ipad: ["y"], differs: "the label" }]), /say which is right/);
  assert.match(bad([{ name: "a", state: "both", web: ["x"], ipad: ["y"], differs: "the label", right: "mine" }]), /right must be one of/);
  assert.match(P.lintList({ rows: [] }).join("\n"), /needs unsortedMax/);
  assert.deepEqual(P.lintList(null), ["the list has no rows"]);
});

test("parity: unsorted controls may only go down: a new control cannot be parked there", () => {
  const w = mk(WEB), i = mk(IPAD);
  try {
    const web = P.scan(w.d), ipad = P.scan(i.d);
    const list = listFor(web, ipad, ROWS.filter(r => r.name !== "Format").concat({ name: "web filesheet (unsorted)", state: "unsorted", web: ["fmt"] }));
    list.unsortedMax = 1;
    assert.deepEqual(P.compare(list, web), []);
    writeFileSync(join(w.d, "index.html"), WEB["index.html"].replace(`<button id="filenew">`, `<button id="filemic">Mic</button><button id="filenew">`));
    const found = P.scan(w.d);
    assert.equal(P.addMissing(list, found), 1, "--add parks it in its screen's unsorted row");
    assert.deepEqual(list.rows.find(r => r.name === "web filesheet (unsorted)").web, ["fmt", "filemic"]);
    assert.match(P.compare(list, found).join("\n"), /2 unsorted controls, the list allows 1\. A new control cannot be left unsorted/);
    // sorted for real: passes, and the allowance must come down with it
    list.rows = list.rows.filter(r => r.state !== "unsorted").concat({ name: "Format", state: "web-only", web: ["fmt"], right: "by-design" }, { name: "Mic", state: "web-only", web: ["filemic"], right: "web" });
    assert.match(P.compare(list, found).join("\n"), /0 unsorted controls, the list still allows 1: lower unsortedMax to 0/);
    list.unsortedMax = 0;
    assert.deepEqual(P.compare(list, found), []);
    const round = JSON.parse(P.writeList(list));
    assert.deepEqual(round, JSON.parse(JSON.stringify(list)), "writeList keeps every field, one row a line");
  } finally { w.done(); i.done(); }
});

test("parity: both repos carry the same list and the same script; a copy that differs fails", () => {
  const w = mk({ ...WEB, "parity/list.json": "{}", "tools/parity-check.mjs": "a" }), i = mk({ ...IPAD, "parity/list.json": "{}", "tools/parity-check.mjs": "a" });
  try {
    assert.deepEqual(P.compareCopies(w.d, i.d), []);
    writeFileSync(join(i.d, "parity/list.json"), `{"rows":[]}`);
    assert.match(P.compareCopies(w.d, i.d).join("\n"), /parity\/list\.json differs from/);
    rmSync(join(i.d, "tools/parity-check.mjs"));
    assert.match(P.compareCopies(w.d, i.d).join("\n"), /parity-check\.mjs is missing/);
    assert.equal(P.findOther(w.d, "web", { NR_PARITY_OTHER: i.d }), i.d);
  } finally { w.done(); i.done(); }
});

test("parity: a control that is hidden, redrawn or moved in a menu built by a script is seen", () => {
  const w = mk({ ...WEB, "css/app.css": "#fmt, .x { display: none; }\n#bar .y { display: none }", "src/ui/menu.js": `menu([{text: "Record with the microphone", id: "auaddmic", fn}]); el.setAttribute("id", 'setid'); x = '<div id="tplid">';`,
    "help/help.html": "<dl><dt>One</dt><dd>a</dd><dt data-x='1'>Two</dt><dd>b</dd></dl>" }), i = mk(IPAD);
  try {
    const web = P.scan(w.d), ipad = P.scan(i.d);
    assert.deepEqual(web.hidden, ["fmt"], "hidden by a plain #id rule in css");
    assert.ok(["auaddmic", "setid", "tplid"].every(id => web.controls.some(c => c.id === id)), "ids from an options object, setAttribute and a template");
    assert.equal(web.counts["help/help.html entries"], 2);
    const rows = ROWS.concat({ name: "Script ids", state: "web-only", web: ["auaddmic", "setid", "tplid"], right: "web" },
      { name: "Hold a chip", state: "both", where: { web: { file: "index.html", has: 'data-mode="pencil"' }, ipad: { file: "Sources/Menu.swift", has: 'icon("scissors", "cut"' } } });
    const list = { ...listFor(web, ipad, rows), startsHidden: { web: ["fmt"] } };
    assert.deepEqual(P.compare(list, web), []);
    assert.deepEqual(P.compare(list, ipad), []);
    // the web hides a listed button with an inline style, as Quantize was
    writeFileSync(join(w.d, "index.html"), WEB["index.html"].replace(`<button id="playbtn">`, `<button id="playbtn" style="display:none">`));
    assert.match(P.compare(list, P.scan(w.d)).join("\n"), /"playbtn" now starts hidden \(display:none\)/);
    writeFileSync(join(w.d, "index.html"), WEB["index.html"]);
    writeFileSync(join(w.d, "css/app.css"), "");
    assert.match(P.compare(list, P.scan(w.d)).join("\n"), /"fmt" no longer starts hidden/);
    // the iPad's icon is swapped and the id kept: the row's where text is gone
    writeFileSync(join(i.d, "Sources/Menu.swift"), IPAD["Sources/Menu.swift"].replace(`icon("scissors", "cut"`, `icon("trash", "cut"`));
    assert.match(P.compare(list, P.scan(i.d)).join("\n"), /row "Hold a chip": Sources\/Menu\.swift no longer has "icon\("scissors", "cut""/);
    // a help entry is dropped
    writeFileSync(join(w.d, "help/help.html"), "<dl><dt>One</dt><dd>a</dd></dl>");
    assert.match(P.compare(list, P.scan(w.d)).join("\n"), /help\/help\.html entries: 1 in the code, the list says 2/);
  } finally { w.done(); i.done(); }
});

test("parity: a // inside a Swift string is not a comment, so the control after it still counts", () => {
  const r = P.ipadFile(`Link("Site", destination: URL(string: "https://x.y")!).accessibilityIdentifier("about-site") // trailing\n// Button("no") { }.accessibilityIdentifier("ghost")`);
  assert.deepEqual(r.ids.map(c => c.id), ["about-site"]);
  assert.equal(r.count, 1);
});

test("parity: an id that depends (id: a == \"x\" ? \"one\" : \"two\") counts as both; a default for a missing text is no id", () => {
  const ids = P.ipadFile('Bar(id: prefix == "dr" ? "dr-generate" : "\\(prefix)-write", on: true)\nw(closeID: busy ? "a-cancel" : "a-close")\n.task(id: at) { repo = saved ?? "" }').ids.map(c => c.id ?? c);
  assert.deepEqual(ids.filter(Boolean).sort(), ["\\(prefix)-write", "a-cancel", "a-close", "dr-generate"]);
  assert.ok(!ids.includes(""));
});

test("parity: THIS repo's screen and parity/list.json agree (a change people can see needs its row)", () => {
  const r = P.run(ROOT);
  assert.deepEqual(r.bad, [], "\n" + r.bad.slice(0, 30).join("\n") + "\nRun: node tools/parity-check.mjs");
  assert.ok(r.found.controls.length > 100, "the scan found the app's controls");
  const mine = JSON.parse(readFileSync(join(ROOT, P.LIST), "utf8")).rows.flatMap(x => x[r.side] ?? []);
  assert.equal(mine.length, r.found.controls.length, "one place in the list for each control of this version");
});
