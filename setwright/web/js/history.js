// The History view: every workout, with details, corrections and deletion.
import {$, $$, actions, api, app, ask, baseName, cached, checkSets, cleanSets, closeDialog, isoDay, mayClose, planned, problem, clock, day, esc, fail, load, loadState, minutes, month, openDialog, picked, plural, scale, toast, DAYS, parseDay} from "./core.js";
import {icon} from "./icons.js";
import {fromLog, storyDialog} from "./story.js";

let filter = "", shown = 60;
export async function renderHistory() {
  const list = await cached("workouts");
  if (app.view !== "history") return;
  if (!list.length) { $("#view").innerHTML = `<div class="empty"><h1>No workouts yet</h1><p>They show up here once you finish your first one.</p><button class="primary" data-do="view" data-view="train">Start training</button> <button data-do="add-workout">Add an earlier workout</button></div>`; return; }
  const plans = [...new Set(list.map(w => w.plan))], chosen = list.filter(w => !filter || w.plan === filter), counts = {};
  chosen.forEach(w => { const m = w.date.slice(0, 7); counts[m] = (counts[m] || 0) + 1; });
  const groups = [];
  for (const w of chosen.slice(0, shown)) {
    const m = w.date.slice(0, 7);
    if (groups.at(-1)?.m !== m) groups.push({m, list: []});
    groups.at(-1).list.push(w);
  }
  const line = w => { const d = parseDay(w.date); return `<button class="log" data-do="workout" data-date="${w.date}" data-start="${esc(w.start)}" data-plan="${esc(w.plan)}"><span class="date">${DAYS[(d.getDay() + 6) % 7]}<b>${d.getDate()}</b></span><span><b>${esc(w.plan)}</b><br><span class="dim small">${esc(w.start)}</span></span><span class="num">${minutes(w.seconds)}</span></button>`; };
  $("#view").innerHTML = `<div class="stack"><div class="row spread"><h1>History</h1><div class="row"><select id="history-plan" aria-label="Filter by plan"><option value="">All plans</option>${plans.map(p => `<option ${p === filter ? "selected" : ""}>${esc(p)}</option>`).join("")}</select>
    <button data-do="add-workout">${icon("plus")}Add workout</button><button data-do="story">${icon("image")}Story image</button><button class="quiet" data-do="open" data-what="data">${icon("open")}Data folder</button></div></div>
    <div>${groups.map(g => `<div class="month"><h2>${month(g.m)}</h2><span class="dim small">${plural(counts[g.m], "workout")}</span></div><div class="logs">${g.list.map(line).join("")}</div>`).join("")}</div>
    ${chosen.length > shown ? `<div class="row" style="justify-content:center"><button data-do="show-more">Show more (${chosen.length - shown})</button></div>` : ""}</div>`;
}
document.addEventListener("change", e => { if (e.target.id === "history-plan") { filter = e.target.value; shown = 60; renderHistory().catch(fail); } });

/** Four times the best value of what was there, or a generous guess. */
const limitOf = s => { const best = Math.max(0, ...String(s.sets ?? "").split("/").map(Number).filter(Number.isFinite), ...(String(s.target).match(/\d+/g) || []).map(Number)); return Math.max(s.unit === "sec" ? 600 : 60, best * 4); };

/** A workout that was done without Setwright. */
function addWorkout(chosen, form = {}) {
  const plans = app.state.plans.filter(p => p.steps.some(s => s.type === "exercise")), plan = plans.find(p => p.name === chosen) || plans[0];
  if (!plan) return toast("Create a plan first.", {error: true});
  const steps = plan.steps.filter(s => s.type === "exercise"), now = new Date(Date.now() - 36e5), clock = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  const d = openDialog(`<h2>Add a workout</h2><p class="dim">For a workout you did without Setwright. One value per set, for example 12/10/8. Empty means not done.</p>
    <div class="row form-row"><label>Plan<select id="late-plan">${plans.map(p => `<option ${p === plan ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label><label>Date<input type="date" id="late-date" max="${isoDay(new Date())}" value="${form.date || isoDay(now)}"></label>
      <label>Started at<input type="time" id="late-time" value="${form.time || clock}"></label><label>Minutes<input id="late-minutes" inputmode="numeric" value="${esc(form.minutes ?? "")}" placeholder="45"></label></div>
    <div class="list"><table><tr><th>Exercise</th><th>Weight (${esc(app.state.settings.weight_unit)})</th><th class="right">Sets</th></tr>${steps.map((s, i) => `<tr><td>${esc(s.name)}<br><span class="dim small">${esc(planned(s))}</span></td><td><input class="short" data-weight="${i}" value="${esc(s.weight)}" placeholder="none" aria-label="Weight of ${esc(s.name)}"></td><td class="right"><input data-late="${i}" placeholder="not done" aria-label="Sets of ${esc(s.name)}"></td></tr>`).join("")}</table></div>
    <textarea id="late-notes" rows="2" placeholder="Notes" aria-label="Notes">${esc(form.notes)}</textarea>
    <div class="buttons"><button class="primary" id="late-save">Add workout</button><button data-do="close">Cancel</button></div>`, {guard: true, wide: true}), confirmed = new Set();
  const inputs = $$("[data-late]", d), values = () => ({date: $("#late-date", d).value, time: $("#late-time", d).value, minutes: $("#late-minutes", d).value, notes: $("#late-notes", d).value});
  $("#late-plan", d).onchange = e => {
    if (inputs.some(x => x.value.trim()) && !confirmed.has("plan")) { confirmed.add("plan"); e.target.value = plan.name; return problem("Another plan clears the sets you typed. Choose it again to go on."); }
    addWorkout(e.target.value, values());
  };
  $("#late-save", d).onclick = async e => {
    const v = values(), start = new Date(`${v.date}T${v.time}`), length = Number(v.minutes.replace(",", ".").replace(/\s*min\w*$/i, ""));
    if (isNaN(start)) return problem("Please enter the date and the time.", $(v.date ? "#late-time" : "#late-date", d));
    if (start > new Date()) return problem("This date is in the future.", $("#late-date", d));
    if (!(length >= 1 && length <= 600)) return problem("How long did you train? Please enter the minutes, from 1 to 600.", $("#late-minutes", d));
    if (!checkSets(inputs.map((input, i) => ({input, name: baseName(steps[i].name), limit: Math.max(limitOf(steps[i]), (steps[i].history?.best || 0) * 4)})), confirmed)) return;
    const sets = inputs.map((x, i) => ({name: steps[i].name, block: plan.blocks[steps[i].block].name, weight: $(`[data-weight="${i}"]`, d).value.trim(), target: planned(steps[i]), sets: cleanSets(x.value), unit: steps[i].unit, per_side: steps[i].per_side})).filter(s => /\d/.test(s.sets));
    if (!sets.length) return problem("Please enter the sets of at least one exercise.", inputs[0]);
    e.target.disabled = true;
    try {
      const done = await api("workout", {plan: plan.name, start_ms: +start, total: Math.round(length * 60), blocks: [], sets, notes: v.notes, late: true});
      if (done.repeated) { e.target.disabled = false; return problem("There already is a workout of this plan at that time. Please change the time.", $("#late-time", d)); }
      closeDialog();
      await loadState();
      if (app.view === "history") await renderHistory();
      toast("Workout added.");
    } catch (error) { e.target.disabled = false; problem(error.message); }
  };
}

async function open(key) {
  const w = await api("workout?" + new URLSearchParams(key)), j = w.journal || {}, journal = app.state.settings.journal || w.journal;
  let block = null;
  const rows = w.sets.map((s, i) => {
    const head = s.block !== block ? `<tr><th colspan="2">${esc(s.block)}</th></tr>` : "";
    block = s.block;
    return `${head}<tr><td>${esc(s.name)}<br><span class="dim small">${esc(s.target)} ${esc(load(s.weight))}${s.per_side ? " per side" : ""}</span></td><td class="right"><input data-set="${i}" value="${esc(s.sets)}" aria-label="Sets of ${esc(s.name)}"></td></tr>`;
  }).join("");
  const d = openDialog(`<h2>${esc(w.plan)}</h2><p class="dim">${day(w.date)}, ${esc(w.start)}, ${clock(w.total)}</p>
    ${rows ? `<div class="list"><table>${rows}</table></div>` : `<p class="dim">No sets logged.</p>`}
    ${journal ? `<div class="row" style="gap:24px"><div><div class="label">Pain right after</div><div class="scale" id="pain">${scale("pick", j.pain)}</div></div><div><div class="label">A day later</div><div class="scale" id="pain24">${scale("pick", j.pain_24h)}</div></div></div>
      <p><input id="where" style="width:100%" value="${esc(j.where)}" placeholder="Where?" aria-label="Where did it hurt"></p><textarea id="notes" rows="3" placeholder="Notes" aria-label="Notes">${esc(j.notes)}</textarea>` : ""}
    ${w.blocks.length ? `<details style="margin-top:12px"><summary class="dim">Time per block</summary><table>${w.blocks.map(b => `<tr><td>${esc(b.name)}</td><td class="right">${clock(b.seconds)}</td></tr>`).join("")}</table></details>` : ""}
    <div class="buttons"><button class="primary" id="save">Save changes</button><button id="image">Story image</button><button data-do="close">Close</button><span class="grow"></span><button class="danger" id="delete">Delete</button></div>`, {guard: true}), confirmed = new Set();
  const refresh = async text => { await loadState(); await renderHistory(); toast(text); };
  $("#save", d).onclick = async e => {
    if (!checkSets($$("[data-set]", d).map(input => ({input, name: baseName(w.sets[input.dataset.set].name), limit: limitOf(w.sets[input.dataset.set]), needed: true})), confirmed)) return;
    e.target.disabled = true;
    try {
      await api("workout/update", {...key, sets: $$("[data-set]", d).map(x => x.value),
        journal: journal ? {pain: picked($("#pain", d)), pain_24h: picked($("#pain24", d)), where: $("#where", d).value, notes: $("#notes", d).value} : null});
      $("#dialog").close();
      await refresh("Workout updated.");
    } catch (error) { e.target.disabled = false; fail(error); }
  };
  $("#image", d).onclick = () => { if (mayClose()) storyDialog("workout", fromLog(w)); };
  $("#delete", d).onclick = async () => {
    if (!await ask("Delete this workout?", `${w.plan} on ${day(w.date)} is removed from the log. A backup is kept in the data folder.`, "Delete workout", {danger: true})) return open(key);
    try {
      await api("workout/delete", key);
      await loadState();
      await renderHistory();
      toast("Workout deleted.", {action: "Undo", run: async () => { await api("workout/restore", key); await loadState(); if (app.view === "history") await renderHistory(); toast("The workout is back."); }});
    } catch (error) { fail(error); }
  };
}
Object.assign(actions, {
  workout: el => open({date: el.dataset.date, start: el.dataset.start, plan: el.dataset.plan}),
  "add-workout": () => addWorkout(filter),
  "show-more"() { shown += 200; return renderHistory(); },
  story: () => storyDialog(),
});
