// The fireworks of the year in review: one per month, with one bright spark per workout. t is the time in seconds, Infinity the finished picture.
const TONES = {orange: "255,152,66", gold: "255,205,130", blue: "143,211,244", deep: "84,160,222", white: "240,244,250"};
// Per month: place, colour and whether it is in front of the year. In front only warm colours, they stand out on the white digits.
const SKY = [[138, 428, "blue"], [214, 590, "orange", true], [318, 398, "gold"], [428, 604, "orange", true], [508, 420, "deep"], [604, 566, "gold", true],
  [668, 392, "orange"], [752, 560, "blue"], [820, 412, "white"], [866, 540, "orange"], [936, 402, "deep"], [946, 524, "gold"]];
const RISE = .55, OPEN = 1.1, FIRST = .7, NEXT = .23;
const ease = x => 1 - (1 - Math.min(1, Math.max(0, x))) ** 3;
/** Looks random but is the same every time, so image and video match. */
const chance = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

const glows = {};
function glow(g, tone, x, y, r, alpha) {
  if (!glows[tone]) {
    const c = glows[tone] = document.createElement("canvas"), h = c.getContext("2d"), fill = h.createRadialGradient(64, 64, 0, 64, 64, 64);
    c.width = c.height = 128;
    [[0, 1], [.18, .5], [.45, .16], [1, 0]].forEach(([at, a]) => fill.addColorStop(at, `rgba(${tone},${a})`));
    h.fillStyle = fill;
    h.fillRect(0, 0, 128, 128);
  }
  g.globalAlpha = alpha;
  g.drawImage(glows[tone], x - r, y - r, r * 2, r * 2);
  g.globalAlpha = 1;
}
const dot = (g, x, y, r, fill) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = fill; g.fill(); };

export function plan(months) {
  const max = Math.max(...months);
  let started = 0;
  return months.map((count, month) => ({count, month})).filter(m => m.count).map(({count, month}) => {
    const [x, y, tone, front = false] = SKY[month];
    return {count, month, x, y, front, tone: TONES[tone], size: 62 + 62 * Math.sqrt(count / max), at: FIRST + NEXT * started++};
  });
}
/** A trail that gets wider and brighter towards the spark and bends down a little. */
function trail(g, b, angle, far, open, width, alpha, shadow) {
  const dx = Math.cos(angle) * far, dy = Math.sin(angle) * far, fall = far * .2;
  const at = q => [b.x + dx * q, b.y + dy * q + fall * q * q], from = open * .16, [sx, sy] = at(from), [mx, my] = at((from + open) / 2), [ex, ey] = at(open);
  const px = -Math.sin(angle), py = Math.cos(angle);
  const shape = w => { g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(mx + px * w * .5, my + py * w * .5, ex + px * w, ey + py * w); g.lineTo(ex - px * w, ey - py * w); g.quadraticCurveTo(mx - px * w * .5, my - py * w * .5, sx, sy); };
  if (shadow) { shape(width + 3); g.fillStyle = "rgba(10,12,18,0.42)"; g.fill(); }
  const fill = g.createLinearGradient(sx, sy, ex, ey);
  fill.addColorStop(0, `rgba(${b.tone},0)`);
  fill.addColorStop(1, `rgba(${b.tone},${alpha})`);
  g.fillStyle = fill;
  shape(width);
  g.fill();
  return at;
}
export function drawBurst(g, b, t) {
  const since = t - b.at;
  if (since < -RISE) return;
  if (since < 0) {  // the rocket on its way up
    const p = ease(1 + since / RISE), y = b.y + 330 * (1 - p), tail = g.createLinearGradient(0, y, 0, y + 90);
    tail.addColorStop(0, `rgba(${b.tone},0.9)`);
    tail.addColorStop(1, `rgba(${b.tone},0)`);
    g.fillStyle = tail;
    g.fillRect(b.x - 2, y, 4, 90 * (1 - p * .6));
    glow(g, b.tone, b.x, y, 22, 1);
    return;
  }
  const open = ease(since / OPEN), done = !Number.isFinite(t), turn = b.month * .7;
  glow(g, b.tone, b.x, b.y, b.size * 1.7, .2 * open);
  if (since < .45) glow(g, TONES.white, b.x, b.y, b.size * (1 + since), .9 * (1 - since / .45));
  // Faint trails without a spark fill the sky in months with few workouts
  const faint = Math.max(0, 18 - b.count);
  for (let i = 0; i < faint; i++) trail(g, b, turn + .2 + i / faint * 2 * Math.PI, b.size * (.4 + .25 * chance(b.month * 50 + i)), open, 1, .32);
  for (let i = 0; i < b.count; i++) {
    const seed = b.month * 100 + i, angle = turn + i / b.count * 2 * Math.PI, far = b.size * (b.count > 9 && i % 2 ? .68 : 1) * (.94 + .12 * chance(seed));
    const at = trail(g, b, angle, far, open, 2.2, .95, b.front);
    for (let k = 0; k < 6; k++) {  // glitter along the trail
      const n = seed * 7 + k, [x, y] = at(open * (.45 + .6 * chance(n))), shine = done ? 1 : .5 + .5 * Math.sin(t * 9 + n);
      dot(g, x + (chance(n + .3) - .5) * 20, y + (chance(n + .6) - .5) * 20, .8 + 1.3 * chance(n + .9), `rgba(${b.tone},${(.25 + .5 * chance(n + .1)) * shine})`);
    }
    const [x, y] = at(open), shine = done ? 1 : .86 + .14 * Math.sin(t * 6 + seed);
    if (b.front) dot(g, x, y, 8, "rgba(10,12,18,0.42)");
    glow(g, b.tone, x, y, 24, shine);
    dot(g, x, y, 5, `rgb(${b.tone})`);
    dot(g, x, y, 2.4, "rgba(255,255,255,0.9)");
  }
}
