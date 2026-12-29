// Shared basics: server calls, formatting, dialogs, messages and the registry of button actions.

import {cleanSets, readableSets} from "./results.js";
export {cleanSets};

export const app = {state: null, view: "train", cache: {}, touched() {}};  // touched: something the phone shows has changed
export const actions = {};  // name -> function(element), called for clicks on [data-do=name]

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const html = (selector, content) => { const el = $(selector); if (el) el.innerHTML = content; return el; };
// The clock runs several times a second: only touch the page when something changed.
export const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

export async function api(path, body) {
  let answer;
  try {
    answer = await fetch("/api/" + path, body === undefined ? {} : {method: "POST", headers: {"X-Setwright": "1"}, body: JSON.stringify(body)});
  } catch {
    throw new Error("Setwright is not running any more. Please close this window and start it again.");
  }
  const data = await answer.json();
  if (!answer.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

export async function loadState() {
  app.state = await api("state");
  app.cache = {};
  const error = app.state.plan_error;
  $("#banner").hidden = !error;
  $("#banner").textContent = error || "";
}
export async function cached(path) {
  return app.cache[path] ??= await api(path);
}

export function memory(key, value) {
  if (app.asleep && value !== undefined) return null;  // another window is in charge now
  try {
    if (value === undefined) return JSON.parse(localStorage.getItem("setwright-" + key));
    if (value === null) localStorage.removeItem("setwright-" + key);
    else localStorage.setItem("setwright-" + key, JSON.stringify(value));
  } catch { /* works without storage, too */ }
  return null;
}

// ---------- formatting ----------
const two = n => String(n).padStart(2, "0");
export const clock = seconds => {
  const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return (h ? h + ":" + two(m) : m) + ":" + two(s % 60);
};
export const num = (v, digits = 1) => Number(v).toLocaleString("en-US", {maximumFractionDigits: digits});
export const plural = (n, one, many = one + "s") => `${num(n, 0)} ${n === 1 ? one : many}`;
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const parseDay = iso => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
export const isoDay = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const day = iso => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
export const month = iso => { const [y, m] = iso.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; };
export const minutes = s => Math.round(s / 60) + " min";
export const hours = s => num(s / 3600) + " h";
export const daysAgo = iso => Math.round((parseDay(isoDay(new Date())) - parseDay(iso)) / 864e5);
export const ago = iso => { const n = daysAgo(iso); return n <= 0 ? "today" : n === 1 ? "yesterday" : n < 14 ? n + " days ago" : day(iso); };
export const isNumber = s => /^\s*\d+([.,]\d+)?\s*$/.test(s ?? "");
export const toNumber = s => isNumber(s) ? parseFloat(String(s).replace(",", ".")) : null;
export const load = w => isNumber(w) ? `${String(w).trim().replace(",", ".")} ${app.state.settings.weight_unit}` : w || "";
export const unit = u => u === "sec" ? " sec" : " reps";
export const parseSets = s => cleanSets(s).split("/").map(toNumber).filter(v => v > 0);
export const planned = s => s.sets > 1 ? `${s.sets} × ${s.target}` : s.target;
export const baseName = n => String(n || "").replace(/^[\s↳]+/, "").replace(/\s*\((?:set|satz) \d+\)\s*$/i, "").replace(/,\s*(?:set|satz) \d+\)\s*$/i, ")").trim();
export const goalText = s => s.goal ? (s.goal.sets > 1 ? s.goal.sets + " × " : "") + num(s.goal.value) + (s.unit === "sec" ? " sec" : "") : "";
export const goalReached = (goal, sets) => { const best = [...sets].sort((a, b) => b - a).slice(0, goal.sets); return best.length >= goal.sets && best.at(-1) >= goal.value; };

// ---------- messages and dialogs ----------
export function toast(text, {error = false, action, run, time = action ? 15000 : error ? 9000 : 4500} = {}) {
  const el = document.createElement("div");
  el.className = "toast" + (error ? " error" : "");
  el.append(text);
  if (action) {
    const b = document.createElement("button");
    b.textContent = action;
    b.onclick = () => { el.remove(); Promise.resolve().then(run).catch(fail); };
    el.append(b);
  }
  $("#toasts").append(el);
  while ($("#toasts").children.length > 3) $("#toasts").firstChild.remove();
  setTimeout(() => el.remove(), time);
}
export const fail = e => { console.error(e); toast(e.message || String(e), {error: true}); };

let closed = null, isOpen = false, guarded = null, warned = false;
const formState = d => JSON.stringify([$$("input, textarea, select", d).map(x => x.type === "checkbox" ? x.checked : x.value), $$(".scale .on", d).map(x => x.dataset.n)]);
/** Shows what is wrong inside of the dialog, next to its buttons. */
export function problem(text, input) {
  const d = $("#dialog");
  let el = $("#problem", d);
  if (!el) {
    el = Object.assign(document.createElement("p"), {id: "problem", className: "bad"});
    el.setAttribute("role", "alert");
    ($(".buttons", d) || d).before(el);
  }
  el.textContent = text;
  $$("[aria-invalid]", d).forEach(x => x.removeAttribute("aria-invalid"));
  if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); input.select?.(); }
}
/** Nothing that was typed gets lost by a single Escape or click: the first one only warns. */
export function mayClose() {
  if (guarded === null || warned || formState($("#dialog")) === guarded) return true;
  warned = true;
  problem("Your changes are not saved. Do that again to discard them.");
  return false;
}
/** Checks typed sets before they are saved. The first try explains, the second one confirms what is only unusual.
 *  list: [{input, name, limit, needed}]. Returns true if everything is fine. */
export function checkSets(list, confirmed) {
  const doubt = (key, text, input) => { if (confirmed.has(key)) return false; confirmed.add(key); problem(text + " Click again if that is right.", input); return true; };
  for (const {input, name, limit, needed} of list) {
    if (!readableSets(input.value)) { problem(`Setwright cannot read “${input.value.trim().slice(0, 40)}”. Enter one number per set, for example 12/10/8.`, input); return false; }
    const values = parseSets(input.value), odd = values.find(v => v > limit);
    if (odd && doubt(name + odd, `${num(odd)} for ${name}?`, input)) return false;
    if (needed && !values.length && doubt(name, `${name} is empty and will be removed from this workout.`, input)) return false;
  }
  return true;
}
export function openDialog(content, {wide = false, onClose = null, guard = false} = {}) {
  const d = $("#dialog");
  d.className = wide ? "wide" : "";
  d.innerHTML = content;
  closed = onClose;
  isOpen = true;
  if (!d.open) d.showModal();
  guarded = guard ? formState(d) : null;
  warned = false;
  d.scrollTop = 0;
  return d;
}
function afterClose() {  // once per dialog, whether closed by a button or by Escape
  if (!isOpen || $("#dialog").open) return;
  const run = closed;
  isOpen = false;
  closed = guarded = null;
  $("#dialog").innerHTML = "";
  if (run) run();
}
export function closeDialog() { $("#dialog").close(); afterClose(); }
$("#dialog").addEventListener("close", afterClose);
$("#dialog").addEventListener("cancel", e => { if (!mayClose()) e.preventDefault(); });
$("#dialog").addEventListener("input", () => { warned = false; });
actions.close = () => { if (mayClose()) closeDialog(); };

export function ask(title, text, yes, {danger = false} = {}) {
  return new Promise(resolve => {
    let answer = false;
    const d = openDialog(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="buttons"><button class="${danger ? "danger" : "primary"}" id="yes">${esc(yes)}</button><button data-do="close">Cancel</button></div>`,
      {onClose: () => resolve(answer)});
    $("#yes", d).onclick = () => { answer = true; closeDialog(); };
  });
}
export const scale = (name, chosen) => Array.from({length: 11}, (_, n) =>
  `<button type="button" data-do="${name}" data-n="${n}" class="${String(chosen) === String(n) ? "on" : ""}" aria-label="Pain ${n} of 10">${n}</button>`).join("");
actions.pick = el => { const was = el.classList.contains("on"); $$("button", el.parentNode).forEach(b => b.classList.remove("on")); el.classList.toggle("on", !was); };
export const picked = root => { const b = $("button.on", root); return b ? b.dataset.n : ""; };
