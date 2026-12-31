// Year in review: one story image of a whole year, also as a short video. The numbers come from setwright/recap.py.
import {DAYS, MONTHS, load, num, parseDay} from "./core.js";
import {ACCENT, BOTTOM, GOOD, GREY, H, LEFT, RIGHT, W, WHITE, WIDTH, box, canvas, date, footer, held, metrics, translate, whole, write} from "./draw.js";
import {drawBurst, plan} from "./fireworks.js";

const CARD = "rgba(255,255,255,0.055)";
const amount = t => t.unit === "sec" ? held(t.sum) : whole(t.sum);
const top = list => list.indexOf(Math.max(...list));

/** The year as one band: a column per week, a row per weekday. The longer the training, the brighter the day. lit: only the days with training, otherwise the empty grid. */
function band(g, r, y, lit) {
  const start = new Date(r.year, 0, 1), first = (start.getDay() + 6) % 7, length = new Date(r.year, 1, 29).getMonth() === 1 ? 366 : 365;
  const cell = WIDTH / Math.ceil((first + length) / 7), most = Math.max(...Object.values(r.days)), dayOf = d => Math.round((d - start) / 864e5);
  const mark = (d, fill) => box(g, LEFT + Math.floor((first + d) / 7) * cell, y + ((first + d) % 7) * cell, cell - 3, cell - 3, 4, fill);
  const trained = new Map(Object.entries(r.days).map(([iso, seconds]) => [dayOf(parseDay(iso)), seconds]));
  for (let d = 0; d < length; d++) if (!lit || trained.has(d)) mark(d, lit ? `rgba(143,211,244,${.45 + .55 * trained.get(d) / most})` : "rgba(255,255,255,0.08)");
  if (!lit) MONTHS.forEach((name, m) => write(g, name, LEFT + Math.ceil((first + dayOf(new Date(r.year, m, 1))) / 7) * cell, y + 7 * cell + 24, {px: 21, color: GREY}));
  return y + 7 * cell + 24;
}
/** The movements of progressions.json: the two with the most reps and the longest hold time. Without them the exercises themselves. */
function movements(r) {
  const list = r.totals.length ? r.totals : r.exercises, by = unit => list.filter(t => t.unit === unit && t.sum).sort((a, b) => b.sum - a.sum);
  const reps = by("reps"), holds = by("sec").slice(0, Math.max(1, 3 - reps.length));
  return [...reps.slice(0, 3 - holds.length), ...holds];
}
/** [large text, small text] of one improvement. With more weight the reps are only the small print. */
function gain({then, now, unit}) {
  const what = unit === "sec" ? "seconds" : "reps";
  if ((now.weight || 0) > (then.weight || 0)) return [then.weight ? `${num(then.weight)} → ${load(String(now.weight))}` : `+ ${load(String(now.weight))}`, `now ${num(now.best)} ${what}`];
  return [`${num(then.best)} → ${num(now.best)}${unit === "sec" ? " s" : ""}`, now.weight ? `${what} at ${load(String(now.weight))}` : unit === "sec" ? "hold" : "reps"];
}
const ease = x => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
const SECONDS = 8;
/** {canvas, seconds, frame(t)}: frame paints the moment t in seconds, frame() the finished image. */
export function recapFilm(r) {
  const until = r.complete ? "" : `until ${date(parseDay(r.until), {day: "numeric", month: "long"})}`, s = r.sums, bursts = plan(r.months), layers = [];
  const [base, b] = canvas("Year in review");
  footer(b, "One firework per month, one spark per workout", "");
  /** Everything that appears at once is drawn once and only moved after that. */
  const layer = (at, draw, options) => {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const result = draw(c.getContext("2d"));
    layers.push({c, at, ...options});
    return result;
  };
  layer(0, g => {
    const light = g.createLinearGradient(0, 630, 0, 768);
    light.addColorStop(0, "#ffe2c2");
    light.addColorStop(.55, WHITE);
    write(g, r.year, LEFT - 8, 768, {w: 700, px: 190, spacing: -8, color: light});
    write(g, "My year", RIGHT, 716, {w: 600, px: 44, align: "right", spacing: -1});
    write(g, until || "in training", RIGHT, 764, {px: 34, color: GREY, align: "right"});
  }, {year: true});
  const numbers = part => [[whole(s.workouts * part), s.workouts === 1 ? "workout" : "workouts"], [whole(s.seconds / 3600 * part), "hours"], s.sets && [whole(s.sets * part), "sets"], s.reps && [whole(s.reps * part), "reps"]].filter(Boolean);
  let y = layer(.9, g => metrics(g, numbers(1), 806), {count: (g, part) => metrics(g, numbers(part), 806)}) + 32;
  const grid = y;
  y = layer(1.3, g => band(g, r, grid, false)) + 26;
  layer(1.6, g => band(g, r, grid, true), {sweep: 2.6});
  const month = top(r.months), facts = y;
  y = layer(3.4, g => metrics(g, [[r.streak, r.streak === 1 ? "week in a row" : "weeks in a row"], [MONTHS[month], "best month"], [DAYS[top(r.weekdays)], "favourite day"]], facts)) + 28;
  const tiles = movements(r), w = (WIDTH - 16 * (tiles.length - 1)) / tiles.length, row = y;
  tiles.forEach((t, i) => layer(3.8 + i * .15, g => {
    const x = LEFT + i * (w + 16);
    box(g, x, row, w, 118, 24, CARD);
    write(g, amount(t), x + 24, row + 58, {w: 650, px: 44, max: w - 48, spacing: -1.5});
    write(g, translate(t.name), x + 24, row + 94, {px: 24, color: GREY, max: w - 48});
  }));
  if (tiles.length) y += 118 + 16;
  // What got better: the first new step of a progression, then the exercises trained most often
  const rows = [...r.steps.slice(0, 1).map(p => ({name: translate(p.now), small: `after ${translate(p.then)}`, large: "New step", color: ACCENT})),
    ...r.progress.map(p => { const [large, small] = gain(p); return {name: translate(p.name), small, large, color: GOOD}; })].slice(0, Math.floor((BOTTOM - 48 - y) / 84));
  if (rows.length) layer(4.4, g => {
    box(g, LEFT, y, WIDTH, rows.length * 84, 24, CARD);
    rows.forEach((p, i) => {
      const line = y + i * 84;
      if (i) box(g, LEFT + 24, line, WIDTH - 48, 1.5, 0, "rgba(255,255,255,0.08)");
      const used = write(g, p.large, RIGHT - 24, line + 54, {w: 650, px: 36, align: "right", color: p.color, max: 400, spacing: -.5});
      write(g, p.name, LEFT + 24, line + 38, {w: 550, px: 30, color: WHITE, max: WIDTH - 48 - used - 28});
      write(g, p.small, LEFT + 24, line + 67, {px: 23, color: GREY, max: WIDTH - 48 - used - 28});
    });
  });
  const c = document.createElement("canvas"), g = c.getContext("2d");
  c.width = W;
  c.height = H;
  function frame(t = Infinity) {
    g.drawImage(base, 0, 0);
    bursts.filter(x => !x.front).forEach(x => drawBurst(g, x, t));
    for (const l of layers) {
      const p = l.year ? 1 : ease((t - l.at) / .7);
      if (p > 0) {
        g.globalAlpha = p;
        if (l.sweep) { const part = LEFT + WIDTH * Math.min(1, (t - l.at) / l.sweep); g.drawImage(l.c, 0, 0, part, H, 0, 0, part, H); }
        else if (l.count && t < l.at + 1.6) l.count(g, ease((t - l.at) / 1.6));
        else g.drawImage(l.c, 0, 26 * (1 - p));
        g.globalAlpha = 1;
      }
      if (l.year) bursts.filter(x => x.front).forEach(x => drawBurst(g, x, t));  // over the year, that gives depth
    }
  }
  frame();
  return {canvas: c, seconds: SECONDS, frame};
}
/** The year to look back on around New Year, otherwise null. */
export function recapSeason(now = new Date()) {
  const m = now.getMonth(), d = now.getDate();
  return m === 11 && d >= 20 ? now.getFullYear() : m === 0 && d <= 15 ? now.getFullYear() - 1 : null;
}
