// Takes the screenshots in docs/images with invented data, in an invisible Edge. Needs Node 22 and Edge:
//   node tools/screenshots.mjs, then python tools/compose_images.py
import {execFileSync, spawn} from "node:child_process";
import {mkdtempSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";

const root = join(import.meta.dirname, ".."), work = mkdtempSync(join(tmpdir(), "setwright-")), data = join(work, "data"), PORT = 47995, DEBUG = 47996;
const url = `http://127.0.0.1:${PORT}/`, wait = ms => new Promise(r => setTimeout(r, ms));
execFileSync("python", ["tools/demo_data.py", data], {cwd: root, stdio: "inherit"});
// The phone connection stays on this PC here, so Windows does not ask for a firewall rule.
const serve = `import sys; from setwright import server; api = server.Api(sys.argv[1]); api.phone.address = lambda: "127.0.0.1"; api.settings.update({"phone_port": ${PORT + 2}}); server.start(api, ${PORT}); api.phone.switch(True); api.quit.wait(); api.phone.stop()`;
const server = spawn("python", ["-c", serve, data], {cwd: root, stdio: "inherit"});
const edge = spawn("C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(work, "edge")}`, "--no-first-run", "--mute-audio", "--hide-scrollbars", "about:blank"], {stdio: "ignore"});
async function until(job) { for (let i = 0; i < 100; i++) { try { const r = await job(); if (r) return r; } catch { /* not ready */ } await wait(150); } throw new Error("Timeout"); }

try {
  await until(async () => (await fetch(url + "api/ping")).ok);
  const page = await until(async () => (await (await fetch(`http://127.0.0.1:${DEBUG}/json`)).json()).find(t => t.type === "page"));
  const socket = new WebSocket(page.webSocketDebuggerUrl), pending = new Map();
  await new Promise(r => { socket.onopen = r; });
  let id = 0;
  socket.onmessage = e => { const m = JSON.parse(e.data); if (m.method === "Runtime.exceptionThrown") console.error("Page error:", m.params.exceptionDetails.exception?.description); pending.get(m.id)?.(m); };
  const send = (method, params = {}) => new Promise((ok, no) => { pending.set(++id, m => m.error ? no(new Error(m.error.message)) : ok(m.result)); socket.send(JSON.stringify({id, method, params})); });
  const run = async code => { const r = await send("Runtime.evaluate", {expression: `(async () => { const $ = s => document.querySelector(s), wait = ms => new Promise(r => setTimeout(r, ms)); ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true}); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception.description); return r.result.value; };
  const shot = async name => { const {data} = await send("Page.captureScreenshot", {format: "png"}); writeFileSync(join(root, "docs/images", name + ".png"), Buffer.from(data, "base64")); console.log(name); };
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {width: 1280, height: 860, deviceScaleFactor: 1.5, mobile: false});
  await send("Page.navigate", {url});
  await until(() => run(`return !!$(".pick")`));
  await wait(500);
  await shot("train");
  // A workout that has been running for a while
  await run(`const press = k => document.body.dispatchEvent(new KeyboardEvent("keydown", {key: k, bubbles: true}));
    for (let i = 0; i < 4; i++) { press(" "); await wait(40); }
    for (let i = 0; i < 4; i++) press("ArrowUp"); press(" "); await wait(40);
    const s = JSON.parse(localStorage.getItem("setwright-session")); s.start -= 694000; s.blockFrom -= 0; s.blocks[0].seconds = 312; s.blockFrom = 312000; localStorage.setItem("setwright-session", JSON.stringify(s));
    const r = JSON.parse(localStorage.getItem("setwright-rest")); r.start -= 45000; localStorage.setItem("setwright-rest", JSON.stringify(r));`);
  await send("Page.reload");
  await until(() => run(`return !!$("#now .big")`));
  await run(`$("#toasts").innerHTML = ""; await wait(400); $("#toasts").innerHTML = "";`);
  await shot("workout");
  // The same moment on the phone
  const {url: link} = await (await fetch(url + "api/phone", {method: "POST", headers: {"X-Setwright": "1"}, body: "{}"})).json();
  const other = await (await fetch(`http://127.0.0.1:${DEBUG}/json/new?${link}`, {method: "PUT"})).json(), phone = new WebSocket(other.webSocketDebuggerUrl);
  await new Promise(r => { phone.onopen = r; });
  const tell = (method, params = {}) => new Promise(ok => { const n = ++id, on = e => { const m = JSON.parse(e.data); if (m.id === n) { phone.removeEventListener("message", on); ok(m.result); } }; phone.addEventListener("message", on); phone.send(JSON.stringify({id: n, method, params})); });
  await tell("Emulation.setDeviceMetricsOverride", {width: 390, height: 780, deviceScaleFactor: 2, mobile: true});
  const phoneShot = async name => { await wait(700); writeFileSync(join(root, "docs/images", name + ".png"), Buffer.from((await tell("Page.captureScreenshot", {format: "png"})).data, "base64")); console.log(name); };
  await phoneShot("phone-rest");
  await tell("Runtime.evaluate", {expression: `document.querySelector("[data-do=rest-stop]").click()`});
  await phoneShot("phone-exercise");
  await tell("Runtime.evaluate", {expression: `document.querySelector("#menu").click(); document.querySelector("[data-do=overview]").click()`});
  await phoneShot("phone-overview");
  phone.close();
  await fetch(`http://127.0.0.1:${DEBUG}/json/close/${other.id}`);
  await send("Page.bringToFront");
  await run(`localStorage.clear();`);
  await send("Page.reload");
  await until(() => run(`return !!$(".pick")`));
  await run(`$("[data-view=plans]").click(); await wait(400);`);
  await shot("editor");
  await run(`$("[data-view=progress]").click(); await wait(700);`);
  await shot("progress");
  await run(`$("[data-tab=exercises]").click(); await wait(400); $(".chain button").click(); await wait(500);`);
  await shot("exercise");
  await run(`$("[data-tab=compare]").click(); await wait(500);`);
  await shot("compare");
  await run(`$("[data-view=history]").click(); await wait(500);`);
  await shot("history");
  const images = [];
  await run(`document.querySelector(".log").click(); await wait(500); $("#image").click(); await wait(900);`);
  images.push(await run(`return $("#frame canvas").toDataURL()`));
  await run(`$("[data-kind=totals]").click(); await wait(900);`);
  images.push(await run(`return $("#frame canvas").toDataURL()`));
  images.forEach((image, i) => writeFileSync(join(root, "docs/images", ["story-workout", "story-totals"][i] + ".png"), Buffer.from(image.split(",")[1], "base64")));
  await send("Browser.close").catch(() => {});
} finally {
  await fetch(url + "api/quit", {method: "POST", headers: {"X-Setwright": "1"}, body: "{}"}).catch(() => server.kill());
  await wait(1200);
  edge.kill();
  rmSync(work, {recursive: true, force: true, maxRetries: 10, retryDelay: 300});
}
