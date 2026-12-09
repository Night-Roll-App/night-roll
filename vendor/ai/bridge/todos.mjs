// bridge/todos.mjs — the To-do panel (#1856, #1857): "things that I need to do by hand that you can't do", kept where the
// chat cannot scroll them away. Three kinds: `for-you` (the main list: something only the person can do — sign in, plug in,
// tap Allow, test on a device) and `result` (an investigation's finding to read; shown in the same list with a small tag) and
// `for-claude` (what the assistant owes, parked or waiting: its own tab) and `open` (undecided or future questions: its own tab, so For you holds only what must be done NOW, #1865; action `foryou` moves one there when it turns urgent). `for-josh` is taken as another name for `for-you`. Each has a title in plain words and an optional detail (several
// lines; command lines get a copy button in the apps).
//   - added only from a process on this Mac: the CLI's --todo-add → POST /v1/todos (server.mjs localCallerError)
//   - ticked, un-ticked or deleted from the apps (or --todo-done): POST /v1/todos/<id>/action {action: done|undo|delete}
//   - read: GET /v1/todos[?since=last] → {last, todos} (all of them), or {last, unchanged: true} when nothing moved
// todos.json: {last, next, todos: [row]}. A row is {id, title, detail?, kind, app?, note?, created, done, doneAt?, rev,
// blockedBy?, blk?, readyAt?, order?, from?, noDetail?, pushedAt?}. pushedAt (never served): when the bridge sent this for-you
// row's one "Your turn" push (server.mjs todosReadyRows, O3).
// Where it came from (#1999, #2000): every new row stores `from` {app, at, msg?, agent?, label?, repo?, branch?, worktree?,
// change?, url?, commits?, files?} so a person who forgot the context can still act on it (the apps' detail view shows it,
// each link tappable). Every value is checked by charset and length (todoFrom) and is only ever shown or matched, never run.
// A for-you or for-claude row needs a detail (why it exists and the exact steps); `noDetail: true` (the CLI's --no-detail)
// is the explicit way past that and is stored, so the apps can say so. A row with a branch and no change gets the change
// whose source is that branch, by settle, once such a change is upserted.
// `last` goes up on every change (a delete too), so ?since=last is the clients' cheap "anything new?". Bounded: 200 open
// (a 201st is refused, never dropped: they are the person's), 200 done (the oldest tick goes), title 300 characters, detail 8 KB.
// Waits (#1953, docs/plans/2026-12-08-todo-dependencies.md): a row may wait on other to-dos and on agents.
//   blockedBy: [{todo: n} | {agent: "<agents row id>", label, st?: "failed"|"stopped"|"quiet"}], at most 10. Set by
//     --todo-add --waits-on and the this-Mac-only actions block / unblock. A to-do wait is over while its target is done or
//     gone (worked out each time, so an un-tick blocks again); an agent wait is removed for good when the agent is done or
//     no longer in agents.json (todosSettle, the one place agents are read).
//   Changes (#1977, bridge/changes.mjs): {change: "<changes row id>", label: "<ref only, never the title>", st?: "closed"|"gone"}.
//     Over for good (removed) only when the change is merged; closed or missing keeps the row blocked with an orange chip.
//   blk: the row was blocked at the last settle (change detection only, never served). readyAt: when it last went from
//     blocked to ready (the apps' "Now ready" tag).
// Served (todosView) on open rows, each key absent when empty, so a row with no waits is served exactly as before:
// waits [{todo, title} | {agent, label, problem?} | {change, label, problem?}], blocks [ids waiting on it], depth (blocked rows: place in the chain),
// readyAt. Order: ready open rows newest first, blocked rows by depth then newest, done rows by newest tick.
// Soft order (build 2): `order` (1 to 9999, optional; --todo-add --order, the this-Mac-only action `order`) puts ready
// rows with one first, ascending (the apps number them 1, 2, 3 on each tab); blocked rows use it after depth. Served as
// stored, so a row without it is unchanged. Settle also answers which rows just turned ready (the server's TODO READY
// row for a for-claude one).
// Closes-on (#2012): a row may name what finishes it, so it never goes stale after the work landed elsewhere.
//   closesOn: [{change: "<changes row id>", label, when: "merged"|"closed"} | {agent: "<agents row id>", label, last?}], at
//     most 10. Set by --todo-add / --todo-block --closes-on and the this-Mac-only action `closes` (--todo-closes-on; none
//     clears). The CLI's words: change:<id>:merged (the change merged), change:<id>:closed (it ended: merged or closed
//     without merging), agent:<id>:done. Any ONE condition holding ticks the row on the settle loop, exactly as a hand tick
//     (done, doneAt, rev, the 200-done cap) plus doneBy: "auto" and doneNote ("closed by change org/repo#3 merged"); undo
//     clears both and drops the conditions that already hold, so an un-tick stays un-ticked. Undo of a row the bridge
//     ticked drops every condition (the person overruled it; --todo-closes-on sets them again).
//   A change the filters swept still counts from its tombstone while that is under 24 h old. An agent no longer in
//     agents.json counts only when its last state seen here (`last`, never served) was done. Anything else: nothing.
//   There is deliberately no check:<command>: a stored command the bridge ran by itself would let anything that can write a
//     to-do run code on this Mac. One is refused with a 400 naming why.
//   Served on open rows as closesOn [{change, label, when} | {agent, label}]; done rows serve doneBy and doneNote.
import fs from "node:fs";
import path from "node:path";

export const TODOS_OPEN_MAX = 200;
export const TODOS_DONE_MAX = 200;
export const TODO_TITLE_MAX = 300;
export const TODO_DETAIL_MAX = 8 * 1024;
export const TODO_KINDS = ["for-you", "result", "for-claude", "open"];
const KIND_ALIASES = {"for-josh": "for-you", "for-me": "for-you", "for-ai": "for-claude", "undecided": "open"};
export const TODO_ACTIONS = ["done", "undo", "delete", "foryou", "block", "unblock", "order", "closes"];
export const TODO_LOCAL_ACTIONS = ["block", "unblock", "order", "closes"]; // this Mac only (server.mjs localCallerError); unblock is also
// open to the apps' "Move to ready" on a bridge with a tailnet decision listener (server.mjs todoActionError)
export const TODO_ORDER_MAX = 9999;
export const TODO_WAITS_MAX = 10;
export const TODO_CLOSES_MAX = 10;
export const TODO_SWEPT_MS = 24 * 3600 * 1000; // a swept change's tombstone counts this long (changes.mjs CHANGE_SWEPT_KEEP_MS)
export const TODO_NEEDS_DETAIL = ["for-you", "for-claude"];
export const TODO_NO_DETAIL_MSG = "add --detail with why it exists and the exact steps (or --no-detail to skip it on purpose)";
export const TODO_COMMITS_MAX = 10, TODO_FILES_MAX = 20;
// The `from` fields' shapes: names a shell would read as anything but a word are refused ("-x", "..", spaces, quotes, $).
const FROM_RX = {
  agent: /^[\w.:-]{1,64}$/,
  app: /^[\w.-]{1,40}$/,
  repo: /^[A-Za-z0-9_][A-Za-z0-9._\/-]{0,99}$/,
  branch: /^[A-Za-z0-9_][A-Za-z0-9._\/-]{0,199}$/,
  worktree: /^\/[A-Za-z0-9._\/-]{1,299}$/,
  change: /^[A-Za-z0-9._!#\/-]{1,80}$/,
  url: /^https?:\/\/[A-Za-z0-9._~:\/?#\[\]@!&'()*+,;=%-]{1,490}$/,
  commit: /^[0-9a-f]{7,40}$/,
  file: /^[A-Za-z0-9._\/-]{1,300}$/,
};
const dotted = s => s.split("/").some(x => x === "..") || /\.\.|\/\/|^-/.test(s);
// A link with a user name or password before the host ("https://x@evil.example/"): shown as a link, it reads as another
// site (should-fix 17). One that does not parse is refused too.
const hasUserinfo = s => { try { const u = new URL(s); return !!(u.username || u.password) || /^https?:\/\/[^/?#]*@/i.test(s); } catch (err) { return true; } };

const fail = (code, message) => Object.assign(new Error(message), {code});
// UTF-8 bytes at most, never splitting a character; an ellipsis marks the cut.
function clip(s, max) {
  if (Buffer.byteLength(s) <= max) return s;
  let out = "", n = 3;
  for (const ch of s) { const b = Buffer.byteLength(ch); if (n + b > max) break; out += ch; n += b; }
  return out + "…";
}

export function todosLoad(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    if (j && Array.isArray(j.todos)) return {last: +j.last || 0, next: +j.next || 0, todos: j.todos.filter(t => t && Number.isInteger(t.id))};
  } catch (err) { /* none yet */ }
  return {last: 0, next: 0, todos: []};
}
export function todosSave(file, box) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(box, null, 1));
  fs.renameSync(tmp, file);
}

// A new to-do from {title, detail?, kind?, app?, note?, order?, blockedBy?: ["52" | "#52" | "agent:<id>" | "change:<id>"]}. findAgent(id)
// answers the agents row (own id or aka) or null; findChange(id) the changes row or null. Throws {code: 400} on a bad body or wait, {code: 409} past 200 open.
// opts.posted (the POST route, so every real row): `from` is always stored and a for-you / for-claude row needs a detail
// (or noDetail: true). Without it (the store's own tests) `from` is stored only when the body has one.
export function todosAdd(box, b, now = Date.now(), findAgent = () => null, findChange = () => null, opts = {}) {
  if (!b || typeof b !== "object") throw fail(400, "a to-do needs a title");
  const title = String(b.title == null ? "" : b.title).replace(/\s+/g, " ").trim();
  if (!title) throw fail(400, "a to-do needs a title");
  const kind = b.kind == null || b.kind === "" ? "for-you" : KIND_ALIASES[String(b.kind)] || String(b.kind);
  if (!TODO_KINDS.includes(kind)) throw fail(400, "kind is " + TODO_KINDS.join(" or "));
  const detail = b.detail == null ? "" : String(b.detail).replace(/\r\n?/g, "\n").replace(/^\n+|\s+$/g, "");
  const app = b.app == null ? "" : String(b.app).trim().slice(0, 40);
  if (app && !/^[\w.-]+$/.test(app)) throw fail(400, "bad app id");
  const note = b.note == null || b.note === "" ? 0 : Math.floor(+b.note);
  if (!(note >= 0)) throw fail(400, "note is a note number");
  const order = b.order == null || b.order === "" ? 0 : parseOrder(b.order, false);
  if (box.todos.filter(t => !t.done).length >= TODOS_OPEN_MAX) throw fail(409, "already " + TODOS_OPEN_MAX + " open to-dos; tick some done first");
  const waits = b.blockedBy == null ? [] : checkWaits(box, null, parseWaits(b.blockedBy), findAgent, findChange);
  const closes = b.closesOn == null ? [] : checkCloses(null, parseClosesOn(b.closesOn), findAgent, findChange);
  const noDetail = !detail && TODO_NEEDS_DETAIL.includes(kind) && (opts.posted || b.noDetail === true);
  if (noDetail && b.noDetail !== true) throw fail(400, "a " + kind + " to-do needs a detail: " + TODO_NO_DETAIL_MSG);
  const from = opts.posted || b.from != null ? todoFrom(b.from, {app, now, findAgent}) : null;
  const t = {id: ++box.next, title: title.length > TODO_TITLE_MAX ? title.slice(0, TODO_TITLE_MAX - 1).trimEnd() + "…" : title, kind, created: now, done: false, rev: ++box.last};
  if (detail) t.detail = clip(detail, TODO_DETAIL_MAX);
  if (app) t.app = app;
  if (note) t.note = note;
  if (order) t.order = order;
  if (waits.length) { t.blockedBy = waits; t.blk = true; }
  if (closes.length) t.closesOn = closes;
  if (from) t.from = from;
  if (noDetail) t.noDetail = true;
  box.todos.push(t);
  return t;
}

// A checked `from` (#1999, #2000) from the body's `from` (an object; anything else is no fields): app (the row's app, else
// the body's, else "night-roll"), at (now) always; agent's label from agents.json when it is known (an unknown agent id is
// refused: never a made-up source). Throws {code: 400} naming the first bad field.
export function todoFrom(f, {app = "", now = Date.now(), findAgent = () => null} = {}) {
  const o = f && typeof f === "object" && !Array.isArray(f) ? f : {};
  const one = (k, rx = FROM_RX[k]) => {
    if (o[k] == null || o[k] === "") return "";
    const v = String(o[k]).trim();
    const bad = k === "url" ? hasUserinfo(v) : k === "change" ? /^-/.test(v) || v.includes("..") : dotted(v); // should-fix 16, 17
    if (!rx.test(v) || bad) throw fail(400, "from." + k + " is not a " + k + ": " + JSON.stringify(v.slice(0, 80)));
    return v;
  };
  const out = {app: one("app") || app || "night-roll", at: now};
  if (o.msg != null && o.msg !== "") { const n = String(o.msg).replace(/^#/, ""); if (!/^\d{1,9}$/.test(n) || +n < 1) throw fail(400, "from.msg is a message number"); out.msg = +n; }
  const agent = one("agent");
  if (agent) {
    const a = findAgent(agent);
    if (!a) throw fail(400, "no agent " + agent + ": --from-agent takes an Agents row id");
    out.agent = a.id;
    if (a.label) out.label = String(a.label).replace(/\s+/g, " ").trim().slice(0, 80);
  }
  for (const k of ["repo", "branch", "worktree", "change", "url"]) { const v = one(k); if (v) out[k] = v; }
  const list = (k, rx, max) => {
    if (o[k] == null) return;
    const items = (Array.isArray(o[k]) ? o[k] : String(o[k]).split(",")).map(x => String(x).trim()).filter(Boolean);
    if (items.length > max) throw fail(400, "at most " + max + " " + k);
    for (const v of items) if (!rx.test(v) || dotted(v)) throw fail(400, "from." + k + " has a bad entry: " + JSON.stringify(v.slice(0, 80)));
    if (items.length) out[k] = [...new Set(items)];
  };
  list("commits", FROM_RX.commit, TODO_COMMITS_MAX);
  list("files", FROM_RX.file, TODO_FILES_MAX);
  return out;
}
// The change for a branch (#2000): the one changes row whose source is that branch, in the same repo when both say one
// (a forge path "Org/claude-bridge" matches the folder "claude-bridge"). Two or more candidates: none (never a guess).
export function todoBranchChange(from, changes) {
  if (!from || !from.branch || from.change || !Array.isArray(changes)) return null;
  const repoOk = c => !from.repo || !c.repo || c.repo === from.repo || c.repo.endsWith("/" + from.repo) || from.repo.endsWith("/" + c.repo);
  const hits = changes.filter(c => c && c.source === from.branch && repoOk(c));
  const open = hits.filter(c => c.state === "draft" || c.state === "open"), pick = open.length ? open : hits; // an open one first (as agents.mjs agentChangeFor)
  return pick.length === 1 ? pick[0] : null;
}

// done / undo / delete / foryou / block / unblock / order on an id. block takes body.waitsOn (the list), unblock body.waitsOn
// or nothing (every wait goes), order body.order (0 or null clears it). Answers {todo (null after delete), changed}. Throws {code: 404} for an unknown id.
export function todosAct(box, id, action, now = Date.now(), body = {}, findAgent = () => null, findChange = () => null) {
  if (!TODO_ACTIONS.includes(action)) throw fail(400, "action is " + TODO_ACTIONS.join(", "));
  const n = Math.floor(+id), i = box.todos.findIndex(t => t.id === n);
  if (i < 0) throw fail(404, "no to-do #" + id);
  const t = box.todos[i];
  if (action === "delete") { box.todos.splice(i, 1); box.last++; return {todo: null, changed: true}; }
  if (action === "block") { // body.waitsOn and/or body.closesOn (#2012: --todo-block --closes-on)
    if (t.done) throw fail(400, "#" + t.id + " is done; un-tick it first");
    const hasCloses = body && body.closesOn != null;
    const add = !hasCloses || body.waitsOn != null ? checkWaits(box, t, parseWaits(body && body.waitsOn), findAgent, findChange) : [];
    const addC = hasCloses ? checkCloses(t, parseClosesOn(body.closesOn), findAgent, findChange) : [];
    if (!add.length && !addC.length) return {todo: t, changed: false};
    if (add.length) { t.blockedBy = [...(t.blockedBy || []), ...add]; t.blk = true; delete t.readyAt; }
    if (addC.length) t.closesOn = [...(t.closesOn || []), ...addC];
    t.rev = ++box.last;
    return {todo: t, changed: true};
  }
  if (action === "closes") { // set the row's conditions (#2012): body.closesOn a list, or "none" / [] / null to clear them
    if (t.done) throw fail(400, "#" + t.id + " is done; un-tick it first");
    const v = body ? body.closesOn : null;
    const clear = v == null || (Array.isArray(v) && !v.length) || String(v).trim().toLowerCase() === "none";
    const next = clear ? [] : checkCloses({}, parseClosesOn(v), findAgent, findChange);
    if (JSON.stringify(next) === JSON.stringify(t.closesOn || [])) return {todo: t, changed: false};
    if (next.length) t.closesOn = next; else delete t.closesOn;
    t.rev = ++box.last;
    return {todo: t, changed: true};
  }
  if (action === "unblock") {
    const had = t.blockedBy || [];
    if (!had.length) return {todo: t, changed: false};
    const list = body && body.waitsOn != null && !(Array.isArray(body.waitsOn) && !body.waitsOn.length) ? parseWaits(body.waitsOn) : null;
    const gone = w => !list || list.some(x => x.todo != null ? w.todo === x.todo : x.change != null ? w.change === x.change : w.agent != null && (w.agent === x.agent || w.agent === (findAgent(x.agent) || {}).id));
    const keep = had.filter(w => !gone(w));
    if (keep.length === had.length) return {todo: t, changed: false};
    if (keep.length) t.blockedBy = keep; else delete t.blockedBy;
    t.rev = ++box.last;
    return {todo: t, changed: true};
  }
  if (action === "order") {
    const n = body && body.order != null && body.order !== "" ? parseOrder(body.order, true) : 0;
    if ((t.order || 0) === n) return {todo: t, changed: false};
    if (n) t.order = n; else delete t.order;
    t.rev = ++box.last;
    return {todo: t, changed: true};
  }
  if (action === "foryou") { // an open question turned urgent: it joins the For you list
    if (t.kind === "for-you") return {todo: t, changed: false};
    t.kind = "for-you"; t.rev = ++box.last; return {todo: t, changed: true};
  }
  const done = action === "done";
  if (t.done === done) return {todo: t, changed: false}; // a repeat (a retry) changes nothing
  if (done) { todoTick(box, t, now); return {todo: t, changed: true}; }
  const wasAuto = t.doneBy === "auto";
  t.done = false;
  delete t.doneAt; delete t.doneBy; delete t.doneNote;
  if (t.closesOn) { // un-ticked (#2012): a condition that already holds would tick it straight back, so it goes. A row the
    // bridge ticked loses them all (code review): he overruled the automatic tick, so no other condition ticks it later.
    const keep = wasAuto ? [] : t.closesOn.filter(c => !closeHeld(c, findAgent, findChange));
    if (keep.length) t.closesOn = keep; else delete t.closesOn;
  }
  t.rev = ++box.last;
  return {todo: t, changed: true};
}
// Ticks open row t (a hand tick, or settle's auto tick with `by` {doneBy, doneNote}); the oldest ticks go past 200.
function todoTick(box, t, now, by = null) {
  t.done = true;
  t.doneAt = now;
  if (by) { t.doneBy = by.doneBy; t.doneNote = by.doneNote; } else { delete t.doneBy; delete t.doneNote; }
  t.rev = ++box.last;
  const ticked = box.todos.filter(x => x.done).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));
  const drop = new Set(ticked.slice(0, Math.max(0, ticked.length - TODOS_DONE_MAX)).map(x => x.id));
  if (drop.size) box.todos = box.todos.filter(x => !drop.has(x.id));
}
// Whether condition c holds now, from the findAgent / findChange lookups only (undo's check: no tombstones, no last state;
// a target it cannot find counts as holding, so an un-tick never re-ticks from a tombstone or a trimmed agent).
function closeHeld(c, findAgent, findChange) {
  if (c.change != null) { const x = findChange(c.change); return !x || changeCloses(x, c.when); }
  if (c.agent != null) { const a = findAgent(c.agent); return !a || a.state === "done"; }
  return false;
}
const changeCloses = (c, when) => c.state === "merged" || (when === "closed" && c.state === "closed");

// A row's unfinished waits, from stored fields only (settle and the view both ask this, so they never disagree): each
// {todo} whose target exists and is not done, and every {agent} and {change} still stored. byId: a Map of the rows (built when absent).
export function todoWaits(box, t, byId = null) {
  if (!t.blockedBy || !t.blockedBy.length) return [];
  const m = byId || new Map(box.todos.map(x => [x.id, x]));
  return t.blockedBy.filter(w => w.agent != null || w.change != null || (m.has(w.todo) && !m.get(w.todo).done));
}

// GET /v1/todos[?since=n]: every row (ready open ones newest first, then blocked ones by depth, then done ones by newest
// tick), or {unchanged} when n is the current `last`.
export function todosView(box, since) {
  if (since != null && since !== "" && +since === box.last) return {last: box.last, unchanged: true};
  const byId = new Map(box.todos.map(x => [x.id, x]));
  const waits = new Map(), blocks = new Map(), depths = new Map();
  for (const t of box.todos) if (!t.done) {
    const w = todoWaits(box, t, byId);
    if (w.length) waits.set(t.id, w);
    for (const x of w) if (x.todo != null) { if (!blocks.has(x.todo)) blocks.set(x.todo, []); blocks.get(x.todo).push(t.id); }
  }
  const depth = (id, seen = new Set()) => { // 1 + the deepest unfinished to-do wait; a hand-edited cycle cannot hang it
    if (depths.has(id)) return depths.get(id);
    if (seen.has(id)) return 1;
    seen.add(id);
    let d = 1;
    for (const x of waits.get(id) || []) if (x.todo != null && waits.has(x.todo)) d = Math.max(d, 1 + depth(x.todo, seen));
    depths.set(id, d);
    return d;
  };
  const serve = t => {
    const {blockedBy, blk, readyAt, pushedAt, closesOn, ...r} = t;
    if (t.done) return r;
    if (closesOn && closesOn.length) r.closesOn = closesOn.map(c => c.change != null ? {change: c.change, label: c.label || c.change, when: c.when || "merged"} : {agent: c.agent, label: c.label || c.agent});
    const w = waits.get(t.id);
    if (w) {
      r.waits = w.map(x => x.todo != null ? {todo: x.todo, title: byId.get(x.todo).title} : x.change != null ? {change: x.change, label: x.label || x.change, ...(x.st ? {problem: x.st} : {})} : {agent: x.agent, label: x.label || x.agent, ...(x.st ? {problem: x.st} : {})});
      r.depth = depth(t.id);
    }
    if (blocks.has(t.id)) r.blocks = blocks.get(t.id).sort((a, b) => a - b);
    if (readyAt && !w) r.readyAt = readyAt;
    return r;
  };
  const newest = (a, b) => b.created - a.created || b.id - a.id;
  const step = (a, b) => (a.order || Infinity) - (b.order || Infinity) || 0; // rows with an order first, ascending (Infinity - Infinity is NaN: 0)
  const open = box.todos.filter(t => !t.done);
  const ready = open.filter(t => !waits.has(t.id)).sort((a, b) => step(a, b) || newest(a, b));
  const blocked = open.filter(t => waits.has(t.id)).sort((a, b) => depth(a.id) - depth(b.id) || step(a, b) || newest(a, b));
  const done = box.todos.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0) || b.id - a.id);
  return {last: box.last, todos: [...ready, ...blocked, ...done].map(serve)};
}
// One served row (the add and action routes answer it), or null.
export const todosRow = (box, id) => (todosView(box).todos || []).find(t => t.id === id) || null;

// GET /v1/todos/graph (#1980, docs/plans/2026-12-08-todo-dependencies.md "Graph view"): the whole picture of what waits on
// what, for the apps' Graph button. Nodes: every open row; a done row ticked within `days` that an open row's stored waits
// still name (its edge `done`); every agent and change an open row waits on (and any wait kind a later bridge adds, as a
// plain node). Edges run from the thing waited on to the row that waits. `agents` (agents.json rows, or null = not loaded)
// only colours agent nodes with their state. Pure: reads nothing, writes nothing.
export const TODO_GRAPH_DAYS = 7, TODO_GRAPH_DAYS_MAX = 90;
export function todosGraph(box, agents = null, now = Date.now(), days = TODO_GRAPH_DAYS) {
  const ds = days == null ? "" : String(days).trim(); // "?days=%20" or "?days=" is no number: the default, not 0
  const d = ds !== "" && Number.isFinite(+ds) ? Math.min(TODO_GRAPH_DAYS_MAX, Math.max(0, Math.floor(+ds))) : TODO_GRAPH_DAYS;
  const byId = new Map(box.todos.map(x => [x.id, x]));
  const nodes = new Map(), edges = [], edgeKeys = new Set(); // edgeKeys: one arrow per (from, to), checked in O(1)
  const tid = n => "t" + n;
  const todoNode = t => {
    const n = {id: tid(t.id), type: "todo", todo: t.id, kind: t.kind, title: t.title, status: t.done ? "done" : todoWaits(box, t, byId).length ? "blocked" : "ready"};
    if (t.app) n.app = t.app;
    if (t.order) n.order = t.order;
    if (!t.done && t.readyAt && n.status === "ready") n.readyAt = t.readyAt;
    if (t.done && t.doneAt) n.doneAt = t.doneAt;
    return n;
  };
  const open = box.todos.filter(t => !t.done).sort((a, b) => a.id - b.id);
  for (const t of open) nodes.set(tid(t.id), todoNode(t));
  for (const t of open) for (const w of t.blockedBy || []) {
    let from, node = null, extra = {};
    if (w.todo != null) {
      const x = byId.get(w.todo);
      if (!x) continue; // gone: the wait is over and there is nothing to draw
      if (x.done) {
        if (!(now - (x.doneAt || 0) <= d * 86400000)) continue;
        extra.done = true;
      }
      from = tid(x.id);
      if (!nodes.has(from)) node = todoNode(x);
    } else if (w.agent != null) {
      from = "a:" + w.agent;
      const a = agents ? agents.find(x => x.id === w.agent) || agents.find(x => x.aka === w.agent) : null;
      node = {id: from, type: "agent", agent: w.agent, label: (a && a.label) || w.label || w.agent, ...(agents ? {status: a ? a.state : "gone"} : {}), ...(w.st ? {problem: w.st} : {})};
    } else if (w.change != null) {
      from = "c:" + w.change;
      node = {id: from, type: "change", change: w.change, label: w.label || w.change, ...(w.st ? {problem: w.st} : {})};
    } else { // a wait kind this build does not know: still a node, so the picture is never missing a box
      const k = Object.keys(w).find(x => x !== "label" && x !== "st");
      if (!k) continue;
      from = k + ":" + w[k];
      node = {id: from, type: k, label: String(w.label || w[k]), ...(w.st ? {problem: w.st} : {})};
    }
    if (node && !nodes.has(from)) nodes.set(from, node);
    if (w.st) extra.problem = w.st;
    const key = from + "\u0001" + tid(t.id);
    if (!edgeKeys.has(key)) { edgeKeys.add(key); edges.push({from, to: tid(t.id), ...extra}); }
  }
  return {last: box.last, days: d, nodes: [...nodes.values()], edges};
}

// Settles every open row's waits (#1953): drops to-do waits whose target is gone, and, when `agents` (the agents.json
// `agents` and `young` rows) is given, drops agent waits whose agent is done or gone and refreshes the others' label and
// problem; then marks the blocked → ready change (readyAt) and back. A changed row gets a new rev (so ?since sees it).
// An agent no longer in agents.json ends the wait only when it was last seen live: one stored as failed, stopped or quiet
// (`st`) was archived without finishing, so the row stays blocked (orange) until Claude re-points it.
// `changes` (the changes.json rows, #1977; null or left out = not loaded: change waits untouched): a merged change ends its
// wait for good; closed or missing marks it (st "closed" / "gone") and keeps the row blocked; draft or open clears the mark.
// Pure: no reads, no writes. Answers {changed, ready: [ids that just went blocked → ready]}. Done rows are skipped (their
// waits are kept for an un-tick).
// Closes-on (#2012) goes first, so a row it ticks frees the rows that wait on it in the same settle. `swept` (changes.json's
// tombstones [{row, at}], optional): a swept change still counts for TODO_SWEPT_MS. Answers `closed` too (the ids it ticked)
// when it ticked any.
export function todosSettle(box, agents, now = Date.now(), changes = null, swept = null) {
  let changed = false;
  const ready = [], closed = [];
  for (const t of [...box.todos]) {
    if (t.done || !t.closesOn || !t.closesOn.length) continue;
    const r = closeCheck(t, agents, changes, swept, now);
    if (r.moved) changed = true;
    if (!r.note) continue;
    if (!box.todos.includes(t)) continue;
    todoTick(box, t, now, {doneBy: "auto", doneNote: r.note});
    closed.push(t.id);
    changed = true;
  }
  const byId = new Map(box.todos.map(x => [x.id, x]));
  for (const t of box.todos) {
    if (!t.done && changes && t.from && t.from.branch && !t.from.change) { // a branch's change, once it exists (#2000)
      const c = todoBranchChange(t.from, changes);
      if (c) { t.from.change = c.id; t.rev = ++box.last; changed = true; }
    }
    if (t.done || (!t.blockedBy && !t.blk)) continue;
    let moved = false;
    if (t.blockedBy) {
      const keep = [];
      for (const w of t.blockedBy) {
        if (w.todo != null) { if (byId.has(w.todo)) keep.push(w); else moved = true; continue; }
        if (w.change != null) {
          if (!changes) { keep.push(w); continue; }
          const c = changes.find(x => x.id === w.change);
          if (c && c.state === "merged") { moved = true; continue; }
          const st = !c ? "gone" : c.state === "closed" ? "closed" : "", label = c ? changeRefOf(c) : w.label;
          if ((w.st || "") !== st || w.label !== label) { moved = true; w.label = label; if (st) w.st = st; else delete w.st; }
          keep.push(w);
          continue;
        }
        if (!agents) { keep.push(w); continue; }
        const a = agents.find(x => x.id === w.agent) || agents.find(x => x.aka === w.agent);
        if (!a && w.st) { keep.push(w); continue; }
        if (!a || a.state === "done") { moved = true; continue; }
        const st = agentProblem(a), label = a.label || a.id;
        if (w.agent !== a.id || w.label !== label || (w.st || "") !== (st || "")) {
          moved = true;
          w.agent = a.id; w.label = label;
          if (st) w.st = st; else delete w.st;
        }
        keep.push(w);
      }
      if (keep.length !== t.blockedBy.length) { if (keep.length) t.blockedBy = keep; else delete t.blockedBy; }
    }
    const blocked = todoWaits(box, t, byId).length > 0;
    if (t.blk && !blocked) { delete t.blk; t.readyAt = now; moved = true; ready.push(t.id); }
    else if (blocked && !t.blk) { t.blk = true; delete t.readyAt; moved = true; }
    if (moved) { t.rev = ++box.last; changed = true; }
  }
  return closed.length ? {changed, ready, closed} : {changed, ready};
}
// One open row's closes-on against the loaded stores: {note} for the first condition that holds ("closed by …"), and
// `moved` when a stored agent's last state or label was refreshed (saved, never served, so no rev). agents / changes null:
// not loaded, those conditions wait.
function closeCheck(t, agents, changes, swept, now) {
  let moved = false;
  for (const c of t.closesOn) {
    if (c.change != null) {
      if (!changes) continue;
      let x = changes.find(y => y.id === c.change);
      if (!x && Array.isArray(swept)) { const tomb = swept.find(s => s && s.row && s.row.id === c.change && now - (+s.at || 0) < TODO_SWEPT_MS); if (tomb) x = tomb.row; }
      if (x && changeCloses(x, c.when)) return {moved, note: "closed by change " + c.change + " " + x.state};
      continue;
    }
    if (c.agent != null) {
      if (!agents) continue;
      const a = agents.find(y => y.id === c.agent) || agents.find(y => y.aka === c.agent);
      if (!a) { if (c.last === "done") return {moved, note: "closed by agent " + (c.label || c.agent) + " done"}; continue; }
      if (a.state === "done") return {moved, note: "closed by agent " + (a.label || c.label || a.id) + " done"};
      if (c.last !== a.state || c.agent !== a.id) { c.last = a.state; c.agent = a.id; moved = true; }
    }
  }
  return {moved, note: ""};
}
// Some open row waits on an agent: only then do the callers read agents.json for a settle.
export const todosNeedAgents = box => box.todos.some(t => !t.done && ((t.blockedBy && t.blockedBy.some(w => w.agent != null)) || (t.closesOn && t.closesOn.some(c => c.agent != null))));
// Some open row waits on (or closes on, #2012) a change, or names a branch whose change is not linked yet: only then do the
// callers read changes.json for a settle.
export const todosNeedChanges = box => box.todos.some(t => !t.done && ((t.blockedBy && t.blockedBy.some(w => w.change != null)) || (t.closesOn && t.closesOn.some(c => c.change != null)) || (t.from && t.from.branch && !t.from.change)));
// The change ids open rows close on (#2012): the server reads changes.json for them even when it holds no rows (a tombstone).
export const todosClosingChanges = box => new Set(box.todos.filter(t => !t.done).flatMap(t => (t.closesOn || []).filter(c => c.change != null).map(c => c.change)));
// A change's short name (bridge/changes.mjs changeRef; repeated here so this file reads no other store's module).
const changeRefOf = c => c.ref || ((/[!#]\d+$/.exec(c.id) || [])[0]) || c.id;

// An agent row that will not end the wait by itself: failed, stopped, or live but gone quiet (probably dead).
const agentProblem = a => a.state === "failed" || a.state === "stopped" ? a.state : (a.state === "running" || a.state === "waiting") && a.quietAt ? "quiet" : "";

// A step number: a whole number 1 to 9999 (0 clears it where `clear`).
function parseOrder(v, clear) {
  const s = String(v).trim().replace(/^#/, "");
  if (!/^\d+$/.test(s) || +s > TODO_ORDER_MAX || (!clear && +s === 0)) throw fail(400, "order is a step number, 1 to " + TODO_ORDER_MAX + (clear ? " (0 clears it)" : ""));
  return +s;
}
// A waits list ("52", "#52", 52, "agent:<id>", "change:<id>", as an array or one comma-separated string) → [{todo} | {agent} | {change}].
export function parseWaits(list) {
  const items = Array.isArray(list) ? list : list == null ? [] : String(list).split(",");
  const out = [];
  for (const raw of items) {
    const s = String(raw == null ? "" : raw).trim();
    if (/^#?\d+$/.test(s) && +s.replace("#", "") > 0) out.push({todo: +s.replace("#", "")});
    else if (/^agent:[\w.:-]{1,64}$/.test(s)) out.push({agent: s.slice(6)});
    else if (/^change:[A-Za-z0-9._!#/-]{1,80}$/.test(s)) out.push({change: s.slice(7)});
    else throw fail(400, "a wait is a to-do number (52), agent:<id> or change:<id>, not " + JSON.stringify(s));
  }
  if (!out.length) throw fail(400, "waits on what? a to-do number (52), agent:<id> or change:<id>");
  return out;
}
// A closes-on list (#2012; an array or one comma-separated string): "change:<id>:merged", "change:<id>:closed",
// "agent:<id>:done" (the ":done" may be left out; a change with no state means merged) → [{change, when} | {agent}].
// The ids are checked by parseWaits, the waits-on parser. "check:<command>" is refused on purpose: see the header.
export function parseClosesOn(list) {
  const items = (Array.isArray(list) ? list : list == null ? [] : String(list).split(",")).map(x => String(x == null ? "" : x).trim()).filter(Boolean);
  const out = [];
  for (const s of items) {
    if (/^check:/i.test(s)) throw fail(400, "closes-on check:<command> is not supported, on purpose: the bridge never runs a stored command (anything that can write a to-do could run code on this Mac). Use change:<id>:merged, change:<id>:closed or agent:<id>:done");
    let m = /^change:(.+?)(?::(merged|closed))?$/.exec(s);
    if (m) { out.push({change: parseWaits(["change:" + m[1]])[0].change, when: m[2] || "merged"}); continue; }
    m = /^agent:(.+?)(?::done)?$/.exec(s);
    if (m) { out.push({agent: parseWaits(["agent:" + m[1]])[0].agent}); continue; }
    throw fail(400, "closes on change:<id>:merged, change:<id>:closed or agent:<id>:done, not " + JSON.stringify(s.slice(0, 80)));
  }
  if (!out.length) throw fail(400, "closes on what? change:<id>:merged, change:<id>:closed or agent:<id>:done");
  return out;
}
// The new closes-on conditions for row t (null: a row being added; {}: replacing them all) after the refusals (an unknown
// change or agent, as for waits), duplicates of each other and of t's own left out. A condition that already holds is
// kept: the settle that follows ticks the row, which is what it asked for.
function checkCloses(t, list, findAgent, findChange) {
  const have = [...((t && t.closesOn) || [])], out = [];
  const dup = c => [...have, ...out].some(x => c.change != null ? x.change === c.change && x.when === c.when : x.agent === c.agent);
  for (const c of list) {
    if (c.change != null) {
      const x = findChange(c.change);
      if (!x) throw fail(400, "no change " + c.change + ": upsert it first");
      const e = {change: x.id, label: changeRefOf(x), when: c.when};
      if (!dup(e)) out.push(e);
    } else {
      const a = findAgent(c.agent);
      if (!a) throw fail(400, "no agent " + c.agent + ": start it first");
      const e = {agent: a.id, label: a.label || a.id, last: a.state};
      if (!dup(e)) out.push(e);
    }
  }
  if (have.length + out.length > TODO_CLOSES_MAX) throw fail(400, "at most " + TODO_CLOSES_MAX + " closes-on conditions on one to-do");
  return out;
}
// The new waits for row t (null: a row being added) after every refusal, duplicates (of each other and of t's own) left
// out. A done agent and a merged change are left out too: their wait is already over.
function checkWaits(box, t, list, findAgent, findChange = () => null) {
  const byId = new Map(box.todos.map(x => [x.id, x]));
  const have = [...((t && t.blockedBy) || [])], out = [];
  const dup = w => [...have, ...out].some(x => w.todo != null ? x.todo === w.todo : w.change != null ? x.change === w.change : w.agent != null && x.agent === w.agent);
  for (const w of list) {
    if (w.todo != null) {
      if (t && w.todo === t.id) throw fail(400, "a to-do cannot wait on itself");
      const target = byId.get(w.todo);
      if (!target) throw fail(400, "no to-do #" + w.todo);
      if (target.done) throw fail(400, "#" + w.todo + " is already done");
      if (t && reaches(box, w.todo, t.id)) throw fail(400, "#" + t.id + " waiting on #" + w.todo + " would be a loop: #" + w.todo + " already waits on #" + t.id);
      if (!dup(w)) out.push({todo: w.todo});
    } else if (w.change != null) {
      const c = findChange(w.change);
      if (!c) throw fail(400, "no change " + w.change + ": upsert it first");
      if (c.state === "merged" || dup(w)) continue;
      const e = {change: c.id, label: changeRefOf(c)};
      if (c.state === "closed") e.st = "closed";
      out.push(e);
    } else {
      const a = findAgent(w.agent);
      if (!a) throw fail(400, "no agent " + w.agent + ": start it first");
      const e = {agent: a.id, label: a.label || a.id};
      if (a.state === "done" || dup(e)) continue;
      const st = agentProblem(a); if (st) e.st = st;
      out.push(e);
    }
  }
  if (have.length + out.length > TODO_WAITS_MAX) throw fail(400, "at most " + TODO_WAITS_MAX + " waits on one to-do");
  return out;
}
// Does `from` wait (through stored to-do waits of any row, done ones too) on `to`?
function reaches(box, from, to) {
  const byId = new Map(box.todos.map(x => [x.id, x]));
  const seen = new Set(), stack = [from];
  while (stack.length) {
    const id = stack.pop();
    if (id === to) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const w of (byId.get(id) || {}).blockedBy || []) if (w.todo != null) stack.push(w.todo);
  }
  return false;
}

// The CLI's --todo-list lines: "#3 [for you] Sign in to Xcode (chat) · waits on #2, agent "Scroll fix", change shop-api!41" with the detail
// indented under it. Rows come in the view's order (ready ones first). ready: blocked rows left out; kind: one kind only.
export function todosText(rows, {all = false, ready = false, kind = ""} = {}) {
  const k = kind ? KIND_ALIASES[kind] || kind : "";
  const shown = rows.filter(t => (all || !t.done) && !(ready && t.waits && t.waits.length) && (!k || t.kind === k));
  if (!shown.length) return ready ? "no ready to-dos" : all ? "no to-dos" : "no open to-dos";
  return shown.map(t => `#${t.id} ${t.done ? "[done] " : ""}[${t.kind === "result" ? "result" : t.kind === "for-claude" ? "for Claude" : t.kind === "open" ? "open" : "for you"}] ${t.title}${t.app ? " (" + t.app + ")" : ""}${t.note ? " · note #" + t.note : ""}${t.order ? " · step " + t.order : ""}` +
    (t.waits && t.waits.length ? " · waits on " + t.waits.map(waitText).join(", ") : "") +
    (!t.done && t.closesOn && t.closesOn.length ? " · closes when " + t.closesOn.map(closeText).join(" or ") : "") +
    (t.done && t.doneNote ? " · " + t.doneNote : "") +
    (t.detail ? "\n" + t.detail.split("\n").map(l => "    " + l).join("\n") : "")).join("\n");
}
// One wait in the CLI's words (--todo-list and the --todo-* answers).
export const closeText = c => c.change != null ? "change " + c.change + " " + (c.when === "closed" ? "ends" : "merged") : `agent "${c.label}" done`;
export const waitText = w => w.todo != null ? "#" + w.todo : (w.change != null ? "change " + w.change : `agent "${w.label}"`) + (w.problem ? " (" + w.problem + ")" : "");

// The change ids open to-dos wait on (the Changes filters' `wait` pin, #1998): open rows only; a done row's kept waits do not count.
export const todosWaitedChanges = box => new Set(box.todos.filter(t => !t.done).flatMap(t => (t.blockedBy || []).filter(w => w.change != null).map(w => w.change)));
// todos.json can be read: absent (no to-dos, so no waits) or it parses. todosLoad answers an empty box for a file that
// does not parse; the filters' sweep must not take that for "nothing waits" (review R2).
export function todosReadable(file) {
  let raw; try { raw = fs.readFileSync(file, "utf8"); } catch (err) { return err.code === "ENOENT"; }
  try { const j = JSON.parse(raw); return !!(j && Array.isArray(j.todos)); } catch (err) { return false; }
}
