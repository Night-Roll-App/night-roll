// web/cards.js — question cards in the web AI panel (work-ready plan A2), the twin of BridgeChat's QuestionCardView.
// The status answer carries them in `cards` (never `asks`). Each option is a button (label bold, its description under
// it); one single-choice question answers on the tap, a multi-select or several questions are picked and then sent;
// Other… opens a field. A question grants nothing, so the answer goes to the bridge's own address like any request.
//
// Host: the usual url()/headers() (or settings), app; the panel calls aiQuestionCardsDraw(host, box, status) after each
// status poll with an element it owns (box), and may pass {onAnswered(card, reply)}. Class names (host.css.qcard*):
// card, chip, option, on, other, send, error — defaults below. Every sentence comes from AI_CARD_TEXT, which the host may override.
import { aiBridgePost } from "./bridge-client.js";

export const AI_CARD_CSS = {card: "aiqcard", chip: "aiqchip", option: "aiqopt", on: "on", other: "aiqother", send: "aiqsend", error: "aiqerror"};
export const AI_CARD_TEXT = {title: "Claude asks", pickAny: "Pick any", other: "Other…", otherHint: "Your answer", send: "Send",
  older: "This bridge did not take that answer. Answer at the Mac.", unreachable: "Could not reach the Mac to send that. Try again."};

// the status answer's question cards (a kind this build does not know is left out, never drawn wrong)
export function aiQuestionCards(status) {
  const list = status && Array.isArray(status.cards) ? status.cards : [];
  return list.filter(c => c && c.kind === "question" && typeof c.id === "string" && Array.isArray(c.questions) && c.questions.length &&
    c.questions.every(q => q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length));
}
export const aiQuestionOnTap = card => card.questions.length === 1 && !card.questions[0].multiSelect;
// {question: [labels…]} → the body's answers (one label as a string, several as a list)
export function aiQuestionBody(answers, app) {
  const out = {};
  for (const [q, v] of Object.entries(answers)) { const list = (Array.isArray(v) ? v : [v]).map(x => String(x).trim()).filter(Boolean); if (list.length) out[q] = list.length === 1 ? list[0] : list; }
  return {answers: out, ...(app ? {app} : {})};
}
// [labels…] per question, in the card's order → the body: byIndex (a newer bridge reads it, so two questions with the same
// words are each answered; code review of batch 2) plus the older text-keyed answers (the first of a repeated question)
export function aiQuestionBodyFor(card, lists, app) {
  const one = v => { const l = (v || []).map(x => String(x).trim()).filter(Boolean); return l.length ? (l.length === 1 ? l[0] : l) : null; };
  const byIndex = card.questions.map((q, i) => one(lists[i])), text = {};
  card.questions.forEach((q, i) => { if (byIndex[i] != null && !(q.question in text)) text[q.question] = lists[i]; });
  return {...aiQuestionBody(text, app), byIndex};
}
// → {ok, status, body}; never throws (an unreachable bridge is status 0). `answers`: {question: [labels]}, or [labels…] per question with the card
export async function aiQuestionAnswer(host, id, answers, card) {
  const app = host && host.app || "night-roll";
  try {
    const r = await aiBridgePost(host, "/v1/asks/" + encodeURIComponent(id), Array.isArray(answers) && card ? aiQuestionBodyFor(card, answers, app) : aiQuestionBody(answers, app));
    let body = null; try { body = await r.json(); } catch (err) { /* not JSON */ }
    return {ok: r.ok, status: r.status, body};
  } catch (err) { return {ok: false, status: 0, body: null}; }
}

const answered = new Set(); // ids answered here that a status already on its way may still list
export function aiQuestionCardsDraw(host, box, status, opts = {}) {
  const css = Object.assign({}, AI_CARD_CSS, host.css && host.css.qcard || {}), T = Object.assign({}, AI_CARD_TEXT, host.cardText || {});
  const cards = aiQuestionCards(status);
  for (const id of [...answered]) if (!cards.some(c => c.id === id)) answered.delete(id);
  const shown = cards.filter(c => !answered.has(c.id));
  const keep = box._aiCards || (box._aiCards = new Map()); // id → its element, so a poll never redraws a card he is picking in
  const drop = id => { const el = keep.get(id); keep.delete(id); if (el && el.remove) el.remove(); else if (el && box.children) { const i = box.children.indexOf(el); if (i >= 0) box.children.splice(i, 1); } };
  for (const id of [...keep.keys()]) if (!shown.some(c => c.id === id)) drop(id);
  for (const card of shown) if (!keep.has(card.id)) keep.set(card.id, box.appendChild(cardEl(host, card, css, T, () => { answered.add(card.id); drop(card.id); }, opts)));
  return shown.length;
}

function cardEl(host, card, css, T, closeCard, opts) {
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const root = mk("div", css.card);
  root.dataset.id = card.id;
  root.appendChild(mk("div", "", T.title));
  const picked = card.questions.map(() => []), typed = card.questions.map(() => null); // typed: null = the field is closed
  const err = mk("div", css.error, ""), send = mk("button", css.send, T.send), onTap = aiQuestionOnTap(card);
  let sending = false;
  const answers = () => card.questions.map((q, i) => { // by index, never by the question's words (two may be the same)
    const v = q.options.map(o => o.label).filter(l => picked[i].includes(l)); if (typed[i] && typed[i].trim()) v.push(typed[i].trim()); return v;
  });
  const complete = () => answers().every(v => v.length);
  const refresh = () => { send.disabled = sending || !complete(); };
  async function go(a) {
    if (sending) return;
    sending = true; refresh(); err.textContent = "";
    let r = await aiQuestionAnswer(host, card.id, a, card);
    if (r.status === 0) r = await aiQuestionAnswer(host, card.id, a, card); // one retry: the first answer wins, a repeat is safe
    sending = false; refresh();
    if (r.ok || r.status === 409 || r.status === 404) { closeCard(); if (opts.onAnswered) opts.onAnswered(card, r.body); return; }
    err.textContent = r.status === 400 ? T.older : T.unreachable;
  }
  card.questions.forEach((q, qi) => {
    const block = mk("div", "");
    if (q.header) block.appendChild(mk("span", css.chip, q.header));
    if (q.multiSelect) block.appendChild(mk("span", "", " " + T.pickAny));
    block.appendChild(mk("div", "", q.question));
    const buttons = q.options.map(o => {
      const b = mk("button", css.option);
      b.appendChild(mk("b", "", o.label));
      if (o.description && o.description !== o.label) b.appendChild(mk("div", "", o.description));
      b.addEventListener("click", () => {
        if (onTap) return go([[o.label]]);
        if (q.multiSelect) { const i = picked[qi].indexOf(o.label); if (i >= 0) picked[qi].splice(i, 1); else picked[qi].push(o.label); }
        else { picked[qi] = [o.label]; typed[qi] = typed[qi] == null ? null : ""; }
        buttons.forEach((x, k) => x.classList.toggle(css.on, picked[qi].includes(q.options[k].label)));
        refresh();
      });
      block.appendChild(b);
      return b;
    });
    const other = mk("button", css.other, T.other);
    other.addEventListener("click", () => {
      typed[qi] = "";
      if (!q.multiSelect) { picked[qi] = []; buttons.forEach(x => x.classList.toggle(css.on, false)); }
      const field = mk("input", "");
      field.placeholder = T.otherHint;
      field.addEventListener("input", () => { typed[qi] = field.value; refresh(); });
      field.addEventListener("keydown", e => { if (e.key === "Enter" && complete()) { if (e.preventDefault) e.preventDefault(); go(answers()); } });
      block.appendChild(field);
      other.style.display = "none";
      if (onTap) send.style.display = "";
      refresh();
      if (field.focus) field.focus();
    });
    block.appendChild(other);
    root.appendChild(block);
  });
  send.addEventListener("click", () => { if (complete()) go(answers()); });
  if (onTap) send.style.display = "none"; // one tap answers; Send shows only with the Other field
  root.appendChild(send);
  root.appendChild(err);
  refresh();
  return root;
}
