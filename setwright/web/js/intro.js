// The introduction at the very first start: three short steps that can be skipped at any point.
import {$, $$, actions, api, app, closeDialog, esc, fail, loadState, minutes, openDialog, plural} from "./core.js";

export function introduce() {
  const choice = {unit: "kg", plan: app.state.plans[0]?.name, updates: false};
  const dots = n => `<div class="intro-dots" aria-label="Step ${n} of 3">${[1, 2, 3].map(i => `<i class="${i === n ? "on" : ""}"></i>`).join("")}</div>`;
  const finish = async () => {
    await api("settings", {weight_unit: choice.unit, auto_update: choice.updates});
    await loadState();
    if (choice.plan && app.view === "train") actions.choose({dataset: {name: choice.plan}});
  };
  const show = (n, title, content, next) => {
    const d = openDialog(`${dots(n)}<h2>${title}</h2>${content}<div class="buttons"><button class="primary large" id="next-step">${next}</button>${n > 1 ? `<button id="step-back">Back</button>` : ""}<span class="grow"></span>${n < 3 ? `<button class="quiet" data-do="close">Skip</button>` : ""}</div>`,
      {onClose: () => finish().catch(fail)});
    $("#next-step", d).onclick = () => n < 3 ? steps[n + 1]() : closeDialog();
    if (n > 1) $("#step-back", d).onclick = () => steps[n - 1]();
    $("#next-step", d).focus();
    return d;
  };
  const pickOne = (d, use) => $$(".choices button", d).forEach(b => { b.onclick = () => { $$(".choices button", d).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); }); use(b.dataset.value); }; });
  const steps = {
    1: () => pickOne(show(1, "Welcome to Setwright", `<p>Setwright guides you through your workout, set by set, times your rests and remembers every result. All of it stays on this PC.</p><p class="label">Which unit do you use for weights?</p>
      <div class="choices">${[["kg", "Kilograms"], ["lb", "Pounds"]].map(([v, t]) => `<button data-value="${v}" class="${choice.unit === v ? "on" : ""}" aria-pressed="${choice.unit === v}"><b>${t}</b></button>`).join("")}</div>`, "Next"), v => { choice.unit = v; }),
    2: () => {
      const d = show(2, "Pick a plan to start with", `<p>You can change everything about it later under <b>Plans</b>, or build your own.</p>
        <div class="choices">${app.state.plans.map(p => `<button data-value="${esc(p.name)}" class="${choice.plan === p.name ? "on" : ""}" aria-pressed="${choice.plan === p.name}"><b>${esc(p.name)}</b><span class="dim small">${plural(new Set(p.steps.filter(s => s.type === "exercise").map(s => s.name.replace(/^[\s↳]+|\s*\(Set \d+\)$/g, ""))).size, "exercise")}, about ${minutes(p.seconds)}</span></button>`).join("")}</div>
        <p><button class="quiet" id="own-plan">I already have a plan in Excel</button></p>`, "Next");
      pickOne(d, v => { choice.plan = v; });
      $("#own-plan", d).onclick = async e => {
        e.target.disabled = true;
        try {
          const {path} = await api("pick", {what: "plan_file"});
          if (path) { await api("settings", {plan_file: path}); await loadState(); choice.plan = app.state.plans[0]?.name; return steps[2](); }
        } catch (error) { fail(error); }
        e.target.disabled = false;
      };
    },
    3: () => {
      const d = show(3, "Ready to train", `<ul class="intro-list"><li>Click <b>Start workout</b>. After every set, press <kbd>Space</kbd>: the set is logged and your rest begins.</li><li>Did you do more or less than planned? Change the number before you press <kbd>Space</kbd>.</li><li>Your phone can be the remote control: click <b>Phone</b> on the left whenever you like.</li></ul>
        ${app.state.update.installed ? `<label class="check-line"><input type="checkbox" id="intro-updates" ${choice.updates ? "checked" : ""}><span>Keep Setwright up to date<br><span class="dim small">Asks GitHub for new versions and installs them when you close Setwright. You can change this in the settings.</span></span></label>` : ""}`, "Let's go");
      if ($("#intro-updates", d)) $("#intro-updates", d).onchange = e => { choice.updates = e.target.checked; };
    },
  };
  steps[1]();
}
