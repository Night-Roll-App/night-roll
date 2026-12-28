#!/usr/bin/env node
// tools/dump-ask-actions.mjs — prints the act registry (src/ask/actions.js askActDump) as the JSON the iPad app generates its action list
// from: node tools/dump-ask-actions.mjs > <night-roll-ipad>/Tests/Fixtures/ask-actions.json, then there: node tools/gen-ask-actions.mjs.
// Harness-backed, Node-only, never shipped.
import "./vm-flag.mjs"; // first: re-execs with --experimental-vm-modules if missing
import { createApp } from "../tests/harness.mjs";

const app = await createApp({storage: {"ff1roll-mode": "learning"}});
process.stdout.write(JSON.stringify(JSON.parse(app.run(`JSON.stringify(askActDump())`)), null, 1) + "\n", () => process.exit(0));
