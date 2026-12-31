#!/usr/bin/env node
// Two versions, one list (nr docs/plans/2026-12-24-two-versions.md, to-do #2638). Night Roll is two apps, the web
// version (night-roll) and the iPad app (night-roll-ipad), and they drifted because nothing failed when one moved.
// parity/list.json is the one list of what is on screen in each; this script fails (exit 1) when the code and the
// list disagree:
//   - a control the list names is gone from the code (or was renamed)
//   - a control in the code has no row in the list
//   - there are more unsorted controls than the list allows (unsortedMax: a new control cannot join them)
//   - a file's count of controls changed (a control with no id was added or removed)
//   - a control that starts hidden (display:none in the markup or in css/app.css) is not in startsHidden, or the reverse
//   - a row's `where` (the code that draws a control with no id) names text that is no longer in that file
//   - the help page's number of entries changed
//   - a row is malformed (unknown state, a "both" row with one side empty, an id listed twice, a one-version row with no verdict)
//   - a row's part (a name the shared tests use for one of its controls, tools/shared-tests.mjs) names no control of that row
//   - the other repo is on this disk and its copy of the list, the shared tests (all of parity/) or either script differs
// It reads files only: no network, no build, under a second.
//
// One file, copied verbatim into both repos' tools/ (like changelog-check.mjs); which side to check is picked by
// marker files. The list is one file too, the same bytes in both repos.
//
//   node tools/parity-check.mjs                    check this repo
//   node tools/parity-check.mjs --other <path>     where the other repo is (default: beside this one, or $NR_PARITY_OTHER)
//   node tools/parity-check.mjs --dump             print what the code holds, as JSON (for building rows)
//   node tools/parity-check.mjs --add              put every control with no row in its screen's "unsorted" row; update counts
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const LIST = "parity/list.json";
export const SELF = "tools/parity-check.mjs";
export const TESTER = "tools/shared-tests.mjs"; // the shared tests' format and rules (nr docs/plans/2026-12-24-shared-tests.md)
// "unsorted": in the code of one version, nobody has yet said what the other has. Their number may only go down.
export const STATES = ["both", "web-only", "ipad-only", "unsorted"];
export const RIGHT = ["web", "ipad", "neither", "same", "by-design", "open"];

// ---------------------------------------------------------------- web
const WEB_CONTROL = new Set(["button", "input", "select", "textarea"]);
const VOID = new Set(["input", "br", "img", "hr", "meta", "link", "source", "wbr", "col", "area", "base", "embed", "track"]);
const attr = (s, name) => { const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(s); return m ? (m[1] ?? m[2]) : null; };
const text = s => s.replace(/<[^>]*>/g, " ").replace(/&amp;/g, "&").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim();

/** index.html -> {controls: [{id, tag, label, screen}], unnamed: count of controls with no id} */
export function webMarkup(html) {
  const src = html.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, " ")).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, m => m.replace(/[^\n]/g, " "));
  const re = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  const stack = [], controls = [];
  let unnamed = 0, m;
  while ((m = re.exec(src))) {
    const tag = m[2].toLowerCase(), attrs = m[3];
    if (m[1]) {
      const at = stack.map(s => s.tag).lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    const id = attr(attrs, "id");
    if (WEB_CONTROL.has(tag) && attr(attrs, "type") !== "hidden") {
      if (!id) unnamed++;
      else {
        let label = "";
        if (tag === "button") { const end = src.indexOf("</button>", re.lastIndex); if (end > 0) label = text(src.slice(re.lastIndex, end)); }
        label = label || attr(attrs, "aria-label") || attr(attrs, "title") || attr(attrs, "placeholder") || "";
        const ids = stack.filter(s => s.id).map(s => s.id);
        const screen = (ids[0] === "shell" ? ids[1] : ids[0]) || "main";
        const hidden = /display\s*:\s*none/.test(attr(attrs, "style") || "") || /(?:^|\s)hidden(?:\s|=|$)/.test(attrs.replace(/"[^"]*"|'[^']*'/g, ""));
        controls.push({ id, tag, label: label.slice(0, 60), screen, ...(hidden ? { hidden: true } : {}) });
      }
    }
    if (!VOID.has(tag) && !/\/\s*$/.test(attrs)) stack.push({ tag, id });
  }
  return { controls, unnamed };
}

/** ids a script gives to what it builds: el.id = "x" (any quote), setAttribute("id", "x"), id="x" inside a string,
 *  and, with `menus` (the files that build menus from option objects), id: "x" */
export function webScriptIds(js, menus = false) {
  const Q = "[\"'`]", lit = "([A-Za-z][\\w.:-]*)";
  const res = [new RegExp("\\.id\\s*=\\s*" + Q + lit + Q, "g"), new RegExp("setAttribute\\(\\s*" + Q + "id" + Q + "\\s*,\\s*" + Q + lit + Q, "g"), new RegExp("<[a-z]+[^<>]*\\sid=\\\\?[\"']" + lit + "\\\\?[\"']", "g")];
  if (menus) res.push(new RegExp("[{,]\\s*id\\s*:\\s*" + Q + lit + Q, "g"));
  return [...new Set(res.flatMap(re => [...js.matchAll(re)].map(m => m[1])))];
}
/** ids that css hides at rest: `#x { display: none }` (a plain id selector only) */
export function cssHidden(css) {
  const out = new Set();
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/display\s*:\s*none/.test(m[2])) continue;
    for (const sel of m[1].split(",")) { const id = /^\s*#([A-Za-z][\w-]*)\s*$/.exec(sel); if (id) out.add(id[1]); }
  }
  return [...out];
}
/** how many entries a help page has */
export const helpEntries = html => (html.match(/<dt\b/g) || []).length;

/** how many controls a script builds itself: createElement("button") and "<button" inside strings */
export function webScriptCount(js) {
  const made = js.match(/createElement\(\s*["'`](button|input|select|textarea)["'`]\s*\)/g) || [];
  const inline = js.match(/<(button|input|select|textarea)\b/g) || [];
  return made.length + inline.length;
}

// ---------------------------------------------------------------- iPad
// A control's id: accessibilityIdentifier("x"), an `id: "x"` argument, or the first argument of the menu helpers.
const IPAD_ID = [/accessibilityIdentifier\(\s*"((?:[^"\\]|\\.)*)"/g, /\b(?:id|titleID|closeID|meterID|buttonId)\s*:\s*"((?:[^"\\]|\\.)*)"/g,
  /\b(?:id|closeID)\s*:[^",\n)]*(?:"[^"\n]*"\s*)?\?\s*"([^"]*)"/g, /\b(?:id|closeID)\s*:[^",\n)]*(?:"[^"\n]*"\s*)?\?\s*"[^"]*"\s*:\s*"((?:[^"\\]|\\.)*)"/g];   // closeID: busy ? "a" : "b", id: prefix == "dr" ? "a" : "b"
// Things a finger can use. A new one with no id still moves the file's count.
const IPAD_CONTROL = /\b(?:Button|Toggle|Picker|Slider|Stepper|TextField|NumberField|TextEditor|SecureField|Menu|Link|ShareLink|DatePicker|ColorPicker|WebButton|NRBarButton|NRMenuItem|NRMenuChoice|NightRollMenu|NightRollPicker|MenuRow|MenuToggle|MenuChoices|Submenu)\s*[({]|\.(?:onTapGesture|onLongPressGesture|contextMenu|nightRollContextMenu|swipeActions|gesture|simultaneousGesture|highPriorityGesture)\b/g;
// A file's own view helpers (`private func item(_ id: String, _ label: String, …) -> some View`): each call draws a
// control, and the argument in the helper's `id` or `key` place is that control's id.
const HELPER = /\bfunc\s+([a-z]\w*)\s*\(/g;
/** the top-level arguments of the call whose "(" is at `open` -> [{label, text}] */
function callArgs(code, open) {
  const args = []; let depth = 0, start = open + 1, i = open;
  for (; i < code.length; i++) {
    const ch = code[i];
    if (ch === '"') { for (i++; i < code.length && code[i] !== '"'; i++) if (code[i] === "\\") i++; continue; }
    if (ch === "(" || ch === "[" || ch === "{") depth++;
    else if (ch === ")" || ch === "]" || ch === "}") { depth--; if (depth === 0) break; }
    else if (ch === "," && depth === 1) { args.push(code.slice(start, i)); start = i + 1; }
  }
  if (code.slice(start, i).trim()) args.push(code.slice(start, i));
  return args.map(a => { const m = /^\s*([A-Za-z_]\w*)\s*:(?!:)/.exec(a); return { label: m ? m[1] : null, text: (m ? a.slice(m[0].length) : a).trim() }; });
}
/** Swift with its comments blanked; a // inside a string is not a comment */
export function swiftCode(s) {
  let out = "", i = 0;
  while (i < s.length) {
    const ch = s[i], two = s.slice(i, i + 2);
    if (ch === '"') { let j = i + 1; while (j < s.length && s[j] !== '"' && s[j] !== "\n") j += s[j] === "\\" ? 2 : 1; out += s.slice(i, j + 1); i = j + 1; }
    else if (two === "//") { while (i < s.length && s[i] !== "\n") i++; }
    else if (two === "/*") { const j = s.indexOf("*/", i + 2), end = j < 0 ? s.length : j + 2; out += s.slice(i, end).replace(/[^\n]/g, " "); i = end; }
    else { out += ch; i++; }
  }
  return out;
}

/** one Swift file -> {ids: [{id, label}], count} */
export function ipadFile(swift) {
  const code = swiftCode(swift);
  const ids = new Map();
  for (const re of IPAD_ID) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(code))) {
      if (ids.has(m[1])) continue;
      const lineStart = code.lastIndexOf("\n", m.index) + 1, lineEnd = code.indexOf("\n", m.index);
      const before = code.slice(Math.max(0, code.lastIndexOf("\n", lineStart - 2) + 1), lineEnd < 0 ? code.length : lineEnd);
      const words = [...before.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map(x => x[1]).filter(w => w !== m[1] && /[A-Za-z]{2}/.test(w) && !/^[a-z0-9._-]+$/.test(w));
      ids.set(m[1], { id: m[1], label: (words[0] || "").slice(0, 60) });
    }
  }
  let calls = 0, h;
  HELPER.lastIndex = 0;
  while ((h = HELPER.exec(code))) {
    const open = h.index + h[0].length - 1, decl = callArgs(code, open);
    let close = open, depth = 0;
    for (; close < code.length; close++) { if (code[close] === "(") depth++; else if (code[close] === ")" && --depth === 0) break; }
    if (!/^\)\s*->\s*some\s+View\b/.test(code.slice(close, close + 40))) continue;
    // a parameter is `_ id: String` (no label at the call) or `id: String` (labelled)
    const params = decl.map(a => a.label ? [a.label] : a.text.split(":")[0].trim().split(/\s+/)), at = params.findIndex(p => p[p.length - 1] === "id");
    const call = new RegExp("(?<![.\\w]|func\\s)" + h[1] + "\\(", "g");
    let c;
    while ((c = call.exec(code))) {
      calls++;
      if (at < 0 || params[at][0] !== "_") continue;   // a labelled `id:` argument is read by IPAD_ID
      const lit = /^"((?:[^"\\]|\\.)*)"$/.exec((callArgs(code, c.index + h[1].length).filter(a => !a.label)[params.slice(0, at).filter(p => p[0] === "_").length] || {}).text || "");
      if (lit && !ids.has(lit[1])) {
        const words = callArgs(code, c.index + h[1].length).map(a => /^"((?:[^"\\]|\\.)*)"/.exec(a.text)).filter(Boolean).map(x => x[1]).filter(w => w !== lit[1] && /[A-Z ]/.test(w));
        ids.set(lit[1], { id: lit[1], label: (words[0] || "").slice(0, 60) });
      }
    }
  }
  return { ids: [...ids.values()], count: (code.match(IPAD_CONTROL) || []).length + calls };
}

// ---------------------------------------------------------------- reading a repo
const walk = (dir, keep, out = []) => {
  for (const name of readdirSync(dir).sort()) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, keep, out); else if (keep(p)) out.push(p);
  }
  return out;
};

export function detectSide(root) {
  const has = p => existsSync(path.join(root, p));
  if (has("src/main.js") && has("index.html")) return "web";
  if (has("project.yml") && has("Sources")) return "ipad";
  return null;
}

/** what the code holds: {side, controls: [{id, label, screen}], counts: {file: n}} */
export function scan(root, side = detectSide(root)) {
  const controls = [], counts = {}, hidden = [];
  if (side === "web") {
    const mk = webMarkup(readFileSync(path.join(root, "index.html"), "utf8"));
    controls.push(...mk.controls.map(c => ({ id: c.id, label: c.label, screen: c.screen })));
    if (mk.unnamed) counts["index.html"] = mk.unnamed;
    const css = existsSync(path.join(root, "css/app.css")) ? cssHidden(readFileSync(path.join(root, "css/app.css"), "utf8")) : [];
    const ids = new Set(mk.controls.map(c => c.id));
    hidden.push(...mk.controls.filter(c => c.hidden).map(c => c.id), ...css.filter(id => ids.has(id)));
    if (existsSync(path.join(root, "help/help.html"))) counts["help/help.html entries"] = helpEntries(readFileSync(path.join(root, "help/help.html"), "utf8"));
    const files = [...walk(path.join(root, "src"), p => p.endsWith(".js")), ...(existsSync(path.join(root, "help")) ? walk(path.join(root, "help"), p => p.endsWith(".html")) : [])];
    for (const f of files) {
      const js = readFileSync(f, "utf8"), rel = path.relative(root, f).split(path.sep).join("/"), n = webScriptCount(js);
      if (n) counts[rel] = n;
      for (const id of webScriptIds(js, /^src\/(ui|import)\//.test(rel))) controls.push({ id, label: "", screen: rel });
    }
  } else if (side === "ipad") {
    for (const f of walk(path.join(root, "Sources"), p => p.endsWith(".swift"))) {
      const rel = path.relative(path.join(root, "Sources"), f).split(path.sep).join("/");
      const r = ipadFile(readFileSync(f, "utf8"));
      for (const c of r.ids) controls.push({ id: c.id, label: c.label, screen: rel.replace(/\.swift$/, "") });
      if (r.count) counts[rel] = r.count;
    }
    if (existsSync(path.join(root, "Resources/help.html"))) counts["Resources/help.html entries"] = helpEntries(readFileSync(path.join(root, "Resources/help.html"), "utf8"));
  } else throw new Error("parity-check: neither the web version nor the iPad app is at " + root);
  const seen = new Set();
  const has = (file, text) => { const p = path.join(root, file); return p.startsWith(root) && existsSync(p) && statSync(p).isFile() && readFileSync(p, "utf8").includes(text); };
  return { side, controls: controls.filter(c => !seen.has(c.id) && seen.add(c.id)), counts, hidden: [...new Set(hidden)].sort(), has };
}

// ---------------------------------------------------------------- the check
/** the list's id that covers `id`: itself, or a template it is one case of ("nv-4" for "nv-\\(nv)") */
const covers = (listed, id) => listed === id || (listed.includes("\\(") && new RegExp("^" + listed.split(/\\\([^)]*\)/).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+") + "$").test(id));
/** a row's parts: one name per control, saying which it is on each side. An id the row lists, or on the web
 *  {in, attr, value}: the control with no id inside the element `in` */
export function lintParts(r) {
  const bad = [];
  for (const [name, p] of Object.entries(r.parts ?? {})) for (const side of ["web", "ipad"]) {
    const v = p && p[side], at = `part "${name}": ${side}`;
    if (side === "web" && v && typeof v === "object") { if (![v.in, v.attr, v.value].every(x => typeof x === "string" && x)) bad.push(`${at} must be an id or {in, attr, value}`); }
    else if (typeof v !== "string" || !v) bad.push(`${at} needs an id`);
    else if (!(r[side] ?? []).some(id => covers(id, v))) bad.push(`${at} id "${v}" is not one of this row's ${side} ids`);
  }
  return bad;
}
/** problems with the list itself, whatever the code says */
export function lintList(list) {
  const bad = [];
  if (!list || !Array.isArray(list.rows)) return ["the list has no rows"];
  const seen = { web: new Map(), ipad: new Map() }, names = new Set();
  list.rows.forEach((r, i) => {
    const at = `row ${i + 1} (${r.name || "no name"})`;
    if (!r.name || typeof r.name !== "string") bad.push(`${at}: needs a name`);
    else if (names.has(r.name)) bad.push(`${at}: the name is used twice`);
    names.add(r.name);
    if (!STATES.includes(r.state)) bad.push(`${at}: state must be one of ${STATES.join(", ")}`);
    if (r.right !== undefined && !RIGHT.includes(r.right)) bad.push(`${at}: right must be one of ${RIGHT.join(", ")}`);
    for (const side of ["web", "ipad"]) {
      const ids = r[side] ?? [];
      if (!Array.isArray(ids) || ids.some(x => typeof x !== "string" || !x)) { bad.push(`${at}: ${side} must be a list of ids`); continue; }
      if (r.state === "unsorted") { for (const id of ids) { if (seen[side].has(id)) bad.push(`${at}: ${side} id "${id}" is already in "${seen[side].get(id)}"`); seen[side].set(id, r.name); } continue; }
      const want = r.state === "both" || r.state === side + "-only";
      // a "both" row may have no id on a side only when it says where that side's control is (`where`)
      const w = r.where && r.where[side];
      if (w !== undefined && !(w && typeof w.file === "string" && w.file && typeof w.has === "string" && w.has.length >= 4)) bad.push(`${at}: where.${side} must be {file, has}: the file that draws it and a piece of text in that file`);
      if (want && !ids.length && !w) bad.push(`${at}: state ${r.state} but no ${side} id (or a where.${side} saying which code draws it)`);
      if (!want && ids.length) bad.push(`${at}: state ${r.state} but it lists ${side} ids`);
      for (const id of ids) { if (seen[side].has(id)) bad.push(`${at}: ${side} id "${id}" is already in "${seen[side].get(id)}"`); seen[side].set(id, r.name); }
    }
    for (const b of lintParts(r)) bad.push(`${at}: ${b}`);
    if (r.state === "unsorted" && !((r.web ?? []).length + (r.ipad ?? []).length)) bad.push(`${at}: an unsorted row with no ids: delete it`);
    if ((r.state === "web-only" || r.state === "ipad-only") && !r.right) bad.push(`${at}: only one version has it, so say which is right (right: ${RIGHT.join(" | ")})`);
    if (r.state === "both" && r.differs && !r.right) bad.push(`${at}: the two differ, so say which is right (right: ${RIGHT.join(" | ")})`);
  });
  const loose = unsorted(list);
  if (!Number.isInteger(list.unsortedMax)) bad.push("the list needs unsortedMax: the most unsorted controls allowed");
  else if (loose > list.unsortedMax) bad.push(`${loose} unsorted controls, the list allows ${list.unsortedMax}. A new control cannot be left unsorted: give it a row that says what each version has (state both, web-only or ipad-only).`);
  else if (loose < list.unsortedMax) bad.push(`${loose} unsorted controls, the list still allows ${list.unsortedMax}: lower unsortedMax to ${loose} so the number cannot creep back up.`);
  return bad;
}
export const unsorted = list => (list.rows || []).filter(r => r.state === "unsorted").reduce((n, r) => n + (r.web ?? []).length + (r.ipad ?? []).length, 0);

/** the code against the list, for one side -> list of problems (empty = in step) */
export function compare(list, found) {
  const side = found.side, bad = lintList(list);
  if (bad.length && !Array.isArray(list?.rows)) return bad;
  const listed = new Map();
  for (const r of list.rows) for (const id of r[side] ?? []) listed.set(id, r.name);
  const inCode = new Map(found.controls.map(c => [c.id, c]));
  for (const [id, name] of listed) if (!inCode.has(id)) bad.push(`gone from the code: "${id}" (row "${name}"). If it was removed on purpose, change the row; if renamed, rename it there too.`);
  for (const [id, c] of inCode) if (!listed.has(id)) bad.push(`not in the list: "${id}" in ${c.screen}${c.label ? ` ("${c.label}")` : ""}. Add a row to ${LIST} saying what the other version has.`);
  for (const r of list.rows) { const w = r.where && r.where[side]; if (w && w.file && w.has && found.has && !found.has(w.file, w.has)) bad.push(`row "${r.name}": ${w.file} no longer has "${w.has}". The code that draws it changed: check the row, then its where.`); }
  if (side === "web" && found.has) for (const r of list.rows) for (const [name, p] of Object.entries(r.parts ?? {})) {
    const w = p && p.web;
    if (w && typeof w === "object" && !(found.has("index.html", `id="${w.in}"`) && found.has("index.html", `${w.attr}="${w.value}"`))) bad.push(`row "${r.name}", part "${name}": index.html no longer has ${w.attr}="${w.value}" inside id="${w.in}". Change the part to what the page has now.`);
  }
  if (found.hidden) {
    const was = new Set((list.startsHidden && list.startsHidden[side]) || []), now = new Set(found.hidden);
    for (const id of now) if (!was.has(id)) bad.push(`"${id}" now starts hidden (display:none). If people can no longer reach it, change its row; then add it to startsHidden.${side}.`);
    for (const id of was) if (!now.has(id)) bad.push(`"${id}" no longer starts hidden. If it is now on screen, change its row; then take it out of startsHidden.${side}.`);
  }
  const want = (list.counts && list.counts[side]) || {};
  for (const f of new Set([...Object.keys(want), ...Object.keys(found.counts)])) {
    const a = want[f] || 0, b = found.counts[f] || 0;
    if (a !== b) bad.push(`${f}: ${b} in the code, the list says ${a}. ${b > a ? "Something new needs an id and a row" : "Something was removed: change its row"}, then set counts.${side}["${f}"] to ${b}.`);
  }
  return bad;
}

/** the other repo's copies, when it is on this disk: everything under parity/, and the two scripts */
export function compareCopies(root, other) {
  const bad = [], under = r => existsSync(path.join(r, "parity")) ? walk(path.join(r, "parity"), p => !path.basename(p).startsWith(".")).map(p => path.relative(r, p).split(path.sep).join("/")) : [];
  for (const f of new Set([LIST, SELF, ...[root, other].some(r => existsSync(path.join(r, TESTER))) ? [TESTER] : [], ...under(root), ...under(other)])) {
    const a = path.join(root, f), b = path.join(other, f);
    const gone = [a, b].find(p => !existsSync(p));
    if (gone) { bad.push(`${gone} is missing: both repos carry the same ${f}`); continue; }
    if (!readFileSync(a).equals(readFileSync(b))) bad.push(`${f} differs from ${b}: copy the newer one over the other, so both repos read the same list`);
  }
  return bad;
}

export function findOther(root, side, env = process.env) {
  if (env.NR_PARITY_OTHER) return env.NR_PARITY_OTHER;
  const name = side === "web" ? "night-roll-ipad" : "night-roll", me = path.basename(root), up = path.dirname(root);
  // a worktree lives in <repo>-wt/<branch>; its twin is <other>-wt/<same branch>
  const guesses = [path.join(path.dirname(up), name + "-wt", me), path.join(up, name)];
  return guesses.find(g => existsSync(path.join(g, LIST))) || null;
}

/** rows for controls the list lacks, and fresh counts (never touches a row that exists) */
export function addMissing(list, found) {
  const side = found.side, listed = new Set(list.rows.flatMap(r => r[side] ?? [])), names = new Set(list.rows.map(r => r.name));
  let added = 0;
  for (const c of found.controls) {
    if (listed.has(c.id)) continue;
    const name = `${side} ${c.screen} (unsorted)`;
    let row = list.rows.find(r => r.name === name);
    if (!row) { row = { name, state: "unsorted", [side]: [] }; list.rows.push(row); names.add(name); }
    row[side].push(c.id);
    added++;
  }
  if (found.hidden && found.hidden.length) { list.startsHidden = list.startsHidden || {}; list.startsHidden[side] = found.hidden; }
  list.counts = list.counts || {};
  list.counts[side] = Object.fromEntries(Object.entries(found.counts).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
  return added;
}

/** one row per line: a change to one control is a one-line diff */
export function writeList(list) {
  const head = Object.entries(list).filter(([k]) => k !== "rows" && k !== "counts").map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  const counts = Object.entries(list.counts || {}).map(([side, m]) => `    ${JSON.stringify(side)}: {\n${Object.entries(m).map(([f, n]) => `      ${JSON.stringify(f)}: ${n}`).join(",\n")}\n    }`);
  return `{\n${head.join("\n")}\n  "counts": {\n${counts.join(",\n")}\n  },\n  "rows": [\n${list.rows.map(r => "    " + JSON.stringify(r)).join(",\n")}\n  ]\n}\n`;
}

export function run(root, { other, add = false } = {}) {
  const side = detectSide(root);
  if (!side) return { side, bad: ["neither the web version nor the iPad app is at " + root] };
  const file = path.join(root, LIST);
  if (!existsSync(file)) return { side, bad: [`${LIST} is missing`] };
  let list;
  try { list = JSON.parse(readFileSync(file, "utf8")); } catch (e) { return { side, bad: [`${LIST} is not JSON: ${e.message}`] }; }
  const found = scan(root, side);
  if (add) { const n = addMissing(list, found); writeFileSync(file, writeList(list)); return { side, bad: [], added: n, list, found }; }
  const bad = compare(list, found);
  const twin = other === undefined ? findOther(root, side) : other;
  if (twin) bad.push(...compareCopies(root, twin));
  return { side, bad, list, found, twin };
}

const isMain = () => { try { return path.resolve(fileURLToPath(import.meta.url)) === path.resolve(process.argv[1]); } catch { return false; } };
if (isMain()) {
  const args = process.argv.slice(2), root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const flag = n => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
  if (args.includes("--dump")) { console.log(JSON.stringify(scan(root), null, 1)); process.exit(0); }
  const r = run(root, { other: flag("--other"), add: args.includes("--add") });
  if (args.includes("--add")) { console.log(`parity: put ${r.added} control(s) in unsorted rows and refreshed counts.${r.side}. Unsorted may only go down: move each new one to a row that says what the other version has.`); process.exit(0); }
  if (r.bad.length) {
    console.error(`✖ parity (${r.side}): the code and ${LIST} disagree in ${r.bad.length} place(s):`);
    for (const b of r.bad.slice(0, 40)) console.error("  - " + b);
    if (r.bad.length > 40) console.error(`  … and ${r.bad.length - 40} more`);
    console.error(`  Something people can see changed. Change its row in ${LIST} (in both repos) in the same push.`);
    process.exit(1);
  }
  const rows = r.list.rows, n = s => rows.filter(x => x.state === s).length;
  console.log(`parity (${r.side}): ${r.found.controls.length} controls in the code, all in the list. ${rows.length} rows: ${n("both")} in both (${rows.filter(x => x.state === "both" && x.differs).length} differ), ${n("web-only")} web only, ${n("ipad-only")} iPad only; ${unsorted(r.list)} controls still unsorted.${r.twin ? " Same list as " + r.twin + "." : " Other repo not on this disk: copies not compared."}`);
}
