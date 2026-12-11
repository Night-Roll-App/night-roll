// tests/snapshot.mjs — the one way a recorded snapshot/golden is re-recorded:
//   node tools/run-tests.mjs --update <test-name>
// run-tests sets NR_UPDATE_SNAPSHOTS=1 for exactly the named files; a test that
// owns a snapshot writes it instead of comparing, and passes. Every snapshot
// failure message ends with updateHint(<test-name>), so a red run says how to
// re-record when the change was meant (and the new fixture goes in the same commit).
export const UPDATING = process.env.NR_UPDATE_SNAPSHOTS === "1" && !process.env.CI;
export const updateHint = name => `if this change is intended, re-record: node tools/run-tests.mjs --update ${name} (commit the fixture with the change)`;
