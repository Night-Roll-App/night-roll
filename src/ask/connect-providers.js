import { S } from "../state.js";
import { aiToolFinal, aiFinalText } from "../../vendor/ai/web/backends.js";
// Connect your AI, the companies' side: who they are, how each wants its key, which model to pick,
// and a chat backend ({id, listModels(), chat({...})}, the AI library's adapter shape) that speaks
// each company's wire straight from this browser. The sheet and every word are src/ask/connect.js's.
//
// The key reaches these functions as an argument and goes only into the request headers of the
// company it belongs to: never into the bridge's settings (cfg().aiUrl, ff1roll-aikey), never through
// the relay. Every request here uses the page's own fetch from before relay.js wrapped it
// (S.relayFetchOrig): a company address typed as "Other server" must not send this key to the relay.
// No x-nr-* header ever (the bridge's; a company's CORS refuses them and they carry the song's name).
export const CONNECT_PROVIDERS = [
  {id: "anthropic", name: "Anthropic", url: "https://api.anthropic.com/v1", wire: "anthropic", sort: false,
   keyPage: "https://console.anthropic.com/settings/keys", pricePage: "https://www.anthropic.com/pricing#api", keyHint: "sk-ant-…",
   prefer: ["^claude-sonnet-", "^claude-opus-", "^claude-haiku-"], avoid: ""},
  {id: "openai", name: "OpenAI", url: "https://api.openai.com/v1", wire: "openai", sort: true,
   keyPage: "https://platform.openai.com/api-keys", pricePage: "https://openai.com/api/pricing/", keyHint: "sk-…",
   prefer: ["^gpt-[\\d.]+-mini$", "^gpt-[\\d.]+$", "^gpt-"], avoid: "audio|realtime|transcribe|tts|image|search|codex|instruct|embed|moderation|nano|chat-latest|\\d{4}-\\d\\d-\\d\\d"},
  {id: "google", name: "Google", url: "https://generativelanguage.googleapis.com/v1beta/openai", wire: "openai", sort: true,
   keyPage: "https://aistudio.google.com/apikey", pricePage: "https://ai.google.dev/gemini-api/docs/pricing", keyHint: "AIza…",
   prefer: ["^gemini-[\\d.]+-flash$", "^gemini-[\\d.]+-pro$", "^gemini-"], avoid: "lite|image|tts|live|embed|aqa|audio|robotics|computer"},
  {id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/api/v1", wire: "openai", sort: true, keyCheck: "/key", // its model list is public: the key is checked on its own route
   keyPage: "https://openrouter.ai/keys", pricePage: "https://openrouter.ai/models", keyHint: "sk-or-…",
   prefer: ["^anthropic/claude-sonnet-", "^openai/gpt-[\\d.]+-mini$", "^google/gemini-[\\d.]+-flash$"], avoid: ":free|:beta|:thinking|:extended"},
];
export const CONNECT_ANTHROPIC_VERSION = "2023-06-01";
export const CONNECT_MAX_TOKENS = 8192;
export const CONNECT_PROBE_MS = 10000;

export function connectProviderById(id) { return CONNECT_PROVIDERS.find(p => p.id === id) || null; }
export function connectHostOf(p) { try { return new URL(p.url).host; } catch (err) { return ""; } }
// the page's fetch from before the relay wrapped it (relay.js relayInstall), so no company call can take the relay road
export function connectFetch(input, init) { const f = S.relayFetchOrig || globalThis.fetch; return f.call(globalThis, input, init); }
// base + "/models" etc.: every company's base already ends in its version segment
export function connectApiUrl(p, path) { return String(p.url).replace(/\/+$/, "") + path; }
// The auth a company wants, and nothing else. Anthropic refuses a browser call without its
// direct-browser-access header (the person's own key, from their own browser).
export function connectHeaders(p, key) {
  const h = {"content-type": "application/json"};
  if (p.wire === "anthropic") {
    h["x-api-key"] = key;
    h["anthropic-version"] = CONNECT_ANTHROPIC_VERSION;
    h["anthropic-dangerous-direct-browser-access"] = "true";
  } else h.authorization = "Bearer " + key;
  return h;
}
export function connectModelId(p, id) { return p.id === "google" ? String(id).replace(/^models\//, "") : String(id); } // Google lists "models/gemini-…"; its chat wants the bare id
// The saved model when the company still lists it, else the first match of the company's preferred
// patterns (newest first: Anthropic lists newest first itself, the rest are sorted), else any chat-looking id.
export function connectPickModel(p, ids, saved) {
  if (saved && ids.includes(saved)) return saved;
  const list = p.sort ? ids.slice().sort((a, b) => b.localeCompare(a, "en", {numeric: true})) : ids.slice();
  const avoid = p.avoid ? new RegExp(p.avoid, "i") : null;
  const ok = list.filter(id => !/embed/i.test(id) && !(avoid && avoid.test(id)));
  for (const pat of p.prefer || []) {
    const re = new RegExp(pat, "i");
    const hit = ok.find(id => re.test(id));
    if (hit) return hit;
  }
  return ok[0] || ids[0] || "";
}
async function connectErrorMessage(r) { // a company's error body → its own one-line message ("" when none)
  try {
    const j = await r.json();
    const e = Array.isArray(j) ? j[0] && j[0].error : j && j.error;
    return String((e && (e.message || (typeof e === "string" ? e : ""))) || "");
  } catch (err) { return ""; }
}
// Test: the key is asked for the company's models. A KIND, never a sentence (connect.js words it):
// ok {ids, pick} · http {status, message} · empty · timeout · unreachable.
export async function connectProbe(p, key, saved, opts) {
  const ms = (opts && opts.timeoutMs) || CONNECT_PROBE_MS;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const get = async path => {
    const r = await connectFetch(connectApiUrl(p, path), {headers: connectHeaders(p, key), signal: ctl.signal});
    return r.ok ? {ok: true, r} : {ok: false, status: r.status, message: await connectErrorMessage(r)};
  };
  try {
    if (p.keyCheck) { const k = await get(p.keyCheck); if (!k.ok) return {kind: "http", status: k.status, message: k.message}; }
    const m = await get("/models");
    if (!m.ok) return {kind: "http", status: m.status, message: m.message};
    const ids = (((await m.r.json()) || {}).data || []).map(x => x && x.id).filter(Boolean).map(id => connectModelId(p, id));
    if (!ids.length) return {kind: "empty", ids};
    return {kind: "ok", ids, pick: connectPickModel(p, ids, saved)};
  } catch (err) {
    if (err && err.name === "AbortError") return {kind: "timeout", ms};
    return {kind: "unreachable"};
  } finally { clearTimeout(timer); }
}

// ---- the OpenAI chat-completions stream (OpenAI, Google, OpenRouter) → text deltas (returned); on
// `state`: tools [{id, name, args}], think, finish, error. Google's compatible stream sends each tool
// call whole and unnumbered: a call with no index is a new one when it names a function (or carries a
// new id) and the last one already has a name; otherwise it continues the last.
export function connectChatSSE(state, chunk) {
  state.buf = (state.buf || "") + chunk;
  const out = [];
  const lines = state.buf.split("\n");
  state.buf = lines.pop();
  for (const l of lines) {
    const t = l.trim();
    if (!t.startsWith("data:")) continue;
    const d = t.slice(5).trim();
    if (d === "[DONE]") { state.done = true; continue; }
    let j;
    try { j = JSON.parse(d); } catch (err) { continue; }
    if (j.error) { state.error = String(j.error.message || j.error); continue; }
    const c = j.choices && j.choices[0], delta = c && c.delta;
    if (delta && typeof delta.content === "string" && delta.content) out.push(delta.content);
    const think = delta && (delta.reasoning_content || delta.reasoning);
    if (typeof think === "string") state.think = (state.think || 0) + think.length;
    if (delta && Array.isArray(delta.tool_calls)) {
      state.tools = state.tools || [];
      for (const tc of delta.tool_calls) {
        let i = tc.index;
        if (typeof i !== "number") {
          const last = state.tools.length - 1, prev = state.tools[last];
          const fresh = prev && ((tc.id && prev.id && tc.id !== prev.id) || (tc.function && tc.function.name && prev.name));
          i = last < 0 ? 0 : fresh ? last + 1 : last;
        }
        const slot = state.tools[i] || (state.tools[i] = {id: "", name: "", args: ""});
        if (tc.id) slot.id = tc.id;
        if (tc.function && tc.function.name) slot.name += tc.function.name;
        if (tc.function && typeof tc.function.arguments === "string") slot.args += tc.function.arguments;
        else if (tc.function && tc.function.arguments && typeof tc.function.arguments === "object") slot.args += JSON.stringify(tc.function.arguments);
      }
    }
    if (c && c.finish_reason) state.finish = c.finish_reason;
  }
  return out;
}

// ---- Anthropic's Messages wire. The app's loop keeps an OpenAI-shaped conversation (user /
// assistant with tool_calls / tool); these turn it into a Messages request, and the stream back into
// text, tool calls and the model's own content blocks (thinking included), which go back unchanged
// on the next tool round.
export function connectAnthropicTools(tools) {
  return (tools || []).map(t => {
    const f = t && t.function ? t.function : t;
    return {name: f.name, description: f.description || "", input_schema: f.parameters || f.input_schema || {type: "object", properties: {}}};
  });
}
function connectUserBlocks(content) {
  if (typeof content === "string") return content ? [{type: "text", text: content}] : [];
  const out = [];
  for (const c of Array.isArray(content) ? content : []) {
    if (c && c.type === "text" && c.text) out.push({type: "text", text: c.text});
    else if (c && c.type === "image_url" && c.image_url && c.image_url.url) {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(c.image_url.url);
      out.push(m ? {type: "image", source: {type: "base64", media_type: m[1], data: m[2]}} : {type: "image", source: {type: "url", url: c.image_url.url}});
    }
  }
  return out;
}
export function connectAnthropicMessages(msgs) {
  const out = [];
  const push = (role, blocks) => {
    if (!blocks.length) return;
    const last = out[out.length - 1];
    if (last && last.role === role) last.content.push(...blocks); else out.push({role, content: blocks});
  };
  for (const m of msgs || []) {
    if (!m || m.role === "system") continue;
    if (m.role === "tool") { push("user", [{type: "tool_result", tool_use_id: m.tool_call_id, content: String(m.content ?? "")}]); continue; }
    if (m.role === "assistant") {
      if (Array.isArray(m.blocks) && m.blocks.length) { push("assistant", m.blocks.map(b => ({...b}))); continue; } // the model's own blocks, unchanged
      const blocks = [];
      if (typeof m.content === "string" && m.content.trim()) blocks.push({type: "text", text: m.content});
      for (const c of m.tool_calls || []) {
        let input = {};
        try { input = JSON.parse((c.function && c.function.arguments) || "{}"); } catch (err) { input = {}; }
        blocks.push({type: "tool_use", id: c.id, name: c.function && c.function.name, input});
      }
      push("assistant", blocks);
      continue;
    }
    push("user", connectUserBlocks(m.content));
  }
  while (out.length && out[0].role !== "user") out.shift(); // a conversation starts with the person
  return out;
}
export function connectAnthropicBody({model, system, messages, tools}) {
  const body = {model, max_tokens: CONNECT_MAX_TOKENS, stream: true, messages: connectAnthropicMessages(messages)};
  if (system) body.system = system;
  if (tools && tools.length) body.tools = connectAnthropicTools(tools);
  return body;
}
// The Messages stream → text deltas (returned); on `state`: blocks (content blocks as they arrived,
// tool inputs parsed, thinking and its signature kept whole), think, stop, done, error.
export function connectAnthropicSSE(state, chunk) {
  state.buf = (state.buf || "") + chunk;
  state.blocks = state.blocks || [];
  const out = [];
  const lines = state.buf.split("\n");
  state.buf = lines.pop();
  for (const l of lines) {
    const t = l.trim();
    if (!t.startsWith("data:")) continue;
    let j;
    try { j = JSON.parse(t.slice(5).trim()); } catch (err) { continue; }
    const b = state.blocks[j.index];
    if (j.type === "content_block_start" && j.content_block) {
      const nb = {...j.content_block};
      if (nb.type === "tool_use") { nb.json = ""; nb.input = {}; }
      state.blocks[j.index] = nb;
      if (nb.type === "text" && nb.text) out.push(nb.text);
    } else if (j.type === "content_block_delta" && b && j.delta) {
      const d = j.delta;
      if (d.type === "text_delta" && d.text) { b.text = (b.text || "") + d.text; out.push(d.text); }
      else if (d.type === "input_json_delta") b.json += d.partial_json || "";
      else if (d.type === "thinking_delta") { b.thinking = (b.thinking || "") + (d.thinking || ""); state.think = (state.think || 0) + (d.thinking || "").length; }
      else if (d.type === "signature_delta") b.signature = (b.signature || "") + (d.signature || "");
    } else if (j.type === "content_block_stop" && b && b.type === "tool_use") {
      try { b.input = b.json ? JSON.parse(b.json) : {}; } catch (err) { b.input = {}; }
      delete b.json;
    } else if (j.type === "message_delta" && j.delta && j.delta.stop_reason) state.stop = j.delta.stop_reason;
    else if (j.type === "message_stop") state.done = true;
    else if (j.type === "error") state.error = (j.error && j.error.message) || "error";
  }
  return out;
}

// ---- the backend: one company, one key, one model. `words(r)` turns a failure ({kind: "http",
// status, message} | {kind: "unreachable"}) into the line the chat shows (connect.js). No job, no
// session: a dropped stream is asked again by the person. At most five tool rounds, like the library's.
export function connectBackend(p, key, model, words) {
  const fail = r => new Error(words(r));
  const post = async (path, body, signal) => {
    let r;
    try { r = await connectFetch(connectApiUrl(p, path), {method: "POST", headers: connectHeaders(p, key), body: JSON.stringify(body), signal}); }
    catch (err) { if (err && err.name === "AbortError") throw err; throw fail({kind: "unreachable"}); }
    if (!r.ok) throw fail({kind: "http", status: r.status, message: await connectErrorMessage(r)});
    return r;
  };
  const read = async (r, parse, onChunk) => {
    const reader = r.body.getReader(), dec = new TextDecoder(), st = {buf: ""};
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      for (const t of parse(st, dec.decode(value, {stream: true}))) onChunk(t);
      if (st.error) throw new Error(p.name + ": " + st.error);
    }
    return st;
  };
  const runTools = async (calls, convo, onTool, onStatus) => { // → the finals (every one final = the exchange ends)
    const finals = [];
    for (const c of calls) {
      let args = {};
      try { args = typeof c.args === "string" ? JSON.parse(c.args || "{}") : (c.args || {}); } catch (err) { args = {_parse_error: String(err.message)}; }
      if (onStatus) onStatus("using " + c.name + "…");
      let result;
      try { result = await onTool(c.name, args); } catch (err) { result = {error: String(err && err.message || err)}; }
      const fin = aiToolFinal(result);
      if (fin !== null) finals.push(fin);
      convo.push({role: "tool", tool_call_id: c.id, content: fin !== null ? fin : typeof result === "string" ? result : JSON.stringify(result)});
    }
    return finals;
  };
  return {
    id: "connect-" + p.id,
    async listModels() { const r = await connectProbe(p, key, model); if (r.kind !== "ok") throw fail(r); return r.ids; },
    async chat({system, messages, signal, onDelta, onStatus, tools, onTool, onOpen}) {
      const useTools = tools && tools.length && onTool ? tools : null;
      const convo = p.wire === "anthropic" ? [...messages] : [{role: "system", content: system}, ...messages];
      for (let round = 0; round < 5; round++) {
        let out = "", calls, blocks = null;
        if (p.wire === "anthropic") {
          const r = await post("/messages", connectAnthropicBody({model, system, messages: convo, tools: useTools}), signal);
          if (onOpen) onOpen();
          const st = await read(r, connectAnthropicSSE, t => { out += t; onDelta(out); });
          if (st.stop === "refusal" && !out.trim()) throw new Error(p.name + " declined to answer that");
          blocks = st.blocks.filter(Boolean);
          calls = blocks.filter(b => b.type === "tool_use" && b.name).map(b => ({id: b.id, name: b.name, args: b.input || {}}));
        } else {
          const body = {model, stream: true, messages: convo};
          if (useTools) body.tools = useTools;
          const r = await post("/chat/completions", body, signal);
          if (onOpen) onOpen();
          const st = await read(r, connectChatSSE, t => { out += t; onDelta(out); });
          calls = (st.tools || []).filter(t => t && t.name).map((t, i) => ({id: t.id || "call_" + round + "_" + i, name: t.name, args: t.args || "{}"}));
        }
        if (!calls.length || !onTool) return out;
        convo.push({role: "assistant", content: out, ...(blocks ? {blocks} : {}),
          tool_calls: calls.map(c => ({id: c.id, type: "function", function: {name: c.name, arguments: typeof c.args === "string" ? c.args : JSON.stringify(c.args)}}))});
        const finals = await runTools(calls, convo, onTool, onStatus);
        if (finals.length === calls.length) return aiFinalText(out, finals);
        onDelta(out ? out + "\n\n…" : "…");
      }
      throw new Error("the model kept calling tools without answering — try again");
    },
  };
}
