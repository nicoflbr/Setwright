// The Settings view. Every change is saved at once.
import "./updates.js";
import {$, actions, api, app, ask, esc, fail, loadState, toast} from "./core.js";

export function renderSettings() {
  const {settings: s, ...info} = app.state;
  const field = (key, label, help, control, tall) => `<div class="field ${tall ? "tall" : ""}"><label for="set-${key}">${label}<br><span class="dim small">${help}</span></label>${control}</div>`;
  const choice = (key, options) => `<select id="set-${key}" data-setting="${key}">${options.map(([v, t]) => `<option value="${v}" ${s[key] === v ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  const number = (key, min, max) => `<input type="number" id="set-${key}" data-setting="${key}" min="${min}" max="${max}" value="${s[key]}">`;
  const check = key => `<input type="checkbox" id="set-${key}" data-setting="${key}" ${s[key] ? "checked" : ""}>`;
  const path = (key, current) => `<div class="row"><input class="grow" id="set-${key}" data-setting="${key}" value="${esc(s[key])}" placeholder="${esc(current)}" spellcheck="false"><button data-do="browse" data-key="${key}">Browse</button><button data-do="open" data-what="${key === "plan_file" ? "plans" : "images"}">Open</button></div>`;
  $("#view").innerHTML = `<div class="settings stack"><h1>Settings</h1>
    <div class="card"><h2>Training</h2>
      ${field("weight_unit", "Weight unit", "A label only, values are not converted", choice("weight_unit", [["kg", "Kilograms"], ["lb", "Pounds"]]))}
      ${field("prefill", "Suggested result", "What the result field starts with", choice("prefill", [["target", "The target"], ["last", "Last workout"], ["empty", "Empty"]]))}
      ${field("hold_countdown", "Hold timer countdown", "Seconds to get into position", number("hold_countdown", 0, 60))}
      ${field("journal", "Pain journal", "Ask for pain and notes after a workout, and again a day later", check("journal"))}
      ${field("pain_limit", "Warn from pain level", "On the scale from 0 to 10", number("pain_limit", 1, 10))}</div>
    <div class="card"><h2>Files</h2>
      ${field("plan_file", "Plan file", "An Excel file with one sheet per plan. Empty: the one in the data folder.", path("plan_file", info.plan_file), true)}
      ${field("image_folder", "Folder for story images", "Empty: Setwright in your Pictures folder", path("image_folder", info.image_folder), true)}
      ${field("folder", "Data folder", info.data_folder_fixed ? "Set with --data when Setwright was started" : "Log, settings and backups. Can be in OneDrive or another synced folder, but use it on one PC at a time.", `<div class="row"><input class="grow" id="set-folder" value="${esc(info.data_folder)}" spellcheck="false" ${info.data_folder_fixed ? "disabled" : ""}>${info.data_folder_fixed ? "" : `<button data-do="browse" data-key="folder">Browse</button><button data-do="move-data">Move</button>`}<button data-do="open" data-what="data">Open</button></div>`, true)}
      ${field("share_port", "Port for phone sharing", "Only open while a QR code is shown", number("share_port", 1024, 65535))}
      ${field("phone_port", "Port for the phone during a workout", "Only open while the phone connection is switched on", number("phone_port", 1024, 65535))}</div>
    <div class="card"><h2>Coach</h2><p class="dim">Optional plan reviews by Claude. Needs Claude Code on this PC and your own account. ${s.coach ? info.coach_ready ? `<span class="good">Claude Code was found.</span>` : "Claude Code was not found, so the coach stays hidden." : ""}</p>
      ${field("coach", "Use the coach", "Data is only sent when you ask for a review", check("coach"))}
      ${field("coach_profile", "About you", "Goals, experience, injuries, equipment. Sent along with every review.", `<textarea id="set-coach_profile" data-setting="coach_profile" rows="4" maxlength="4900">${esc(s.coach_profile)}</textarea>`, true)}</div>
    <div class="card"><h2>Updates</h2>
      ${field("auto_update", "Automatic updates", info.update.installed ? "Asks GitHub for new versions, loads them and installs them when you close Setwright" : "Only for Setwright installed with the setup. This copy is updated by hand.", check("auto_update").replace(">", info.update.installed ? ">" : " disabled>"))}
      <div class="field"><div>Version ${esc(info.version)}<br><span class="dim small">Asks GitHub only when you click</span></div><button data-do="check-updates">Check for updates</button></div></div>
    <p class="dim small">Open source under the MIT license. Not medical advice.</p></div>`;
}
actions["move-data"] = async () => {
  const folder = $("#set-folder").value.trim();
  if (!folder || folder === app.state.data_folder) return toast("Choose another folder first: click Browse.");
  return moveData(folder);
};
async function moveData(folder) {
  let done = await api("data-folder", {folder});
  if (done.exists) {
    if (!await ask("Use the data in this folder?", `${done.folder} already contains Setwright data. Setwright will go on with that data. Your current data stays in ${app.state.data_folder} and is not merged.`, "Use this data")) return;
    done = await api("data-folder", {folder: done.folder, use_existing: true});
  }
  app.changed(done.copied ? `Moved to ${done.folder}. The old files stay as a copy.` : `Data folder: ${done.folder}`);
}
actions.browse = async el => {
  const key = el.dataset.key;
  el.disabled = true;
  let path;
  try { ({path} = await api("pick", {what: key})); } finally { el.disabled = false; }
  if (!path) return;
  if (key === "folder") {
    if (path !== app.state.data_folder && await ask("Move your data?", `Setwright copies your log, settings and backups to ${path} and goes on there. The old files stay as a copy.`, "Move")) await moveData(path);
    return;
  }
  await api("settings", {[key]: path});
  await loadState();
  if (app.view === "settings") renderSettings();
  toast("Saved.", {time: 1500});
};
document.addEventListener("change", async e => {
  const key = e.target.dataset.setting;
  if (!key) return;
  const t = e.target, value = t.type === "checkbox" ? t.checked : t.type === "number" ? t.value === "" ? null : Math.round(+t.value) : t.value.trim().replace(/^"(.*)"$/, "$1");
  try {
    await api("settings", {[key]: value});
    await loadState();
    toast("Saved.", {time: 1500});
    if (["plan_file", "image_folder", "coach"].includes(key) && app.view === "settings") renderSettings();
  } catch (error) { fail(error); if (app.view === "settings") renderSettings(); }
});
