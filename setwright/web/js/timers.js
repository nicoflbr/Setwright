// Rest timer, hold timer and their sounds. Sounds are scheduled on the audio clock, so they are on time in a hidden window, too.
import {$, actions, app, clock, memory, setText} from "./core.js";

let rest = memory("rest") || {goal: 120, start: null, before: 0, label: ""};
let sound = memory("sound") !== false;
let hold = null, context = null, restTones = [], holdTones = [], fallback = () => null;
export const useDefaultRest = f => { fallback = f; };
const defaultRest = () => fallback() || memory("rest-default") || 120;

export function wakeAudio() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") context.resume();
  } catch { context = null; }
  return context;
}
function tone(at, length, pitch, volume, list) {
  const o = context.createOscillator(), g = context.createGain();
  o.frequency.value = pitch;
  o.connect(g).connect(context.destination);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(volume, at + .01);
  g.gain.setValueAtTime(volume, at + length - .03);
  g.gain.linearRampToValueAtTime(0, at + length);
  o.start(at);
  o.stop(at + length + .02);
  list.push(o);
}
const silence = list => { list.forEach(o => { try { o.stop(); } catch { /* already over */ } }); list.length = 0; };

const restSeconds = () => (rest.before + (rest.start ? Date.now() - rest.start : 0)) / 1000;
function planRestTones() {
  silence(restTones);
  if (!sound || !rest.goal || !rest.start || !wakeAudio()) return;
  const left = rest.goal - restSeconds();
  if (left <= 0) return;
  const end = context.currentTime + left;
  for (const n of [3, 2, 1]) if (left > n) tone(end - n, .12, 660, .2, restTones);
  tone(end, .7, 990, .35, restTones);
}
function changed() { memory("rest", rest); planRestTones(); tickRest(); }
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

export const restCard = () => `<section class="card" id="rest" aria-label="Rest timer"><div class="row spread"><span class="label" id="rest-label">Rest</span>
    <span class="row"><button class="quiet" data-do="rest-add" data-n="-15" title="15 seconds less">−15</button><button class="quiet" data-do="rest-add" data-n="15" title="15 seconds more">+15</button></span></div>
  <div class="num big" id="t-rest">0:00</div><div class="bar"><i id="rest-bar"></i></div>
  <div class="cells">${[60, 90, 120, 180].map((s, i) => `<button data-do="rest-preset" data-n="${s}">${s} <kbd>${i + 1}</kbd></button>`).join("")}</div>
  <div class="cells"><button data-do="rest-toggle" id="rest-toggle">Start</button><button data-do="rest-reset">Reset <kbd>R</kbd></button><button data-do="stopwatch" title="Count up">Watch <kbd>S</kbd></button></div></section>`;

export function restText() {
  const t = restSeconds();
  return rest.goal == null ? clock(t) : t < rest.goal ? clock(Math.ceil(rest.goal - t)) : "+" + clock(t - rest.goal);
}
export const isResting = () => !!rest.start && rest.goal != null;
export function tickRest() {
  const card = $("#rest");
  if (!card) return;
  const t = restSeconds(), running = !!rest.start, over = running && rest.goal != null && t >= rest.goal;
  setText($("#t-rest"), restText());
  setText($("#rest-label"), over ? "Rest is over, go!" : running ? rest.label : t ? "Paused" : "Rest timer");
  $("#rest-bar").style.width = rest.goal ? Math.min(100, t / rest.goal * 100) + "%" : "0";
  card.classList.toggle("idle", !running);
  card.classList.toggle("over", over);
  const label = running ? "Stop" : t ? "Resume" : "Start";
  if ($("#rest-toggle").dataset.label !== label) { $("#rest-toggle").dataset.label = label; $("#rest-toggle").innerHTML = label + " <kbd>P</kbd>"; }
}

// ---------- hold timer: a countdown to get into position, a start tone and a double tone at the target ----------
export function stopHold() { silence(holdTones); hold = null; tickHold(); }
export function toggleHold(target) {
  if (hold) return stopHold();
  const lead = app.state.settings.hold_countdown;
  hold = {start: Date.now() + lead * 1000, target};
  if (sound && wakeAudio()) {
    const t = context.currentTime + lead;
    for (const n of [3, 2, 1]) if (lead >= n) tone(t - n, .12, 660, .2, holdTones);
    tone(t, .45, 880, .35, holdTones);
    tone(t + target, .25, 1320, .4, holdTones);
    tone(t + target + .35, .45, 1320, .4, holdTones);
  }
  tickHold();
}
export function tickHold() {
  const el = $("#hold"), button = $("#hold-toggle");
  if (!el || !button) return;
  setText($("span", button), hold ? "Stop hold timer" : "Start hold timer");
  if (!hold) { setText(el, ""); return; }
  const t = (Date.now() - hold.start) / 1000;
  setText(el, t < 0 ? "in " + Math.ceil(-t) : `${Math.floor(t)} / ${hold.target}`);
  el.className = t < 0 ? "soon" : t >= hold.target ? "reached" : "run";
  if (t > hold.target + 300) stopHold();
}

export function showSound() {
  const b = $("#sound");
  b.textContent = sound ? "Sound on" : "Sound off";
  b.setAttribute("aria-pressed", sound);
}
Object.assign(actions, {
  "rest-preset": el => presetRest(+el.dataset.n), "rest-toggle": toggleRest, "rest-reset": resetRest, stopwatch,
  "rest-add": el => addRest(+el.dataset.n),
  sound() { sound = !sound; memory("sound", sound); if (sound) planRestTones(); else { silence(restTones); silence(holdTones); } showSound(); },
});
if (rest.start) planRestTones();
