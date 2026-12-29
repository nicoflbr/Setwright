// New versions: the button in the settings, and what the user is told about automatic updates.
import {$, actions, api, app, closeDialog, esc, memory, openDialog, toast} from "./core.js";
import {running} from "./workout.js";

let told = "";
/** Called with every ping. */
export function showUpdate(status) {
  if (!status?.ready || told === status.version) return;
  told = status.version;
  toast(`Setwright ${status.version} is ready. It is installed when you close Setwright.`, {time: 12000});
}
export function afterUpdate() {
  const before = memory("version"), now = app.state.version;
  if (before && before !== now) toast(`Setwright was updated to ${now}.`, {action: "What is new", run: () => api("open", {what: "releases"}), time: 12000});
  memory("version", now);
}
actions["check-updates"] = async el => {
  el.disabled = true;
  let found;
  try { found = await api("update/check", {}); } finally { el.disabled = false; }
  if (!found.version) return toast(`You have the latest version, ${app.state.version}.`);
  openDialog(`<h2>Setwright ${esc(found.version)} is available</h2><p>You have ${esc(app.state.version)}. ${found.installed ? "Setwright loads the new version, closes and starts again by itself. Your plans and your log stay." : "This copy was not installed with the setup, so please download the new version yourself."}</p>
    <div class="buttons">${found.installed ? `<button class="primary" data-do="update-now">Update now</button>` : ""}<button class="${found.installed ? "" : "primary"}" data-do="open" data-what="releases">${found.installed ? "What is new" : "Open download page"}</button><button data-do="close">Later</button></div>`);
};
actions["update-now"] = async () => {
  if (running()) return toast("Please finish your workout first.", {error: true});
  openDialog(`<h2>Updating</h2><p role="status">Loading the new version. Setwright closes and starts again by itself.</p>`);
  try { await api("update/install", {}); } catch (error) { closeDialog(); throw error; }
};
