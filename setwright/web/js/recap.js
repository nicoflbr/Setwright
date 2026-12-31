// Year in review: one story image of a whole year. The numbers come from setwright/recap.py.
import {DAYS, MONTHS, load, num, parseDay} from "./core.js";
import {ACCENT, BOTTOM, GOOD, GREY, LEFT, RIGHT, WHITE, WIDTH, box, canvas, date, footer, held, metrics, translate, whole, write} from "./draw.js";

const CARD = "rgba(255,255,255,0.055)", TONES = ["143,211,244", "245,245,245", "95,169,214"];
const amount = t => t.unit === "sec" ? held(t.sum) : whole(t.sum);
const top = list => list.indexOf(Math.max(...list));

/** Fireworks: one burst per month with one spark per workout. The more workouts, the larger it is. */
function burst(g, x, y, count, max, month) {
  const size = 40 + 44 * Math.sqrt(count / max), tone = TONES[month % 3], glow = g.createRadialGradient(x, y, 0, x, y, size * 1.4);
  glow.addColorStop(0, `rgba(${tone},0.24)`);
  glow.addColorStop(1, `rgba(${tone},0)`);
  g.fillStyle = glow;
  g.fillRect(x - size * 1.4, y - size * 1.4, size * 2.8, size * 2.8);
  g.lineCap = "round";
  g.lineWidth = 3;
  for (let i = 0; i < count; i++) {
    const a = month * .7 + i / count * 2 * Math.PI, far = size * (count > 9 && i % 2 ? .66 : 1), dx = Math.cos(a) * far, dy = Math.sin(a) * far, drop = far * .1;
    const ray = g.createLinearGradient(x, y, x + dx, y + dy + drop);
    ray.addColorStop(.15, `rgba(${tone},0)`);
    ray.addColorStop(1, `rgba(${tone},0.95)`);
    g.strokeStyle = ray;
    g.beginPath();
    g.moveTo(x + dx * .15, y + dy * .15);
    g.quadraticCurveTo(x + dx * .6, y + dy * .6, x + dx, y + dy + drop);
    g.stroke();
    g.beginPath();
    g.arc(x + dx, y + dy + drop, 4.5, 0, 7);
    g.fillStyle = `rgb(${tone})`;
    g.fill();
  }
}
/** The year as one band: a column per week, a row per weekday. The longer the training, the brighter the day. */
function band(g, r, y) {
  const start = new Date(r.year, 0, 1), first = (start.getDay() + 6) % 7, length = new Date(r.year, 1, 29).getMonth() === 1 ? 366 : 365;
  const cell = WIDTH / Math.ceil((first + length) / 7), most = Math.max(...Object.values(r.days)), dayOf = d => Math.round((d - start) / 864e5);
  const mark = (d, fill) => box(g, LEFT + Math.floor((first + d) / 7) * cell, y + ((first + d) % 7) * cell, cell - 3, cell - 3, 4, fill);
  const trained = new Map(Object.entries(r.days).map(([iso, seconds]) => [dayOf(parseDay(iso)), seconds]));
  for (let d = 0; d < length; d++) mark(d, trained.has(d) ? `rgba(143,211,244,${.45 + .55 * trained.get(d) / most})` : "rgba(255,255,255,0.08)");
  MONTHS.forEach((name, m) => write(g, name, LEFT + Math.ceil((first + dayOf(new Date(r.year, m, 1))) / 7) * cell, y + 7 * cell + 24, {px: 21, color: GREY}));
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
export function drawRecap(r) {
  const until = r.complete ? "" : `until ${date(parseDay(r.until), {day: "numeric", month: "long"})}`, [c, g] = canvas("Year in review"), s = r.sums, max = Math.max(...r.months);
  r.months.forEach((n, m) => { if (n) burst(g, LEFT + 62 + m * (WIDTH - 124) / 11, [400, 520][m % 2] + [0, 14, -12][m % 3], n, max, m); });
  write(g, r.year, LEFT - 8, 768, {w: 700, px: 190, spacing: -8});
  write(g, "My year", RIGHT, 716, {w: 600, px: 44, align: "right", spacing: -1});
  write(g, until || "in training", RIGHT, 764, {px: 34, color: GREY, align: "right"});
  let y = metrics(g, [[whole(s.workouts), s.workouts === 1 ? "workout" : "workouts"], [whole(s.seconds / 3600), "hours"], s.sets && [whole(s.sets), "sets"], s.reps && [whole(s.reps), "reps"]].filter(Boolean), 806) + 32;
  y = band(g, r, y) + 26;
  const month = top(r.months);
  y = metrics(g, [[r.streak, r.streak === 1 ? "week in a row" : "weeks in a row"], [MONTHS[month], "best month"], [DAYS[top(r.weekdays)], "favourite day"]], y) + 28;
  const tiles = movements(r), w = (WIDTH - 16 * (tiles.length - 1)) / tiles.length;
  tiles.forEach((t, i) => {
    const x = LEFT + i * (w + 16);
    box(g, x, y, w, 118, 24, CARD);
    write(g, amount(t), x + 24, y + 58, {w: 650, px: 44, max: w - 48, spacing: -1.5});
    write(g, translate(t.name), x + 24, y + 94, {px: 24, color: GREY, max: w - 48});
  });
  if (tiles.length) y += 118 + 16;
  // What got better: the first new step of a progression, then the exercises trained most often
  const rows = [...r.steps.slice(0, 1).map(p => ({name: translate(p.now), small: `after ${translate(p.then)}`, large: "New step", color: ACCENT})),
    ...r.progress.map(p => { const [large, small] = gain(p); return {name: translate(p.name), small, large, color: GOOD}; })].slice(0, Math.floor((BOTTOM - 48 - y) / 84));
  if (rows.length) box(g, LEFT, y, WIDTH, rows.length * 84, 24, CARD);
  rows.forEach((p, i) => {
    const line = y + i * 84;
    if (i) box(g, LEFT + 24, line, WIDTH - 48, 1.5, 0, "rgba(255,255,255,0.08)");
    const used = write(g, p.large, RIGHT - 24, line + 54, {w: 650, px: 36, align: "right", color: p.color, max: 400, spacing: -.5});
    write(g, p.name, LEFT + 24, line + 38, {w: 550, px: 30, color: WHITE, max: WIDTH - 48 - used - 28});
    write(g, p.small, LEFT + 24, line + 67, {px: 23, color: GREY, max: WIDTH - 48 - used - 28});
  });
  footer(g, "One firework per month, one spark per workout", "");
  return c;
}
/** The year to look back on around New Year, otherwise null. */
export function recapSeason(now = new Date()) {
  const m = now.getMonth(), d = now.getDate();
  return m === 11 && d >= 20 ? now.getFullYear() : m === 0 && d <= 15 ? now.getFullYear() - 1 : null;
}
