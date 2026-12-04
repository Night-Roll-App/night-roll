// bridge/todos.mjs — the To-do panel (#1856, #1857): "things that I need to do by hand that you can't do", kept where the
// chat cannot scroll them away. Three kinds: `for-you` (the main list: something only the person can do — sign in, plug in,
// tap Allow, test on a device) and `result` (an investigation's finding to read; shown in the same list with a small tag) and
// `for-claude` (what the assistant owes, parked or waiting: its own tab) and `open` (undecided or future questions: its own tab, so For you holds only what must be done NOW, #1865; action `foryou` moves one there when it turns urgent). `for-josh` is taken as another name for `for-you`. Each has a title in plain words and an optional detail (several
// lines; command lines get a copy button in the apps).
//   - added only from a process on this Mac: the CLI's --todo-add → POST /v1/todos (server.mjs localCallerError)
//   - ticked, un-ticked or deleted from the apps (or --todo-done): POST /v1/todos/<id>/action {action: done|undo|delete}
//   - read: GET /v1/todos[?since=last] → {last, todos} (all of them), or {last, unchanged: true} when nothing moved
// todos.json: {last, next, todos: [row]}. A row is {id, title, detail?, kind, app?, note?, created, done, doneAt?, rev}.
// `last` goes up on every change (a delete too), so ?since=last is the clients' cheap "anything new?". Bounded: 200 open
// (a 201st is refused, never dropped: they are the person's), 200 done (the oldest tick goes), title 300 characters, detail 8 KB.
import fs from "node:fs";
import path from "node:path";

export const TODOS_OPEN_MAX = 200;
export const TODOS_DONE_MAX = 200;
export const TODO_TITLE_MAX = 300;
export const TODO_DETAIL_MAX = 8 * 1024;
export const TODO_KINDS = ["for-you", "result", "for-claude", "open"];
const KIND_ALIASES = {"for-josh": "for-you", "for-me": "for-you", "for-ai": "for-claude", "undecided": "open"};
export const TODO_ACTIONS = ["done", "undo", "delete", "foryou"];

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

// A new to-do from {title, detail?, kind?, app?, note?}. Throws {code: 400} on a bad body, {code: 409} past 200 open.
export function todosAdd(box, b, now = Date.now()) {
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
  if (box.todos.filter(t => !t.done).length >= TODOS_OPEN_MAX) throw fail(409, "already " + TODOS_OPEN_MAX + " open to-dos; tick some done first");
  const t = {id: ++box.next, title: title.length > TODO_TITLE_MAX ? title.slice(0, TODO_TITLE_MAX - 1).trimEnd() + "…" : title, kind, created: now, done: false, rev: ++box.last};
  if (detail) t.detail = clip(detail, TODO_DETAIL_MAX);
  if (app) t.app = app;
  if (note) t.note = note;
  box.todos.push(t);
  return t;
}

// done / undo / delete on an id. Answers {todo (null after delete), changed}. Throws {code: 404} for an unknown id.
export function todosAct(box, id, action, now = Date.now()) {
  if (!TODO_ACTIONS.includes(action)) throw fail(400, "action is " + TODO_ACTIONS.join(", "));
  const n = Math.floor(+id), i = box.todos.findIndex(t => t.id === n);
  if (i < 0) throw fail(404, "no to-do #" + id);
  const t = box.todos[i];
  if (action === "delete") { box.todos.splice(i, 1); box.last++; return {todo: null, changed: true}; }
  if (action === "foryou") { // an open question turned urgent: it joins the For you list
    if (t.kind === "for-you") return {todo: t, changed: false};
    t.kind = "for-you"; t.rev = ++box.last; return {todo: t, changed: true};
  }
  const done = action === "done";
  if (t.done === done) return {todo: t, changed: false}; // a repeat (a retry) changes nothing
  t.done = done;
  if (done) t.doneAt = now; else delete t.doneAt;
  t.rev = ++box.last;
  if (done) { // the oldest ticks go past 200
    const ticked = box.todos.filter(x => x.done).sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));
    const drop = new Set(ticked.slice(0, Math.max(0, ticked.length - TODOS_DONE_MAX)).map(x => x.id));
    if (drop.size) box.todos = box.todos.filter(x => !drop.has(x.id));
  }
  return {todo: t, changed: true};
}

// GET /v1/todos[?since=n]: every row (open ones newest first, then done ones by newest tick), or {unchanged} when n is the
// current `last`.
export function todosView(box, since) {
  if (since != null && since !== "" && +since === box.last) return {last: box.last, unchanged: true};
  const open = box.todos.filter(t => !t.done).sort((a, b) => b.created - a.created || b.id - a.id);
  const done = box.todos.filter(t => t.done).sort((a, b) => (b.doneAt || 0) - (a.doneAt || 0) || b.id - a.id);
  return {last: box.last, todos: [...open, ...done]};
}

// The CLI's --todo-list lines: "#3 [for you] Sign in to Xcode (chat)" with the detail indented under it.
export function todosText(rows, {all = false} = {}) {
  const shown = rows.filter(t => all || !t.done);
  if (!shown.length) return all ? "no to-dos" : "no open to-dos";
  return shown.map(t => `#${t.id} ${t.done ? "[done] " : ""}[${t.kind === "result" ? "result" : t.kind === "for-claude" ? "for Claude" : t.kind === "open" ? "open" : "for you"}] ${t.title}${t.app ? " (" + t.app + ")" : ""}${t.note ? " · note #" + t.note : ""}` +
    (t.detail ? "\n" + t.detail.split("\n").map(l => "    " + l).join("\n") : "")).join("\n");
}
