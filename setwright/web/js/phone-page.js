// The page on the phone. It shows what the app window on the PC reports and sends taps back. Nothing is stored here
// but the choices for sound and screen, so a lost connection never costs a set.
import {icon} from "./icons.js";
import {readResult} from "./results.js";
import {holdSounds, paceSounds, paceText, restSounds, silence, wakeAudio} from "./sound.js";

const $ = (selector, root = document) => root.querySelector(selector);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const key = location.pathname.split("/")[2];
const two = n => String(n).padStart(2, "0");
const clock = seconds => { const s = Math.max(0, Math.floor(seconds)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ":" + two(m) : m) + ":" + two(s % 60); };
const option = (name, value) => { try { if (value === undefined) return localStorage.getItem(name); localStorage.setItem(name, value); } catch { /* private mode */ } return null; };
const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };

let state = null, version = -1, linked = false, windowOpen = true, draft, chosen = null, seenResult = option("setwright-seen");
let sound = option("setwright-sound") === "on", awake = option("setwright-awake") !== "off", tones = [], planned = "", pending = false, asking = null, drawing = null;
let unread = null, sure = "", kept = {};  // unread: typed, but no number. kept: what was typed into a sheet that was closed

// ---------- connection ----------
async function call(path, body, signal) {
  const answer = await fetch(path, {method: body ? "POST" : "GET", headers: {"X-Setwright-Key": key}, body: body && JSON.stringify(body), signal, cache: "no-store"});
  if (answer.status === 403) { location.reload(); throw new Error("This link is no longer valid."); }
  const data = await answer.json();
  if (!answer.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
async function follow() {
  for (;;) {
    if (document.hidden) { await new Promise(resolve => document.addEventListener("visibilitychange", resolve, {once: true})); continue; }
    asking = new AbortController();
    const tooLong = setTimeout(() => asking.abort(), 25000);
    try {
      const answer = await call("/api/state?v=" + version, null, asking.signal);
      const fresh = answer.version !== version || !linked || answer.window !== windowOpen;
      linked = true;
      windowOpen = answer.window;
      if (answer.version !== version) take(answer);
      if (fresh) show();
    } catch {
      // Coming back from the lock screen ends the old question. That alone is no lost connection.
      if (!document.hidden && !asking.signal.aborted) { linked = false; show(); }
      await new Promise(resolve => setTimeout(resolve, linked ? 100 : 1500));
    } finally { clearTimeout(tooLong); }
  }
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { asking?.abort(); keepAwake(); tick(); } });

function take({version: number, state: next, age_ms: age}) {
  const now = Date.now() - age, at = t => t == null ? null : now - t, before = state;
  version = number;
  if (next?.running) {
    next.clock = {start: at(next.clock.start), stopped: at(next.clock.stopped)};
    if (next.rest) next.rest.start = at(next.rest.start);
    if (next.hold) next.hold.start = at(next.hold.start);
    if (next.pace) next.pace.start = at(next.pace.start);
  }
  state = next;
  pending = false;
  if (before?.at !== state?.at || before?.entry !== state?.entry) { draft = undefined; if (before?.at !== state?.at) unread = null; }
  if (before?.id !== state?.id) kept = {};
  if (!!before?.running !== !!state?.running && $("#sheet").open) $("#sheet").close();
  showStory();
  planSounds();
}
async function send(command) {
  try {
    await call("/api/do", command);
    return true;
  } catch (error) {
    pending = false;
    hint(error instanceof TypeError ? "No connection to your PC. Please try again." : error.message);
    show();
    return false;
  }
}
/** Buttons that move the workout on: blocked until the PC has answered, so a double tap does no harm. */
function step(name, extra = {}) {
  if (pending || !state?.running) return;
  pending = true;
  navigator.vibrate?.(20);
  send({do: name, at: state.at, ...extra});
  const mine = version;
  setTimeout(() => { if (pending && version === mine) { pending = false; show(); } }, 3000);
  show();
}

// ---------- sound and screen ----------
function planSounds() {
  const r = state?.running && state.rest, h = state?.running && state.hold, p = state?.running && state.pace, wanted = sound ? JSON.stringify([r && r.goal && r.start && [r.goal, Math.round(r.start / 300), r.before], h && [Math.round(h.start / 300), h.target], p && [Math.round(p.start / 300), p.phases]]) : "";
  if (wanted === planned) return;
  planned = wanted;
  silence(tones);
  if (!sound) return;
  if (r && r.goal && r.start) restSounds(r.goal - restSeconds(r), tones);
  if (h) holdSounds((h.start - Date.now()) / 1000, h.target, tones);
  if (p) paceSounds((p.start - Date.now()) / 1000, p.phases, tones);
}
// Browsers offer the wake lock only to encrypted pages. A tiny silent video that keeps playing does the same.
const video = $("#awake");
let lock = null;
async function keepAwake() {
  if (!awake || !state?.running) { video.pause(); lock?.release?.().catch(() => {}); lock = null; return; }
  if (navigator.wakeLock) { try { lock = await navigator.wakeLock.request("screen"); return; } catch { /* then the video */ } }
  if (video.paused) video.play().catch(() => {});
}
video.addEventListener("ended", () => { video.currentTime = 0; keepAwake(); });
// Mixes with music from other apps instead of stopping it, where the browser can do that.
try { if (navigator.audioSession) navigator.audioSession.type = "ambient"; } catch { /* older phones */ }
document.addEventListener("click", () => { if (sound) wakeAudio(); keepAwake(); });

// ---------- screen ----------
const restSeconds = r => (r.before + (r.start ? Date.now() - r.start : 0)) / 1000;
const entry = () => draft !== undefined ? draft : state.entry;
const word = () => state.seconds ? "sec" : "reps";

function show() {
  const offline = $("#offline");
  offline.hidden = linked && windowOpen;
  offline.textContent = !linked ? "No connection to your PC. Trying again …" : "Setwright is not open on your PC. Start it to go on.";
  if (!state) { if (linked) $("#view").innerHTML = "<p>Open Setwright on your PC to start.</p>"; return; }
  if (document.activeElement?.matches("main input")) return tick();  // do not take the keyboard away while typing
  const view = $("#view");
  view.className = "";
  $("#next").textContent = "";
  if (!state.running) idle(view);
  else if (state.done) {
    view.className = "message";
    view.innerHTML = `<h1>All done, well trained!</h1><p class="dim">The clock keeps running until you finish.</p>`;
    footer(`<button data-do="back">Back</button><button class="primary" data-do="finish">Finish workout</button>`);
  } else running(view);
  $("#where").textContent = !state.running ? "Setwright" : state.paused ? "Paused" : `${state.block} · ${state.i + 1} of ${state.n}`;
  $("#segments").innerHTML = state.running ? state.steps.map((_, i) => `<i class="${state.done || i < state.i ? "past" : i === state.i ? "here" : ""}"></i>`).join("") : "";
  tick();
}
const footer = content => { $("#actions").innerHTML = content; if (!linked || !windowOpen || pending) $("#actions").querySelectorAll("button").forEach(b => { b.disabled = true; }); };

function idle(view) {
  const plans = state.plans || [], result = state.saved && String(state.saved.id) !== seenResult && state.saved;
  if (result) {
    view.innerHTML = `<h1>${esc(result.title)}</h1><p>${esc(result.text)}</p>${result.warning ? `<div class="notes warn">${esc(result.warning)}</div>` : ""}
      ${result.goals.length ? `<div><p class="good">Goal reached</p><p>${result.goals.map(esc).join(", ")}</p></div>` : ""}${result.records.length ? `<div><p class="good">New best</p><p>${result.records.map(esc).join(", ")}</p></div>` : ""}`;
    return footer(`<button data-do="story">${icon("image")}Story image</button><button class="primary" data-do="result-seen">Done</button>`);
  }
  if (!plans.length) { view.innerHTML = `<p>No plan yet. Create one in Setwright on your PC.</p>`; return footer(""); }
  if (!plans.some(p => p.name === chosen)) chosen = plans.some(p => p.name === state.selected) ? state.selected : plans[0].name;
  view.innerHTML = `<h1>Ready to train?</h1><div class="plans">${plans.map(p => `<button data-do="choose" data-name="${esc(p.name)}" class="${p.name === chosen ? "on" : ""}" aria-pressed="${p.name === chosen}"><b>${esc(p.name)}</b><span class="dim small">${esc([p.exercises, p.last].filter(Boolean).join(" · "))}</span></button>`).join("")}</div>`;
  footer(`<button class="primary" data-do="start">${icon("play")}Start ${esc(chosen)}</button>`);
}
function running(view) {
  const s = state, results = (s.results || []).map(v => v ?? "–"), rest = s.type === "rest", resting = !!s.rest, dots = s.sets > 1 && s.sets <= 12 ? Array.from({length: s.sets}, (_, i) => `<i class="${i < s.set ? "done" : i === s.set ? "here" : ""}">${i < s.set ? esc(results[i] ?? "–") : i + 1}</i>`).join("") : "";
  const timer = s.hold ? `<section class="timer hold" id="timer"><div class="dim" id="timer-label"></div><div class="clock" id="timer-clock"></div><div class="bar"><i id="timer-bar"></i></div><div class="row"><button data-do="hold" data-on="">Stop hold timer</button></div></section>`
    : s.pace ? `<section class="timer hold" id="timer"><div class="dim" id="timer-label"></div><div class="clock" id="timer-clock"></div><div class="row"><button data-do="tempo" data-on="">Stop tempo</button></div></section>`
    : resting ? `<section class="timer" id="timer"><div class="dim" id="timer-label"></div><div class="clock" id="timer-clock"></div><div class="bar"><i id="timer-bar"></i></div>
      <div class="row">${s.rest.goal ? `<button data-do="rest-add" data-n="-15">−15</button><button data-do="rest-add" data-n="15">+15</button>` : ""}<button data-do="rest-stop">Stop</button></div></section>` : "";
  if (!rest) $("#next").innerHTML = s.next ? `Next: <b>${esc(s.next.name)}</b> <span class="dim">${esc([s.next.plan, s.next.load].filter(Boolean).join(", "))}</span>` : "Next: the end";
  if (rest) {
    view.innerHTML = `${timer || `<h1>${esc(s.name)}</h1>`}${s.notes ? `<div class="notes">${esc(s.notes)}</div>` : ""}${s.next ? `<div><p class="dim">Next</p><h1>${esc(s.next.name)}</h1><p class="target">${esc([s.next.plan, s.next.load].filter(Boolean).join(", "))}</p></div>` : ""}`;
  } else {
    view.innerHTML = `${timer}<div><h1>${esc(s.name)}</h1><div class="target">${esc(s.target)}${s.per_side ? " <small>per side</small>" : ""}</div></div>${s.notes ? `<p class="cue">${esc(s.notes)}</p>` : ""}
      ${s.sets > 1 ? `<div class="dots">${dots}<span>Set ${s.set + 1} of ${s.sets}</span></div>` : ""}
      <div class="entry"><button data-do="less" aria-label="One less">${icon("minus")}</button><label>Done (${word()})<input id="entry" inputmode="decimal" autocomplete="off" enterkeyhint="done" value="${esc(unread ?? entry() ?? "")}" placeholder="?"></label><button data-do="more" aria-label="One more">${icon("plus")}</button></div>
      <p class="good" id="hit"></p>
      <div class="pills">${s.can_hold && !s.hold ? `<button data-do="hold" data-on="1">${icon("history")}Start hold timer</button>` : ""}${s.tempo && !s.pace ? `<button data-do="tempo" data-on="1">${icon("tempo")}${esc(s.tempo)}</button>` : ""}<button data-do="weight">Weight: ${s.load ? esc(s.load) + (/^\s*\d+([.,]\d+)?\s*$/.test(s.load) ? " " + esc(s.unit) : "") : "none"}</button></div>
      <div class="stats">${[s.goal && ["Goal", s.goal.text], s.last && ["Last time", s.last.split(", ")[0]], s.best != null && ["Best", s.best]].filter(Boolean).map(([label, value]) => `<div><span>${label}</span><b>${esc(value)}</b></div>`).join("")}</div>
      ${s.ready ? `<p class="good small">Goal met several times in a row. Time for the next step.</p>` : ""}`;
  }
  footer(`<button data-do="back" aria-label="Back" ${s.i || s.set ? "" : "disabled"}>${icon("back")}</button><button class="primary" data-do="next">${rest ? "Go on" : s.sets > 1 ? `Set ${s.set + 1} done` : "Done"}</button>${rest ? "" : `<button data-do="skip">Skip</button>`}`);
  hit();
}
function hit() {
  const v = entry(), s = state;
  setText($("#hit"), v == null ? "" : [s.goal && v >= s.goal.value && "On goal", s.best != null && v > s.best && `New best (was ${s.best})`].filter(Boolean).join(" · "));
}
function tick() {
  if (!state?.running) { setText($("#total"), ""); return; }
  const {clock: c, rest: r, hold: h, pace: p} = state;
  setText($("#total"), clock(((c.stopped ?? Date.now()) - c.start) / 1000));
  const box = $("#timer");
  if (!box) return;
  if (p) {
    const t = (Date.now() - p.start) / 1000;
    setText($("#timer-label"), t < 0 ? "Get into position" : "Tempo");
    return setText($("#timer-clock"), t < 0 ? String(Math.ceil(-t)) : paceText(t, p.phases));
  }
  let label, text, part, over = false;
  if (h) {
    const t = (Date.now() - h.start) / 1000;
    over = t >= h.target;
    label = t < 0 ? "Get into position" : over ? "Target reached" : `Hold for ${h.target} sec`;
    text = t < 0 ? String(Math.ceil(-t)) : String(Math.floor(t));
    part = t / h.target;
  } else {
    const t = restSeconds(r);
    over = !!r.goal && !!r.start && t >= r.goal;
    label = over ? "Rest is over, go!" : !r.start ? "Rest paused" : r.label || "Rest";
    text = !r.goal ? clock(t) : t < r.goal ? clock(Math.ceil(r.goal - t)) : "+" + clock(t - r.goal);
    part = r.goal ? t / r.goal : 0;
  }
  if (over && !box.classList.contains("over") && box.dataset.ticked) navigator.vibrate?.([200, 100, 200]);
  box.dataset.ticked = "1";
  box.classList.toggle("over", over);
  setText($("#timer-label"), label);
  setText($("#timer-clock"), text);
  $("#timer-bar").style.width = Math.max(0, Math.min(100, part * 100)) + "%";
}
const hintBox = $("#hint");
let hintTimer = 0;
function hint(text) {
  const el = hintBox;
  (sheet.open ? sheet : document.body).append(el);  // an open sheet covers everything outside of it
  el.textContent = text;
  el.hidden = false;
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => { el.hidden = true; }, 4000);
}

// ---------- sheets ----------
const sheet = $("#sheet");
function openSheet(content) {
  sheet.innerHTML = content;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}
/** The PC draws the image. The sheet waits for an answer that is newer than the one from before the tap. */
function showStory(late = false) {
  const story = state?.saved?.story;
  if (!drawing || !late && (!story || story.at === drawing.before)) return;
  clearTimeout(drawing.timer);
  drawing = null;
  if (!sheet.open || !$("#story")) return;
  const problem = text => { const box = $("#story"); if (box) { box.className = "warn"; box.textContent = text; } };
  if (late || story.error) return problem(story?.error && !late ? story.error : "The PC did not answer. Please try again.");
  const image = new Image();
  image.alt = "Story image of this workout";
  image.onload = () => $("#story")?.replaceChildren(image, Object.assign(document.createElement("p"), {className: "dim", textContent: "Press and hold the image to save or share it."}));
  image.onerror = () => problem("The image did not load. Please try again.");
  image.src = `/i/${story.token}.png`;
}
sheet.addEventListener("click", e => { if (e.target === sheet) sheet.close(); });
const actions = {
  start: () => send({do: "start", plan: chosen}),
  choose(el) { chosen = el.dataset.name; show(); },
  "result-seen"() { seenResult = String(state.saved.id); option("setwright-seen", seenResult); show(); },
  async story() {
    clearTimeout(drawing?.timer);
    openSheet(`<div id="story" class="dim" role="status">Drawing …</div><div class="list"><button class="primary" data-do="close">Close</button></div>`);
    const mine = drawing = {before: state.saved?.story?.at, timer: setTimeout(() => showStory(true), 15000)};
    if (!await send({do: "story", id: state.saved?.id}) && drawing === mine) { clearTimeout(mine.timer); drawing = null; sheet.close(); }
  },
  next() {
    if (state.type === "rest") return step("next");
    if (unread !== null) return hint("Please enter one number, for example 12.");
    const v = entry() ?? null;
    if (state.limit && v > state.limit && sure !== state.at + v) { sure = state.at + v; return hint(`${v} ${word()}? Tap again if that is right.`); }
    step("next", {value: v});
    if (v === null && state.main) hint("This set was not logged, the field was empty.");
  },
  skip: () => step("skip"),
  back: () => step("back"),
  less: () => change(-1), more: () => change(1),
  hold: el => send({do: "hold", at: state.at, value: !!el.dataset.on}),
  tempo: el => send({do: "tempo", at: state.at, value: !!el.dataset.on}),
  "rest-add": el => send({do: "rest-add", value: +el.dataset.n}),
  "rest-stop": () => send({do: "rest-stop"}),
  close: () => sheet.close(),
  menu() {
    const on = state?.running;
    openSheet(`<div class="list">${on ? `<button data-do="overview">${icon("plans")}All exercises</button><button data-do="pause">${icon(state.paused ? "play" : "pause")}${state.paused ? "Resume workout" : "Pause workout"}</button><button data-do="note">${icon("note")}Write a note</button><button data-do="finish">${icon("flag")}Finish workout</button>` : state?.saved ? `<button data-do="story">${icon("image")}Story image of the last workout</button>` : ""}
      <button data-do="sound">${icon(sound ? "sound" : "mute")}Sound on this phone <b>${sound ? "On" : "Off"}</b></button><button data-do="awake">${icon("phone")}Keep screen on <b>${awake ? "On" : "Off"}</b></button><button class="primary" data-do="close">Close</button></div>
      <p class="dim small">Sounds need the ringer on and the screen unlocked. If the screen still turns off, set a longer auto-lock time in the phone's settings.</p>`);
  },
  sound() { sound = !sound; option("setwright-sound", sound ? "on" : "off"); if (sound) wakeAudio(); planned = ""; planSounds(); actions.menu(); },
  awake() { awake = !awake; option("setwright-awake", awake ? "on" : "off"); keepAwake(); actions.menu(); },
  pause() { send({do: "pause", value: !state.paused}); sheet.close(); },
  overview() {
    let block = null;
    openSheet(`<h2>${esc(state.plan)}</h2><div class="steps">${state.steps.map((s, i) => {
      const head = s.block !== block ? `<h3>${esc(s.block)}</h3>` : "";
      block = s.block;
      return `${head}<button data-do="jump" data-n="${i}" class="${i === state.i && !state.done ? "here" : i < state.i || state.done ? "past" : ""}"><span>${esc(s.name)}</span><span class="small">${s.result ? `<b class="good">${esc(s.result)}</b>` : esc([s.plan, s.load].filter(Boolean).join(", "))}</span></button>`;
    }).join("")}</div><div class="list"><button class="primary" data-do="close">Close</button></div>`);
    $(".steps .here", sheet)?.scrollIntoView({block: "center"});
  },
  jump(el) { send({do: "jump", value: +el.dataset.n}); sheet.close(); },
  weight() {
    openSheet(`<h2>Weight</h2><input class="field" id="weight" value="${esc(state.load)}" placeholder="none" autocomplete="off" inputmode="${/[^\d.,\s]/.test(state.load) ? "text" : "decimal"}" enterkeyhint="done" aria-label="Weight">
      <div class="row"><button data-do="close">Cancel</button><button class="primary" data-do="weight-save">Save</button></div>`);
    $("#weight").select();
  },
  "weight-save": el => sendAndClose(el, {do: "weight", at: state.at, value: $("#weight").value}),
  note() { openSheet(`<h2>Note</h2><textarea class="field" id="note" rows="3" maxlength="1500" placeholder="For example: left shoulder pulled" aria-label="Note">${esc(kept.note)}</textarea><div class="row"><button data-do="close">Cancel</button><button class="primary" data-do="note-save">Save</button></div>`); $("#note").focus(); },
  "note-save"(el) { const text = $("#note").value.trim(); kept.note = undefined; if (text && kept.notes != null) kept.notes += "\n" + text; return text ? sendAndClose(el, {do: "note", value: text}) : sheet.close(); },
  finish() {
    const sets = state.steps.filter(s => s.result), n = sets.length;
    openSheet(`<h2>Finish workout?</h2><p class="dim">${n ? `${n} ${n === 1 ? "exercise" : "exercises"} logged. You can correct results later on your PC.` : "No sets are logged yet."}</p>
      ${state.journal ? `<p id="pain-label">Pain right now (0 is none)</p><div class="scale" role="group" aria-labelledby="pain-label">${Array.from({length: 11}, (_, i) => `<button data-do="pain" data-n="${i}" class="${kept.pain === String(i) ? "on" : ""}">${i}</button>`).join("")}</div><input class="field" id="hurts" value="${esc(kept.hurts ?? state.where)}" placeholder="Where? For example: elbow" aria-label="Where does it hurt">` : ""}
      <textarea class="field" id="notes" rows="2" maxlength="1900" placeholder="Notes" aria-label="Notes">${esc(kept.notes ?? state.notes_taken)}</textarea>
      <div class="row"><button data-do="close">Keep training</button><button class="primary" data-do="save">${n ? "Save workout" : "Save anyway"}</button></div>${n ? "" : `<div class="row" style="margin-top:10px"><button data-do="discard">Discard workout</button></div>`}`);
  },
  pain(el) { const was = el.classList.contains("on"); sheet.querySelectorAll(".scale button").forEach(b => b.classList.remove("on")); el.classList.toggle("on", !was); kept.pain = was ? "" : el.dataset.n; },
  discard: el => sendAndClose(el, {do: "discard", id: state.id}),
  save: el => sendAndClose(el, {do: "finish", id: state.id, pain: $(".scale .on", sheet)?.dataset.n || "", where: $("#hurts")?.value || "", notes: $("#notes").value}),
};
/** What was typed stays on the screen until the PC has it. */
async function sendAndClose(button, command) {
  button.disabled = true;
  if (await send(command)) sheet.close(); else button.disabled = false;
}
function change(by) {
  unread = null;
  draft = Math.max(0, (entry() ?? state.fallback ?? 0) + by);
  $("#entry").value = draft;
  hit();
  clearTimeout(change.timer);
  const at = state.at, value = draft;
  change.timer = setTimeout(() => send({do: "entry", at, value}), 500);
}
document.addEventListener("click", e => {
  const el = e.target.closest("[data-do]");
  if (el && !el.disabled) actions[el.dataset.do](el);
});
$("#menu").dataset.do = "menu";
$("#menu").innerHTML = icon("more");
document.addEventListener("input", e => {
  if (["note", "notes", "hurts"].includes(e.target.id)) kept[e.target.id] = e.target.value;
  if (e.target.id !== "entry") return;
  const v = readResult(e.target.value);
  unread = v === undefined ? e.target.value : null;
  draft = v ?? null;
  hit();
});
document.addEventListener("focusout", e => { if (e.target.id === "entry") { if (draft !== undefined && draft !== state.entry) send({do: "entry", at: state.at, value: draft}); setTimeout(show, 0); } });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("#entry")) e.target.blur(); else if (e.key === "Enter" && e.target.id === "weight") $("[data-do=weight-save]", sheet).click(); });

setInterval(tick, 200);
follow();
