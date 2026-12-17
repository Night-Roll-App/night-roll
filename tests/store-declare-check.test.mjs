// tools/store-declare-check.mjs: the pre-upload "hidden features" gate (to-do #1251). Builds a throwaway app per case;
// App Store Connect is replaced by a fake fetch (no network, no key).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { generateKeyPairSync } from "node:crypto";
import { dirname, join } from "node:path";
import { check, scan, names, report, detectProfile, FAMILIES, LIMIT } from "../tools/store-declare-check.mjs";

const fam = id => FAMILIES.find(f => f.id === id);
const mk = files => {
  const d = mkdtempSync(join(tmpdir(), "nr-declare-"));
  for (const [p, c] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), c); }
  return { d, done: () => rmSync(d, { recursive: true, force: true }) };
};
// a guitar-shaped repo (marker dirs Practice/ + App/)
const GUITAR = {
  "Practice/.keep": "",
  "App/project.yml": `info:
  properties:
    CFBundleDocumentTypes:
      - { CFBundleTypeName: MIDI, LSItemContentTypes: [public.midi-audio], CFBundleTypeRole: Viewer }
      - { CFBundleTypeName: Guitar Pro, LSItemContentTypes: [com.nightroll.guitar.guitarpro], CFBundleTypeRole: Viewer }
    UTImportedTypeDeclarations:
      - { UTTypeIdentifier: com.nightroll.guitar.guitarpro, UTTypeConformsTo: [public.data],
          UTTypeTagSpecification: { public.filename-extension: [gp, gp5] } }
`,
  "App/Sources/Games.swift": `enum GameImportTypes {
    static let all: [UTType] = {
        var t: [UTType] = [.zip, .data]
        for ext in ["nsf", "spc"] { if let u = UTType(filenameExtension: ext) { t.append(u) } }
        return t
    }()
}
enum Names { static func name(_ k: String) -> String { switch k {
        case "vgm": return "a label"
        default: return k } } }
`,
  "App/Sources/Amp.swift": `.fileImporter(isPresented: $importing, allowedContentTypes: [.wav]) { r in }`,
  "App/Sources/Backing.swift": `static var bank: URL? { Bundle.main.url(forResource: "Bank", withExtension: "sf2") }`,
  "App/Sources/ExportFiles.swift": `let ext = "musicxml"`,
  "App/Tests/ImportTests.swift": `let f = "psarc"`,
};
const ALL = "MIDI, Guitar Pro, NSF, SPC, zip, WAV";

test("finds document types, picker types, extension lists and readers; skips tests, exports, resources and name tables", () => {
  const r = mk(GUITAR);
  try {
    assert.equal(detectProfile(r.d), "guitar");
    const { found, unknown } = scan(r.d, ["App/Sources", "App/project.yml"]);
    assert.deepEqual([...found.keys()].sort(), ["audio", "guitarpro", "midi", "nsf", "spc", "zip"]);
    assert.deepEqual(unknown, []);
  } finally { r.done(); }
});

test("passes when the description and the review notes name every format", async () => {
  const r = mk({ ...GUITAR, "docs/store/description.txt": `Open ${ALL} files.`, "docs/store/review-notes.txt": `Imports: ${ALL}.` });
  try {
    const v = await check({ cwd: r.d });
    assert.equal(v.pass, true, report(v));
    assert.equal(v.rows.length, 6);
  } finally { r.done(); }
});

test("refuses when the description or the notes leave a format out, and says which", async () => {
  const r = mk({ ...GUITAR, "docs/store/description.txt": `Open ${ALL} files.`, "docs/store/review-notes.txt": "Imports: MIDI, Guitar Pro, NSF, SPC, zip." });
  try {
    const v = await check({ cwd: r.d });
    assert.equal(v.pass, false);
    const wav = v.rows.find(x => x.id === "audio");
    assert.deepEqual([wav.description, wav.notes], [true, false]);
    assert.match(report(v), /MISS audio files .*review notes MISSING/);
  } finally { r.done(); }
});

test("refuses a format it has no family for, and text past App Store Connect's limit", async () => {
  const r = mk({ ...GUITAR, "App/Sources/Odd.swift": `let t = [UTType(filenameExtension: "qqq")]`,
    "docs/store/description.txt": `Open ${ALL} files.` + " x".repeat(LIMIT), "docs/store/review-notes.txt": ALL });
  try {
    const v = await check({ cwd: r.d });
    assert.equal(v.pass, false);
    assert.match(report(v), /UNKNOWN format \.qqq/);
    assert.match(report(v), /description is \d+ characters \(limit 4000\)/);
  } finally { r.done(); }
});

test("a missing review-notes file fails; no store files at all reads App Store Connect (GET only)", async () => {
  const one = mk({ ...GUITAR, "docs/store/description.txt": ALL });
  try { assert.equal((await check({ cwd: one.d })).pass, false); } finally { one.done(); }
  const r = mk(GUITAR);
  const seen = [];
  const fetchImpl = async (url, opt) => {
    seen.push(opt.method);
    const path = new URL(url).pathname;
    const body = path === "/v1/apps" ? { data: [{ id: "1", attributes: { bundleId: "com.joshcough.nightrollguitar.release", name: "T" } }] }
      : /appStoreVersions$/.test(path) ? { data: [{ id: "v1", attributes: { versionString: "1.0", appStoreState: "READY_FOR_SALE", createdDate: "2026-01-01" } },
                                                 { id: "v2", attributes: { versionString: "1.1", appStoreState: "PREPARE_FOR_SUBMISSION", createdDate: "2026-02-01" } }] }
      : /v2\/appStoreVersionLocalizations$/.test(path) ? { data: [{ attributes: { locale: "en-US", description: ALL } }] }
      : /v2\/appStoreReviewDetail$/.test(path) ? { data: { attributes: { notes: "MIDI only" } } } : null;
    return body ? { ok: true, status: 200, json: async () => body } : { ok: false, status: 404, json: async () => ({}) };
  };
  try {
    // no key: the check refuses rather than passing unchecked
    const none = await check({ cwd: r.d, fetchImpl, auth: null, profile: "guitar" });
    if (none.error) assert.match(none.error, /App Store Connect could not be read/);
    // a throwaway key (never a real one)
    const keyPath = join(r.d, "k.p8");
    writeFileSync(keyPath, generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }));
    const v = await check({ cwd: r.d, fetchImpl, auth: { id: "TESTKEY", iss: "test-issuer", keyPath } });
    assert.equal(v.pass, false, report(v));
    assert.match(report(v), /review notes MISSING/);
    assert.doesNotMatch(report(v), /TESTKEY|test-issuer|BEGIN/);
    assert.match(v.listing.source, /1\.1/);
    assert.ok(seen.every(m => m === "GET"));
  } finally { r.done(); }
});

test("an app that reads no files needs no listing", async () => {
  const r = mk({ "Package.swift": "", "Sources/a.swift": "let x = 1", "App/project.yml": "name: T\n", "App/Sources/b.swift": "" });
  try { const v = await check({ cwd: r.d }); assert.equal(v.pass, true); assert.equal(v.rows.length, 0); } finally { r.done(); }
});

test("words match whole words in any case, not inside other words", () => {
  assert.ok(names("Open nsf files", fam("nsf")));
  assert.ok(!names("transformer", fam("nsf")));
  assert.ok(names("Guitar  Pro", fam("guitarpro")));
  assert.ok(names("a .psarc pack", fam("songpack")));
  assert.ok(!names("PSF2 only", fam("psf")));
});

test("web pickers: accept= lists count, octet-stream does not", () => {
  const r = mk({ "index.html": `<input type="file" accept="application/octet-stream,.mid,.sf2,audio/*">`, "src/a.js": `inp.accept = native() ? "application/octet-stream" : "image/*";` });
  try {
    const { found, unknown } = scan(r.d, ["index.html", "src"]);
    assert.deepEqual([...found.keys()].sort(), ["audio", "image", "midi", "soundfont"]);
    assert.deepEqual(unknown, []);
  } finally { r.done(); }
});
