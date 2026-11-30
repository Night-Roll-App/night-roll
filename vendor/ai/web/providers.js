// web/providers.js — the AI companies a person can paste their own key for
// ("Connect your AI", docs/plans in each app: bring your own AI). Pure data
// and pure functions: no DOM, no fetch, no app state.
//
// Every company here is reached straight from the device with the person's
// own key: nothing goes through a server of ours. Three of them speak the
// OpenAI chat-completions wire (backends.js aiRemoteBackend); Anthropic is
// spoken in its own Messages wire (aiAnthropic* below), because its
// OpenAI-compatible layer is for testing, and tool rounds with thinking need
// the model's own content blocks sent back unchanged.
//
// Nothing per company beyond the address, the auth headers, the key and
// price pages and a preferred-model pattern: the model list is the company's
// own, read at Test time.
export const AI_PROVIDERS = [
  {id: "anthropic", name: "Anthropic", url: "https://api.anthropic.com", hosts: ["api.anthropic.com"], wire: "anthropic",
   keyPage: "https://console.anthropic.com/settings/keys", pricePage: "https://www.anthropic.com/pricing#api", keyHint: "sk-ant-…",
   prefer: ["^claude-sonnet-", "^claude-opus-", "^claude-haiku-"], avoid: ""},
  {id: "openai", name: "OpenAI", url: "https://api.openai.com/v1", hosts: ["api.openai.com"], wire: "openai",
   keyPage: "https://platform.openai.com/api-keys", pricePage: "https://openai.com/api/pricing/", keyHint: "sk-…",
   prefer: ["^gpt-[\\d.]+-mini$", "^gpt-[\\d.]+$", "^gpt-"], avoid: "audio|realtime|transcribe|tts|image|search|codex|instruct|embed|moderation|nano|chat-latest|\\d{4}-\\d\\d-\\d\\d"},
  {id: "google", name: "Google", url: "https://generativelanguage.googleapis.com/v1beta/openai", hosts: ["generativelanguage.googleapis.com"], wire: "openai",
   keyPage: "https://aistudio.google.com/apikey", pricePage: "https://ai.google.dev/gemini-api/docs/pricing", keyHint: "AIza…",
   prefer: ["^gemini-[\\d.]+-flash$", "^gemini-[\\d.]+-pro$", "^gemini-"], avoid: "lite|image|tts|live|embed|aqa|audio|robotics|computer"},
  {id: "openrouter", name: "OpenRouter", url: "https://openrouter.ai/api/v1", hosts: ["openrouter.ai"], wire: "openai",
   keyPage: "https://openrouter.ai/keys", pricePage: "https://openrouter.ai/models", keyHint: "sk-or-…",
   prefer: ["^anthropic/claude-sonnet-", "^openai/gpt-[\\d.]+-mini$", "^google/gemini-[\\d.]+-flash$"], avoid: ":free|:beta|:thinking|:extended"},
];
export const AI_ANTHROPIC_VERSION = "2023-06-01";
export const AI_ANTHROPIC_MAX_TOKENS = 8192;

export function aiProviderById(id) { return AI_PROVIDERS.find(p => p.id === id) || null; }
// The company an address belongs to: its host name first (so a typed address of a
// known company always speaks that company's wire), else the id the Connect sheet
// saved (a test server on 127.0.0.1 playing a company), else null = a server of the
// person's own (LM Studio, Ollama, the bridge).
export function aiProviderOf(url, savedId) {
  let host = "";
  try { host = new URL(url).hostname; } catch (err) { return null; }
  return AI_PROVIDERS.find(p => p.hosts.includes(host)) || aiProviderById(savedId) || null;
}
// base + "/v1/…", unless the base already ends in its version segment (Google's
// ".../v1beta/openai", a pasted ".../v1"): then the "/v1" of the path is not added twice.
export function aiApiUrl(base, path) {
  base = String(base || "").replace(/\/+$/, "");
  let pathname = "";
  try { pathname = new URL(base).pathname; } catch (err) { pathname = ""; }
  if (/\/(v\d+[a-z0-9]*|openai)$/i.test(pathname) && path.startsWith("/v1/")) return base + path.slice(3);
  return base + path;
}
// The auth headers a company wants. Never an x-nr-* header (those are the bridge's; a
// company's CORS refuses them, and they carry the song's name).
export function aiProviderHeaders(p, key) {
  const h = {"content-type": "application/json"};
  if (!key) return h;
  if (p && p.wire === "anthropic") {
    h["x-api-key"] = key;
    h["anthropic-version"] = AI_ANTHROPIC_VERSION;
    h["anthropic-dangerous-direct-browser-access"] = "true"; // the person's own key, from their own browser: Anthropic's CORS asks for this header
  } else h.authorization = "Bearer " + key;
  return h;
}
// Google lists "models/gemini-…"; the chat wants the bare id.
export function aiProviderModelId(p, id) { return p && p.id === "google" ? String(id).replace(/^models\//, "") : id; }
// The saved model when the company still lists it, else the newest id matching the
// company's first preferred pattern, else any chat-looking id.
export function aiProviderPick(p, ids, saved) {
  if (saved && ids.includes(saved)) return saved;
  const sorted = ids.slice().sort((a, b) => b.localeCompare(a, "en", {numeric: true}));
  const avoid = p && p.avoid ? new RegExp(p.avoid, "i") : null;
  const ok = sorted.filter(id => !/embed/i.test(id) && !(avoid && avoid.test(id)));
  for (const pat of (p && p.prefer) || []) {
    const re = new RegExp(pat, "i");
    const hit = ok.find(id => re.test(id));
    if (hit) return hit;
  }
  return ok[0] || ids[0] || "";
}

// ---- Anthropic's Messages wire. The app's loop keeps an OpenAI-shaped
// conversation (system / user / assistant with tool_calls / tool); these turn it into
// a Messages request and the stream back into text, tool calls and the raw blocks.
export function aiAnthropicTools(tools) {
  return (tools || []).map(t => {
    const f = t && t.function ? t.function : t;
    return {name: f.name, description: f.description || "", input_schema: f.parameters || f.input_schema || {type: "object", properties: {}}};
  });
}
function aiAnthropicUserBlocks(content) {
  if (typeof content === "string") return content ? [{type: "text", text: content}] : [];
  const out = [];
  for (const c of Array.isArray(content) ? content : []) {
    if (!c) continue;
    if (c.type === "text" && c.text) out.push({type: "text", text: c.text});
    else if (c.type === "image_url" && c.image_url && c.image_url.url) {
      const m = /^data:([^;,]+);base64,(.*)$/s.exec(c.image_url.url);
      out.push(m ? {type: "image", source: {type: "base64", media_type: m[1], data: m[2]}} : {type: "image", source: {type: "url", url: c.image_url.url}});
    }
  }
  return out;
}
export function aiAnthropicMessages(msgs) {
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
      if (Array.isArray(m._blocks) && m._blocks.length) { push("assistant", m._blocks.map(b => Object.assign({}, b))); continue; } // the model's own blocks, thinking included, unchanged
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
    push("user", aiAnthropicUserBlocks(m.content));
  }
  return out;
}
export function aiAnthropicBody({model, system, messages, tools, schema, maxTokens}) {
  const body = {model, max_tokens: maxTokens || AI_ANTHROPIC_MAX_TOKENS, stream: true, messages: aiAnthropicMessages(messages)};
  if (system) body.system = system;
  if (tools && tools.length) body.tools = aiAnthropicTools(tools);
  if (schema) body.output_config = {format: {type: "json_schema", schema}};
  return body;
}
// The Messages stream → text deltas (returned), and on `state`: blocks (the
// assistant's content blocks as they arrived, tool inputs parsed), think (thinking
// characters so far), stop (stop_reason), done, error.
export function aiAnthropicSSE(state, chunk) {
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
      const nb = Object.assign({}, j.content_block);
      if (nb.type === "tool_use") nb._json = "";
      state.blocks[j.index] = nb;
      if (nb.type === "text" && nb.text) out.push(nb.text);
    } else if (j.type === "content_block_delta" && b && j.delta) {
      const d = j.delta;
      if (d.type === "text_delta" && d.text) { b.text = (b.text || "") + d.text; out.push(d.text); }
      else if (d.type === "input_json_delta") b._json += d.partial_json || "";
      else if (d.type === "thinking_delta") { b.thinking = (b.thinking || "") + (d.thinking || ""); state.think = (state.think || 0) + (d.thinking || "").length; }
      else if (d.type === "signature_delta") b.signature = (b.signature || "") + (d.signature || "");
    } else if (j.type === "content_block_stop" && b && b.type === "tool_use") {
      try { b.input = b._json ? JSON.parse(b._json) : (b.input || {}); } catch (err) { b.input = {}; }
      delete b._json;
    } else if (j.type === "message_delta" && j.delta && j.delta.stop_reason) state.stop = j.delta.stop_reason;
    else if (j.type === "message_stop") state.done = true;
    else if (j.type === "error") state.error = (j.error && j.error.message) || "the AI company reported an error";
  }
  return out;
}
