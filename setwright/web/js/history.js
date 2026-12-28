// The History view: every workout, with details, corrections and deletion.
import {$, $$, actions, api, app, ask, cached, clock, day, esc, fail, load, loadState, minutes, month, openDialog, picked, plural, scale, toast, DAYS, parseDay} from "./core.js";
import {icon} from "./icons.js";
import {fromLog, storyDialog} from "./story.js";

let filter = "", shown = 60;
export async function renderHistory() {
  const list = await cached("workouts");
  if (app.view !== "history") return;
  if (!list.length) { $("#view").innerHTML = `<div class="empty"><h1>No workouts yet</h1><p>They show up here once you finish your first one.</p><button class="primary" data-do="view" data-view="train">Start training</button></div>`; return; }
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
    <button data-do="story">${icon("image")}Story image</button><button class="quiet" data-do="open" data-what="data">${icon("open")}Data folder</button></div></div>
    <div>${groups.map(g => `<div class="month"><h2>${month(g.m)}</h2><span class="dim small">${plural(counts[g.m], "workout")}</span></div><div class="logs">${g.list.map(line).join("")}</div>`).join("")}</div>
    ${chosen.length > shown ? `<div class="row" style="justify-content:center"><button data-do="show-more">Show more (${chosen.length - shown})</button></div>` : ""}</div>`;
}
document.addEventListener("change", e => { if (e.target.id === "history-plan") { filter = e.target.value; shown = 60; renderHistory().catch(fail); } });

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
    <div class="buttons"><button class="primary" id="save">Save changes</button><button id="image">Story image</button><button data-do="close">Close</button><span class="grow"></span><button class="danger" id="delete">Delete</button></div>`);
  const refresh = async text => { await loadState(); await renderHistory(); toast(text); };
  $("#save", d).onclick = async e => {
    e.target.disabled = true;
    try {
      await api("workout/update", {...key, sets: $$("[data-set]", d).map(x => x.value),
        journal: journal ? {pain: picked($("#pain", d)), pain_24h: picked($("#pain24", d)), where: $("#where", d).value, notes: $("#notes", d).value} : null});
      $("#dialog").close();
      await refresh("Workout updated.");
    } catch (error) { e.target.disabled = false; fail(error); }
  };
  $("#image", d).onclick = () => storyDialog("workout", fromLog(w));
  $("#delete", d).onclick = async () => {
    if (!await ask("Delete this workout?", `${w.plan} on ${day(w.date)} is removed from the log. A backup is kept in the data folder.`, "Delete workout", {danger: true})) return;
    try { await api("workout/delete", key); await refresh("Workout deleted."); } catch (error) { fail(error); }
  };
}
Object.assign(actions, {
  workout: el => open({date: el.dataset.date, start: el.dataset.start, plan: el.dataset.plan}),
  "show-more"() { shown += 200; return renderHistory(); },
  story: () => storyDialog(),
});
