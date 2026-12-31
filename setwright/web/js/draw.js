// Drawing for the story images (1080 × 1920): text, boxes, the background and the footer.
import {app, num} from "./core.js";

export const W = 1080, H = 1920, LEFT = 72, RIGHT = W - 72, WIDTH = RIGHT - LEFT, BOTTOM = 1606;  // Instagram covers the edges above and below
export const WHITE = "#f5f5f5", GREY = "#9a9a9a", DARK = "#4a4a4a", LINE = "rgba(255,255,255,0.12)";
export const date = (d, options = {day: "numeric", month: "short", year: "numeric"}) => d.toLocaleDateString("en-GB", options);
export const held = s => s >= 120 ? num(s / 60) + " min" : num(s, 0) + " s";
export const whole = n => num(n, 0);

/** Replaces words of the user's glossary.json, so plans in another language can be shared in English. */
export function translate(text, glossary = app.state.glossary) {
  const words = Object.keys(glossary || {}).filter(Boolean).sort((a, b) => b.length - a.length);
  if (!words.length) return String(text || "");
  const pattern = new RegExp(`(?<![\\p{L}\\d])(?:${words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}\\d])`, "gu");
  return String(text || "").replace(pattern, w => glossary[w]);
}

// ---------- drawing ----------
export const font = (weight, px) => `${weight} ${px}px "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif`;
export function write(g, text, x, y, {w = 400, px = 32, color = WHITE, align = "left", max = 0, spacing = 0} = {}) {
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
export const heading = (g, text, y) => write(g, text, LEFT, y, {w: 500, px: 26, color: GREY});

export const ACCENT = "#8fd3f4", GOOD = "#a5e3a1";
export function box(g, x, y, w, h, r, fill) { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); }
export function canvas(right) {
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
export function metrics(g, list, y) {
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
export function footer(g, left, right) {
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
