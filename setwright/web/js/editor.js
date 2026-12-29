// The Plans view: everything about a plan can be edited here, the result is written to the Excel file.
import {icon} from "./icons.js";
import {$, $$, actions, api, app, ask, closeDialog, esc, fail, loadState, memory, openDialog, plural, problem, toast} from "./core.js";
import {readRest} from "./results.js";

let name = null, title = "", items = [], original = null,  // original: the saved state, null before the first plan was opened
  seen = null, isNew = false, dragged = null;
let tried = false;  // to save: only then a missing name is worth a message
const unread = new WeakMap();  // item -> {rest, sets} as typed, if it is no number
const opened = new Set();  // items whose notes and rule are unfolded
const snapshot = () => JSON.stringify([title.trim(), items, items.map(i => unread.get(i))]);
export const isDirty = () => app.view === "plans" && original !== null && original !== snapshot();
const blank = (type, values = {}) => ({type, row: null, name: "", target: "", sets: 1, weight: "", rest: 0, notes: "", goal: "", rule: "", per_side: false, ...values});

function load(plan) {
  name = plan?.name ?? null;
  title = name || "";
  items = structuredClone(plan?.items || []);
  isNew = false;
  opened.clear();
  tried = false;
  original = snapshot();
  seen = app.state.plan_version;
}
export function renderPlans(wanted) {
  const plans = app.state.plans;
  if (wanted || !isNew && !isDirty()) load(plans.find(p => p.name === (wanted || name)) || plans.find(p => p.name === memory("plan")) || plans[0]);
  $("#view").innerHTML = `<div class="stack"><div class="row spread"><h1>Plans</h1><button class="quiet" data-do="open" data-what="plans">${icon("open")}Open in Excel</button></div>
    <div class="row" role="group" aria-label="Your plans">${plans.map(p => `<button data-do="open-plan" data-name="${esc(p.name)}" class="${p.name === name && !isNew ? "on" : ""}" aria-pressed="${p.name === name && !isNew}">${esc(p.name)}</button>`).join("")}
      ${isNew ? `<button class="on">${esc(title || "New plan")}</button>` : ""}<button class="quiet" data-do="new-plan">${icon("plus")}New plan</button></div>
    ${name || isNew ? editor() : `<div class="empty">Create your first plan.</div>`}</div>
    <datalist id="names">${names().map(n => `<option value="${esc(n)}">`).join("")}</datalist>`;
  renderItems();
}
const names = () => [...new Set([...app.state.plans.flatMap(p => p.steps.filter(s => s.type === "exercise").map(s => s.name.replace(/^[\s↳]+/, "").replace(/\s*\((?:set|satz) \d+\)$/i, ""))), ...(app.cache.exercises?.exercises || []).map(x => x.name)])].sort();
const editor = () => `<div><div class="savebar"><div class="row"><input id="title" value="${esc(title)}" maxlength="31" placeholder="Name of the plan" aria-label="Name of the plan">
    <button class="quiet" data-do="copy-plan">Duplicate</button><button class="quiet danger" data-do="delete-plan">Delete</button>
    <button data-do="discard-plan" id="discard-plan">Discard</button><button class="primary" data-do="save-plan" id="save-plan" title="Save (Ctrl S)">Save plan</button></div></div>
  <div class="sheet" style="margin-top:20px"><div class="columns" aria-hidden="true"><span></span><span>Exercise</span><span>Target</span><span>Sets</span><span>Weight (${app.state.settings.weight_unit})</span><span>Rest (s)</span><span>Goal</span></div><div id="items"></div></div>
  <div class="adder row"><button data-do="add" data-type="exercise">${icon("plus")}Exercise</button><button data-do="superset">${icon("plus")}Superset</button><button data-do="add" data-type="rest">${icon("plus")}Rest</button><button data-do="add" data-type="block">${icon("plus")}Block</button><button data-do="add" data-type="info">${icon("plus")}Info</button>
    <span class="dim small" id="summary"></span></div></div>`;

const field = (i, key, label, extra = "") => `<label class="${key}"><span>${label}</span><input data-i="${i}" data-key="${key}" value="${esc(unread.get(items[i])?.[key] ?? (key === "rest" || key === "sets" ? items[i][key] || "" : items[i][key]))}" autocomplete="off" ${extra}></label>`;
function row(item, i) {
  const number = 'inputmode="numeric"', t = item.type, tool = (action, name, label, extra = "") => `<button class="icon ${action === "remove" ? "danger" : ""}" data-do="${action}" data-i="${i}" title="${label}" aria-label="${label}" ${extra}>${icon(name)}</button>`;
  const tools = `<div class="tools">${t === "exercise" ? tool("more-fields", "note", "Notes, progression rule, per side", `aria-expanded="${opened.has(item)}"`) : ""}${tool("move", "up", "Move up (Alt ↑)", `data-by="-1" ${i ? "" : "disabled"}`)}${tool("move", "down", "Move down (Alt ↓)", `data-by="1" ${i < items.length - 1 ? "" : "disabled"}`)}${tool("duplicate", "copy", "Duplicate")}${tool("remove", "trash", "Delete")}</div>`;
  const fields = {
    exercise: () => field(i, "name", "Exercise", `list="names" placeholder="Push-Up"`) + field(i, "target", "Target", `placeholder="8 to 12"`) + field(i, "sets", "Sets", number) + field(i, "weight", `Weight (${app.state.settings.weight_unit})`) + field(i, "rest", "Rest (sec)", number) + field(i, "goal", "Goal", `placeholder="auto" title="Empty: every set at the top of the target. For example 3x12. A dash switches the goal off."`),
    block: () => field(i, "name", "Block", `placeholder="Warm-up"`) + field(i, "target", "Planned time", `placeholder="~10 min"`),
    rest: () => field(i, "name", "Rest", `placeholder="Rest"`) + field(i, "rest", "Seconds", number),
    info: () => field(i, "name", "Info") + `<label class="notes"><span>Text, shown before you start</span><textarea rows="1" data-i="${i}" data-key="notes" placeholder="Shown before you start">${esc(items[i].notes)}</textarea></label>`,
  }[t]();
  const more = t === "exercise" && opened.has(item), hint = t === "exercise" && !more && [item.per_side && "Per side", item.notes, item.rule && "Rule: " + item.rule].filter(Boolean).join(" · ");
  return `<div class="item ${t}" data-item="${i}"><div class="fields"><span class="grip" draggable="true" title="Drag to move" aria-hidden="true">⠿</span>${fields}${tools}</div>
    ${more ? `<div class="more">${field(i, "notes", "Notes, shown during the exercise")}${field(i, "rule", "Progression rule, for you and the coach")}<label class="check" title="Counts twice in the totals"><input type="checkbox" data-i="${i}" data-key="per_side" ${item.per_side ? "checked" : ""}> Per side</label></div>` : ""}${hint ? `<button class="hintline" data-do="more-fields" data-i="${i}" title="Edit notes and rule">${esc(hint)}</button>` : ""}<div class="problem" role="status"></div></div>`;
}
function renderItems(focus) {
  const box = $("#items");
  if (!box) return;
  box.innerHTML = items.map(row).join("") || `<div class="empty">Add your first exercise below. A block groups exercises and gets its own time.</div>`;
  if (focus != null) { const el = $(`[data-item="${focus}"]`); el?.scrollIntoView({block: "nearest"}); $("input", el)?.focus(); }
  status();
  mark();
}
/** What is missing or cannot be used: [{i, key, text, hard}]. Hard ones have to be fixed before saving. */
function problems() {
  const found = [];
  items.forEach((item, i) => {
    const typed = unread.get(item) || {}, add = (key, text, hard = false) => found.push({i, key, text, hard});
    if (typed.rest != null) add("rest", "Rest: please enter seconds, or something like “2 min” or “1:30”, up to one hour.", true);
    if (typed.sets != null) add("sets", "Sets: please enter a number from 1 to 99.", true);
    if (item.type !== "exercise") return;
    if (!item.name.trim()) return tried ? add("name", "Please give the exercise a name, or delete the row.", true) : null;
    if (!item.target.trim()) add("target", "No target yet. Enter reps such as “8 to 12” or a time such as “40 sec”.");
    else if (!/\d/.test(item.target) && !/max|amrap|fail|versagen/i.test(item.target)) add("target", "There is no number in the target, so Setwright cannot suggest a result or tell you when you reached it.");
    if (item.goal.trim() && !/\d/.test(item.goal) && !/^[-–—]$/.test(item.goal.trim())) add("goal", "The goal needs a number, for example 3x12.");
  });
  return found;
}
function mark() {
  const list = problems(), active = document.activeElement?.dataset;
  $$(".item").forEach((el, i) => {
    const own = list.filter(p => p.i === i && (p.hard || !(active?.i === String(i) && active.key === p.key)));  // not while it is being typed
    $$("[data-key]", el).forEach(x => x.toggleAttribute("aria-invalid", own.some(p => p.hard && p.key === x.dataset.key)));
    const box = $(".problem", el);
    box.textContent = own.map(p => p.text).join(" ");
    box.classList.toggle("bad", own.some(p => p.hard));
  });
}
function titleProblem() {
  const t = title.replace(/\s+/g, " ").trim();
  if (!t) return "Please give the plan a name.";
  const wrong = t.match(/[[\]:*?/\\]/)?.[0];
  if (wrong) return `Excel does not allow “${wrong}” in the name of a plan. Please leave it out.`;
  if (/^[_']|'$/.test(t)) return "The name of a plan cannot start with _ or ' and cannot end with '.";
  return app.state.plans.some(p => p.name.toLowerCase() === t.toLowerCase() && (isNew || p.name !== name)) ? `There is already a plan named ${t}.` : "";
}
/** Points at the first thing that has to be fixed. */
function canSave() {
  tried = true;
  mark();
  const wrong = titleProblem(), first = problems().find(p => p.hard);
  $("#title").toggleAttribute("aria-invalid", !!wrong);
  if (wrong) { $("#title").focus(); fail(new Error(wrong)); return false; }
  if (first) { $(`[data-i="${first.i}"][data-key="${first.key}"]`)?.focus(); fail(new Error(first.text)); return false; }
  if (!items.some(i => i.type === "exercise")) { fail(new Error("This plan has no exercise yet. Click “Exercise” below to add one.")); return false; }
  return true;
}
function status() {
  const dirty = isDirty();
  if (!$("#save-plan")) return;
  $("#save-plan").disabled = $("#discard-plan").disabled = !dirty;
  const n = items.filter(i => i.type === "exercise"), sets = n.reduce((a, i) => a + (+i.sets || 1), 0);
  $("#summary").textContent = `${plural(n.length, "row")} with ${plural(sets, "set")}${dirty ? ", not saved yet" : ""}`;
}
export async function leaveEditor() {
  if (!isDirty()) return true;
  if (!await ask("Discard changes?", `${title || "The new plan"} has changes that are not saved.`, "Discard changes", {danger: true})) return false;
  original = snapshot();
  isNew = false;
  return true;
}
async function save() {
  const button = $("#save-plan");
  if (!isDirty() || button.disabled) return;  // disabled: already being saved
  if (!canSave()) return;
  button.disabled = true;
  try {
    const wasNew = isNew, answer = await api("plan/save", {name: isNew ? null : name, new_name: title, items, seen});
    isNew = false;
    original = snapshot();
    await loadState();
    if (wasNew || memory("plan") === name) memory("plan", answer.name);
    renderPlans(answer.name);
    toast("Plan saved.");
  } catch (e) { status(); fail(e); }
}
function create(from, newName) {
  isNew = true;
  tried = false;
  name = null;
  title = newName;
  items = from.map(i => ({...i, row: null}));
  original = "";
  seen = app.state.plan_version;
  renderPlans();
  $("#title").focus();
  $("#title").select();
}
function insert(list) {
  // New items go behind the one that was edited last, otherwise to the end.
  const at = lastEdited != null && lastEdited < items.length ? lastEdited + 1 : items.length;
  items.splice(at, 0, ...list);
  lastEdited = at + list.length - 1;
  renderItems(at);
}
let lastEdited = null;
function move(from, to) {
  if (to < 0 || to >= items.length || from === to) return;
  items.splice(to, 0, ...items.splice(from, 1));
  lastEdited = to;
  renderItems();
}
function supersetDialog() {
  const line = k => `<div class="row" style="margin-bottom:8px"><input class="grow" list="names" id="ss-name${k}" placeholder="Exercise ${k}" aria-label="Exercise ${k}"><input style="width:110px" id="ss-target${k}" placeholder="8 to 12" aria-label="Target ${k}"><input style="width:90px" id="ss-weight${k}" placeholder="Weight" aria-label="Weight ${k}"></div>`;
  const d = openDialog(`<h2>Superset</h2><p class="dim">Two exercises in turn, with a rest after each round.</p>${line(1)}${line(2)}
    <div class="row"><label>Rounds <input id="ss-sets" style="width:70px" value="3" inputmode="numeric"></label><label>Rest (sec) <input id="ss-rest" style="width:80px" value="90" inputmode="numeric"></label></div>
    <div class="buttons"><button class="primary" id="ss-add">Add superset</button><button data-do="close">Cancel</button></div>`, {guard: true});
  $("#ss-add", d).onclick = () => {
    const get = id => $("#ss-" + id, d).value.trim(), rounds = Math.min(20, Math.max(1, parseInt(get("sets")) || 1)), rest = readRest(get("rest"));
    if (!get("name1") || !get("name2")) return problem("Please enter both exercises.", $(get("name1") ? "#ss-name2" : "#ss-name1", d));
    if (rest === undefined || rest > 3600) return problem("Please enter the rest in seconds, or something like “2 min”.", $("#ss-rest", d));
    const list = [];
    for (let n = 1; n <= rounds; n++) {
      list.push(blank("exercise", {name: `${get("name1")} (Set ${n})`, target: get("target1"), weight: get("weight1")}), blank("exercise", {name: `↳ ${get("name2")} (Set ${n})`, target: get("target2"), weight: get("weight2")}));
      if (rest && n < rounds) list.push(blank("rest", {name: "Rest", rest}));
    }
    closeDialog();
    insert(list);
  };
  $("#ss-name1", d).focus();
}
function freeName(base) {
  const used = app.state.plans.map(p => p.name.toLowerCase());
  for (let n = 1; ; n++) { const s = n === 1 ? base : `${base} ${n}`; if (!used.includes(s.toLowerCase())) return s; }
}

Object.assign(actions, {
  async "open-plan"(el) { if (await leaveEditor()) { lastEdited = null; renderPlans(el.dataset.name); } },
  async "new-plan"() { if (await leaveEditor()) { lastEdited = null; create([blank("block", {name: "Warm-up"}), blank("block", {name: "Main"}), blank("exercise", {sets: 3, rest: 90})], freeName("New plan")); } },
  async "copy-plan"() { const from = structuredClone(items), copy = freeName((title || "Plan").slice(0, 22) + " copy"); if (await leaveEditor()) create(from, copy); },
  async "delete-plan"() {
    if (isNew) { if (await leaveEditor()) renderPlans(app.state.plans[0]?.name); return; }
    if (!await ask(`Delete ${name}?`, "The plan is removed from the Excel file, a backup is kept. Your logged workouts stay.", "Delete plan", {danger: true})) return;
    const gone = name;
    await api("plan/delete", {name, seen});
    original = snapshot();
    await loadState();
    renderPlans(app.state.plans[0]?.name);
    toast(`${gone} deleted.`, {action: "Undo", run: async () => {
      if (!await leaveEditor()) return;
      await api("plan/restore", {});
      await loadState();
      if (app.view === "plans") renderPlans(gone);
      toast(`${gone} is back.`);
    }});
  },
  "save-plan": save,
  async "discard-plan"() { if (await leaveEditor()) renderPlans(name || app.state.plans[0]?.name); },
  add: el => insert([blank(el.dataset.type, el.dataset.type === "exercise" ? {sets: 3, rest: 90} : el.dataset.type === "rest" ? {name: "Rest", rest: 90} : {})]),
  superset: supersetDialog,
  "more-fields"(el) { const item = items[+el.dataset.i]; if (!opened.delete(item)) opened.add(item); renderItems(); $(`[data-item="${el.dataset.i}"] .more input`)?.focus(); },
  move(el) { const i = +el.dataset.i, to = i + +el.dataset.by; move(i, to); $(`[data-item="${to}"] [data-by="${el.dataset.by}"]`)?.focus(); },
  duplicate(el) { const i = +el.dataset.i; items.splice(i + 1, 0, {...items[i], row: null}); lastEdited = i + 1; renderItems(i + 1); },
  remove(el) {
    const i = +el.dataset.i, [gone] = items.splice(i, 1), list = items;
    lastEdited = null;
    renderItems();
    toast(`${gone.name || "Row"} removed.`, {action: "Undo", run: () => { if (list === items) { items.splice(i, 0, gone); renderItems(); } }});
  },
});
document.addEventListener("input", e => {
  if (app.view !== "plans") return;
  if (e.target.id === "title") { title = e.target.value; status(); }
  const {i, key} = e.target.dataset;
  if (!key) return;
  const value = e.target.type === "checkbox" ? e.target.checked : e.target.value.replace(/\s*\n\s*/g, " ");
  if (key === "sets" || key === "rest") {
    const n = key === "rest" ? readRest(value) : value.trim() ? /^\s*\d+\s*[x×]?\s*$/i.test(value) ? parseInt(value) : undefined : 1;
    const fine = n !== undefined && (key === "rest" ? n <= 3600 : n >= 1 && n <= 99), rest = {...unread.get(items[i])};
    delete rest[key];
    if (!fine) rest[key] = value;
    if (Object.keys(rest).length) unread.set(items[i], rest); else unread.delete(items[i]);
    if (fine) items[i][key] = n;
  } else items[i][key] = value;
  status();
  mark();
});
document.addEventListener("focusout", e => {
  const {i, key} = e.target.dataset ?? {};
  if (app.view !== "plans" || !key || !items[i]) return;
  if ((key === "rest" || key === "sets") && unread.get(items[i])?.[key] == null) e.target.value = items[i][key] || "";  // "2 min" becomes 120
  setTimeout(mark, 0);
});
document.addEventListener("focusin", e => { if (app.view === "plans" && e.target.dataset.key) lastEdited = +e.target.dataset.i; });
document.addEventListener("keydown", e => {
  if (app.view !== "plans" || $("#dialog").open) return;
  if (e.ctrlKey && e.key.toLowerCase() === "s") { e.preventDefault(); save(); }
  if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown") && e.target.dataset.key) {
    e.preventDefault();
    const {i, key} = e.target.dataset, to = +i + (e.key === "ArrowUp" ? -1 : 1);
    if (to < 0 || to >= items.length) return;
    move(+i, to);
    $(`[data-item="${to}"] [data-key="${key}"]`)?.focus();
  }
});
const over = e => e.target.closest?.("[data-item]");
document.addEventListener("dragstart", e => {
  const grip = e.target.closest?.(".grip");
  if (!grip) return;
  dragged = +over(e).dataset.item;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", "");
  e.dataTransfer.setDragImage(over(e), 10, 10);
  over(e).classList.add("drag");
});
document.addEventListener("dragover", e => {
  if (dragged == null) return;
  e.preventDefault();
  $$(".item.drop").forEach(x => x.classList.remove("drop"));
  over(e)?.classList.add("drop");
});
document.addEventListener("drop", e => {
  if (dragged == null) return;
  e.preventDefault();
  const target = over(e);
  if (target) { const to = +target.dataset.item; move(dragged, to > dragged ? to - 1 : to); }
});
document.addEventListener("dragend", () => { if (dragged != null) { dragged = null; $$(".item").forEach(x => x.classList.remove("drag", "drop")); } });
