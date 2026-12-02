// _lib tag resolution: archives slugify lib file names, so the tag and the
// file differ by case and punctuation ("Final Fantasy 7.psflib" vs
// final-fantasy-7.psflib, Josh #1396/#1397). Exactly one loose match only.
import test from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { libKey, libLookup } from "../tools/libname.mjs";
import { loadPSFChain } from "../tools/psx/psf.mjs";
import { loadUSF } from "../tools/n64/usf.mjs";

const psf = (tags, body = "x") => {
  const prog = deflateSync(Buffer.from(body));
  const h = Buffer.alloc(16); h.write("PSF", 0); h[3] = 1; h.writeUInt32LE(0, 4); h.writeUInt32LE(prog.length, 8);
  return new Uint8Array(Buffer.concat([h, prog, Buffer.from("[TAG]" + Object.entries(tags).map(([k, v]) => k + "=" + v).join("\n"))]));
};

test("libKey: exact, case, loose, ambiguous", () => {
  assert.equal(libKey(["a.psflib"], "a.psflib"), "a.psflib");
  assert.equal(libKey(["nus-nbke-usa.usflib"], "NUS-NBKE-USA.usflib"), "nus-nbke-usa.usflib");
  assert.equal(libKey(["final-fantasy-7.psflib"], "Final Fantasy 7.psflib"), "final-fantasy-7.psflib");
  assert.equal(libKey(["final-fantasy-7.psf2lib"], "Final Fantasy 7.psflib"), undefined); // extension must match
  assert.equal(libKey(["some-game.psflib", "somegame.psflib"], "Some Game.psflib"), undefined); // two loose matches
  assert.equal(libKey(["x.psflib"], "y.psflib"), undefined);
});

test("PSF chain resolves a slugified lib file", async () => {
  const mini = psf({_lib: "Some Game.psflib"});
  const libs = {"some-game.psflib": psf({})};
  const chain = await loadPSFChain(mini, n => libLookup(libs, n), {name: "a.minipsf"});
  assert.equal(chain.length, 2);
  const two = {"some-game.psflib": psf({}), "somegame.psflib": psf({})};
  await assert.rejects(() => loadPSFChain(mini, n => libLookup(two, n), {name: "a.minipsf"}), /missing library/);
});

test("USF set resolves a slugified lib file", () => {
  const u = libs => ({libs, rom: [], state: [], tags: {}}); // pre-parsed: the container's own parse is covered in n64.test
  const set = loadUSF([{name: "a.miniusf", parsed: u(["Some Game.usflib"])}, {name: "some-game.usflib", parsed: u([])}]);
  assert.equal(set.order.length, 2);
  assert.throws(() => loadUSF([{name: "a.miniusf", parsed: u(["Some Game.usflib"])}, {name: "some-game.usflib", parsed: u([])}, {name: "somegame.usflib", parsed: u([])}]), /needs/);
});
