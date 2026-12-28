// Optional plan review by Claude, through the user's own Claude Code. Nothing is sent before the user agrees.
import {$, $$, api, app, closeDialog, esc, openDialog, plural} from "./core.js";

export function coachDialog(plan, reached = []) {
  const d = openDialog(`<h2>Ask the coach</h2><p>Claude reviews <b>${esc(plan)}</b> and may suggest changes${reached.length ? `, starting with ${reached.map(esc).join(", ")}` : ""}. You decide about each of them.</p>
    <div class="note small">This sends the plan, your recent results, the last pain and note entries and your coach profile to Anthropic, through Claude Code on this PC and your own account. It is general training information, not medical advice.</div>
    <div class="buttons"><button class="primary" id="go">Send and review</button><button data-do="close">Cancel</button></div>`);
  $("#go", d).onclick = () => review(plan, reached);
}
async function review(plan, reached) {
  let open = true;
  openDialog(`<h2>Ask the coach</h2><p role="status">Claude is looking at your plan and results. This takes up to two minutes.</p><div class="buttons"><button data-do="close">Cancel</button></div>`, {onClose: () => { open = false; }});
  let result;
  try {
    result = await api("coach", {plan, reached});
  } catch (e) {
    if (open) openDialog(`<h2>Ask the coach</h2><p class="bad">${esc(e.message)}</p><div class="buttons"><button class="primary" data-do="close">Close</button></div>`);
    return;
  }
  if (!open) return;
  const list = result.changes;
  const d = openDialog(`<h2>Review of ${esc(plan)}</h2><p>${esc(result.review)}</p>` + (list.length
    ? `<div class="list"><table>${list.map((c, i) => `<tr><td><label><input type="checkbox" data-i="${i}" checked> <b>${esc(c.exercise)}</b>, ${esc(c.label.toLowerCase())}: ${esc(c.old) || "empty"} → <b>${esc(c.new) || "empty"}</b><br><span class="dim small">${esc(c.reason)}</span></label></td></tr>`).join("")}</table></div>
       <p class="dim small">A backup of the plan file is made first.</p><p class="bad" id="problem"></p><div class="buttons"><button class="primary" id="apply">Apply selected</button><button data-do="close">Change nothing</button></div>`
    : `<p class="good">No changes suggested.</p><div class="buttons"><button class="primary" data-do="close">Close</button></div>`));
  if (list.length) $("#apply", d).onclick = async e => {
    const chosen = $$("input:checked", d).map(c => list[+c.dataset.i]);
    if (!chosen.length) return closeDialog();
    e.target.disabled = true;
    try {
      await api("coach/apply", {plan, changes: chosen});
      closeDialog();
      app.changed(`${plural(chosen.length, "change")} applied to ${plan}.`);
    } catch (error) {
      e.target.disabled = false;
      $("#problem", d).textContent = error.message;
    }
  };
}
