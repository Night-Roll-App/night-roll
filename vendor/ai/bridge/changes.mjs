// bridge/changes.mjs — the Changes panel (#1977, docs/plans/2026-12-09-changes-panel.md): one row per merge request or pull
// request, written by the coordinator (its CLI calls, or the poll script it starts) and read by the apps. The bridge only
// stores and serves: it holds no forge login, makes no outgoing call and never runs the poll. This file is pure: its
// imports are node:fs and node:path only (tests/changes.test.mjs holds the allow-list), so a way out cannot be added
// without that test being edited.
//   - written only from a process on this Mac: --change-upsert / --change-sync-file / --changes-names → POST /v1/changes,
//     --change-remove → POST /v1/changes/<id>/action {action: "remove"} (server.mjs localCallerError)
//   - read: GET /v1/changes[?since=last] → {last, changes, checkedAt?, names?} or {last, unchanged: true, checkedAt?}
// changes.json: {last, checkedAt?, names?: {one, many, review?}, changes: [row]}. Absent until the first write. A row is
// {id, ref?, repo?, title, url?, source?, target?, parent?, base?, state, role?, pipeline?, conflicts?, approvals?,
// comments?, agent?, agentLabel?, author?, updated?, created, endedAt?, rev}.
// role (#1997): whose change it is to him. mine (his or his agents'; stored as no role, so an old poll's rows and an old
// file read the same), review (someone asked him to review it), watch (open in a repo he watches). Served on every row.
// `last` goes up only on a real change (a write that changes nothing leaves it alone; checkedAt still moves), so
// ?since=last is the apps' cheap "anything new?". Upsert is a merge: a field left out keeps its value; `comments` given
// replaces the whole object; parent: null and agent: null clear. Bounded: 100 draft or open rows (a 101st is 409),
// merged and closed rows kept 30 days after endedAt and at most 100 (the oldest go): they are a copy of the forge's data.
// Served (changesView), decided once for every client: one flat list in tree order with depth, kids, orphan, then,
// retarget and look (see changesView). Forge text (titles, branches, comments) lives here and in GET /v1/changes only:
// a to-do wait keeps the id and the ref, the log the id and the state.
import fs from "node:fs";
import path from "node:path";

export const CHANGE_STATES = ["draft", "open", "merged", "closed"];
export const CHANGE_PIPELINES = ["running", "passed", "failed", "canceled", "none"];
export const CHANGE_ROLES = ["mine", "review", "watch"];
const ROLE_RANK = {mine: 0, review: 1, watch: 2};
export const CHANGES_OPEN_MAX = 100;
export const CHANGES_ENDED_MAX = 100;
export const CHANGES_ENDED_KEEP_MS = 30 * 24 * 3600 * 1000;
export const CHANGE_COMMENTS_MAX = 10;
export const CHANGE_BATCH_MAX = 100;
export const CHANGE_ID = /^[A-Za-z0-9._!#/-]{1,80}$/;
const LIVE = s => s === "draft" || s === "open";

const fail = (code, message) => Object.assign(new Error(message), {code});
// One line, at most max characters (an ellipsis marks the cut). Multi: newlines kept (comment text).
function text(v, max, multi = false) {
  let s = String(v == null ? "" : v);
  s = multi ? s.replace(/\r\n?/g, "\n").trim() : s.replace(/\s+/g, " ").trim();
  const chars = [...s];
  return chars.length > max ? chars.slice(0, max - 1).join("").trimEnd() + "…" : s;
}
function when(v, name) { // ms, or an ISO time
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return Math.floor(v);
  const s = String(v == null ? "" : v).trim();
  if (/^\d+$/.test(s)) return +s;
  const t = Date.parse(s);
  if (!s || Number.isNaN(t)) throw fail(400, name + " is a time (ms or ISO)");
  return t;
}
const count = (v, name) => { const n = typeof v === "number" ? v : /^\s*\d+\s*$/.test(String(v)) ? +v : NaN; if (!Number.isInteger(n) || n < 0 || n > 99999) throw fail(400, name + " is a whole number"); return n; };

// The short name on screen: the stored ref, else the id's trailing !<n> or #<n>, else the id.
export const changeRef = row => row.ref || ((/[!#]\d+$/.exec(row.id) || [])[0]) || row.id;

// changes.json → the box; no file → an empty box; a file that does not parse → null ("not loaded": callers leave change
// waits alone and refuse writes rather than overwrite it).
export function changesLoad(file) {
  let raw; try { raw = fs.readFileSync(file, "utf8"); } catch (err) { return {last: 0, changes: []}; }
  try {
    const j = JSON.parse(raw);
    if (j && Array.isArray(j.changes)) {
      const box = {last: +j.last || 0, changes: j.changes.filter(c => c && typeof c.id === "string")};
      if (j.checkedAt) box.checkedAt = +j.checkedAt;
      if (j.names && j.names.one && j.names.many) box.names = {one: String(j.names.one), many: String(j.names.many), ...(j.names.review ? {review: String(j.names.review)} : {})};
      return box;
    }
  } catch (err) { /* not loaded */ }
  return null;
}
export function changesSave(file, box) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(box, null, 1));
  fs.renameSync(tmp, file);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Upsert one row from a body. findAgent(id) answers the agents row (own id or aka) or null. Answers {row, changed}.
// Throws {code: 400} on a bad body, {code: 409} past 100 draft or open rows. Mutates box only when it does not throw.
export function changesUpsert(box, b, now = Date.now(), findAgent = () => null) {
  if (!b || typeof b !== "object" || Array.isArray(b)) throw fail(400, "a change is an object with an id");
  const id = String(b.id == null ? "" : b.id).trim();
  if (!CHANGE_ID.test(id)) throw fail(400, "a change id is 1 to 80 of A-Z a-z 0-9 . _ ! # / -, not " + JSON.stringify(id));
  const i = box.changes.findIndex(c => c.id === id), old = i >= 0 ? box.changes[i] : null;
  const r = old ? {...old} : {id};
  const has = k => Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined;
  const str = (k, max) => { if (!has(k)) return; if (b[k] === null || b[k] === "") { delete r[k]; return; } r[k] = text(b[k], max); };
  if (has("title")) { const t = text(b.title, 300); if (!t) throw fail(400, "a change needs a title"); r.title = t; }
  if (has("state")) { if (!CHANGE_STATES.includes(b.state)) throw fail(400, "state is " + CHANGE_STATES.join(", ")); r.state = b.state; }
  if (!r.title || !r.state) throw fail(400, "a new change needs a title and a state");
  str("ref", 40); str("repo", 60); str("source", 200); str("target", 200); str("base", 200); str("author", 60);
  if (has("url")) {
    if (b.url === null || b.url === "") delete r.url;
    else {
      const u = String(b.url).trim(); let p; try { p = new URL(u); } catch (err) { p = null; }
      if (!p || !["https:", "http:"].includes(p.protocol) || u.length > 2000) throw fail(400, "url must be an https: or http: link");
      r.url = u;
    }
  }
  if (has("parent")) {
    if (b.parent === null || b.parent === "" || b.parent === "none") delete r.parent;
    else {
      const p = String(b.parent).trim();
      if (!CHANGE_ID.test(p)) throw fail(400, "parent is a change id, not " + JSON.stringify(p));
      if (p === id) throw fail(400, "a change cannot target itself");
      const byId = new Map(box.changes.map(c => [c.id, c])), seen = new Set();
      for (let at = p; at && !seen.has(at); at = (byId.get(at) || {}).parent) { // walk the stored parents from the new one
        if (at === id) throw fail(400, id + " targeting " + p + " would be a loop: " + p + " already targets " + id);
        seen.add(at);
      }
      r.parent = p;
    }
  }
  if (has("pipeline")) {
    if (b.pipeline === null || b.pipeline === "") delete r.pipeline;
    else { if (!CHANGE_PIPELINES.includes(b.pipeline)) throw fail(400, "pipeline is " + CHANGE_PIPELINES.join(", ")); r.pipeline = b.pipeline; }
  }
  if (has("role")) { // the value is never echoed: a refusal must not carry forge text
    if (b.role === null || b.role === "" || b.role === "mine") delete r.role;
    else { if (!CHANGE_ROLES.includes(b.role)) throw fail(400, "role is " + CHANGE_ROLES.join(", ")); r.role = b.role; }
  }
  if (has("conflicts")) { if (b.conflicts === true || b.conflicts === "yes") r.conflicts = true; else delete r.conflicts; }
  if (has("approvals")) {
    if (b.approvals === null) delete r.approvals;
    else {
      const a = b.approvals; if (!a || typeof a !== "object") throw fail(400, "approvals is {have, need?}");
      r.approvals = {have: count(a.have, "approvals.have"), ...(a.need != null && a.need !== "" ? {need: count(a.need, "approvals.need")} : {})};
    }
  }
  if (has("comments")) {
    if (b.comments === null) delete r.comments;
    else {
      const c = b.comments; if (!c || typeof c !== "object") throw fail(400, "comments is {open, total, latest?}");
      const latest = Array.isArray(c.latest) ? c.latest.slice(0, CHANGE_COMMENTS_MAX).map(x => {
        if (!x || typeof x !== "object") throw fail(400, "a comment is {author, text, at?, where?, resolved?}");
        const o = {author: text(x.author, 60), text: text(x.text, 500, true)};
        if (x.at != null && x.at !== "") o.at = when(x.at, "a comment's at");
        if (x.where) o.where = text(x.where, 200);
        if (x.resolved === true) o.resolved = true;
        return o;
      }) : [];
      r.comments = {open: count(c.open == null ? 0 : c.open, "comments.open"), total: count(c.total == null ? latest.length : c.total, "comments.total"), ...(latest.length ? {latest} : {})};
    }
  }
  if (has("agent")) {
    if (b.agent === null || b.agent === "" || b.agent === "none") { delete r.agent; delete r.agentLabel; }
    else {
      const given = text(b.agent, 80), a = findAgent(given);
      r.agent = a ? a.id : given;
      if (a) r.agentLabel = text(a.label || a.id, 120);
      else if (has("agentLabel") && b.agentLabel) r.agentLabel = text(b.agentLabel, 120); // the writer's word for an agent this bridge does not know
      else delete r.agentLabel;
    }
  }
  if (has("updated")) { if (b.updated === null) delete r.updated; else r.updated = when(b.updated, "updated"); }
  if (LIVE(r.state)) delete r.endedAt; else if (!r.endedAt || (old && LIVE(old.state))) r.endedAt = now;
  if (!old) r.created = now;
  const {rev: _r, ...rest} = r, {rev: _o, ...was} = old || {};
  if (old && same(rest, was)) return {row: old, changed: false};
  if (LIVE(r.state) && !(old && LIVE(old.state)) && box.changes.filter(c => LIVE(c.state)).length >= CHANGES_OPEN_MAX) throw fail(409, "already " + CHANGES_OPEN_MAX + " draft or open changes; mark some merged or closed, or remove them");
  r.rev = ++box.last;
  if (old) box.changes[i] = r; else box.changes.push(r);
  return {row: r, changed: true};
}
// Several rows in one request (--change-sync-file): all or none (a refusal names the row and leaves the box as it was).
export function changesUpsertMany(box, rows, now = Date.now(), findAgent = () => null) {
  if (!Array.isArray(rows)) throw fail(400, "changes is a list of rows");
  if (rows.length > CHANGE_BATCH_MAX) throw fail(400, "at most " + CHANGE_BATCH_MAX + " changes in one request");
  const work = structuredClone(box), out = [];
  rows.forEach((b, k) => {
    try { out.push(changesUpsert(work, b, now, findAgent)); }
    catch (err) { throw fail(err.code || 400, "change " + (k + 1) + (b && b.id ? " (" + String(b.id).slice(0, 80) + ")" : "") + ": " + err.message); }
  });
  Object.assign(box, work);
  return out;
}
// Drops one row. Throws {code: 404} for an unknown id.
export function changesRemove(box, id) {
  const i = box.changes.findIndex(c => c.id === id);
  if (i < 0) throw fail(404, "no change " + id);
  const [row] = box.changes.splice(i, 1);
  box.last++;
  return row;
}
// The words on screen: {one: "MR", many: "MRs"} (12 characters each), and optionally review: the header over the rows he
// is asked to review (24 characters; default "To review"). null goes back to Change / Changes.
export function changesNames(box, names) {
  if (names === null) { if (!box.names) return false; delete box.names; box.last++; return true; }
  if (!names || typeof names !== "object") throw fail(400, "names is {one, many, review?}");
  const one = text(names.one, 12), many = text(names.many, 12);
  if (!one || !many || [...String(names.one).trim()].length > 12 || [...String(names.many).trim()].length > 12) throw fail(400, "names are {one, many}, 1 to 12 characters each");
  const n = {one, many};
  if (names.review != null && names.review !== "") {
    const rv = text(names.review, 24);
    if (!rv || [...String(names.review).trim()].length > 24) throw fail(400, "names.review is 1 to 24 characters");
    n.review = rv;
  }
  if (same(box.names, n)) return false;
  box.names = n; box.last++;
  return true;
}
// Merged and closed rows past 30 days after endedAt go, then the oldest past 100. Answers how many went.
export function changesPrune(box, now = Date.now()) {
  const ended = box.changes.filter(c => !LIVE(c.state)).sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0));
  const drop = new Set(ended.filter((c, k) => k >= CHANGES_ENDED_MAX || now - (c.endedAt || 0) > CHANGES_ENDED_KEEP_MS).map(c => c.id));
  if (!drop.size) return 0;
  box.changes = box.changes.filter(c => !drop.has(c.id));
  box.last++;
  return drop.size;
}

// GET /v1/changes[?since=n]. Each served row is the stored row plus ref (always), and:
//   depth   its place under its tracked ancestors (0 = a root)
//   kids    tracked rows drawn under it (served order)
//   orphan  its stored parent's id when that parent is not tracked (drawn as a root)
//   then    where it lands once its tracked parents are in: base, else the parent's own landing, else its target
//   retarget {to?}  its tracked parent is merged and it is still draft or open
//   look    why it needs a look (draft and open rows only): comments, pipeline, conflicts, retarget, parent-closed
//   role    mine, review or watch (#1997; a row stored with none is mine)
// The parent: the stored one when tracked; with none stored, the tracked row in the same repo whose source is this row's
// target (an open one first, else the newest merged one; never a row whose own source is its target, which is a fork's
// change: with watched repos (#1997) a fork's main into main would take every change into main as its kid). A loop (a hand-edited file, two rows whose branches name each
// other) is cut: the row reached again is drawn as a root. Order: roots with a look in their subtree first, then newest
// (updated, else created); roots with nothing draft or open in their subtree last, newest endedAt first. Kids the same way.
// Live roots come grouped by role first (mine, then review, then watch), so a client draws one header per group: a row
// belongs to its root's group (a kid of another role stays in its tree).
export function changesView(box, since) {
  const head = {last: box.last, ...(box.checkedAt ? {checkedAt: box.checkedAt} : {})};
  if (since != null && since !== "" && +since === box.last) return {...head, unchanged: true};
  const rows = box.changes, byId = new Map(rows.map(c => [c.id, c]));
  const parentOf = new Map();
  for (const c of rows) {
    if (c.parent) { if (byId.has(c.parent) && c.parent !== c.id) parentOf.set(c.id, c.parent); continue; }
    if (!c.target) continue;
    const cand = rows.filter(x => x.id !== c.id && x.source === c.target && x.source !== x.target && (x.repo || "") === (c.repo || "")); // source = target: a fork's change (its main into main), never a branch to stack on
    const pick = cand.filter(x => LIVE(x.state)).sort(newestFirst)[0] || cand.filter(x => x.state === "merged").sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
    if (pick) parentOf.set(c.id, pick.id);
  }
  for (const c of rows) { // cut every loop: walk up; the first row seen twice loses its parent
    const seen = new Set();
    for (let at = c.id; parentOf.has(at);) {
      seen.add(at);
      const up = parentOf.get(at);
      if (seen.has(up)) { parentOf.delete(at); break; }
      at = up;
    }
  }
  const kids = new Map();
  for (const [k, p] of parentOf) { if (!kids.has(p)) kids.set(p, []); kids.get(p).push(byId.get(k)); }
  const lookOf = new Map();
  const landing = (c, seen = new Set()) => { // where c's work ends up once its tracked parents are in
    if (seen.has(c.id)) return c.target;
    seen.add(c.id);
    const p = parentOf.has(c.id) ? byId.get(parentOf.get(c.id)) : null;
    return p ? c.base || landing(p, seen) : c.target;
  };
  for (const c of rows) {
    const look = [], p = parentOf.has(c.id) ? byId.get(parentOf.get(c.id)) : null;
    if (LIVE(c.state)) {
      if (c.comments && c.comments.open > 0) look.push("comments");
      if (c.pipeline === "failed") look.push("pipeline");
      if (c.conflicts) look.push("conflicts");
      if (p && p.state === "merged") look.push("retarget");
      if (p && p.state === "closed") look.push("parent-closed");
    }
    lookOf.set(c.id, look);
  }
  const sub = new Map(); // id → {look, live} over its subtree
  const subOf = c => {
    if (sub.has(c.id)) return sub.get(c.id);
    const s = {look: lookOf.get(c.id).length > 0, live: LIVE(c.state)};
    sub.set(c.id, s);
    for (const k of kids.get(c.id) || []) { const t = subOf(k); s.look = s.look || t.look; s.live = s.live || t.live; }
    return s;
  };
  const order = (a, b) => {
    const sa = subOf(a), sb = subOf(b);
    if (sa.live !== sb.live) return sa.live ? -1 : 1;
    if (!sa.live) return (b.endedAt || 0) - (a.endedAt || 0) || newestFirst(a, b);
    const ra = ROLE_RANK[a.role] || 0, rb = ROLE_RANK[b.role] || 0;
    if (ra !== rb) return ra - rb;
    if (sa.look !== sb.look) return sa.look ? -1 : 1;
    return newestFirst(a, b);
  };
  const out = [], placed = new Set();
  const place = (c, depth) => {
    if (placed.has(c.id)) return;
    placed.add(c.id);
    const {...r} = c;
    r.ref = changeRef(c);
    r.role = c.role || "mine";
    r.depth = depth;
    const ks = (kids.get(c.id) || []).slice().sort(order);
    if (ks.length) r.kids = ks.map(k => k.id);
    if (c.parent && !byId.has(c.parent)) r.orphan = c.parent;
    const p = parentOf.has(c.id) ? byId.get(parentOf.get(c.id)) : null;
    if (p) { const then = landing(c); if (then) r.then = then; }
    if (p && p.state === "merged" && LIVE(c.state)) { const to = c.base || landing(p); r.retarget = to ? {to} : {}; }
    const look = lookOf.get(c.id);
    if (look.length) r.look = look;
    out.push(r);
    for (const k of ks) place(k, depth + 1);
  };
  for (const root of rows.filter(c => !parentOf.has(c.id)).sort(order)) place(root, 0);
  return {...head, changes: out, ...(box.names ? {names: box.names} : {})};
}
const newestFirst = (a, b) => (b.updated || b.created || 0) - (a.updated || a.created || 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// The CLI's --change-list lines, one a row, two spaces of indent a level (rows in the view's order):
//   shop-api!41 [open] Add rate limiter · → !40, then main · pipeline failed · comments 3/7 · agent "Rate limiter build"
// all: merged and closed rows too (by default only draft and open rows, and the merged or closed parents above them).
export function changesText(rows, {all = false} = {}) {
  const byId = new Map(rows.map(c => [c.id, c]));
  const liveBelow = new Map();
  const below = c => { if (liveBelow.has(c.id)) return liveBelow.get(c.id); liveBelow.set(c.id, false); const v = LIVE(c.state) || (c.kids || []).some(k => byId.has(k) && below(byId.get(k))); liveBelow.set(c.id, v); return v; };
  const shown = rows.filter(c => all || below(c));
  if (!shown.length) return all ? "no changes" : "no open changes";
  return shown.map(c => {
    const parent = byId.get((rows.find(x => (x.kids || []).includes(c.id)) || {}).id);
    const parts = [`${"  ".repeat(Math.min(c.depth || 0, 8))}${c.id} [${c.state}${c.role && c.role !== "mine" ? ", " + c.role : ""}] ${c.title}`];
    if (parent) parts.push(`→ ${parent.ref || changeRef(parent)}${c.then ? ", then " + c.then : ""}`);
    else if (c.orphan) parts.push(`→ ${c.orphan}${c.target ? " (" + c.target + ")" : ""}`);
    else if (c.source || c.target) parts.push(`${c.source || "?"} → ${c.target || "?"}`);
    if (c.retarget) parts.push("ready to retarget" + (c.retarget.to ? " to " + c.retarget.to : ""));
    if (c.look && c.look.includes("parent-closed")) parts.push("parent closed");
    if (c.pipeline && c.pipeline !== "none") parts.push("pipeline " + c.pipeline);
    if (c.conflicts) parts.push("conflicts");
    if (c.comments) parts.push(`comments ${c.comments.open}/${c.comments.total}`);
    if (c.approvals) parts.push(`approvals ${c.approvals.have}${c.approvals.need != null ? "/" + c.approvals.need : ""}`);
    if (c.agent) parts.push(`agent "${c.agentLabel || c.agent}"`);
    return parts.join(" · ");
  }).join("\n");
}
