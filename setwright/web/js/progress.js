// The Progress view: time statistics and exercise history.
import {$, actions, ago, app, cached, clock, day, esc, hours, isoDay, load, memory, minutes, month, num, plural, unit, DAYS, MONTHS, parseDay} from "./core.js";
import {icon} from "./icons.js";
import {currentLadder} from "./story.js";

let tab = "overview", chosen = null, series = 0, search = "", group = null;
const tile = (label, value, below = "") => `<div class="tile"><div class="label">${label}</div><div class="num">${value}</div><div class="dim small">${below}</div></div>`;
const weight = w => w ? load(String(w)) : "no weight";
const amount = (v, u) => u === "sec" ? (v >= 7200 ? hours(v) : v >= 120 ? num(v / 60) + " min" : num(v) + " sec") : num(v, 0);
const trend = c => c == null ? `<span class="dim">too few</span>` : c > 0 ? `<span class="up">▲ ${c}%</span>` : c < 0 ? `<span class="down">▼ ${-c}%</span>` : `<span class="dim">steady</span>`;
function bars(data) {
  const max = Math.max(1, ...data.map(d => d.value));
  return `<div class="bars">${data.map(d => `<div data-tip="${esc(d.tip)}"><span>${d.value ? num(d.value, 0) : ""}</span><i style="height:${d.value / max * 84}%"></i></div>`).join("")}</div><div class="axis">${data.map(d => `<span>${d.label}</span>`).join("")}</div>`;
}

export async function renderProgress() {
  const [stats, data] = await Promise.all([cached("stats"), cached("exercises")]);
  if (app.view !== "progress") return;
  if (!stats.total.count) { $("#view").innerHTML = `<div class="empty"><h1>Nothing to show yet</h1><p>Your progress appears here after the first workout.</p></div>`; return; }
  const button = (id, label) => `<button data-do="tab" data-tab="${id}" class="${tab === id ? "on" : ""}" aria-pressed="${tab === id}">${label}</button>`;
  $("#view").innerHTML = `<div class="stack"><div class="row spread"><h1>Progress</h1><div class="row"><div class="segmented">${button("overview", "Overview")}${button("exercises", "Exercises")}${button("compare", "Compare")}</div><button data-do="story-recap">${icon("calendar")}Year in review</button><button data-do="story-totals">${icon("image")}Story image</button></div></div>${tab === "overview" ? overview(stats) : tab === "exercises" ? exercises(data) : compare(stats)}</div>`;
  if (tab === "compare") await showComparison();
}
function overview(s) {
  const t = s.total, tip = x => `${plural(x.count, "workout")}\n${hours(x.seconds)}\nAverage ${minutes(x.average)}`;
  return `<div class="tiles">${tile("Workouts", num(t.count, 0), "since " + day(t.first))}${tile("Time trained", hours(t.seconds), `average ${minutes(t.average)}`)}
      ${tile("Weeks in a row", s.streak, "with at least one workout")}${tile("This year", s.this_year.count, hours(s.this_year.seconds))}${tile("Last 30 days", s.days_30.count, hours(s.days_30.seconds))}${tile("Longest", minutes(t.longest.seconds), `${esc(t.longest.plan)}, ${day(t.longest.date)}`)}</div>
    <div class="card"><h2>Workouts per month</h2>${bars(s.months.map(m => ({value: m.count, label: m.month === 1 ? `<b>${m.year}</b>` : MONTHS[m.month - 1], tip: `${MONTHS[m.month - 1]} ${m.year}\n${tip(m)}`})))}</div>
    <div class="halves"><div class="card"><h2>Per year</h2>${bars(s.years.map(y => ({value: y.count, label: y.year, tip: `${y.year}\n${tip(y)}`})))}</div>
      <div class="card"><h2>Per weekday</h2>${bars(s.weekdays.map(d => ({value: d.count, label: DAYS[d.day], tip: `${DAYS[d.day]}\n${tip(d)}`})))}</div></div>
    <div class="halves"><div class="card scroll"><h2>Plans</h2><table><tr><th>Plan</th><th class="right">Workouts</th><th class="right">Average</th><th class="right">Last</th></tr>${s.plans.slice(0, 15).map(p => `<tr><td>${esc(p.name)}</td><td class="right">${p.count}</td><td class="right">${minutes(p.average)}</td><td class="right">${day(p.last)}</td></tr>`).join("")}</table></div>
      <div class="card scroll"><h2>Time per block</h2><table><tr><th>Block</th><th class="right">Planned</th><th class="right">Average</th><th class="right">Last</th></tr>${s.blocks.slice(0, 15).map(b => `<tr><td>${esc(b.block)}<br><span class="dim small">${esc(b.plan)}</span></td><td class="right">${esc(b.target)}</td><td class="right">${clock(b.average)}</td><td class="right">${clock(b.last_seconds)}</td></tr>`).join("")}</table></div></div>`;
}

// ---------- two points in time ----------
const POINTS = {first: "First workout", ago: "Days ago", date: "On a date", today: "Today"};
let points = {from: {kind: "first"}, to: {kind: "today"}, scope: "workout", ...memory("compare")}, asked = 0;
/** The day a side stands for, as the server wants it. */
function dayOf({kind, days, date}) {
  if (kind === "first" || kind === "today") return kind;
  if (kind === "date") return date;
  const d = new Date();
  d.setDate(d.getDate() - days);
  return isoDay(d);
}
function compare(stats) {
  const side = (name, title, kinds) => {
    const p = points[name];
    return `<div class="card"><h2>${title}</h2><div class="row" style="margin-top:12px"><div class="segmented" role="group" aria-label="${title}">${kinds.map(k => `<button data-do="point" data-side="${name}" data-kind="${k}" class="${p.kind === k ? "on" : ""}" aria-pressed="${p.kind === k}">${POINTS[k]}</button>`).join("")}</div>
      ${p.kind === "ago" ? `<label><input type="number" data-point="${name}" min="0" max="36500" value="${p.days}" style="width:100px" aria-label="Number of days"> days ago</label>` : p.kind === "date" ? `<input type="date" data-point="${name}" min="${stats.total.first}" max="${isoDay(new Date())}" value="${p.date}" aria-label="Date">` : ""}</div></div>`;
  };
  return `<div class="halves">${side("from", "Compare", ["first", "ago", "date"])}${side("to", "With", ["today", "ago", "date"])}</div><div id="comparison" class="stack" aria-live="polite"></div>`;
}
async function showComparison() {
  const mine = ++asked, box = $("#comparison");
  let content;
  try { content = comparison(await cached(`compare?from=${dayOf(points.from)}&to=${dayOf(points.to)}`)); } catch (e) { content = `<div class="note stop">${esc(e.message)}</div>`; }
  if (mine === asked && box.isConnected) box.innerHTML = content;
}
const span = days => days < 14 ? plural(days, "day") : days < 70 ? plural(Math.round(days / 7), "week") : days < 730 ? plural(Math.round(days / 30.44), "month") : `${num(days / 365.25)} years`;
const signed = (v, text) => `${v > 0 ? "+" : "−"}${text}`;
function changed({change: c, unit: u}) {
  if (!c) return `<span class="dim">new</span>`;
  const text = c.weight ? signed(c.weight, load(String(Math.abs(c.weight)))) : c.percent ? signed(c.percent, num(Math.abs(c.percent), 0) + "%") : c.trend === "same" ? "same" : "under 1%";
  return c.trend === "up" ? `<span class="up">▲ ${text}</span>` : c.trend === "down" ? `<span class="down">▼ ${text}</span>` : `<span class="dim">${text}</span>`;
}
function comparison(c) {
  if (!c.days) return `<div class="note">Both sides are the same training day. Choose two days that are further apart.</div>`;
  const facts = d => [d.seconds && ["Time", minutes(d.seconds)], d.sets && ["Sets", num(d.sets, 0)], d.reps && ["Reps", num(d.reps, 0)], d.holds && ["Hold time", amount(d.holds, "sec")]].filter(Boolean);
  const side = d => `<div class="card"><div class="label">${day(d.date)}, ${ago(d.date) === day(d.date) ? span(Math.round((new Date() - parseDay(d.date)) / 864e5)) + " ago" : ago(d.date)}</div><h2 class="side-title">${esc(d.plans.join(", ") || "Workout")}</h2>
    <div class="facts">${facts(d).map(([label, value]) => `<div><span>${label}</span><b>${value}</b></div>`).join("")}</div></div>`;
  const sets = v => v.length > 1 && v.every(x => x === v[0]) ? `${v.length} × ${num(v[0])}` : v.length > 6 ? `${v.length} sets, ${num(v.reduce((a, b) => a + b, 0))}` : v.map(x => num(x)).join(" / ");
  const state = (s, u) => `<b>${sets(s.sets)}${unit(u)}</b>${s.weight ? ` <span class="dim">at ${weight(s.weight)}</span>` : ""}<br><span class="dim small">${day(s.date)}</span>`;
  const list = rows => `<div class="scroll"><table><tr><th>Exercise</th><th class="right">Then</th><th class="right">Now</th><th class="right">Change</th></tr>${rows.map(r => `<tr class="click" tabindex="0" data-do="compared" data-key="${esc(r.key)}"><td>${esc(r.name)}${r.later && r.then ? `<br><span class="dim small">started later</span>` : ""}</td><td class="right">${r.then ? state(r.then, r.unit) : `<span class="dim">–</span>`}</td><td class="right">${state(r.now, r.unit)}</td><td class="right">${changed(r)}</td></tr>`).join("")}</table></div>`;
  const all = points.scope === "all", current = c.exercises.filter(r => all ? r.current : r.in_workout), past = all ? c.exercises.filter(r => !r.current) : [], steps = c.ladders.filter(l => l.up && (all || l.in_workout)), better = current.filter(r => r.change?.trend === "up").length, b = c.between;
  return `<div class="halves">${side(c.then)}${side(c.now)}</div>
    <div class="tiles">${tile("Time between", span(c.days), c.days < 14 ? "" : plural(c.days, "day"))}${tile("Workouts", num(b.workouts, 0), hours(b.seconds))}${tile("Sets", num(b.sets, 0))}${tile("Reps", num(b.reps, 0), "both sides counted")}${b.holds ? tile("Time held", amount(b.holds, "sec")) : ""}</div>
    ${steps.length ? `<div class="card"><h2>Progressions</h2><p class="dim small">New steps between the two days.</p><table>${steps.map(l => `<tr><td>${esc(l.name)}</td><td class="right">${l.then ? esc(l.then) : `<span class="dim">not started</span>`}</td><td class="right"><span class="up">→ ${esc(l.now)}</span></td></tr>`).join("")}</table></div>` : ""}
    <div class="card"><div class="row spread"><h2>Exercises</h2><div class="segmented" role="group" aria-label="Which exercises">${[["workout", "This workout"], ["all", "All exercises"]].map(([id, label]) => `<button data-do="compare-scope" data-scope="${id}" class="${points.scope === id ? "on" : ""}" aria-pressed="${points.scope === id}">${label}</button>`).join("")}</div></div><p class="dim small">${all ? "" : `The exercises of ${esc(c.now.plans.join(", ") || "the workout")} on ${day(c.now.date)}. `}All sets at the heaviest weight, from the last training up to each day. If one day has more sets, only the first ones that both have are compared. An exercise that was started later is compared with its own first training.${better ? ` ${better} of ${current.length} improved.` : ""}</p>${current.length ? list(current) : `<p class="dim">${all ? "No exercise was trained in the 30 days before the second day." : "Nothing to compare in this workout."}</p>`}</div>
    ${past.length ? `<details class="card"><summary>No longer trained (${past.length})</summary>${list(past)}</details>` : ""}`;
}
function setPoint(name, change) {
  points = {...points, [name]: {...points[name], ...change}};
  memory("compare", points);
}

function exercises(d) {
  if (!d.exercises.length) return `<div class="empty">No sets logged yet.</div>`;
  const recent = d.exercises.flatMap(x => x.series.slice(0, 1).map(s => ({x, s}))).filter(({x, s}) => s.change && parseDay(d.exercises.reduce((a, e) => e.last > a ? e.last : a, "")) - parseDay(x.last) < 90 * 864e5);
  const movers = (sign, title) => {
    const list = recent.filter(r => r.s.change * sign > 0).sort((a, b) => sign * (b.s.change - a.s.change)).slice(0, 6);
    return `<div class="card"><h2>${title}</h2><p class="dim small">First against latest workouts at the same weight, trained in the last 90 days.</p>${list.length ? `<table>${list.map(({x, s}) => `<tr class="click" tabindex="0" data-do="exercise" data-key="${esc(x.key)}"><td>${esc(x.name)}<br><span class="dim small">${weight(s.weight)}</span></td><td class="right">${num(s.start)} → ${num(s.recent)}${unit(x.unit)}</td><td class="right">${trend(s.change)}</td></tr>`).join("")}</table>` : `<p class="dim">None.</p>`}</div>`;
  };
  const open = d.totals.find(t => t.name === group);
  return `<div class="tiles">${tile("Reps", num(d.overall.reps, 0), "both sides counted")}${tile("Time held", hours(d.overall.seconds))}${tile("Sets", num(d.overall.sets, 0), `on ${plural(d.overall.days, "day")}`)}</div>
    ${d.totals.length ? `<div><h2>Totals per movement</h2><div class="tiles" style="margin-top:10px">${d.totals.map(t => `<button class="tile ${t === open ? "on" : ""}" data-do="group" data-name="${esc(t.name)}" aria-expanded="${t === open}"><div class="label">${esc(t.name)}</div><div class="num">${amount(t.sum, t.unit)}</div><div class="dim small">since ${month(t.first)}</div></button>`).join("")}</div></div>` : ""}
    ${open ? `<div class="card halves"><div><h2>${esc(open.name)} per year</h2>${bars(open.years.map(y => ({value: open.unit === "sec" ? y.sum / 60 : y.sum, label: y.year, tip: `${y.year}: ${amount(y.sum, open.unit)}`})))}</div>
      <div><table>${open.parts.slice(0, 12).map(p => `<tr class="click" tabindex="0" data-do="exercise" data-key="${esc(p.key)}"><td>${esc(p.name)}</td><td class="right">${amount(p.sum, open.unit)}</td><td class="right dim">${p.count}×</td></tr>`).join("")}</table></div></div>` : ""}
    <div id="detail">${detail(d.exercises.find(x => x.key === chosen))}</div>
    ${d.families.length ? `<div class="card"><div class="row spread"><h2>Progressions</h2><button class="quiet" data-do="open" data-what="progressions" title="Opens progressions.json">Customize</button></div>${d.families.map(f => ladder(f)).join("")}</div>` : ""}
    <div class="halves">${movers(1, "Getting stronger")}${movers(-1, "Losing ground")}</div>
    <div class="card"><div class="row spread"><h2>All exercises</h2><input id="search" type="search" value="${esc(search)}" placeholder="Search" aria-label="Search exercises"></div><div class="scroll" id="exercise-list">${table(d)}</div></div>`;
}
function ladder(f) {
  const {here} = currentLadder([f]);
  return `<div class="label">${esc(f.name)}</div><div class="chain">${f.steps.map(s => s.count ? `<button data-do="exercise" data-key="${esc(s.key)}" class="${s === here ? "fresh" : ""}"><b>${esc(s.name)}</b>best ${num(s.best)}${unit(s.unit)}${s.max_weight ? `, up to ${load(String(s.max_weight))}` : ""}<br>${s.count}×, last ${month(s.last)}</button>` : `<div><b>${esc(s.name)}</b>not yet</div>`).join("")}</div>`;
}
function table(d) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean), list = d.exercises.filter(x => words.every(w => x.name.toLowerCase().includes(w)));
  return list.length ? `<table><tr><th>Exercise</th><th class="right">Workouts</th><th class="right">Best</th><th class="right">Trend</th><th class="right">Last</th></tr>${list.slice(0, search ? 200 : 40).map(x => `<tr class="click" tabindex="0" data-do="exercise" data-key="${esc(x.key)}"><td>${esc(x.name)}</td><td class="right">${x.count}</td><td class="right">${num(x.series[0].best)}${unit(x.unit)}${x.series[0].weight ? ` <span class="dim">at ${weight(x.series[0].weight)}</span>` : ""}</td><td class="right">${trend(x.series[0].change)}</td><td class="right">${day(x.last)}</td></tr>`).join("")}</table>${!search && list.length > 40 ? `<p class="dim small" style="margin-top:10px">${list.length - 40} more, use the search.</p>` : ""}` : `<p class="dim">Nothing found.</p>`;
}
function detail(x) {
  if (!x) return "";
  const s = x.series[Math.min(series, x.series.length - 1)];
  return `<div class="card"><div class="row spread"><h2>${esc(x.name)}</h2><button data-do="close-exercise">Close</button></div>
    <p class="dim">${plural(x.count, "workout")} from ${day(x.first)} to ${day(x.last)}, ${amount(x.sum, x.unit)}${x.unit === "sec" ? "" : " reps"} in total${x.per_side ? " with both sides" : ""}</p>
    ${x.series.length > 1 ? `<div class="row">${x.series.map((v, i) => `<button data-do="series" data-n="${i}" class="${v === s ? "on" : ""}">${weight(v.weight)} (${v.count}×)</button>`).join("")}</div>` : ""}
    <div class="facts"><div><span>At the start</span><b>${num(s.start)}${unit(x.unit)}</b></div><div><span>Lately</span><b>${num(s.recent)}${unit(x.unit)}</b></div><div><span>Trend</span><b>${trend(s.change)}</b></div><div><span>Best, ${day(s.best_date)}</span><b>${num(s.best)}${unit(x.unit)}</b></div></div>
    <div class="chart">${chart(x, s)}</div><p class="dim small">Best set of each workout, ${weight(s.weight)}.</p></div>`;
}
function chart(x, s) {
  const p = s.points, W = 900, H = 250, l = 44, r = 14, t = 12, b = 28, time = iso => +parseDay(iso), from = time(p[0].date), to = time(p.at(-1).date), max = Math.max(...p.map(q => q.best)) * 1.1;
  const px = at => l + (from === to ? .5 : (at - from) / (to - from)) * (W - l - r), py = v => t + (1 - v / max) * (H - t - b), text = (at, y, s, anchor) => `<text x="${at}" y="${y}" text-anchor="${anchor}" font-size="12" fill="#a0a6b1">${s}</text>`;
  let svg = "";
  for (let i = 0; i <= 4; i++) svg += `<line x1="${l}" x2="${W - r}" y1="${py(max / 4 * i)}" y2="${py(max / 4 * i)}" stroke="#2a2e37"/>` + text(l - 7, py(max / 4 * i) + 4, num(max / 4 * i, max < 8 ? 1 : 0), "end");
  for (let y = +p[0].date.slice(0, 4) + 1; y <= +p.at(-1).date.slice(0, 4); y++) { const at = px(+new Date(y, 0, 1)); if (at > l + 90 && at < W - r - 90) svg += `<line x1="${at}" x2="${at}" y1="${t}" y2="${H - b}" stroke="#2a2e37" stroke-dasharray="3 4"/>` + text(at, H - 8, y, "middle"); }
  svg += text(l, H - 8, day(p[0].date), "start") + (p.length > 1 ? text(W - r, H - 8, day(p.at(-1).date), "end") : "");
  const dots = p.map(q => [px(time(q.date)).toFixed(1), py(q.best).toFixed(1), q]);
  svg += `<polyline fill="none" stroke="#8fd3f4" stroke-width="2" stroke-linejoin="round" points="${dots.map(([a, c]) => a + "," + c).join(" ")}"/>` + dots.map(([a, c, q]) => `<circle cx="${a}" cy="${c}" r="${p.length > 60 ? 2 : 4}" fill="#8fd3f4"/><circle cx="${a}" cy="${c}" r="9" fill="transparent" data-tip="${day(q.date)}\n${q.sets.map(v => num(v)).join(" / ")}${unit(x.unit)}"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Best set over time">${svg}</svg>`;
}
Object.assign(actions, {
  tab(el) { tab = el.dataset.tab; return renderProgress(); },
  group(el) { group = group === el.dataset.name ? null : el.dataset.name; return renderProgress(); },
  async exercise(el) { chosen = el.dataset.key; series = 0; await renderProgress(); $("#detail").scrollIntoView({block: "center"}); },
  point(el) {
    const {side, kind} = el.dataset, p = points[side];
    setPoint(side, {kind, days: p.days ?? 30, date: p.date || isoDay(new Date())});
    return renderProgress();
  },
  "compare-scope"(el) {
    points = {...points, scope: el.dataset.scope};
    memory("compare", points);
    return showComparison();
  },
  async compared(el) { tab = "exercises"; await actions.exercise(el); },
  "close-exercise"() { chosen = null; return renderProgress(); },
  series(el) { series = +el.dataset.n; return renderProgress(); },
});
document.addEventListener("input", async e => { if (e.target.id === "search") { search = e.target.value; const d = await cached("exercises"); $("#exercise-list").innerHTML = table(d); } });
document.addEventListener("change", e => {
  const name = e.target.dataset?.point, value = e.target.value;
  if (!name || !value || !e.target.validity.valid) return;
  setPoint(name, points[name].kind === "ago" ? {days: Math.round(+value)} : {date: value});
  showComparison();
});
