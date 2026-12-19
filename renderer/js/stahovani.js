/* Fotbalové tipy – rozhraní: Upozornění o zdrojích a stahování tipů.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Upozornění (zdroj selhal, bez internetu…) ---------- */
const warnEl = $("#warn");
const warnPop = $("#warn-pop");
const warnBtn = $("#warn-btn");
const setWarnOpen = (open) => {
  warnPop.hidden = !open;
  warnBtn.setAttribute("aria-expanded", String(open));
};
function renderNotice() {
  const warnings = [];
  if (state.error) warnings.push(`Stahování selhalo: ${state.error}`);
  if (state.payload) warnings.push(...state.payload.warnings);
  if (!bridge) warnings.push("Aplikace neběží v okně Electronu – stahování tipů není k dispozici.");
  const forebetFailed = state.payload?.statuses?.Forebet?.state === "failed";
  warnEl.hidden = warnings.length === 0;
  if (!warnings.length) { setWarnOpen(false); warnPop.innerHTML = ""; return; }
  $("#warn-count").textContent = warnings.length > 1 ? String(warnings.length) : "";
  warnBtn.title = warnings.length === 1 ? warnings[0] : `${warnings.length} upozornění`;
  warnPop.innerHTML = `<ul>${warnings.map((w) => `<li>${esc(w)}</li>`).join("")}</ul>
    ${forebetFailed && bridge ? '<button class="btn btn--ghost btn--sm" type="button" data-act="verify" title="Otevře okno, ve kterém projdeš ověřením Cloudflare"><i data-lucide="shield-check"></i>Ověřit Forebet</button>' : ""}`;
  renderIcons();
}

warnBtn.addEventListener("click", () => setWarnOpen(warnPop.hidden));
warnPop.addEventListener("click", (e) => { if (e.target.closest("button[data-act='verify']")) { setWarnOpen(false); refresh({ verify: true }); } });
document.addEventListener("click", (e) => { if (!warnPop.hidden && !warnEl.contains(e.target)) setWarnOpen(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !warnPop.hidden) setWarnOpen(false); });

const cacheChip = $("#cache-chip");
function renderChip() {
  const p = state.payload;
  cacheChip.hidden = !(p && p.fromCache && p.updatedAt);
  cacheChip.title = p && !p.success
    ? "Stažení se nepodařilo – zobrazují se poslední uložená data"
    : "Zobrazují se uložená data z poslední aktualizace";
}

/* ---------- Stahování ---------- */
const refreshBtn = $("#refresh");
const progressText = $("#progress-text");

const stepsEl = $("#steps");
const updatedLabel = $("#updated-label");
const STEPS = ["Scores24", "Forebet", "SofaScore"];

/** Text průběhu + které zdroje jsou hotové (✓), který se právě stahuje a které čekají. */
const showProgress = (message) => {
  progressText.textContent = message;
  progressText.title = message;
  const at = STEPS.findIndex((n) => message.startsWith(n));
  if (at >= 0) $$("i", stepsEl).forEach((el, i) => { el.className = i < at ? "is-done" : i === at ? "is-active" : ""; });
};

const agoText = (ms) => {
  const min = Math.floor(ms / 60000);
  if (min < 1) return "právě teď";
  if (min < 60) return `před ${min} min`;
  const h = Math.floor(min / 60);
  return h < 24 ? `před ${h} h` : `před ${Math.floor(h / 24)} d`;
};

/** „Aktualizováno před 3 min“ v horní liště (jen mimo stahování; přepočítává se každých 30 s). */
function renderUpdated() {
  const p = state.payload;
  const show = !state.busy && Boolean(p && p.updatedAt);
  updatedLabel.hidden = !show;
  if (!show) return;
  const age = Date.now() - Date.parse(p.updatedAt);
  updatedLabel.textContent = `Aktualizováno ${agoText(age)}`;
  updatedLabel.title = `Poslední stažení: ${p.updatedLabel || p.updatedAt}`;
  updatedLabel.classList.toggle("is-stale", age > 3600e3);
}

const setBusy = (busy, message = "") => {
  state.busy = busy;
  app.classList.toggle("is-busy", busy);
  refreshBtn.disabled = busy;
  $("span", refreshBtn).textContent = busy ? "Stahuji…" : "Obnovit tipy";
  progressText.hidden = !busy;
  stepsEl.hidden = !busy;
  if (busy) $$("i", stepsEl).forEach((el) => { el.className = ""; });
  showProgress(message);
  renderUpdated();
};

async function refresh({ verify = false, silent = false, auto = false } = {}) {
  if (state.busy || !bridge) return;
  setBusy(true, verify ? "Otevírám Forebet…" : "Připravuji stahování…");
  try {
    const res = await (verify ? bridge.tips.verifyForebet() : bridge.tips.refresh({ auto }));
    if (res.ok) {
      state.payload = res.data;
      state.error = null;
      if (res.data.success && !silent) toast(`Aktualizováno – ${res.data.tips.length} tipů po filtraci.`);
    } else {
      state.error = res.error;
    }
  } catch (err) {
    state.error = err.message || String(err);
  } finally {
    setBusy(false);
  }
  renderAll();
  if (app.dataset.view === "history") loadHistory();
}
refreshBtn.addEventListener("click", () => refresh());

if (bridge) bridge.tips.onProgress((message) => { if (state.busy) showProgress(message); });
