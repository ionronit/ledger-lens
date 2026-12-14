/* Ledger Lens: connected version.
   The website sends one transaction row to a public Hugging Face Space and shows
   the model's fraud probability. Nothing secret lives in this file: the Space is a
   public demo API with no key. Never add API keys or tokens to browser code. */

const MODEL_CONFIG = {
  space: "https://ionronit-ledger-lens-api.hf.space", // public Space address
  apiName: "predict",
  columns: ["Time", ...Array.from({ length: 28 }, (_, i) => "V" + (i + 1)), "Amount"],
  authNote: "None required"
};

const $ = (sel) => document.querySelector(sel);
const rowInput = $("#row");
const form = $("#txn-form");
const resultBox = $("#result");
const analyzeBtn = $("#analyze");
const analyzeWhy = $("#analyze-why");
// Gradio 5+ serves its API under /gradio_api; older versions serve it at the root.
const BASES = [MODEL_CONFIG.space + "/gradio_api", MODEL_CONFIG.space];

let connected = false;
let busy = false;

function setPill(key, text) {
  const el = document.querySelector(`[data-check="${key}"]`);
  el.className = "pill on";
  el.textContent = text;
}

function setPipelinePill(name, ok, text) {
  const el = document.querySelector(`[data-pill="${name}"]`);
  el.className = "pill " + (ok ? "on" : "off");
  el.textContent = text;
}

function updateButton() {
  analyzeBtn.disabled = !connected || busy;
}

function setConnection(state) {
  connected = state === "on";
  const chip = document.querySelector("[data-status-chip]");
  chip.dataset.state = connected ? "on" : "off";
  chip.querySelector("[data-status-text]").textContent =
    { checking: "Checking model…", on: "Model connected", off: "Model not reachable" }[state];
  setPipelinePill("model", connected, { checking: "Checking…", on: "Connected", off: "Not reachable" }[state]);
  analyzeWhy.textContent = connected ? "" :
    state === "checking" ? "Disabled while the connection is checked." :
    "Disabled: the model service didn’t answer. Free hosting can take a minute to wake up, so try “Check connection”.";
  updateButton();
}

async function fetchWithTimeout(url, options = {}, ms = 25000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try { return await fetch(url, { ...options, signal: ctl.signal }); }
  finally { clearTimeout(timer); }
}

let api = null; // { base, name }, discovered from the Space's own /info listing

async function checkConnection() {
  setConnection("checking");
  for (const base of BASES) {
    try {
      const res = await fetchWithTimeout(base + "/info");
      if (!res.ok) continue;
      const info = await res.json();
      const names = Object.keys((info && info.named_endpoints) || {}).map((n) => n.replace(/^\//, ""));
      const name = names.includes(MODEL_CONFIG.apiName) ? MODEL_CONFIG.apiName : (names[0] || MODEL_CONFIG.apiName);
      api = { base, name };
      setConnection("on");
      return;
    } catch (err) { /* try the next base */ }
  }
  setConnection("off");
}

function readRow() {
  let obj;
  try { obj = JSON.parse(rowInput.value); }
  catch (err) { throw new Error("That isn’t valid JSON. Check the commas and quotes."); }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    throw new Error("Expected a JSON object that maps each field name to a number.");
  }
  const cols = MODEL_CONFIG.columns;
  const missing = cols.filter((c) => !(c in obj));
  if (missing.length) throw new Error("Missing fields: " + missing.join(", ") + ".");
  const bad = cols.filter((c) => typeof obj[c] !== "number" || !Number.isFinite(obj[c]));
  if (bad.length) throw new Error("These fields need a number: " + bad.join(", ") + ".");
  return Object.fromEntries(cols.map((c) => [c, obj[c]]));
}

function parseEvents(text) {
  for (const block of text.split("\n\n")) {
    const ev = /^event: (\w+)/m.exec(block);
    const data = /^data: (.*)$/m.exec(block);
    if (!ev) continue;
    if (ev[1] === "complete" && data) return JSON.parse(data[1])[0];
    if (ev[1] === "error") {
      let msg = "The model couldn’t process this row.";
      try { msg = JSON.parse(data[1]).error || msg; } catch (err) { /* keep default */ }
      throw new Error(msg);
    }
  }
  throw new Error("The model returned no result.");
}

async function callModel(row) {
  if (!api) throw new Error("The model connection isn’t ready yet. Try “Check connection”.");
  const url = `${api.base}/call/${api.name}`;
  const start = await fetchWithTimeout(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: [JSON.stringify(row)] })
  });
  if (!start.ok) {
    throw new Error("The model service returned status " + start.status + " for " + url.replace(MODEL_CONFIG.space, "") + ".");
  }
  const { event_id } = await start.json();
  const res = await fetchWithTimeout(`${url}/${event_id}`);
  return parseEvents(await res.text());
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function showMessage(title, detail, isError) {
  const box = el("p", "empty" + (isError ? " err" : ""));
  box.append(el("strong", "", title), " " + detail);
  resultBox.replaceChildren(box);
}

function showProbability(p) {
  const pct = Math.round(p * 1000) / 10;
  const wrap = el("div", "outcome");
  const big = el("p", "big", pct + "%");
  big.append(el("small", "", "model output"));
  const meter = el("div", "meter");
  meter.setAttribute("role", "meter");
  meter.setAttribute("aria-label", "Estimated fraud probability");
  meter.setAttribute("aria-valuemin", "0");
  meter.setAttribute("aria-valuemax", "100");
  meter.setAttribute("aria-valuenow", String(pct));
  const fill = document.createElement("i");
  fill.style.width = pct + "%";
  meter.append(fill);
  wrap.append(
    big, meter,
    el("p", "", "Estimated fraud probability from the model. It’s a signal for a person to review, not a verdict or a payment decision."),
    el("p", "", "In its own test run this model found about 73% of real fraud cases (recall 0.73), so a low number doesn’t mean a transaction is safe.")
  );
  resultBox.replaceChildren(wrap);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!connected || busy) return;
  let row;
  try { row = readRow(); }
  catch (err) { showMessage("Check the input.", err.message, true); return; }

  busy = true; updateButton();
  showMessage("Analyzing…", "Waiting for the model.", false);
  setPipelinePill("result", false, "Working…");
  try {
    const out = await callModel(row);
    const p = out && out.fraud_probability;
    if (typeof p !== "number") throw new Error("The model’s response had an unexpected format.");
    showProbability(p);
    setPipelinePill("result", true, "Result ready");
  } catch (err) {
    const msg = err.name === "AbortError" ? "The request timed out. Try again in a moment." : err.message;
    showMessage("Analysis failed.", msg, true);
    setPipelinePill("result", false, "No result");
  } finally {
    busy = false; updateButton();
  }
});

$("#template-btn").addEventListener("click", () => {
  const template = {};
  MODEL_CONFIG.columns.forEach((c) => { template[c] = null; });
  rowInput.value = JSON.stringify(template, null, 2);
});
$("#recheck").addEventListener("click", checkConnection);

setPill("endpoint", "Provided");
setPill("fields", "30 fields");
setPill("parse", "Provided");
setPill("auth", MODEL_CONFIG.authNote);
checkConnection();

// Sample rows: real rows from the public dataset, stored in samples.json next to index.html.
// If the file is missing, the sample menu simply stays hidden.
async function loadSamples() {
  try {
    const res = await fetch("samples.json");
    if (!res.ok) return;
    const list = await res.json();
    if (!Array.isArray(list) || list.length === 0) return;
    const select = $("#sample-select");
    list.forEach((sample, i) => {
      const option = document.createElement("option");
      option.value = String(i);
      option.textContent = "Sample " + (i + 1) + " (dataset label: " + sample.label + ")";
      select.append(option);
    });
    $("#sample-btn").addEventListener("click", () => {
      const sample = list[Number(select.value)];
      rowInput.value = JSON.stringify(sample.row, null, 2);
      $("#sample-note").textContent =
        "Loaded a real row from the public dataset. The dataset labels it “" + sample.label +
        "”. That label is the recorded truth, not the model’s answer.";
    });
    $("#sample-tool").hidden = false;
  } catch (err) { /* no samples file: leave the menu hidden */ }
}
loadSamples();
