// Rest timer, hold timer and their sounds. Sounds are scheduled on the audio clock, so they are on time in a hidden window, too.
import {$, actions, app, clock, memory, setText} from "./core.js";
import {icon} from "./icons.js";
import {PACE_LIMIT, holdSounds, paceSounds, paceText, restSounds, silence} from "./sound.js";

export {paceName, wakeAudio} from "./sound.js";

let rest = memory("rest") || {goal: 120, start: null, before: 0, label: ""};
let sound = memory("sound") !== false;
let hold = null, pace = null, restTones = [], holdTones = [], paceTones = [], fallback = () => null;
export const useDefaultRest = f => { fallback = f; };
const defaultRest = () => fallback() || memory("rest-default") || 120;

const restSeconds = () => (rest.before + (rest.start ? Date.now() - rest.start : 0)) / 1000;
function planRestTones() {
  silence(restTones);
  if (sound && rest.goal && rest.start) restSounds(rest.goal - restSeconds(), restTones);
}
function changed() { memory("rest", rest); planRestTones(); tickRest(); app.touched(); }
export function startRest(seconds, label = "Rest") { rest = {goal: seconds, start: Date.now(), before: 0, label}; changed(); }
export function resetRest() { rest = {goal: defaultRest(), start: null, before: 0, label: ""}; changed(); }
export function toggleRest() {
  if (rest.start) rest = {...rest, before: rest.before + Date.now() - rest.start, start: null};
  else rest = {...rest, start: Date.now(), label: rest.label || "Rest"};
  changed();
}
export function stopwatch() { rest = {goal: null, start: Date.now(), before: 0, label: "Stopwatch"}; changed(); }
export function addRest(seconds) { if (rest.goal) { rest.goal = Math.max(5, rest.goal + seconds); changed(); } }
export function presetRest(seconds) { memory("rest-default", seconds); startRest(seconds); }

export const restCard = () => `<section class="card" id="rest" aria-label="Rest timer"><div class="around"><button class="quiet" data-do="rest-add" data-n="-15" title="15 seconds less">−15</button><span class="label" id="rest-label">Rest</span><button class="quiet" data-do="rest-add" data-n="15" title="15 seconds more">+15</button></div>
  <div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><circle cx="60" cy="60" r="54" pathLength="100"/></svg><div class="num big" id="t-rest">0:00</div></div>
  <div class="cells">${[60, 90, 120, 180].map((s, i) => `<button data-do="rest-preset" data-n="${s}" title="Rest ${s} seconds (${i + 1})">${s}</button>`).join("")}</div>
  <div class="cells three"><button data-do="rest-toggle" id="rest-toggle" title="Start or stop (P)">Start</button><button data-do="rest-reset" title="Reset (R)">Reset</button><button data-do="stopwatch" title="Count up (S)">Watch</button></div></section>`;

export function restText() {
  const t = restSeconds();
  return rest.goal == null ? clock(t) : t < rest.goal ? clock(Math.ceil(rest.goal - t)) : "+" + clock(t - rest.goal);
}
/** For the phone. */
export const timerState = () => ({rest: rest.start || rest.before ? {goal: rest.goal, start: rest.start, before: rest.before, label: rest.label} : null, hold, pace});
/** Another window took over: no sounds from here. */
export function sleepTimers() { silence(restTones); silence(holdTones); silence(paceTones); hold = pace = null; rest = {...rest, start: null}; tickHold(); }
export function wakeTimers() { rest = memory("rest") || {goal: 120, start: null, before: 0, label: ""}; planRestTones(); }
export const isHolding = () => !!hold;
export const isResting = () => !!rest.start && rest.goal != null;
export function tickRest() {
  const card = $("#rest");
  if (!card) return;
  const t = restSeconds(), running = !!rest.start, over = running && rest.goal != null && t >= rest.goal;
  setText($("#t-rest"), restText());
  setText($("#rest-label"), over ? "Rest is over, go!" : running ? rest.label : t ? "Paused" : "Rest timer");
  const left = rest.goal ? Math.max(0, 100 - t / rest.goal * 100) : 0;  // the ring empties
  card.style.setProperty("--p", over ? 100 : left.toFixed(1));
  $(".ring svg").classList.toggle("none", !over && left <= 0);
  card.classList.toggle("idle", !running);
  card.classList.toggle("over", over);
  const label = running ? "Stop" : t ? "Resume" : "Start";
  setText($("#rest-toggle"), label);
}

// ---------- hold timer: a countdown to get into position, a start tone and a double tone at the target ----------
/** Ends the hold timer and the tempo. */
export function stopHold() { silence(holdTones); silence(paceTones); hold = pace = null; tickHold(); app.touched(); }
export function toggleHold(target) {
  if (hold) return stopHold();
  stopHold();
  const lead = app.state.settings.hold_countdown;
  hold = {start: Date.now() + lead * 1000, target};
  if (sound) holdSounds(lead, target, holdTones);
  app.touched();
  tickHold();
}
// ---------- tempo: ticks for "3 sec down, 1 sec hold", or just one every second ----------
export const isPacing = () => !!pace;
function planPaceTones() {
  silence(paceTones);
  if (sound && pace) paceSounds((pace.start - Date.now()) / 1000, pace.phases, paceTones);
}
export function togglePace(phases) {
  if (pace) return stopHold();
  stopHold();
  pace = {start: Date.now() + app.state.settings.hold_countdown * 1000, phases: phases || null};
  planPaceTones();
  app.touched();
  tickHold();
}
export function tickHold() {
  if (pace && Date.now() - pace.start > PACE_LIMIT * 1000) return stopHold();
  const el = $("#hold"), button = $("#hold-toggle"), tempo = $("#tempo-toggle");
  if (!el) return;
  if (button) setText($("span", button), hold ? "Stop hold timer" : "Start hold timer");
  if (tempo) setText($("span", tempo), pace ? "Stop tempo" : tempo.dataset.label);
  if (pace) {
    const t = (Date.now() - pace.start) / 1000;
    setText(el, paceText(t, pace.phases));
    el.className = t < 0 ? "soon" : "run";
    return;
  }
  if (!hold) { setText(el, ""); return; }
  const t = (Date.now() - hold.start) / 1000;
  setText(el, t < 0 ? "in " + Math.ceil(-t) : `${Math.floor(t)} / ${hold.target}`);
  el.className = t < 0 ? "soon" : t >= hold.target ? "reached" : "run";
  if (t > hold.target + 300) stopHold();
}

export function showSound() {
  const b = $("#sound");
  b.title = sound ? "Sound on" : "Sound off";
  b.innerHTML = `${icon(sound ? "sound" : "mute")}<span>${b.title}</span>`;
  b.setAttribute("aria-pressed", sound);
}
Object.assign(actions, {
  "rest-preset": el => presetRest(+el.dataset.n), "rest-toggle": toggleRest, "rest-reset": resetRest, stopwatch,
  "rest-add": el => addRest(+el.dataset.n),
  sound() { sound = !sound; memory("sound", sound); if (sound) { planRestTones(); planPaceTones(); } else { silence(restTones); silence(holdTones); silence(paceTones); } showSound(); },
});
