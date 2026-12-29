// Story images (1080 × 1920): drawn on a canvas, saved, copied or handed to the phone. Pain and notes are never on them.
import {$, $$, api, app, baseName, cached, clock, esc, goalReached, isNumber, isoDay, load, num, openDialog, parseDay, parseSets, toast} from "./core.js";
import {qrCanvas} from "./qr.js";

const W = 1080, H = 1920, LEFT = 72, RIGHT = W - 72, WIDTH = RIGHT - LEFT, BOTTOM = 1606;  // Instagram covers the edges above and below
const WHITE = "#f5f5f5", GREY = "#9a9a9a", DARK = "#4a4a4a", LINE = "rgba(255,255,255,0.12)";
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

const ACCENT = "#8fd3f4", GOOD = "#a5e3a1";
const RAMP = ["#8fd3f4", "#5fa9d6", "#b9e4f8", "#3f82b3", "#74bfe6", "#2f638c"];
const shade = (blocks, i) => isSide(blocks[i].name) ? "#4a505c" : RAMP[blocks.slice(0, i).filter(b => !isSide(b.name)).length % RAMP.length];
function box(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
function canvas(right) {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#0b0c10";
  g.fillRect(0, 0, W, H);
  for (const [x, y, r, tone] of [[W * .92, 120, 980, "rgba(95,169,214,0.30)"], [0, H, 900, "rgba(95,169,214,0.12)"]]) {
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, tone);
    glow.addColorStop(1, "rgba(95,169,214,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, W, H);
  }
  [[0, 14], [13, 24], [26, 34]].forEach(([x, h]) => box(g, LEFT + x, 254 - h, 9, h, 3, ACCENT));
  write(g, "Setwright", LEFT + 50, 250, {w: 600, px: 30, spacing: -.5});
  write(g, right, RIGHT, 250, {w: 500, px: 28, color: GREY, align: "right"});
  return [c, g];
}
/** Up to four big numbers side by side. Returns the lower edge. */
function metrics(g, list, y) {
  const w = WIDTH / list.length;
  list.forEach(([value, label], i) => {
    const x = LEFT + i * w;
    if (i) { g.fillStyle = LINE; g.fillRect(x - 1, y + 8, 2, 92); }
    write(g, value, x + (i ? 28 : 0), y + 58, {w: 650, px: 64, spacing: -2, max: w - 44});
    write(g, label, x + (i ? 28 : 0), y + 98, {px: 26, color: GREY, max: w - 44});
  });
  return y + 108;
}
const REPO = "github.com/nicoflbr/Setwright";
const GITHUB_MARK = "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z";  // 16 x 16
function footer(g, left, right) {
  const y = BOTTOM + 50, mark = 30;
  write(g, [left, right].filter(Boolean).join("  ·  "), W / 2, BOTTOM - 8, {px: 25, color: GREY, align: "center", max: WIDTH});
  g.font = font(600, 28);
  const w = mark + 14 + g.measureText(REPO).width, x = W / 2 - w / 2;
  box(g, x - 34, y - 32, w + 68, 64, 32, "rgba(143,211,244,0.13)");
  g.save();
  g.translate(x, y - mark / 2);
  g.scale(mark / 16, mark / 16);
  g.fillStyle = ACCENT;
  g.fill(new Path2D(GITHUB_MARK));
  g.restore();
  write(g, REPO, x + mark + 14, y + 10, {w: 600, px: 28, color: ACCENT});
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
  const list = groupSets(t.sets), goals = new Set(t.goals), sum = (seconds) => total(list.filter(x => x.seconds === seconds).map(x => total(x.sets) * (x.per_side ? 2 : 1)));
  write(g, translate(t.plan), LEFT - 4, 390, {w: 650, px: 108, max: WIDTH, spacing: -4});
  const min = Math.round(t.total / 60), sets = total(list.map(x => x.sets.length)), reps = sum(false), holds = sum(true);
  let y = metrics(g, [[min >= 60 ? `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}` : min, min >= 60 ? "hours" : "minutes"], [whole(sets), sets === 1 ? "set" : "sets"], reps && [whole(reps), "reps"], holds && [held(holds), "hold time"]].filter(Boolean), 446) + 36;
  const badges = (t.records || []).slice(0, 2).map(r => ({text: `New best: ${translate(r.name)} ${num(r.value)}`, tone: ACCENT, back: "rgba(143,211,244,0.13)"}));
  if (goals.size) badges.unshift({text: goals.size === 1 ? "✓ Goal reached" : `✓ ${goals.size} goals reached`, tone: GOOD, back: "rgba(165,227,161,0.14)"});
  if (badges.length) {
    let x = LEFT;
    for (const b of badges) {
      g.font = font(600, 27);
      const w = Math.min(WIDTH, g.measureText(b.text).width + 48);
      if (x > LEFT && x + w > RIGHT) { x = LEFT; y += 66; }
      box(g, x, y, w, 54, 27, b.back);
      write(g, b.text, x + 24, y + 37, {w: 600, px: 27, color: b.tone, max: w - 48});
      x += w + 12;
    }
    y += 54 + 36;
  }
  const blocks = t.blocks.filter(b => b.seconds >= 1);
  if (blocks.length) {
    const gap = 6, least = 14, room = WIDTH - gap * (blocks.length - 1) - least * blocks.length, all = total(blocks.map(b => b.seconds)), column = (WIDTH - 64) / 3;
    let x = LEFT;
    blocks.forEach((b, i) => {
      const w = least + room * b.seconds / all, cx = LEFT + (i % 3) * (column + 32), row = y + 66 + Math.floor(i / 3) * 40;
      box(g, x, y, w, 22, Math.min(8, w / 2), shade(blocks, i));
      x += w + gap;
      box(g, cx, row - 15, 14, 14, 4, shade(blocks, i));
      const used = write(g, clock(b.seconds), cx + column, row, {w: 600, px: 24, align: "right"});
      write(g, translate(b.name), cx + 26, row, {px: 24, color: GREY, max: column - used - 40});
    });
    y += 66 + (Math.ceil(blocks.length / 3) - 1) * 40 + 44;
  }
  if (list.length) drawExercises(g, list, goals, y);
  const year = t.date.getFullYear(), own = stats?.years.find(x => x.year === year);
  footer(g, own ? `Workout ${whole(own.count)} of ${year}` : date(t.date), own ? `${whole(stats.total.count)} since ${stats.total.first.slice(0, 4)}` : "");
  return c;
}
function drawExercises(g, list, goals, y) {
  const pad = 32, space = BOTTOM - 64 - y - 20, fits = space / list.length >= 50 ? list.length : Math.floor((space - 44) / 50), more = list.length - fits;
  const height = Math.min(104, (space - (more ? 44 : 0)) / fits), px = Math.max(25, Math.min(35, height * .37)), top = y + 10, left = LEFT + pad, right = RIGHT - pad;
  box(g, LEFT, y, WIDTH, fits * height + (more ? 44 : 0) + 20, 32, "rgba(255,255,255,0.055)");
  list.slice(0, fits).forEach((x, i) => {
    const middle = top + (i + .5) * height, reached = goals.has(x.name), same = x.sets.length > 1 && x.sets.every(v => v === x.sets[0]);
    if (i) { g.fillStyle = "rgba(255,255,255,0.08)"; g.fillRect(left, top + i * height, right - left, 1.5); }
    const text = (same ? `${x.sets.length} × ${num(x.sets[0])}` : x.sets.map(v => num(v)).join("  ")) + (x.seconds ? " s" : "");
    const used = write(g, text, right, middle + px * .35, {w: 650, px, align: "right", max: WIDTH * .42, color: reached ? GOOD : WHITE});
    const info = [isNumber(x.weight) ? load(x.weight) : translate(x.weight), x.per_side ? "per side" : ""].filter(Boolean).join(" · "), max = right - used - left - 28;
    if (info && height >= 76) {
      write(g, translate(x.name), left, middle - 3, {w: 550, px, max, spacing: -.3});
      write(g, info, left, middle + px * .88, {px: px * .72, color: GREY, max});
    } else {
      const wide = write(g, translate(x.name), left, middle + px * .35, {w: 550, px, max: max - (info ? 130 : 0), spacing: -.3});
      if (info) write(g, info, left + wide + 16, middle + px * .35, {px: px * .74, color: GREY, max: Math.max(40, max - wide - 16)});
    }
  });
  if (more > 0) write(g, more === 1 ? "+ 1 more exercise" : `+ ${more} more exercises`, left, top + fits * height + 32, {px: 24, color: GREY});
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
  const [c, g] = canvas("Since " + date(first, {month: "long", year: "numeric"}));
  const n = write(g, whole(all.count), LEFT - 6, 420, {w: 650, px: 168, spacing: -7});
  write(g, all.count === 1 ? "workout" : "workouts", LEFT + n + 14, 420, {w: 500, px: 60, color: GREY, spacing: -1});
  let y = metrics(g, [[num(all.seconds / 3600, 0), "hours"], [whole(data.overall.sets), "sets"], [whole(data.overall.reps), "reps"]], 476) + 74;
  const years = stats.years.slice(-9), gap = 16, w = (WIDTH - gap * (years.length - 1)) / years.length, max = Math.max(1, ...years.map(x => x.count));
  heading(g, "Workouts per year", y);
  const base = y + 290;
  years.forEach((x, i) => {
    const h = Math.max(10, 200 * x.count / max), left = LEFT + i * (w + gap), now = x.year === year;
    box(g, left, base - h, w, h, 14, now ? ACCENT : "rgba(255,255,255,0.13)");
    write(g, whole(x.count), left + w / 2, base - h - 14, {w: 650, px: 30, align: "center", color: now ? WHITE : GREY, max: w});
    write(g, String(x.year), left + w / 2, base + 38, {px: 25, w: now ? 600 : 400, align: "center", color: now ? WHITE : GREY, max: w});
  });
  y = base + 84;
  const by = unit => data.totals.filter(t => t.unit === unit).sort((a, b) => b.sum - a.sum), holds = by("sec").slice(0, 2), tiles = [...by("reps").slice(0, 6 - holds.length), ...holds];
  if (tiles.length) {
    const tw = (WIDTH - 32) / 3;
    tiles.forEach((t, i) => {
      const x = LEFT + (i % 3) * (tw + 16), top = y + Math.floor(i / 3) * 144;
      box(g, x, top, tw, 128, 24, "rgba(255,255,255,0.055)");
      write(g, t.unit === "sec" ? held(t.sum) : whole(t.sum), x + 24, top + 62, {w: 650, px: 44, max: tw - 48, spacing: -1.5});
      write(g, translate(t.name), x + 24, top + 100, {px: 24, color: GREY, max: tw - 48});
    });
    y += Math.ceil(tiles.length / 3) * 144 + 46;
  }
  const ladder = currentLadder(data.families);
  if (ladder && y <= BOTTOM - 190) drawLadder(g, ladder, y);
  footer(g, `${whole(stats.this_year.count)} workouts in ${year}`, `${Math.round(all.average / 60)} min on average`);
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
    g.fillStyle = s.count ? ACCENT : "#14171d";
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
/** The image of one workout and its file name. */
export async function workoutImage(w) {
  return {canvas: drawWorkout(w, await cached("stats")), name: isoDay(w.date) + " " + translate(w.plan)};
}
const pngOf = canvas => new Promise(resolve => canvas.toBlob(resolve, "image/png"));
export async function base64Of(canvas) {
  const b = await pngOf(canvas);
  return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(b); });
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
  const base64 = () => base64Of(image);
  const preview = () => { clearInterval(clockTimer); showsCode = false; $("#phone", d).textContent = "Send to phone"; frame.replaceChildren(image); };

  async function draw() {
    const mine = ++run;
    clearInterval(clockTimer);
    $$("[data-kind]", d).forEach(b => b.classList.toggle("on", b.dataset.kind === kind));
    buttons.forEach(b => { b.disabled = true; });
    say("");
    frame.textContent = "Drawing …";
    try {
      let c;
      if (kind === "totals") {
        const stats = await cached("stats");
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
        ({canvas: c, name} = await workoutImage(t));
      }
      if (mine !== run) return;
      image = c;
      preview();
      buttons.forEach(b => { b.disabled = false; });
    } catch (e) { if (mine === run) frame.innerHTML = `<p style="padding:16px">${esc(e.message)}</p>`; }
  }
  const work = (button, job) => async () => { button.disabled = true; try { await job(); } catch (e) { say(e.message || "That did not work.", true); } button.disabled = false; };
  buttons[0].onclick = work(buttons[0], async () => say("Saved: " + (await api("image/save", {name, png: await base64()})).file));
  buttons[1].onclick = work(buttons[1], async () => { await navigator.clipboard.write([new ClipboardItem({"image/png": await pngOf(image)})]); say("Copied to the clipboard."); });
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
