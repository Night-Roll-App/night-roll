#!/usr/bin/env node
// tests/e2e/fixtures/click-500ms.wav: the fake microphone of tests/e2e/mic-record.spec.mjs (Chromium's
// --use-file-for-fake-audio-capture loops it). 48 kHz mono 16-bit, exactly 24000 frames (0.5 s), a 2 ms burst
// at frame 0 and silence after it, so each loop is one click every half second.
// Run: node tools/make-click-fixture.mjs
import { writeFileSync } from "node:fs";

const SR = 48000, N = 24000, BURST = Math.round(0.002 * SR);
const buf = Buffer.alloc(44 + N * 2);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 2, 4); buf.write("WAVE", 8);
buf.write("fmt ", 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
buf.write("data", 36); buf.writeUInt32LE(N * 2, 40);
for (let i = 0; i < BURST; i++) buf.writeInt16LE(Math.round((i % 2 ? -0.8 : 0.8) * 32767), 44 + i * 2); // full-band, sharp onset
const out = new URL("../tests/e2e/fixtures/click-500ms.wav", import.meta.url);
writeFileSync(out, buf);
console.log("wrote " + out.pathname + " (" + buf.length + " bytes)");
