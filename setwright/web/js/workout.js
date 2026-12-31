// The Train view: choosing a plan, running a workout step by step, finishing and saving it.
import {$, $$, actions, ago, api, app, baseName, cleanSets, clock, closeDialog, day, esc, fail, goalReached, goalText, html, isNumber, isoDay, DAYS, load, loadState,
  memory, checkSets, minutes, num, openDialog, parseSets, problem, picked, planned, plural, scale, setText, toast, toNumber, unit, ask} from "./core.js";
import {addRest, isHolding, isPacing, isResting, paceName, resetRest, restCard, restText, sleepTimers, startRest, stopHold, tickHold, tickRest, timerState, toggleHold, togglePace, useDefaultRest, wakeAudio, wakeTimers} from "./timers.js";
import {icon} from "./icons.js";
import {readableSets, readResult} from "./results.js";
import {coachDialog} from "./coach.js";
import {recapSeason} from "./recap.js";
import {base64Of, storyDialog, workoutImage} from "./story.js";

let S = memory("session");  // the running workout, survives closing the window
let chosen = memory("plan"), chosenToday = false, wake = null, saved = null, finished = null, unread = false, sure = "";  // unread: the result field holds something that is no number
const openBlocks = new Set();
export const running = () => S;

const plans = () => app.state.plans;
const plan = () => plans().find(p => p.name === chosen) || plans()[0] || null;
const step = () => S.steps[S.i];
const isExercise = s => s && s.type === "exercise";
const keep = () => { if (S) S.last = Date.now(); memory("session", S); app.touched(); };
/** Another window took over, or this one is in charge again. */
export function sleepTrain() { S = null; sleepTimers(); keepAwake(false); }
export function wakeTrain() { S = memory("session"); wakeTimers(); if (S) keepAwake(true); }
useDefaultRest(() => S && !S.done && step().rest);

// Plans named after weekdays ("Mon Planche", "Beine (Di oder Do)") are preselected on their day.
const WEEKDAYS = [["Sun", "Sunday", "So", "Sonntag"], ["Mon", "Monday", "Mo", "Montag"], ["Tue", "Tuesday", "Di", "Dienstag"], ["Wed", "Wednesday", "Mi", "Mittwoch"],
  ["Thu", "Thursday", "Do", "Donnerstag"], ["Fri", "Friday", "Fr", "Freitag"], ["Sat", "Saturday", "Sa", "Samstag"]];
function chooseForToday() {
  if (chosenToday) return;
  chosenToday = true;
  const names = WEEKDAYS[new Date().getDay()];
  const match = plans().find(p => (p.name.match(/\p{L}+/gu) || []).some(w => names.includes(w)));
  if (match) chosen = match.name;
}

// ---------- time ----------
const activeMs = () => S ? (S.pausedAt ?? Date.now()) - S.start - S.pausedMs : 0;
const blockSeconds = b => S.blocks[b].seconds + (b === step().block ? (activeMs() - S.blockFrom) / 1000 : 0);
function closeBlock() {
  S.blocks[step().block].seconds += (activeMs() - S.blockFrom) / 1000;
  S.blockFrom = activeMs();
}
async function keepAwake(on) {
  try {
    if (on) wake = await navigator.wakeLock.request("screen");
    else { await wake?.release(); wake = null; }
  } catch { /* a comfort, not a must */ }
}
document.addEventListener("visibilitychange", () => { if (S && document.visibilityState === "visible") keepAwake(true); });

// ---------- a forgotten workout ----------
const IDLE = 60 * 60e3;  // nobody rests that long
const isForgotten = () => !!S && !S.pausedAt && Date.now() - (S.last ??= Date.now()) > IDLE + 1000 * Math.max(step().rest || 0, step().unit === "sec" ? step().value || 0 : 0);
/** The time since the last entry does not count. */
function dropIdle() {
  S.pausedMs += Date.now() - S.last;
  resetRest();
  keep();
}
let asking = false;
function askForgotten() {
  if (asking || $("#dialog").open || app.asleep || !isForgotten()) return;
  asking = true;
  const last = new Date(S.last), hours = Math.floor((Date.now() - S.last) / 36e5), time = `${String(last.getHours()).padStart(2, "0")}:${String(last.getMinutes()).padStart(2, "0")}`;
  let count = false, after = renderTrain;
  const d = openDialog(`<h2>Are you still training?</h2><p>Your workout <b>${esc(S.plan)}</b> is still running, but the last entry was ${ago(isoDay(last))} at ${time}, ${plural(hours, "hour")} ago.</p>
    <div class="buttons"><button class="primary" id="idle-finish">Finish it, up to ${time}</button><button data-do="close">Go on without the break</button><button class="quiet" id="idle-count">Count all of the time</button></div>`,
    {onClose: () => { asking = false; if (S) { if (count) keep(); else dropIdle(); after(); } }});
  $("#idle-finish", d).onclick = () => { after = () => { renderTrain(); finishDialog(); }; closeDialog(); };
  $("#idle-count", d).onclick = () => { count = true; closeDialog(); };
}

// ---------- running ----------
/** Higher than this is more likely a typing mistake than a record. */
const limitOf = s => { const known = Math.max(s.goal?.value || 0, s.value || 0, s.history?.best || 0), sec = s.unit === "sec"; return known ? Math.max(sec ? 600 : 60, known * 4) : sec ? 3600 : 200; };
/** Whether the result field can be logged. If not, it says why. */
function entryIsFine() {
  const s = step(), say = text => { const el = $("#hit"); if (el) { setText(el, text); el.className = "bad"; } $("#entry")?.focus(); $("#entry")?.select(); return false; };
  if (unread) return say(`Please enter one number, for example ${num(s.value || 12)}.`);
  const key = position() + ":" + S.entry;
  if (S.entry > limitOf(s) && sure !== key) { sure = key; return say(`${num(S.entry)}${unit(s.unit)}? Press “done” again if that is right.`); }
  return true;
}
function suggestion() {
  const s = step(), done = (S.values[S.i] || [])[S.set];
  if (done != null) return done;
  const mode = app.state.settings.prefill;
  if (mode === "empty") return null;
  if (mode === "last" && s.history) return s.history.last_sets[S.set] ?? s.history.last_sets.at(-1);
  const before = (S.values[S.i] || []).slice(0, S.set).filter(v => v != null);
  return before.length ? before.at(-1) : s.value;  // the set before says more than the plan
}
function start() {
  const p = plan();
  if (S || !p || !p.steps.length) return;
  S = {plan: p.name, infos: p.infos, steps: p.steps, blocks: p.blocks.map(b => ({...b, seconds: 0})), start: Date.now(), pausedAt: null, pausedMs: 0,
    i: 0, set: 0, blockFrom: 0, done: false, values: {}, weights: {}, notes: []};
  saved = null;
  S.entry = suggestion();
  wakeAudio();
  keepAwake(true);
  arrive();
  renderTrain();
}
function arrive() {  // at a new step: a rest step starts its timer
  resetRest();
  if (step().type === "rest" && step().rest) startRest(step().rest, step().name);
  keep();
}
function goTo(i, set = 0) {
  if (!S || i < 0 || i >= S.steps.length) return;
  stopHold();
  if (S.steps[i].block !== step().block) closeBlock();
  S.i = i;
  S.set = set;
  S.done = false;
  S.entry = isExercise(step()) ? suggestion() : null;
  arrive();
  renderTrain();
  $(".step.here")?.scrollIntoView({block: "nearest"});
}
function next(record = true, checked = false) {
  if (!S) return start();
  if (S.done) return finishDialog();
  const s = step();
  if (record && !checked && isExercise(s) && !entryIsFine()) return;
  stopHold();
  if (record && !checked && isExercise(s) && s.main && S.entry == null) toast(`${baseName(s.name)}: this set was not logged, the field was empty.`, {action: "Go back", run: back, time: 7000});
  if (record && isExercise(s) && S.entry != null) (S.values[S.i] ??= [])[S.set] = S.entry;
  if (record && isExercise(s) && S.set < s.sets - 1) {
    S.set++;
    S.entry = suggestion();
    if (s.rest) startRest(s.rest, "Rest between sets"); else resetRest();
    keep();
    renderTrain();
  } else if (S.i < S.steps.length - 1) {
    goTo(S.i + 1);
  } else {
    S.done = true;
    resetRest();
    keep();
    renderTrain();
  }
}
function back() {
  if (!S) return;
  if (S.done) S.done = false;
  else if (S.set > 0) S.set--;
  else if (S.i > 0) return goTo(S.i - 1, Math.max(0, S.steps[S.i - 1].sets - 1));
  stopHold();
  resetRest();
  S.entry = isExercise(step()) ? suggestion() : null;
  keep();
  renderTrain();
}
function pause() {
  if (!S) return;
  if (S.pausedAt) { S.pausedMs += Date.now() - S.pausedAt; S.pausedAt = null; } else S.pausedAt = Date.now();
  keep();
  renderTrain();
}
function change(by) {
  if (!S || S.done || !isExercise(step())) return;
  unread = false;
  S.entry = Math.max(0, (S.entry ?? step().value ?? 0) + by);
  keep();
  if ($("#entry")) $("#entry").value = S.entry;
  showHit();
}
function setWeight(text) {
  // The same exercise further down (the other sets of a superset) uses the new weight, too.
  const name = baseName(step().name), before = step().weight;
  text = text.replace(/(\d)\s*(?:kg|lbs?)\.?\s*$/i, "$1");
  S.steps.forEach((s, i) => { if (i >= S.i && isExercise(s) && baseName(s.name) === name && s.weight === before) S.weights[i] = text.trim(); });
  keep();
  showHit();
}
const weightOf = (s, i) => S.weights[i] ?? s.weight;
const sameWeight = (s, i) => toNumber(weightOf(s, i)) === toNumber(s.weight);
function hits() {
  const s = step(), v = S.entry, parts = [];
  if (v != null && s.main && s.goal && v >= s.goal.value) parts.push("On goal");
  if (v != null && s.history && sameWeight(s, S.i) && v > s.history.best) parts.push(`New best (was ${num(s.history.best)})`);
  return parts.join(" · ");
}
function showHit() {
  const el = $("#hit");
  if (!el) return;
  setText(el, hits());
  el.className = "good";
}

// ---------- screen ----------
export function renderTrain() {
  if (app.view !== "train" || app.asleep) return;
  unread = false;
  chooseForToday();
  const view = $("#view");
  document.body.classList.toggle("training", !!S);
  if (!S) {
    view.innerHTML = idleView();
  } else {
    if (!$(".train", view)) view.innerHTML = `<div class="train"><section class="card" id="time"></section><section class="card" id="now"></section><div class="side">${restCard()}<div id="steps"></div></div></div>`;
    html("#time", timeCard());
    html("#now", nowCard());
    $("#now").classList.toggle("resting", !S.done && step().type === "rest");
    html("#steps", stepList(S));
    if (!S.done && isExercise(step())) showHit();
  }
  tick();
}
const stable = p => p.steps.filter(s => isExercise(s) && s.main && s.streak >= 2);

const exercises = p => new Set(p.steps.filter(isExercise).map(s => baseName(s.name))).size;
const lastDone = name => { const w = (app.cache.workouts || []).find(x => x.plan === name); return w ? ago(w.date) + ", " + minutes(w.seconds) : "not done yet"; };
function idleView() {
  const p = plan(), j = app.state.journal, due = app.state.settings.journal && j.due, last = j.entries[0], limit = app.state.settings.pain_limit;
  if (!p) return `<div class="empty"><h1>No plan yet</h1><p>Create your first plan to start training.</p><button class="primary" data-do="view" data-view="plans">Create a plan</button></div>`;
  const pain = last ? Math.max(+last.pain || 0, +last.pain_24h || 0) : 0, up = [...new Set(stable(p).map(s => baseName(s.name)))], n = exercises(p), sets = p.steps.filter(isExercise).reduce((a, s) => a + s.sets, 0);
  return `<div class="stack">`
    + (due ? `<div class="note"><b>How does ${esc(due.where) || "your body"} feel a day after ${esc(due.plan)}?</b> <span class="dim">0 is no pain${due.pain !== "" ? `, right after it was ${esc(due.pain)}` : ""}.</span>
        <div class="scale">${scale("pain-24h", null)}<button class="wide" data-do="pain-24h" data-n="">Don't know</button></div></div>` : "")
    + (app.state.settings.journal && pain >= limit ? `<div class="note stop">Pain ${pain} of 10 after your last workout (${esc(last.plan)}, ${day(last.date)}${last.where ? ", " + esc(last.where) : ""}). Consider half the volume for what hurts, and see a doctor if it stays.</div>` : "")
    + `<div id="recap"></div>`
    + `<div class="row spread"><h1>${greeting()}</h1><div class="week" id="week" role="img"></div></div>
      <div class="picker" role="group" aria-label="Plans">${plans().map(x => `<button class="pick ${x === p ? "on" : ""}" data-do="choose" data-name="${esc(x.name)}" aria-pressed="${x === p}"><b>${esc(x.name)}</b>
        <span class="dim small" data-last="${esc(x.name)}">${app.cache.workouts ? lastDone(x.name) : "&nbsp;"}</span></button>`).join("")}</div>
      <section class="card hero"><div class="grow"><h2>${esc(p.name)}</h2><span class="dim">${plural(n, "exercise")}, ${plural(sets, "set")}${p.seconds >= 60 ? `, <span title="Estimated from the planned times of the blocks, or from sets, reps and rests">about ${minutes(p.seconds)}</span>` : ""}</span></div>
        <button class="quiet" data-do="edit-plan" data-name="${esc(p.name)}">${icon("note")}Edit plan</button><button class="primary large" data-do="next" title="Start ${esc(p.name)} (Space)" ${n ? "" : "disabled"}>${icon("play")}Start workout</button></section>`
    + `<div class="overview ${up.length || p.infos.length ? "" : "plain"}"><div>${stepList(p)}</div><aside>`
    + (up.length ? `<div class="note up"><h2>Ready for the next step</h2><ul>${up.map(x => `<li>${esc(x)}</li>`).join("")}</ul><span class="dim small">Goal met at least twice in a row.</span>
        <div class="row"><button data-do="edit-plan" data-name="${esc(p.name)}">Raise the target</button>${app.state.coach_ready ? `<button data-do="coach">Ask the coach</button>` : ""}</div></div>` : "")
    + (p.infos.length ? `<div class="note">${p.infos.map(i => `<p>${esc(i)}</p>`).join("")}</div>` : "")
    + `<span class="dim small">Press <kbd>?</kbd> for all keys.</span></aside></div></div>`;
}
const greeting = () => { const h = new Date().getHours(); return h < 5 ? "Late session?" : h < 12 ? "Good morning" : h < 18 ? "Ready to train?" : "Good evening"; };

const segments = () => `<div class="segments" title="Step ${S.i + 1} of ${S.steps.length}">${S.blocks.map((b, bi) => { const own = S.steps.map((s, i) => ({s, i})).filter(x => x.s.block === bi);
  return own.length ? `<div style="flex:${own.length}">${own.map(({i}) => `<i class="${S.done || i < S.i ? "past" : i === S.i ? "here" : ""}"></i>`).join("")}</div>` : ""; }).join("")}</div>`;
const timeCard = () => `<div class="topbar ${S.pausedAt ? "paused" : ""}"><div><div class="label ${S.pausedAt ? "paused-text" : ""}">${S.pausedAt ? "Paused" : esc(S.plan)}</div><div class="num" id="t-total"></div></div>
  <div class="grow"><div class="label">${esc(S.blocks[step().block].name)}${S.blocks[step().block].target ? `, planned ${esc(S.blocks[step().block].target)}` : ""}</div><div class="num" id="t-block"></div></div>
  <div class="row"><button data-do="pause" title="${S.pausedAt ? "Resume" : "Pause"} (G)">${icon(S.pausedAt ? "play" : "pause")}${S.pausedAt ? "Resume" : "Pause"}</button><button data-do="note" title="Write a note (N)">${icon("note")}Note${S.notes.length ? ` (${S.notes.length})` : ""}</button><button data-do="finish">${icon("flag")}Finish</button></div></div>${segments()}`;

function nowCard() {
  const s = step(), following = S.steps[S.i + 1], head = `<div class="label">${esc(S.blocks[s.block].name)} · step ${S.i + 1} of ${S.steps.length}</div>`;
  const foot = (next, label, skip) => `<div class="foot">${next ? `<div class="next">Next: ${next}</div>` : ""}<div class="row"><button data-do="back" title="Back (←)" ${S.i || S.set || S.done ? "" : "disabled"}>${icon("back")}Back</button><button class="primary large grow" data-do="next">${label} <kbd>Space</kbd></button>
    ${skip ? `<button data-do="skip" title="Go on without logging">Skip</button>` : ""}</div></div>`;
  const coming = following ? `<b>${esc(following.name)}</b> ${esc([following.type === "rest" ? "" : planned(following), load(following.weight)].filter(Boolean).join(", "))}` : "the end";
  if (S.done) return `${head}<div class="big">All done, well trained!</div><p class="dim">The clock keeps running until you finish.</p>${foot("", "Finish workout")}`;
  if (s.type === "rest") return `${head}<div class="big">${esc(s.name)}</div><div class="target">${s.rest ? s.rest + " sec" : ""}</div>${s.notes ? `<p class="cue">${esc(s.notes)}</p>` : ""}${foot(coming, "Go on")}`;
  const h = s.history, more = S.set < s.sets - 1, name = baseName(s.name), values = S.values[S.i] || [];
  const dots = s.sets > 1 ? `<div class="dots">${Array.from({length: s.sets}, (_, i) => `<i class="${i === S.set ? "here" : i < S.set ? "done" : ""}">${i < S.set && values[i] != null ? num(values[i]) : i < S.set ? "–" : i + 1}</i>`).join("")}<span>Set ${S.set + 1} of ${s.sets}</span></div>` : "";
  const stat = (label, value) => value ? `<div><span>${label}</span><b>${value}</b></div>` : "";
  return `${head}<div class="big">${esc(s.name)}</div><div class="target">${esc(s.target)}${s.per_side ? ` <span class="dim">per side</span>` : ""}</div>${s.notes ? `<p class="cue">${esc(s.notes)}</p>` : ""}${dots}
    <div class="row" style="margin-top:20px;gap:18px">${s.unit === "sec" && s.value ? `<button data-do="hold" id="hold-toggle" title="Hold timer (H)">${icon("history")}<span>Start hold timer</span></button>` : ""}<button data-do="tempo" id="tempo-toggle" data-label="${paceName(s.tempo)}" title="${s.tempo ? s.tempo.map(([phase, length]) => `${length} sec ${phase}`).join(", ") : "A tick every second"} (T)">${icon("tempo")}<span>${paceName(s.tempo)}</span></button><span id="hold"></span></div>
    <div class="entry"><div><label for="entry">Done${s.unit === "sec" ? " (sec)" : " (reps)"}</label><div class="stepper"><button data-do="less" aria-label="One less">${icon("minus")}</button>
      <input id="entry" inputmode="decimal" autocomplete="off" value="${S.entry ?? ""}" placeholder="?"><button data-do="more" aria-label="One more">${icon("plus")}</button></div></div>
      <div class="weight"><label for="load">Weight${isNumber(weightOf(s, S.i)) || !s.weight ? ` (${app.state.settings.weight_unit})` : ""}</label><input id="load" autocomplete="off" value="${esc(weightOf(s, S.i))}" placeholder="none"></div></div>
    <div id="hit"></div>
    <div class="stats">${stat("Goal", s.goal && s.main && esc(goalText(s)))}${h ? stat(`Last time, ${ago(h.last_date)}`, h.last_sets.map(v => num(v)).join(" / ")) + stat("Best", num(h.best) + unit(s.unit)) : ""}</div>
    ${h ? "" : `<p class="dim">First time ${esc(name)} at this weight</p>`}${s.streak >= 2 && s.main ? `<p class="good" style="margin-top:12px">Goal met ${s.streak} times in a row. Time for the next step.</p>` : ""}
    ${foot(more ? `<b>Set ${S.set + 2}</b>${s.rest ? ` after ${s.rest} sec rest` : ""}` : coming, s.sets > 1 ? `Set ${S.set + 1} done` : "Done", true)}`;
}

function stepList(q) {
  const live = q === S;
  return q.blocks.map((b, bi) => {
    const own = q.steps.map((s, i) => ({s, i})).filter(x => x.s.block === bi);
    if (!own.length) return "";
    const past = live && (S.done || own.at(-1).i < S.i), folded = past && !openBlocks.has(bi), active = live && !S.done && step().block === bi;
    const head = `<span class="grow">${past ? (folded ? "▸ " : "▾ ") : ""}${esc(b.name)}</span><span class="dim small">${esc(b.target)}</span><span class="num" data-block-time="${bi}"></span>`;
    return `<section class="block ${active ? "active" : ""}">` + (past ? `<button class="blockhead" data-do="fold" data-n="${bi}" aria-expanded="${!folded}">${head}</button>` : `<div class="blockhead">${head}</div>`)
      + (folded ? "" : (b.notes ? `<div class="step note-row"><span class="dim small">${esc(b.notes)}</span></div>` : "") + own.map(({s, i}) => stepRow(s, i, live)).join("")) + `</section>`;
  }).join("");
}
function stepRow(s, i, live) {
  const state = !live ? "" : i === S.i && !S.done ? "here" : i < S.i || S.done ? "past" : "", values = live && S.values[i] ? S.values[i].filter(v => v != null).map(v => num(v)).join(" / ") : "";
  const inner = `<span><b>${esc(s.name)}</b>${s.notes ? `<small>${esc(s.notes)}</small>` : ""}</span>
    <span class="plan">${values && live ? "" : s.type === "rest" ? (s.rest ? s.rest + " sec" : "") : esc(planned(s))}${values ? ` <b class="good">${values}</b>` : ""}</span><span class="load">${esc(load(live ? weightOf(s, i) : s.weight))}</span>`;
  return live ? `<button class="step ${s.type} ${state}" data-do="jump" data-n="${i}" ${state === "here" ? 'aria-current="step"' : ""}>${inner}</button>` : `<div class="step ${s.type}">${inner}</div>`;
}

export function tick() {
  const mini = $("#mini");
  mini.hidden = !S || app.view === "train";
  if (S) {
    const total = clock(activeMs() / 1000);
    if (!mini.hidden) setText(mini, `${total}${isResting() ? " · rest " + restText() : ""}`);
    document.title = `${total} · ${S.plan}`;
    if (app.view === "train") {
      setText($("#t-total"), total);
      setText($("#t-block"), clock(blockSeconds(step().block)));
      $$("[data-block-time]").forEach(el => { const t = blockSeconds(+el.dataset.blockTime); setText(el, t >= 1 ? clock(t) : ""); });
    }
  } else if (document.title !== "Setwright") document.title = "Setwright";
  tickRest();
  tickHold();
  askForgotten();
}

// Fills in what needs the workout list, after the page is already there.
actions["recap-hide"] = () => { memory("recap-seen", recapSeason()); html("#recap", ""); };
export async function loadTrainExtras() {
  const list = app.cache.workouts ??= await api("workouts");
  app.touched();
  if (S || app.view !== "train") return;
  $$("[data-last]").forEach(el => { const w = list.find(x => x.plan === el.dataset.last); el.textContent = w ? `${ago(w.date)}, ${minutes(w.seconds)}` : "not done yet"; });
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
  const today = isoDay(new Date()), trained = new Set(list.map(w => w.date)), from = isoDay(monday), n = list.filter(w => w.date >= from).length;
  const year = recapSeason();
  if (year && memory("recap-seen") !== year && list.some(w => w.date.startsWith(year + "-"))) html("#recap", `<div class="note row spread"><span><b>Your ${year} in review is ready.</b> <span class="dim">The whole year in one story image.</span></span><span class="row"><button class="primary" data-do="story-recap">${icon("image")}Show it</button><button class="quiet" data-do="recap-hide">Hide</button></span></div>`);
  html("#week", DAYS.map((name, i) => { const d = new Date(monday); d.setDate(d.getDate() + i); const iso = isoDay(d), done = trained.has(iso); return `<span class="${done ? "done" : ""} ${iso === today ? "today" : ""}"><i>${done ? icon("check") : ""}</i>${name}</span>`; }).join(""))
    .setAttribute("aria-label", `${plural(n, "workout")} this week`);
}

// ---------- notes ----------
function noteDialog() {
  if (!S) return;
  const about = S.done ? "" : baseName(step().name);
  const d = openDialog(`<h2>Note</h2><p class="dim">${about ? "About: " + esc(about) : "About the workout"}</p><textarea id="note" rows="3" placeholder="For example: left shoulder pulled in the first set"></textarea>
    <div class="buttons"><button class="primary" id="note-save">Save note</button><button data-do="close">Cancel</button></div>`, {guard: true});
  const save = () => { const t = $("#note").value.trim(); if (t) { S.notes.push((about ? about + ": " : "") + t); keep(); } closeDialog(); renderTrain(); };
  $("#note-save", d).onclick = save;
  $("#note", d).onkeydown = e => { if (e.key === "Enter" && e.ctrlKey) save(); };
  $("#note", d).focus();
}

// ---------- finishing ----------
function finishDialog() {
  if (!S) return;
  const journal = app.state.settings.journal, lastWhere = app.state.journal.entries.find(e => e.where)?.where || "";
  const rows = S.steps.map((s, i) => isExercise(s) ? `<tr><td>${esc(s.name)}<br><span class="dim small">${esc(planned(s))} ${esc(load(weightOf(s, i)))}</span></td>
    <td class="right"><input data-step="${i}" value="${esc(S.typed?.[i] ?? (S.values[i] || []).filter(v => v != null).join("/"))}" placeholder="not done" aria-label="Sets of ${esc(s.name)}"></td></tr>` : "").join("");
  const d = openDialog(`<h2>Finish workout?</h2><p class="dim">${esc(S.plan)}, ${clock(activeMs() / 1000)}. One value per set, separated by a slash. Empty means not done.</p><div class="list"><table>${rows}</table></div>
    ${journal ? `<div class="label">Pain right now (0 is none)</div><div class="scale" id="pain">${scale("pick", S.pain)}</div><p><input id="where" style="width:100%" value="${esc(S.where ?? lastWhere)}" placeholder="Where? For example: elbow" aria-label="Where does it hurt"></p>` : ""}
    <textarea id="notes" rows="2" placeholder="Notes" aria-label="Notes">${esc(S.notes.join("\n"))}</textarea>
    <div class="buttons"><button class="primary large" id="save">Save workout</button><button data-do="close">Keep training</button><span class="grow"></span><button class="danger" id="discard">Discard</button></div>`, {onClose: () => { if (S) { take(); keep(); renderTrain(); } }});
  const inputs = $$("input[data-step]", d), confirmed = new Set(), notes = $("#notes", d), pain = $("#pain", d), where = $("#where", d);  // they keep their values after the dialog was emptied
  /** Whatever was typed here belongs to the running workout, also if the dialog is closed again. */
  const take = () => {
    S.typed = {};
    for (const x of inputs) {
      if (x.value === x.defaultValue && !x.defaultValue.match(/[^\d./]/)) continue;
      if (!readableSets(x.value)) S.typed[x.dataset.step] = x.value;
      else S.values[x.dataset.step] = cleanSets(x.value).split("/").filter(Boolean).map(v => v === "-" ? null : parseFloat(v));
    }
    S.notes = notes.value.trim() ? [notes.value.trim()] : [];
    if (journal) { S.pain = picked(pain); S.where = where.value; }
    if (isExercise(step()) && !S.done) S.entry = suggestion();
  };
  $("#save", d).onclick = () => {
    if (!checkSets(inputs.map(input => ({input, name: baseName(S.steps[input.dataset.step].name), limit: limitOf(S.steps[input.dataset.step])})), confirmed)) return;
    if (!inputs.some(x => parseSets(x.value).length) && !confirmed.has("")) { confirmed.add(""); return problem("No sets are logged. Click “Save workout” again to save only the time, or choose “Discard”."); }
    $("#save", d).disabled = true;
    return finish($$("input[data-step]", d).map(input => ({i: +input.dataset.step, text: input.value})),
      {pain: $("#pain", d) ? picked($("#pain", d)) : "", where: $("#where", d)?.value || "", notes: $("#notes", d).value});
  };
  $("#discard", d).onclick = async () => {
    closeDialog();
    if (await ask("Discard this workout?", "Nothing of it will be saved.", "Discard", {danger: true})) end(); else finishDialog();
  };
}
/** results: [{i: step, text: "12/10/8"}], feedback: {pain, where, notes} */
async function finish(results, feedback) {
  if (isForgotten()) dropIdle();
  closeBlock();
  const sets = results.filter(x => /\d/.test(x.text)).map(({i, text}) => {
    const s = S.steps[i];
    return {step: s, same: sameWeight(s, i), values: parseSets(text), block: S.blocks[s.block].name, name: s.name, weight: weightOf(s, i), target: planned(s), sets: cleanSets(text), unit: s.unit, per_side: s.per_side};
  });
  const done = {plan: S.plan, start_ms: S.start, total: Math.round(activeMs() / 1000), blocks: S.blocks.filter(b => b.seconds >= 1).map(b => ({name: b.name, target: b.target, seconds: Math.round(b.seconds)})),
    sets: sets.map(({step: _, same, values, ...rest}) => rest), ...feedback};
  const reached = new Set(sets.filter(x => x.same && x.step.main && x.step.goal && goalReached(x.step.goal, x.values)).map(x => x.step));
  // In supersets every set is a step of its own, the goal counts when all of them reached it.
  const missed = new Set(S.steps.filter(s => isExercise(s) && s.main && s.goal && !reached.has(s)).map(s => baseName(s.name)));
  const goals = [...new Set([...reached].map(s => baseName(s.name)))].filter(n => !missed.has(n));
  const records = sets.filter(x => x.same && x.step.main && x.step.history && Math.max(...x.values, 0) > x.step.history.best)
    .map(x => ({name: baseName(x.name), value: Math.max(...x.values), before: x.step.history.best, unit: x.unit}));
  const again = [...new Set(sets.filter(x => goals.includes(baseName(x.name)) && x.step.streak >= 1).map(x => x.name))];
  // Kept until the server has confirmed it, so a workout cannot get lost.
  memory("unsaved", [...(memory("unsaved") || []), done]);
  const start = new Date(S.start), seconds = done.total, count = sets.reduce((a, x) => a + x.values.length, 0);
  end();
  const error = await sendUnsaved();
  saved = {id: +start, title: error ? "Not saved yet" : "Workout saved", text: `${done.plan}, ${clock(seconds)}, ${plural(count, "set")}`, goals, records: records.map(r => `${r.name} ${num(r.value)}`),
    warning: error ? "The workout is kept and will be saved at the next start of Setwright." : +done.pain >= app.state.settings.pain_limit ? `Pain ${done.pain} of 10. Consider half the volume next time for what hurts.` : ""};
  finished = {plan: done.plan, date: start, total: seconds, blocks: done.blocks, sets: done.sets, goals, records};
  app.touched();
  openDialog(`<h2>${error ? "Not saved yet" : "Workout saved"}</h2>${error ? `<div class="note stop">${esc(error)} The workout is kept and will be saved at the next start.</div>` : ""}
    <p>${esc(done.plan)}, <b>${clock(seconds)}</b>, ${plural(count, "set")}</p>
    ${+done.pain >= app.state.settings.pain_limit ? `<div class="note stop">Pain ${done.pain} of 10. Consider half the volume next time for what hurts.</div>` : ""}
    ${goals.length ? `<p class="good">Goal reached: ${goals.map(esc).join(", ")}</p>` : ""}${records.length ? `<p>New best: ${records.map(r => `${esc(r.name)} <b>${num(r.value)}</b> <span class="dim">(was ${num(r.before)})</span>`).join(", ")}</p>` : ""}
    <table>${done.blocks.map(b => `<tr><td>${esc(b.name)}</td><td class="right">${clock(b.seconds)}</td></tr>`).join("")}</table>
    <div class="buttons"><button class="primary" data-do="close">Done</button><button id="to-story">Story image</button>${again.length && app.state.coach_ready ? `<button id="to-coach">Ask the coach</button>` : ""}</div>`);
  $("#to-story").onclick = () => storyDialog("workout", finished);
  if ($("#to-coach")) $("#to-coach").onclick = () => coachDialog(done.plan, again);
}
function end() {
  stopHold();
  S = null;
  keep();
  openBlocks.clear();
  keepAwake(false);
  resetRest();
  renderTrain();
}
/** Sends finished workouts that are not confirmed yet. Returns the error text, or null. */
export async function sendUnsaved() {
  const waiting = memory("unsaved") || [];
  if (!waiting.length) return null;
  try {
    while (waiting.length) {
      const {start_ms: id} = waiting[0];
      await api("workout", waiting.shift());
      // Read again: another workout may have been finished in the meantime.
      const rest = (memory("unsaved") || []).filter(w => w.start_ms !== id);
      memory("unsaved", rest.length ? rest : null);
    }
  } catch (e) { return e.message; }
  try {  // the workouts are safe, whatever happens here
    await loadState();
    renderTrain();
    loadTrainExtras().catch(fail);
  } catch (e) { fail(e); }
  return null;
}
/** After the plan file was reloaded, a running workout gets the new comparison values. Its course stays as it is. */
export function refreshRunning() {
  const p = S && plans().find(x => x.name === S.plan);
  if (p) S.steps.forEach(s => { const fresh = p.steps.find(x => x.type === s.type && x.name === s.name && x.weight === s.weight); if (fresh) s.history = fresh.history; });
}

// ---------- the phone ----------
const position = () => `${S.start}:${S.i}:${S.set}:${S.done ? 1 : 0}`;
const brief = (s, i) => ({name: s.name, type: s.type, plan: s.type === "rest" ? (s.rest ? s.rest + " sec" : "") : planned(s), load: isExercise(s) ? load(i == null ? s.weight : weightOf(s, i)) : ""});
/** Everything the phone page shows. Times are absolute here and turned into ages on the way. */
export function snapshot() {
  if (!app.state) return null;
  if (!S) return {running: false, selected: plan()?.name, saved, plans: plans().filter(p => p.steps.length).map(p => ({name: p.name, exercises: plural(exercises(p), "exercise") + (p.seconds >= 60 ? `, about ${minutes(p.seconds)}` : ""), last: app.cache.workouts ? lastDone(p.name) : ""}))};
  const s = step(), exercise = isExercise(s), following = S.steps[S.i + 1], h = s.history, again = exercise && S.set < s.sets - 1;
  return {running: true, id: S.start, at: position(), plan: S.plan, done: S.done, paused: !!S.pausedAt, clock: {start: S.start + S.pausedMs, stopped: S.pausedAt},
    block: S.blocks[s.block].name, i: S.i, n: S.steps.length, type: s.type, name: s.name, target: s.type === "rest" ? "" : s.target, per_side: !!s.per_side, notes: s.notes || "", main: !!s.main, limit: exercise ? limitOf(s) : null,
    results: (S.values[S.i] || []).map(v => v == null ? null : num(v)), set: S.set, sets: s.sets || 1, entry: S.entry, fallback: s.value, seconds: s.unit === "sec", load: exercise ? weightOf(s, S.i) || "" : "", unit: app.state.settings.weight_unit,
    goal: exercise && s.main && s.goal ? {text: goalText(s), value: s.goal.value} : null, best: exercise && h && sameWeight(s, S.i) ? h.best : null,
    last: exercise && h ? `${h.last_sets.map(v => num(v)).join(" / ")}, ${ago(h.last_date)}` : "", ready: exercise && s.main && s.streak >= 2, can_hold: exercise && s.unit === "sec" && !!s.value, tempo: exercise ? paceName(s.tempo) : "",
    next: S.done ? null : again ? {name: `Set ${S.set + 2} of ${s.sets}`, plan: s.target, load: load(weightOf(s, S.i)), type: "set"} : following ? brief(following, S.i + 1) : null,
    steps: S.steps.map((x, i) => ({...brief(x, i), block: S.blocks[x.block].name, result: (S.values[i] || []).filter(v => v != null).map(v => num(v)).join(" / ")})),
    journal: app.state.settings.journal, where: app.state.journal.entries.find(e => e.where)?.where || "", notes_taken: S.notes.join("\n"), ...timerState()};
}
/** Draws the story image of the workout that was just finished and hands it to the phone. */
async function storyForPhone(id) {
  const mine = saved;
  if (!mine || mine.id !== id) return;
  let story;
  try { story = await api("phone/image", {png: await base64Of((await workoutImage(finished)).canvas)}); } catch (e) { story = {error: e.message || "That did not work."}; }
  mine.story = {...story, at: Date.now()};  // "at" makes every answer a new one, also the same error twice
  app.touched();
}
/** A tap on the phone. "at" says what the phone was showing: a late or repeated tap must not log the next set as well. */
export function remote(c) {
  if (c.do === "start") {
    if (S || !plans().some(p => p.name === c.plan && p.steps.length)) return;
    chosen = c.plan;
    memory("plan", chosen);
    if (app.view !== "train") toast(`${c.plan} was started on your phone.`);
    return start();
  }
  if (c.do === "story") return storyForPhone(c.id);
  if (!S) return;
  if (isForgotten()) dropIdle();
  const here = c.at === position(), value = c.value;
  const result = v => { if (isExercise(step()) && !S.done && (v === null || Number.isFinite(v) && v >= 0 && v < 1e5)) S.entry = v; };
  switch (c.do) {
    case "next": case "skip":
      if (!here || S.done) return;
      if (c.do === "next" && value !== undefined) result(value);
      return next(c.do === "next", true);
    case "back": return here ? back() : undefined;
    case "entry": if (here) { result(value); keep(); renderTrain(); } return;
    case "weight": if (here && isExercise(step()) && !S.done && typeof value === "string") { setWeight(value.slice(0, 40)); renderTrain(); } return;
    case "pause": return !!S.pausedAt === !!value ? undefined : pause();
    case "hold": return isHolding() === !!value || value && !here ? undefined : actions.hold();
    case "tempo": return isPacing() === !!value || value && !here ? undefined : actions.tempo();
    case "rest-add": return Number.isFinite(value) && Math.abs(value) <= 60 ? addRest(value) : undefined;
    case "rest-stop": return resetRest();
    case "jump": return Number.isInteger(value) ? goTo(value) : undefined;
    case "note": if (typeof value === "string" && value.trim()) { S.notes.push((S.done ? "" : baseName(step().name) + ": ") + value.trim()); keep(); renderTrain(); } return;
    case "discard":  // offered on the phone only if nothing was logged
      if (c.id !== S.start || S.steps.some((_, i) => (S.values[i] || []).some(v => v != null))) return;
      closeDialog();
      return end();
    case "finish":
      if (c.id !== S.start) return;
      return finish(S.steps.map((s, i) => ({i, text: isExercise(s) ? (S.values[i] || []).filter(v => v != null).join("/") : ""})),
        {pain: /^(10|\d)$/.test(c.pain) ? c.pain : "", where: String(c.where || ""), notes: String(c.notes || "")});
  }
}

Object.assign(actions, {
  next: () => next(), skip: () => next(false), back, pause, less: () => change(-1), more: () => change(1), note: noteDialog, finish: finishDialog,
  hold: () => { if (S && !S.done && isExercise(step()) && step().unit === "sec" && step().value) toggleHold(step().value); },
  tempo: () => { if (S && !S.done && isExercise(step())) togglePace(step().tempo); },
  jump: el => goTo(+el.dataset.n),
  fold(el) { const n = +el.dataset.n; if (!openBlocks.delete(n)) openBlocks.add(n); renderTrain(); },
  choose(el) { chosen = el.dataset.name; memory("plan", chosen); renderTrain(); loadTrainExtras().catch(fail); },
  coach: () => { const p = plan(); coachDialog(p.name, [...new Set(stable(p).map(s => s.name))]); },
  async "pain-24h"(el) {
    const due = app.state.journal.due;
    await api("pain", {date: due.date, start: due.start, plan: due.plan, value: el.dataset.n});
    await loadState();
    renderTrain();
    loadTrainExtras().catch(fail);
    toast("Thanks, noted.");
  },
});
document.addEventListener("input", e => {
  if (!S || S.done) return;
  if (e.target.id === "entry") { const v = readResult(e.target.value); unread = v === undefined; S.entry = v ?? null; keep(); showHit(); }
  if (e.target.id === "load") setWeight(e.target.value);
});
