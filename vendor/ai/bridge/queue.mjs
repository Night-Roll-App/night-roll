// bridge/queue.mjs — QUEUE READY (to-do #75, Josh msg 200: "any time the last item comes out of the work column, then you
// could look"). The bridge wakes the main session when a worker slot frees up and ready for-claude to-dos are waiting, so
// the AI never has to remember to check its own queue.
//   - a drop: the count of live workers (agents.json rows that are agents, not jobs or services, not a worker's own
//     helpers, state running / waiting / paused) goes DOWN and ends under the limit (the coordinator config's `## Limits`
//     `- workers: N`, else QUEUE_LIMIT_DEFAULT). One line per drop: the next check sees the new count as the old one, so
//     a repeated settle never repeats it.
//   - the reminder: no worker live, ready rows waiting, and nothing has happened for QUEUE_REMIND_MS (no worker, no new
//     ready rows, no line): one more line, then again after another QUEUE_REMIND_MS.
// The server adds the line as a terminal row of kind "queueready" (the bridge's own: never owed, never an outage);
// tools/term-watch.sh and tools/ear-core.mjs print it as `QUEUE READY: #12 Title (high); #9 Other (normal)`.
// Pure: no reads, no writes, no clock (the server passes now and the loaded stores).
import {todoWaits, todoStarted, todoPriorityRank} from "./todos.mjs";

export const QUEUE_LIMIT_DEFAULT = 3;
export const QUEUE_TOP = 3;
export const QUEUE_REMIND_MS = 3600 * 1000;
export const QUEUE_TITLE_MAX = 100;
const LIVE = ["running", "waiting", "paused"]; // queued is held back (no slot); done, failed, stopped are finished

// Live workers: agent rows (no task: a job, service or workflow has one) that no other agent started (`parent`).
const liveRows = rows => (rows || []).filter(a => a && !a.task && !a.parent && LIVE.includes(a.state));
export const queueLiveWorkers = rows => liveRows(rows).length;
// Their ids (queueStep's `live`): a drop is one worker's first exit, so a finished worker that a late notice wakes and that
// hands back again (to-do #89: a Monitor expiring, a background job's notice) frees no second slot.
export const queueLiveIds = rows => liveRows(rows).map(a => String(a.id || "")).filter(Boolean);
const GONE_MAX = 200;

// `- workers: 4 (Josh #1696)` under `## Limits` in coordinator.md; null when there is none.
export function queueLimitOf(text) {
  let inLimits = false;
  for (const line of String(text || "").split("\n")) {
    if (/^##\s/.test(line)) { inLimits = /^##\s+Limits\s*$/i.test(line.trim()); continue; }
    if (!inLimits) continue;
    const m = /^\s*[-*]\s*workers\s*:\s*(\d{1,3})\b/i.exec(line);
    if (m && +m[1] > 0) return +m[1];
  }
  return null;
}

// Ready for-claude rows nobody is on: open, nothing to wait for, not started. Priority first, then oldest first.
export function queueReadyRows(box) {
  const byId = new Map(box.todos.map(x => [x.id, x]));
  return box.todos.filter(t => !t.done && t.kind === "for-claude" && !todoStarted(t) && !todoWaits(box, t, byId).length)
    .sort((a, b) => todoPriorityRank(a) - todoPriorityRank(b) || (a.created || 0) - (b.created || 0) || a.id - b.id);
}

const PRIO_WORD = ["high", "normal", "low"];
const oneLine = s => { const x = String(s == null ? "" : s).replace(/\s+/g, " ").trim(); return x.length > QUEUE_TITLE_MAX ? x.slice(0, QUEUE_TITLE_MAX - 1).trimEnd() + "…" : x; };
// "#12 Title (high); #9 Other (normal)": the top QUEUE_TOP rows, one line.
export const queueText = rows => rows.slice(0, QUEUE_TOP).map(t => `#${t.id} ${oneLine(t.title)} (${PRIO_WORD[todoPriorityRank(t)]})`).join("; ");

// One check. st (kept by the caller between checks): {prev, idleSince, readySince, lastAt}. Answers "drop", "remind" or
// "" (say nothing). Records the line as said (lastAt) whenever it answers one; the caller says it. `live` (optional, the
// live workers' ids): a fall counts as a drop only when a worker left that never left before (st.prevIds, st.gone).
export function queueStep(st, {running, live = null, limit = QUEUE_LIMIT_DEFAULT, ready = 0, now, remindMs = QUEUE_REMIND_MS}) {
  const prev = st.prev;
  st.prev = running;
  let fresh = true; // a worker left for the first time (without ids: any fall)
  if (Array.isArray(live)) {
    const before = st.prevIds || null, gone = st.gone || (st.gone = []);
    st.prevIds = live.slice();
    if (before) {
      const left = before.filter(id => !live.includes(id));
      fresh = left.some(id => !gone.includes(id));
      for (const id of left) if (!gone.includes(id)) gone.push(id);
      if (gone.length > GONE_MAX) gone.splice(0, gone.length - GONE_MAX);
    }
  }
  if (running > 0) st.idleSince = null; else if (st.idleSince == null) st.idleSince = now;
  if (!ready) { st.readySince = null; return ""; }
  if (st.readySince == null) st.readySince = now;
  let why = "";
  if (prev != null && running < prev && running < limit && fresh) why = "drop";
  else if (running === 0 && now - Math.max(st.idleSince, st.readySince, st.lastAt || 0) >= remindMs) why = "remind";
  if (why) st.lastAt = now;
  return why;
}
