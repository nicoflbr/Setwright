// Connects the app window with the phone: hands over what the phone shows and carries out what is tapped there.
import {$, actions, api, app, ask, esc, fail, openDialog} from "./core.js";
import {qrCanvas} from "./qr.js";
import {remote, snapshot} from "./workout.js";

const client = Math.random().toString(36).slice(2);  // two open windows must not both answer the phone
let link = null, connected = false, listening = false, sending = false, dirty = false, last = "";

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/** Every start and end is sent as "so long ago", because the clocks of PC and phone may differ. */
function ages(state) {
  const now = Date.now(), ago = t => t == null ? null : now - t;
  if (!state?.running) return state;
  return {...state, clock: {start: ago(state.clock.start), stopped: ago(state.clock.stopped)}, rest: state.rest && {...state.rest, start: ago(state.rest.start)},
    hold: state.hold && {...state.hold, start: ago(state.hold.start)}, pace: state.pace && {...state.pace, start: ago(state.pace.start)}};
}
async function push(force = false) {
  if (!link?.on || app.asleep) return;
  dirty = true;
  if (sending) return;
  sending = true;
  try {
    while (dirty) {
      dirty = false;
      const state = snapshot(), text = JSON.stringify(state);
      if (!state || !force && text === last) continue;
      force = false;
      await api("phone/show", {client, state: ages(state)});
      last = text;
    }
  } finally { sending = false; }
}
async function listen() {
  if (listening) return;
  listening = true;
  try {
    while (link?.on && !app.asleep) {
      try {
        const answer = await api("phone/commands", {client, connected});
        if (answer.stop) break;
        if (answer.connected !== connected) { connected = answer.connected; showButton(); showDialog(); }
        for (const command of answer.commands) {
          try { await remote(command); } catch (error) { fail(error); }
        }
      } catch { await wait(2000); }
    }
  } finally { listening = false; }
}
function showButton() {
  const b = $("#phone-button");
  b.classList.toggle("linked", connected);
  $("span", b).textContent = b.title = connected ? "Phone connected" : "Phone";
}
async function apply(status) {
  link = status;
  if (!link.on) connected = false;
  showButton();
  if (link.on) { await push(true); listen(); }
}
export function connectPhone() {
  app.touched = () => { Promise.resolve().then(() => push()).catch(() => {}); };
  // Keeps the browser from freezing this window while it is hidden and the phone is in use.
  navigator.locks?.request("setwright-window-" + client, () => new Promise(() => {}));
  apply(app.state.phone).catch(fail);
}
addEventListener("focus", () => { if (link?.on && !listening && !app.asleep) push(true).then(listen).catch(() => {}); });

// ---------- dialog ----------
let dialog = null;
function showDialog() {
  if (!dialog) return;
  const box = $("#phone-box", dialog);
  if (!link.on) {
    box.innerHTML = `<p>See the current exercise, your rest and what comes next on your phone, and log your sets there. This PC only has to be on.</p>
      <p class="dim">Works in your own Wi-Fi without an app or account. Windows may ask once whether Setwright may use the network: allow private networks.</p>
      <div class="buttons"><button class="primary" id="phone-on">Connect a phone</button><button data-do="close">Close</button></div>`;
    $("#phone-on", box).onclick = () => change({on: true});
    return;
  }
  box.innerHTML = `${link.error ? `<div class="note stop">${esc(link.error)}</div>` : ""}<div class="connect"><div id="phone-code"></div><div class="stack">
      <div class="note ${connected ? "up" : ""}" role="status">${connected ? "<b>Your phone is connected.</b> You can close this message." : "Waiting for your phone …"}</div>
      <ol><li>Connect the phone to the same Wi-Fi as this PC.</li><li>Scan the code with the camera and open the link.</li><li>Add the page to your home screen, so you find it again next time.</li></ol>
      <p class="dim small">Page does not open? Set your home Wi-Fi to <b>Private network</b> in the Windows settings.</p>
      <p class="dim small">The code stays valid. Anyone in your network who has it can see and control the workout, but cannot open your files.</p></div></div>
    <div class="buttons"><button class="primary" data-do="close">Close</button><button id="phone-new">New code</button><span class="grow"></span><button id="phone-off">Switch off</button></div>`;
  if (link.url) {
    const code = qrCanvas(link.url);
    code.className = "qr";
    const address = document.createElement("p");
    address.className = "dim small path";
    address.textContent = link.url;
    $("#phone-code", box).append(code, address);
  }
  $("#phone-off", box).onclick = () => change({on: false});
  $("#phone-new", box).onclick = async () => {
    if (await ask("Create a new code?", "Phones that are connected now have to scan it again.", "New code")) await change({on: true, new_key: true});
    open();
  };
}
async function change(what) {
  try { await apply(await api("phone/switch", what)); showDialog(); } catch (error) { fail(error); }
}
async function open() {
  await apply(await api("phone", {}));
  const d = openDialog(`<h2>Phone</h2><div id="phone-box"></div>`, {wide: true, onClose: () => { dialog = null; }});
  dialog = d;
  showDialog();
}
actions.phone = open;
