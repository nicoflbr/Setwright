// What people type as a result or a rest, understood generously. Used by the app window and by the phone page.
const NUMBER = "\\d+(?:[.,]\\d+)?";
const pattern = (text, flags = "gi") => new RegExp(text, flags);
const float = s => parseFloat(String(s).replace(",", "."));

/** "10, 8, 5", "10 8 5", "12 reps", "3x12", "1:30" and "2 min" become "10/8/5" and so on. The same rules as clean_sets in text.py. */
export function cleanSets(typed) {
  let s = String(typed ?? "").replace(/[–—]/g, "-").trim()
    .replace(/(\d+):([0-5]\d)(?!\d)/g, (_, m, sec) => String(+m * 60 + +sec))
    .replace(pattern(`(${NUMBER})\\s*min(?:utes?|uten?)?\\b\\.?`), (_, n) => String(Math.round(float(n) * 6000) / 100))
    .replace(/(?<=\d)\s*(?:reps?|wdh|sec(?:onds?)?|sek(?:unden)?|s)\b\.?/gi, "")
    .replace(/(?<=\d)\s*[x×](?!\s*\d)/gi, "");
  const times = s.match(pattern(`^(\\d{1,2})\\s*[x×]\\s*(${NUMBER})$`, "i"));
  if (times && +times[1] >= 1 && +times[1] <= 20) s = Array(+times[1]).fill(times[2].replace(",", ".")).join("/");
  return s.split(/\s*[/;]\s*|,\s+|(?<=\d)\s+(?=\d)/).flatMap(p => p.split(",").length > 2 ? p.split(",") : [p.replace(",", ".")])
    .map(p => p.replace(/\s+/g, "")).join("/").replace(/^\/+|\/+$/g, "");
}
/** Whether every set is a number, or a dash for a skipped one. */
export const readableSets = typed => { const s = cleanSets(typed); return !s || s.split("/").every(p => /^(-|\d+(\.\d+)?)$/.test(p)); };
/** One result: the number, null for nothing, undefined if it cannot be read. */
export function readResult(typed) {
  const s = cleanSets(typed);
  return !s || s === "-" ? null : /^\d+(\.\d+)?$/.test(s) ? parseFloat(s) : undefined;
}
/** Rest in seconds from "90", "2 min" or "1:30", 0 for nothing, undefined if it cannot be read. */
export function readRest(typed) {
  const s = String(typed ?? "").trim().toLowerCase();
  if (!s || s === "-") return 0;
  const clock = s.match(/^(\d+):([0-5]?\d)$/);
  if (clock) return +clock[1] * 60 + +clock[2];
  const found = s.match(pattern(`^(${NUMBER})\\s*(?:(m|min|mins|minutes?|minuten?)|s|sec|secs|seconds?|sek|sekunden?)?\\.?$`, "i"));
  return found ? Math.round(float(found[1]) * (found[2] ? 60 : 1)) : undefined;
}
