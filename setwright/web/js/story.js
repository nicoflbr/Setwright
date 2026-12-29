// Story images (1080 × 1920): drawn on a canvas, saved, copied or handed to the phone. Pain and notes are never on them.
import {$, $$, api, app, baseName, cached, clock, esc, goalReached, isNumber, isoDay, load, num, openDialog, parseDay, parseSets, toast} from "./core.js";
import {qrCanvas} from "./qr.js";

const W = 1080, H = 1920, LEFT = 72, RIGHT = W - 72, WIDTH = RIGHT - LEFT, BOTTOM = 1606;  // Instagram covers the edges above and below
const WHITE = "#f5f5f5", GREY = "#9a9a9a", DARK = "#4a4a4a", LINE = "rgba(255,255,255,0.12)", MINT = "#c6f3c0", BLACK = "#0a0a0a";
const SPECTRUM = ["#79c3e6", "#e9eef1", "#dcf6e6", "#c6f3c0", "#d6f2a4", "#ecdf8e", "#f5c27f", "#f49a72", "#ea6a5c"];
const colour = (i, n) => SPECTRUM[n <= 1 ? 3 : Math.round(i * (SPECTRUM.length - 1) / (n - 1))];
const date = (d, options = {day: "numeric", month: "short", year: "numeric"}) => d.toLocaleDateString("en-GB", options);
const held = s => s >= 120 ? num(s / 60) + " min" : num(s, 0) + " s";
const whole = n => num(n, 0);
const total = values => values.reduce((a, b) => a + b, 0);

/** Replaces words of the user's glossary.json, so plans in another language can be shared in English. */
export function translate(text, glossary = app.state.glossary) {
  const words = Object.keys(glossary || {}).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!words.length) return String(text || "");
  const pattern = new RegExp(`(?<![\\p{L}\\d])(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\d])`, "gu");
  return String(text || "").replace(pattern, w => glossary[w]);
}

// ---------- drawing ----------
const font = (weight, px) => `${weight} ${px}px "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif`;
function write(g, text, x, y, {w = 400, px = 32, color = WHITE, align = "left", max = 0, spacing = 0} = {}) {
  text = String(text);
  g.letterSpacing = spacing + "px";
  g.textAlign = align;
  g.textBaseline = "alphabetic";
  g.fillStyle = color;
  g.font = font(w, px);
  const width = g.measureText(text).width;
  if (max && width > max) g.font = font(w, Math.max(12, Math.floor(px * max / width)));
  g.fillText(text, x, y);
  g.letterSpacing = "0px";
  return Math.min(width, max || width);
}
const heading = (g, text, y) => write(g, text, LEFT, y, {w: 500, px: 26, color: GREY});

/** Running text in grey with bright numbers. parts: [[text, bright], ...]. Returns the last baseline. */
function sentence(g, parts, y, px = 38) {
  let x = LEFT;
  g.textAlign = "left";
  g.letterSpacing = "-0.5px";
  for (const [text, bright] of parts) for (const word of String(text).split(/(?<=\s)/)) {
    g.font = font(bright ? 600 : 400, px);
    if (x > LEFT && x + g.measureText(word.trimEnd()).width > RIGHT) { x = LEFT; y += px * 1.3; }
    if (x === LEFT && !word.trim()) continue;
    g.fillStyle = bright ? WHITE : GREY;
    g.fillText(word, x, y);
    x += g.measureText(word).width;
  }
  g.letterSpacing = "0px";
  return y;
}
function pill(g, text, x, y, {fill = null, px = 26, right = false} = {}) {
  g.font = font(600, px);
  const w = g.measureText(text).width + px * 1.6, h = px * 1.9;
  if (right) x -= w;
  g.beginPath();
  g.roundRect(x, y, w, h, h / 2);
  if (fill) { g.fillStyle = fill; g.fill(); } else { g.strokeStyle = "rgba(255,255,255,0.38)"; g.lineWidth = 2; g.stroke(); }
  g.fillStyle = fill ? BLACK : WHITE;
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillText(text, x + px * .8, y + h / 2 + 1);
  return w;
}
function pills(g, list, y) {
  let x = LEFT;
  for (const p of list) {
    g.font = font(600, 26);
    if (x > LEFT && x + g.measureText(p.text).width + 42 > RIGHT) { x = LEFT; y += 63; }
    x += pill(g, p.text, x, y, p) + 14;
  }
  return y + 49;
}
/** Overlapping colour cards, as tall as their value, climbing to the right. Returns the lower edge. */
function cascade(g, cards, base, height, lift) {
  const n = cards.length, w = n > 1 ? Math.min(WIDTH * .36, 2.4 * WIDTH / (n + 1.4)) : WIDTH * .4;
  const step = n > 1 ? (WIDTH - w) / (n - 1) : 0, visible = n > 1 ? Math.min(step, w) : w, max = Math.max(1, ...cards.map(c => c.value));
  cards.forEach((c, i) => {
    const x = LEFT + i * step, h = height * (.35 + .65 * c.value / max), y = base - i * lift - h;
    g.save();
    Object.assign(g, {shadowColor: "rgba(0,0,0,0.65)", shadowBlur: 34, shadowOffsetX: -12, shadowOffsetY: 4, fillStyle: colour(i, n)});
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.fill();
    g.restore();
    const shade = g.createLinearGradient(0, y, 0, y + h);
    shade.addColorStop(0, "rgba(255,255,255,0.30)");
    shade.addColorStop(.45, "rgba(255,255,255,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.12)");
    g.fillStyle = shade;
    g.beginPath();
    g.roundRect(x, y, w, h, 10);
    g.fill();
    if (c.inside && visible >= 56) write(g, c.inside, x + 14, y + 36, {w: 700, px: 26, color: "#111", max: visible - 22});
  });
  cards.forEach((c, i) => { if (c.below) write(g, c.below, LEFT + i * step + visible / 2, base + 40, {px: 24, align: "center", w: c.strong ? 700 : 400, color: c.strong ? WHITE : GREY, max: visible - 6}); });
  return base + (cards.some(c => c.below) ? 56 : 0);
}
function canvas(right) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  // The logo: three rising bars
  [[0, 14, SPECTRUM[0]], [13, 24, MINT], [26, 34, SPECTRUM[6]]].forEach(([x, h, fill]) => { g.fillStyle = fill; g.beginPath(); g.roundRect(LEFT + x, 254 - h, 9, h, 3); g.fill(); });
  write(g, "Setwright", LEFT + 50, 250, {w: 600, px: 30, spacing: -.5});
  pill(g, right, RIGHT, 214, {px: 24, right: true});
  return [c, g];
}
const REPO = "github.com/nicoflbr/Setwright";
const GITHUB_MARK = "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";  // 16 x 16
/** A bar with the address of the project, so people who see the picture can find it. */
function repoBar(g) {
  const top = BOTTOM + 24, height = 64, mark = 32;
  g.beginPath();
  g.roundRect(LEFT, top, WIDTH, height, height / 2);
  g.fillStyle = MINT;
  g.fill();
  g.font = font(600, 28);
  const x = W / 2 - (mark + 14 + g.measureText(REPO).width) / 2;
  g.save();
  g.translate(x, top + (height - mark) / 2);
  g.scale(mark / 16, mark / 16);
  g.fillStyle = BLACK;
  g.fill(new Path2D(GITHUB_MARK));
  g.restore();
  write(g, REPO, x + mark + 14, top + height / 2 + 10, {w: 600, px: 28, color: BLACK});
}
function footer(g, left, right) {
  g.fillStyle = LINE;
  g.fillRect(LEFT, BOTTOM - 46, WIDTH, 2);
  write(g, left, LEFT, BOTTOM, {px: 24, color: GREY, max: WIDTH / 2 - 10});
  write(g, right, RIGHT, BOTTOM, {px: 24, color: GREY, align: "right", max: WIDTH / 2 - 10});
  repoBar(g);
}

// ---------- one workout ----------
const isSide = block => /warm|cool|stretch|mobility|dehn/i.test(block || "");
/** One line per exercise and weight; supersets are logged set by set. Warm-up and cool-down do not count. */
export function groupSets(sets) {
  const found = new Map();
  for (const s of sets) {
    const values = parseSets(s.sets), name = baseName(s.name), key = name + "|" + (s.weight || "");
    if (isSide(s.block) || !values.length) continue;
    if (!found.has(key)) found.set(key, {name, weight: s.weight || "", seconds: s.unit === "sec", per_side: !!s.per_side, sets: []});
    found.get(key).sets.push(...values);
  }
  return [...found.values()];
}
function drawWorkout(t, stats) {
  const [c, g] = canvas(date(t.date, {weekday: "long", day: "numeric", month: "long"}));
  const list = groupSets(t.sets), goals = new Set(t.goals);
  write(g, translate(t.plan) + ".", LEFT - 4, 400, {w: 600, px: 112, max: WIDTH, spacing: -4});
  const reps = total(list.filter(x => !x.seconds).map(x => total(x.sets) * (x.per_side ? 2 : 1))), holds = total(list.filter(x => x.seconds).map(x => total(x.sets) * (x.per_side ? 2 : 1)));
  const sets = total(list.map(x => x.sets.length)), min = Math.round(t.total / 60);
  const parts = [[min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}` : min, true], [min >= 60 ? " of training" : min === 1 ? " minute of training" : " minutes of training", false]];
  const facts = [[whole(sets), sets === 1 ? " set" : " sets"], reps && [whole(reps), " reps"], holds && [held(holds), " of holds"]].filter(Boolean);
  facts.forEach(([value, label], i) => parts.push([i === facts.length - 1 ? " and " : ", ", false], [value, true], [label, false]));
  let y = sentence(g, [...parts, [".", false]], 480) + 44;
  const badges = (t.records || []).slice(0, 2).map(r => ({text: `New best: ${translate(r.name)} ${num(r.value)} (was ${num(r.before)})`}));
  if (goals.size) badges.unshift({text: goals.size === 1 ? "✓ Milestone reached" : `✓ ${goals.size} milestones reached`, fill: MINT});
  if (badges.length) y = pills(g, badges, y) + 30;
  y += 40;

  const blocks = t.blocks.filter(b => b.seconds >= 1);
  if (blocks.length) {
    heading(g, "Timeline", y);
    const lift = Math.min(14, 84 / Math.max(1, blocks.length - 1)), base = y + 148 + lift * (blocks.length - 1), column = (WIDTH - 48) / 3;
    cascade(g, blocks.map(b => ({value: b.seconds})), base, 120, lift);
    blocks.forEach((b, i) => {
      const x = LEFT + (i % 3) * (column + 24), row = base + 52 + Math.floor(i / 3) * 36;
      g.beginPath();
      g.roundRect(x, row - 17, 16, 16, 4);
      g.fillStyle = colour(i, blocks.length);
      g.fill();
      const used = write(g, clock(b.seconds), x + column, row, {w: 600, px: 22, align: "right"});
      write(g, translate(b.name), x + 26, row, {px: 22, color: GREY, max: column - used - 40});
    });
    y = base + 52 + (Math.ceil(blocks.length / 3) - 1) * 36 + 70;
  }
  if (list.length) drawExercises(g, list, goals, y);
  const year = t.date.getFullYear(), own = stats?.years.find(x => x.year === year);
  footer(g, date(t.date), own ? `${whole(own.count)} workouts in ${year} · ${whole(stats.total.count)} since ${stats.total.first.slice(0, 4)}` : "");
  return c;
}
function drawExercises(g, list, goals, y) {
  heading(g, "Exercises", y);
  const top = y + 16, space = BOTTOM - 76 - top, fits = space / list.length >= 46 ? list.length : Math.floor((space - 40) / 46), more = list.length - fits;
  const height = Math.min(96, (space - (more ? 40 : 0)) / fits), px = Math.max(24, Math.min(32, height * .36)), small = px * .85, ph = Math.min(48, height * .56);
  list.slice(0, fits).forEach((x, i) => {
    const middle = top + (i + .5) * height, reached = goals.has(x.name), values = x.sets.map(v => num(v) + (x.seconds ? " s" : ""));
    if (i) { g.fillStyle = LINE; g.fillRect(LEFT, top + i * height, WIDTH, 1.5); }
    g.font = font(600, small);
    const widths = values.map(v => Math.max(ph * 1.3, g.measureText(v).width + 28)), all = total(widths) + 10 * (values.length - 1);
    let left = RIGHT - all;
    if (values.length > 6 || all > WIDTH * .5) {
      left = RIGHT - write(g, values.join(" / "), RIGHT, middle + small * .35, {w: 600, px: small, align: "right", max: WIDTH * .5, color: reached ? MINT : WHITE});
    } else {
      let at = left;
      values.forEach((v, k) => {
        g.beginPath();
        g.roundRect(at, middle - ph / 2, widths[k], ph, ph / 2);
        if (reached) { g.fillStyle = MINT; g.fill(); } else { g.strokeStyle = "rgba(255,255,255,0.32)"; g.lineWidth = 2; g.stroke(); }
        write(g, v, at + widths[k] / 2, middle + small * .35, {w: 600, px: small, align: "center", color: reached ? BLACK : WHITE});
        at += widths[k] + 10;
      });
    }
    let start = LEFT;
    if (reached) { g.beginPath(); g.arc(LEFT + 7, middle, 7, 0, 7); g.fillStyle = MINT; g.fill(); start += 28; }
    const info = [isNumber(x.weight) ? load(x.weight) : translate(x.weight), x.per_side ? "per side" : ""].filter(Boolean).join(" · "), max = left - start - 28;
    if (info && height >= 78) {
      write(g, translate(x.name), start, middle - 4, {w: 500, px, max, spacing: -.3});
      write(g, info, start, middle + px * .85, {px: px * .7, color: GREY, max});
    } else {
      const used = write(g, translate(x.name), start, middle + px * .33, {w: 500, px, max: max - (info ? 140 : 0), spacing: -.3});
      if (info) write(g, info, start + used + 16, middle + px * .33, {px: px * .7, color: GREY, max: Math.max(40, max - used - 16)});
    }
  });
  if (more > 0) write(g, more === 1 ? "+ 1 more exercise" : `+ ${more} more exercises`, LEFT, top + fits * height + 34, {px: 24, color: GREY});
}

// ---------- everything so far ----------
const DAY = 864e5;
/** The first progression (in the order of progressions.json) trained in the last 60 days before the newest entry. */
export function currentLadder(families) {
  const newest = families.flatMap(f => f.steps.map(s => s.last || "")).reduce((a, b) => a > b ? a : b, "");
  const recent = s => s.count && parseDay(newest) - parseDay(s.last) <= 60 * DAY;
  const family = families.find(f => f.steps.some(recent)) || families[0];
  return family && {family, here: family.steps.filter(recent).at(-1) || family.steps.filter(s => s.count).at(-1)};
}
function drawTotals(stats, data) {
  const all = stats.total, year = new Date().getFullYear(), first = parseDay(all.first);
  const [c, g] = canvas("As of " + date(new Date()));
  write(g, `${whole(all.count)} ${all.count === 1 ? "workout" : "workouts"}.`, LEFT - 4, 410, {w: 600, px: 124, max: WIDTH, spacing: -5});
  let y = sentence(g, [[`Since ${date(first, {month: "long", year: "numeric"})}: `, false], [num(all.seconds / 3600, 0), true], [" hours, ", false], [whole(data.overall.reps), true],
    [" reps and ", false], [whole(data.overall.sets), true], [" sets.", false]], 490) + 44;
  y = pills(g, [{text: `${year}: ${whole(stats.this_year.count)} workouts`, fill: WHITE}, {text: num(stats.this_year.seconds / 3600, 0) + " hours"},
    {text: `Avg. ${Math.round(all.average / 60)} min per workout`}], y) + 64;
  const years = stats.years.slice(-9), lift = Math.min(17, 60 / Math.max(1, years.length - 1));
  heading(g, "Workouts per year", y);
  y = cascade(g, years.map(x => ({value: x.count, inside: whole(x.count), below: String(x.year), strong: x.year === year})), y + 250 + lift * (years.length - 1), 220, lift) + 56;
  const by = unit => data.totals.filter(t => t.unit === unit).sort((a, b) => b.sum - a.sum), holds = by("sec").slice(0, 2);
  const tiles = [...by("reps").slice(0, 6 - holds.length), ...holds];
  if (tiles.length) {
    heading(g, "All-time totals", y);
    const w = (WIDTH - 56) / 3;
    tiles.forEach((t, i) => {
      const x = LEFT + (i % 3) * (w + 28), top = y + 24 + Math.floor(i / 3) * 116;
      g.fillStyle = LINE;
      g.fillRect(x, top, w, 2);
      write(g, t.unit === "sec" ? held(t.sum) : whole(t.sum), x, top + 58, {w: 600, px: 46, max: w, spacing: -1.5});
      write(g, translate(t.name), x, top + 92, {px: 23, color: GREY, max: w});
    });
    y += 24 + Math.ceil(tiles.length / 3) * 116 + 44;
  }
  const ladder = currentLadder(data.families);
  if (ladder && y <= BOTTOM - 170) drawLadder(g, ladder, y);
  footer(g, "Since " + date(first), `Longest workout ${Math.round(all.longest.seconds / 60)} min`);
  return c;
}
function drawLadder(g, {family, here}, y) {
  const plain = s => s.toLowerCase().replace(/-/g, ""), words = family.name.split(/\s+/).map(plain), middle = y + 56, w = WIDTH / family.steps.length;
  const short = name => name.replace(/\s*\(.*?\)/g, "").split(/\s+/).filter(x => !words.includes(plain(x))).join(" ").replace(/^Advanced\b/i, "Adv.") || name;
  heading(g, `${translate(family.name)}: progressions`, y);
  g.fillStyle = "rgba(255,255,255,0.18)";
  g.fillRect(LEFT + w / 2, middle - 1, WIDTH - w, 2);
  family.steps.forEach((s, i) => {
    const x = LEFT + w * (i + .5), now = s === here;
    g.beginPath();
    g.arc(x, middle, now ? 17 : 12, 0, 7);
    g.fillStyle = s.count ? colour(i, family.steps.length) : "#000";
    g.fill();
    if (!s.count) { g.strokeStyle = "rgba(255,255,255,0.3)"; g.lineWidth = 2; g.setLineDash([4, 5]); g.stroke(); g.setLineDash([]); }
    if (now) { g.beginPath(); g.arc(x, middle, 27, 0, 7); g.strokeStyle = WHITE; g.lineWidth = 2; g.stroke(); }
    write(g, translate(short(s.name)), x, middle + 62, {w: now ? 600 : 400, px: 22, align: "center", max: w - 8, color: now ? WHITE : s.count ? GREY : DARK});
  });
}

// ---------- dialog ----------
/** Brings a workout from the log into the form the image needs. Goals are checked against today's plan. */
export function fromLog(w) {
  const steps = app.state.plans.find(p => p.name === w.plan)?.steps.filter(s => s.type === "exercise" && s.main && s.goal) || [];
  const goals = groupSets(w.sets).filter(x => {
    const own = steps.filter(s => baseName(s.name) === x.name && (s.weight || "") === x.weight);
    // In supersets every set is a step of its own with its own goal: compare them one by one.
    let from = 0;
    return own.length && own.every(s => goalReached(s.goal, own.length > 1 ? x.sets.slice(from, from += s.sets) : x.sets));
  }).map(x => x.name);
  return {plan: w.plan, date: parseDay(w.date), total: w.total, blocks: w.blocks, sets: w.sets, goals, records: []};
}
export function storyDialog(kind = "workout", workout = null) {
  let image = null, name = "", run = 0, clockTimer = null, showsCode = false;
  const d = openDialog(`<h2>Story image</h2><div class="story"><div class="frame" id="frame"></div><div class="stack">
    <div class="row" role="group" aria-label="Content"><button data-kind="workout">${workout ? "This workout" : "Last workout"}</button><button data-kind="totals">All-time stats</button></div>
    <p class="dim">1080 × 1920, made for Instagram stories. Pain and notes are never on the image.</p>
    <button class="primary" id="save">Save image</button><button id="copy">Copy image</button><button id="phone">Send to phone</button><button id="folder">Open image folder</button>
    <div class="small path" id="done" role="status"></div><button data-do="close">Close</button></div></div>`, {wide: true, onClose: () => { run++; clearInterval(clockTimer); }});
  const buttons = ["#save", "#copy", "#phone"].map(s => $(s, d)), frame = $("#frame", d);
  const say = (text, bad) => { $("#done", d).className = "small path " + (bad ? "bad" : "good"); $("#done", d).textContent = text; };
  const blob = () => new Promise(resolve => image.toBlob(resolve, "image/png"));
  const base64 = async () => { const b = await blob(); return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(b); }); };
  const preview = () => { clearInterval(clockTimer); showsCode = false; $("#phone", d).textContent = "Send to phone"; frame.replaceChildren(image); };

  async function draw() {
    const mine = ++run;
    clearInterval(clockTimer);
    $$("[data-kind]", d).forEach(b => b.classList.toggle("on", b.dataset.kind === kind));
    buttons.forEach(b => { b.disabled = true; });
    say("");
    frame.textContent = "Drawing …";
    try {
      const stats = await cached("stats");
      let c;
      if (kind === "totals") {
        if (!stats.total.count) throw new Error("No workouts logged yet.");
        c = drawTotals(stats, await cached("exercises"));
        name = isoDay(new Date()) + " All-time stats";
      } else {
        let t = workout;
        if (!t) {
          const last = (await api("last-workout")).workout;
          if (!last) throw new Error("No workouts logged yet.");
          t = fromLog(last);
        }
        c = drawWorkout(t, stats);
        name = isoDay(t.date) + " " + translate(t.plan);
      }
      if (mine !== run) return;
      image = c;
      preview();
      buttons.forEach(b => { b.disabled = false; });
    } catch (e) { if (mine === run) frame.innerHTML = `<p style="padding:16px">${esc(e.message)}</p>`; }
  }
  const work = (button, job) => async () => { button.disabled = true; try { await job(); } catch (e) { say(e.message || "That did not work.", true); } button.disabled = false; };
  buttons[0].onclick = work(buttons[0], async () => say("Saved: " + (await api("image/save", {name, png: await base64()})).file));
  buttons[1].onclick = work(buttons[1], async () => { await navigator.clipboard.write([new ClipboardItem({"image/png": await blob()})]); say("Copied to the clipboard."); });
  buttons[2].onclick = work(buttons[2], async () => {
    if (showsCode) return preview();
    const offer = await api("image/share", {name, png: await base64()}), code = qrCanvas(offer.url);
    code.className = "qr";
    frame.innerHTML = `<div style="padding:16px"><b style="color:var(--text)">Scan with your phone</b><p class="small">Phone and PC have to be in the same Wi-Fi. If Windows asks, allow private networks.</p><p class="small" id="left"></p></div>`;
    frame.firstChild.prepend(code);
    showsCode = true;
    buttons[2].textContent = "Back to preview";
    const left = () => { const s = Math.max(0, Math.round((offer.until_ms - Date.now()) / 1000)); $("#left", d).textContent = s ? `Link valid for ${clock(s)}` : "Link expired."; if (!s) clearInterval(clockTimer); };
    clockTimer = setInterval(left, 1000);
    left();
  });
  $("#folder", d).onclick = () => api("open", {what: "images"}).catch(e => toast(e.message, {error: true}));
  $$("[data-kind]", d).forEach(b => { b.onclick = () => { kind = b.dataset.kind; draw(); }; });
  draw();
}
