// Story images (1080 × 1920): drawn on a canvas, saved, copied or handed to the phone. Pain and notes are never on them.
import {$, $$, api, app, baseName, cached, clock, esc, goalReached, isNumber, isoDay, load, num, openDialog, parseDay, parseSets, toast} from "./core.js";
import {ACCENT, BOTTOM, GOOD, GREY, DARK, LEFT, RIGHT, W, WHITE, WIDTH, box, canvas, date, font, footer, heading, held, metrics, translate, whole, write} from "./draw.js";
import {qrCanvas} from "./qr.js";
import {recapFilm} from "./recap.js";
import {record} from "./video.js";

const total = values => values.reduce((a, b) => a + b, 0);

// ---------- one workout ----------
const RAMP = ["#8fd3f4", "#5fa9d6", "#b9e4f8", "#3f82b3", "#74bfe6", "#2f638c"];
const shade = (blocks, i) => isSide(blocks[i].name) ? "#4a505c" : RAMP[blocks.slice(0, i).filter(b => !isSide(b.name)).length % RAMP.length];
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
export const base64Of = async canvas => encoded(await pngOf(canvas));
function encoded(b) {
  return new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.split(",")[1]); f.onerror = no; f.readAsDataURL(b); });
}
/** kind: "workout", "totals" or "recap", the year in review. */
export function storyDialog(kind = "workout", workout = null) {
  let image = null, film = null, playing = 0, year = "", name = "", run = 0, clockTimer = null, showsCode = false;
  const d = openDialog(`<h2>Story image</h2><div class="story"><div class="frame" id="frame"></div><div class="stack">
    <div class="row" role="group" aria-label="Content"><button data-kind="workout">${workout ? "This workout" : "Last workout"}</button><button data-kind="totals">All-time stats</button><button data-kind="recap">Year in review</button></div>
    <label class="row" id="years" hidden>Year <select id="year"></select></label>
    <p class="dim">1080 × 1920, made for Instagram stories. Pain and notes are never on the image.</p>
    <button class="primary" id="save">Save image</button><button id="save-video" class="film" hidden>Save video</button><button id="copy">Copy image</button><button id="phone">Send to phone</button><button id="phone-video" class="film" hidden>Send video to phone</button><button id="replay" class="film" hidden>Play again</button><button id="folder">Open image folder</button>
    <div class="small path" id="done" role="status"></div><button data-do="close">Close</button></div></div>`, {wide: true, onClose: () => { run++; cancelAnimationFrame(playing); clearInterval(clockTimer); }});
  const buttons = ["#save", "#copy", "#phone", "#save-video", "#phone-video", "#replay"].map(s => $(s, d)), frame = $("#frame", d);
  const say = (text, bad) => { $("#done", d).className = "small path " + (bad ? "bad" : "good"); $("#done", d).textContent = text; };
  const base64 = () => base64Of(image);
  const preview = () => { clearInterval(clockTimer); showsCode = false; $("#phone", d).textContent = "Send to phone"; $("#phone-video", d).textContent = "Send video to phone"; frame.replaceChildren(image); };
  /** Plays the year in review once in the preview and ends with the finished image. */
  function play() {
    cancelAnimationFrame(playing);
    const own = film, start = performance.now();
    if (!own) return;
    const next = now => { const t = Math.max(0, (now - start) / 1000); own.frame(t < own.seconds ? t : undefined); if (t < own.seconds) playing = requestAnimationFrame(next); };
    playing = requestAnimationFrame(next);
  }
  const still = () => { cancelAnimationFrame(playing); film?.frame(); };  // image exports always show the finished picture
  async function videoOf() {
    still();
    const own = film, mine = run;
    if (!own.video) {
      try { own.video = await record(own.canvas, own.frame, own.seconds, p => { if (mine === run) say(`Creating the video: ${Math.round(p * 100)}%`); }, () => mine !== run); } finally { own.frame(); }
    }
    if (!own.video) throw new Error("Stopped.");
    return encoded(own.video);
  }

  async function draw() {
    const mine = ++run;
    clearInterval(clockTimer);
    $$("[data-kind]", d).forEach(b => b.classList.toggle("on", b.dataset.kind === kind));
    buttons.forEach(b => { b.disabled = true; });
    say("");
    cancelAnimationFrame(playing);
    film = null;
    $$(".film", d).forEach(b => { b.hidden = kind !== "recap"; });
    $("#years", d).hidden = kind !== "recap";
    frame.textContent = "Drawing …";
    try {
      let c, years, movie = null;
      if (kind === "totals") {
        const stats = await cached("stats");
        if (!stats.total.count) throw new Error("No workouts logged yet.");
        c = drawTotals(stats, await cached("exercises"));
        name = isoDay(new Date()) + " All-time stats";
      } else if (kind === "recap") {
        const r = await cached("recap" + (year && "?year=" + year));
        movie = recapFilm(r);
        c = movie.canvas;
        years = r;
        name = `${r.year} Year in review`;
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
      film = movie;
      if (years) { year = years.year; $("#year", d).innerHTML = years.years.map(y => `<option ${y === year ? "selected" : ""}>${y}</option>`).join(""); }
      preview();
      buttons.forEach(b => { b.disabled = false; });
      if (film && !matchMedia("(prefers-reduced-motion: reduce)").matches) play();
    } catch (e) { if (mine === run) frame.innerHTML = `<p style="padding:16px">${esc(e.message)}</p>`; }
  }
  const work = (button, job) => async () => {
    const mine = run, busy = film ? buttons : [button];  // image and video use the same canvas
    busy.forEach(b => { b.disabled = true; });
    try { await job(); } catch (e) { if (mine === run) say(e.message || "That did not work.", true); }
    if (mine === run) busy.forEach(b => { b.disabled = false; });
  };
  buttons[0].onclick = work(buttons[0], async () => { still(); say("Saved: " + (await api("image/save", {name, png: await base64()})).file); });
  buttons[1].onclick = work(buttons[1], async () => { still(); await navigator.clipboard.write([new ClipboardItem({"image/png": await pngOf(image)})]); say("Copied to the clipboard."); });
  const send = (button, content) => work(button, async () => {
    if (showsCode) return preview();
    const offer = await api("image/share", {name, png: await content()}), code = qrCanvas(offer.url);
    code.className = "qr";
    frame.innerHTML = `<div style="padding:16px"><b style="color:var(--text)">Scan with your phone</b><p class="small">Phone and PC have to be in the same Wi-Fi. If Windows asks, allow private networks.</p><p class="small" id="left"></p></div>`;
    frame.firstChild.prepend(code);
    showsCode = true;
    say("");
    button.textContent = "Back to preview";
    const left = () => { const s = Math.max(0, Math.round((offer.until_ms - Date.now()) / 1000)); $("#left", d).textContent = s ? `Link valid for ${clock(s)}` : "Link expired."; if (!s) clearInterval(clockTimer); };
    clockTimer = setInterval(left, 1000);
    left();
  });
  buttons[2].onclick = send(buttons[2], () => { still(); return base64(); });
  buttons[3].onclick = work(buttons[3], async () => { const png = await videoOf(); say("Saved: " + (await api("image/save", {name, png})).file); });
  buttons[4].onclick = send(buttons[4], videoOf);
  buttons[5].onclick = () => { if (showsCode) preview(); play(); };
  $("#folder", d).onclick = () => api("open", {what: "images"}).catch(e => toast(e.message, {error: true}));
  $("#year", d).onchange = e => { year = e.target.value; draw(); };
  $$("[data-kind]", d).forEach(b => { b.onclick = () => { kind = b.dataset.kind; draw(); }; });
  draw();
}
