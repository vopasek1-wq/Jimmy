/* Fotbalové tipy – rozhraní: Spuštění aplikace a obnovování na pozadí.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Start ---------- */
const STALE_MS = 15 * 60e3; // čerstvější data se po spuštění znovu nestahují

async function start() {
  try { showView(sessionStorage.getItem("tips:view") || "overview"); } catch { showView("overview"); }
  renderIcons();
  renderAll();
  renderHistory();
  if (!desktop) return;

  const info = await desktop.appInfo();
  if (info) {
    const build = Number((/\.(\d+)$/.exec(info.version || "") || [])[1] || 0);
    if (build) {
      $(".brand").title = `Fotbalové tipy – verze ${build}`;
      appBuild = build;
      renderUpdateBtn();
    }
    state.limits = { ...state.limits, ...info.limits };
    state.leagues = info.leagues || [];
    groupOfKey.clear();
    for (const l of state.leagues) groupOfKey.set(l.key, l.group || l.key);
    if (state.league && !state.leagues.some((l) => l.key === state.league && l.group === l.key)) state.league = "";
  }
  const cached = await desktop.tips.cached();
  if (cached.ok) state.payload = cached.data;
  else state.error = cached.error;
  renderAll();
  loadKey();

  const age = state.payload?.updatedAt ? Date.now() - Date.parse(state.payload.updatedAt) : Infinity;
  if (age > STALE_MS) refresh();
}

// Okno je vidět? (minimalizované nebo skryté okno nic nestahuje ani nepřekresluje; po návratu se všechno doplní hned.)
let windowShown = true;
const awake = () => windowShown && !document.hidden;

// Stavy „před zápasem / zahájen“ a „aktualizováno před …“ se průběžně přepočítávají podle hodin.
setInterval(() => { if (awake() && !state.busy && state.payload) { renderTips(); renderUpdated(); } }, 30e3);

// Skóre rozehraných zápasů se každou minutu zaktualizuje ze SofaScore (nestahuje se všechno znovu).
async function liveScoreTick() {
  if (!desktop || state.busy || !state.payload || !awake()) return;
  const now = Date.now();
  if (!state.payload.tips.some((t) => ["live", "started"].includes(matchState(t, now).kind))) return;
  try {
    const res = await desktop.tips.live();
    if (res.ok && res.data && !state.busy) {
      state.payload = { ...state.payload, tips: res.data };
      renderTips();
    }
  } catch { /* příště */ }
}
setInterval(liveScoreTick, 60e3);

function wakeUp() {
  if (!awake()) return;
  if (state.payload) { renderTips(); renderUpdated(); }
  liveScoreTick();
  if (app.dataset.view === "live") loadLiveList().then(loadLiveDetail);
}
document.addEventListener("visibilitychange", wakeUp);
if (desktop && desktop.onVisibleChange) desktop.onVisibleChange((shown) => { windowShown = shown; wakeUp(); });

start();
