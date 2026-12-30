// Sounds on the audio clock, used by the app window and by the phone page.
let context = null;

export function wakeAudio() {
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") context.resume();
  } catch { context = null; }
  return context;
}
export function tone(at, length, pitch, volume, list) {
  const o = context.createOscillator(), g = context.createGain();
  o.frequency.value = pitch;
  o.connect(g).connect(context.destination);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(volume, at + .01);
  g.gain.setValueAtTime(volume, at + length - .03);
  g.gain.linearRampToValueAtTime(0, at + length);
  o.start(at);
  o.stop(at + length + .02);
  list.push(o);
}
export const silence = list => { list.forEach(o => { try { o.stop(); } catch { /* already over */ } }); list.length = 0; };
/** Three short tones before the end of a rest and a long one at the end. */
export function restSounds(left, list) {
  if (left <= 0 || !wakeAudio()) return;
  const end = context.currentTime + left;
  for (const n of [3, 2, 1]) if (left > n) tone(end - n, .12, 660, .2, list);
  tone(end, .7, 990, .35, list);
}
/** Holds: a countdown, a start tone and a double tone at the target. lead may be negative if the hold is under way. */
export function holdSounds(lead, target, list) {
  if (!wakeAudio()) return;
  const t = context.currentTime + lead, now = context.currentTime, at = (time, ...rest) => { if (time >= now) tone(time, ...rest, list); };
  for (const n of [3, 2, 1]) if (lead >= n) at(t - n, .12, 660, .2);
  at(t, .45, 880, .35);
  at(t + target, .25, 1320, .4);
  at(t + target + .35, .45, 1320, .4);
}

// ---------- tempo: a tick every second, and a tone of its own for the start of every phase ----------
export const PACE_LIMIT = 180;  // seconds, in case nobody switches it off
const PHASE_TONES = {down: 440, hold: 660, up: 880, top: 660};
/** Where a set is after that many seconds: the phase and the running second in it. Without phases it only counts. */
export function paceAt(seconds, phases) {
  const whole = Math.floor(seconds + 1e-6);
  if (!phases) return {phase: "", second: whole, first: false};
  let rest = whole % phases.reduce((sum, [, length]) => sum + length, 0);
  for (const [phase, length] of phases) {
    if (rest < length) return {phase, second: rest + 1, first: rest === 0};
    rest -= length;
  }
}
/** What the timer shows: "in 3", "Down 2", or the seconds. */
export function paceText(seconds, phases) {
  if (seconds < 0) return "in " + Math.ceil(-seconds);
  const {phase, second} = paceAt(seconds, phases);
  return phase ? `${phase[0].toUpperCase()}${phase.slice(1)} ${second}` : String(second);
}
export const paceName = phases => phases ? "Tempo " + phases.map(([, length]) => length).join("-") : "Tick every second";
/** lead may be negative if the set is under way. */
export function paceSounds(lead, phases, list) {
  if (!wakeAudio()) return;
  const now = context.currentTime, t = now + lead;
  for (const n of [3, 2, 1]) if (lead >= n) tone(t - n, .12, 660, .2, list);
  for (let n = 0; n < PACE_LIMIT; n++) {
    if (t + n < now) continue;
    const {phase, first} = paceAt(n, phases);
    if (first || n === 0) tone(t + n, .18, PHASE_TONES[phase] || 880, .35, list); else tone(t + n, .05, 1500, .25, list);
  }
}
