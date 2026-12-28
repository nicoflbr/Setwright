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
