// Start, navigation, keyboard and the regular clock.
import {$, $$, actions, api, app, fail, loadState, openDialog, toast} from "./core.js";
import {isDirty, leaveEditor, renderPlans} from "./editor.js";
import {icon} from "./icons.js";
import {introduce} from "./intro.js";
import {renderHistory} from "./history.js";
import {connectPhone} from "./phone.js";
import {renderProgress} from "./progress.js";
import {renderSettings} from "./settings.js";
import {storyDialog} from "./story.js";
import {presetRest, resetRest, showSound, stopwatch, toggleRest} from "./timers.js";
import {afterUpdate, showUpdate} from "./updates.js";
import {loadTrainExtras, refreshRunning, renderTrain, running, sendUnsaved, sleepTrain, tick, wakeTrain} from "./workout.js";

$$("[data-icon]").forEach(b => b.insertAdjacentHTML("afterbegin", icon(b.dataset.icon)));
const views = {train: () => { renderTrain(); return loadTrainExtras(); }, plans: renderPlans, history: renderHistory, progress: renderProgress, settings: renderSettings};
async function show(view, argument) {
  if (app.view === "plans" && (view !== "plans" || argument) && !await leaveEditor()) return;
  app.view = view;
  $$("[data-view]").forEach(b => { if (b.id !== "mini") { b.classList.toggle("on", b.dataset.view === view); b.toggleAttribute("aria-current", b.dataset.view === view); } });
  if (view !== "train") { $("#view").replaceChildren(); document.body.classList.remove("training"); }
  await views[view](argument);
  scrollTo(0, 0);
  tick();
}
/** After the plan file changed: read everything again and redraw. */
async function reload() {
  await loadState();
  refreshRunning();
  app.touched();
  if (!isDirty()) await views[app.view]();
}
app.changed = text => { toast(text); reload().catch(fail); };

Object.assign(actions, {
  view: el => show(el.dataset.view),
  "edit-plan": el => show("plans", el.dataset.name),
  open: el => api("open", {what: el.dataset.what}),
  "story-totals": () => storyDialog("totals"),
  "story-recap": () => storyDialog("recap"),
});
const run = (action, el) => { Promise.resolve().then(() => action(el)).catch(fail); };
document.addEventListener("click", e => {
  const el = e.target.closest("[data-do]");
  if (!el || el.disabled) return;
  if (app.view === "train" && e.detail) el.blur();  // so the space bar means "next" again
  run(actions[el.dataset.do], el);
});

const KEYS = {" ": "next", Enter: "next", ArrowRight: "next", ArrowLeft: "back", ArrowUp: "more", ArrowDown: "less", "+": "more", "-": "less", g: "pause", h: "hold", t: "tempo", n: "note",
  p: toggleRest, r: resetRest, s: stopwatch, 1: () => presetRest(60), 2: () => presetRest(90), 3: () => presetRest(120), 4: () => presetRest(180), "?": help};
function help() {
  const keys = [["Space, Enter, →", "Set done, next step"], ["←", "Back"], ["↑ ↓", "Change the result"], ["H", "Hold timer"], ["T", "Tempo ticks"], ["P", "Start or stop the rest timer"], ["R", "Reset the rest timer"], ["S", "Stopwatch"], ["1 2 3 4", "Rest 60, 90, 120, 180 seconds"], ["G", "Pause the workout"], ["N", "Write a note"], ["Ctrl S", "Save the plan in the editor"], ["Alt ↑ ↓", "Move a row in the editor"]];
  openDialog(`<h2>Keyboard</h2><table>${keys.map(([k, t]) => `<tr><td><kbd>${k}</kbd></td><td>${t}</td></tr>`).join("")}</table><div class="buttons"><button class="primary" data-do="close">Close</button></div>`);
}
document.addEventListener("keydown", e => {
  if (app.asleep || e.ctrlKey || e.altKey || e.metaKey || $("#dialog").open) return;
  const t = e.target, key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (t.matches("tr[data-do]") && (key === "Enter" || key === " ")) { e.preventDefault(); return run(actions[t.dataset.do], t); }
  if (app.view !== "train") return;
  if (t.id === "entry" || t.id === "load") {  // typing a result: Enter confirms it, arrows count
    if (key === "Enter" || key === " " && t.id === "entry") { e.preventDefault(); t.blur(); if (!e.repeat) run(actions.next); }
    if (t.id === "entry" && (key === "ArrowUp" || key === "ArrowDown")) { e.preventDefault(); run(actions[KEYS[key]]); }
    return;
  }
  if (t.matches("input, textarea, select") || t.matches("button") && (key === " " || key === "Enter")) return;
  const action = KEYS[key];
  if (!action || e.repeat && action !== "more" && action !== "less") return;
  e.preventDefault();
  run(typeof action === "string" ? actions[action] : action);
});

document.addEventListener("mousemove", e => {
  const el = e.target.closest?.("[data-tip]"), tip = $("#tip");
  if (!el) { if (tip.style.display !== "none") tip.style.display = "none"; return; }
  tip.textContent = el.dataset.tip;
  tip.style.display = "block";
  tip.style.transform = `translate(${Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8)}px, ${Math.max(8, e.clientY - tip.offsetHeight - 10)}px)`;
});
addEventListener("beforeunload", e => { if (isDirty()) e.preventDefault(); });

// Notices when the plan file was changed in Excel, and tells the program that this window is still open.
async function ping() {
  if (app.asleep) return;
  const {plan_version: found, update} = await api("ping");
  showUpdate(update);
  if (app.state && found !== app.state.plan_version && !isDirty()) { await reload(); toast("Plans reloaded."); }
}
addEventListener("focus", () => ping().catch(() => {}));
setInterval(() => ping().catch(() => {}), 15000);
setInterval(tick, 200);

// Only one window runs the workout. A new one takes over, so starting Setwright twice does no harm.
const takeOver = () => navigator.locks ? new Promise(done => {
  navigator.locks.request("setwright-main", {steal: true}, () => { done(); return new Promise(() => {}); }).catch(fallAsleep);
}) : Promise.resolve();
function fallAsleep() {
  app.asleep = true;
  sleepTrain();
  $("#asleep").showModal();
  if (!isDirty()) setTimeout(() => { if (app.asleep) window.close(); }, 400);  // where the browser allows it
}
$("#asleep").addEventListener("cancel", e => e.preventDefault());
actions["wake-up"] = async () => {
  await takeOver();
  app.asleep = false;
  $("#asleep").close();
  wakeTrain();
  await reload();
  connectPhone();
};

(async () => {
  await takeOver();
  wakeTrain();
  await loadState();
  showSound();
  refreshRunning();
  await show("train");
  connectPhone();
  if (running()) toast("Your workout is still running.");
  const problem = await sendUnsaved();
  if (problem) toast("An earlier workout is not saved yet: " + problem, {error: true});
  afterUpdate();
  if (app.state.first_start && !running()) introduce();
})().catch(fail);
