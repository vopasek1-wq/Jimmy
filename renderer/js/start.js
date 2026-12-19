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
  if (!bridge) return;

  const info = await bridge.appInfo();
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
  const cached = await bridge.tips.cached();
  if (cached.ok) state.payload = cached.data;
  else state.error = cached.error;
  renderAll();
  loadKey();

  const age = state.payload?.updatedAt ? Date.now() - Date.parse(state.payload.updatedAt) : Infinity;
  if (age > STALE_MS) refresh({ auto: true });
}

// Okno je vidět? (minimalizované nebo skryté okno nic nestahuje ani nepřekresluje; po návratu se všechno doplní hned.)
let windowShown = true;
const awake = () => windowShown && !document.hidden;

// Stavy „před zápasem / zahájen“ a „aktualizováno před …“ se průběžně přepočítávají podle hodin.
setInterval(() => { if (awake() && !state.busy && state.payload) { renderTips(); renderUpdated(); } }, 30e3);

// Skóre rozehraných zápasů se každou minutu zaktualizuje ze SofaScore (nestahuje se všechno znovu).
async function liveScoreTick() {
  if (!bridge || state.busy || !state.payload || !awake()) return;
  const now = Date.now();
  if (!state.payload.tips.some((t) => ["live", "started"].includes(matchState(t, now).kind))) return;
  try {
    const res = await bridge.tips.live();
    if (res.ok && res.data && !state.busy) {
      state.payload = { ...state.payload, tips: res.data };
      renderTips();
    }
  } catch { /* příště */ }
}
setInterval(liveScoreTick, 60e3);

// Tipy se na pozadí obnovují samy: když je okno vidět a data jsou starší než 3 hodiny (a po neúspěchu se to zkusí nejdřív za 10 minut;
// když Forebet blokuje Cloudflare, aplikace v hlavním procesu automatické stahování na 3 hodiny pozastaví).
// Tlačítko „Obnovit tipy“ zůstává pro okamžité stažení.
const AUTO_REFRESH_MS = 3 * 3600e3;
const AUTO_RETRY_MS = 10 * 60e3;
let lastAutoTry = 0;
function autoRefresh() {
  if (!bridge || state.busy || !state.payload || !awake()) return;
  const now = Date.now();
  const updated = state.payload.updatedAt ? Date.parse(state.payload.updatedAt) : 0;
  if (now - updated < AUTO_REFRESH_MS || now - lastAutoTry < AUTO_RETRY_MS) return;
  lastAutoTry = now;
  refresh({ silent: true, auto: true });
}
setInterval(autoRefresh, 60e3);

function wakeUp() {
  if (!awake()) return;
  autoRefresh();
  if (state.payload) { renderTips(); renderUpdated(); }
  liveScoreTick();
  if (app.dataset.view === "live") loadLiveList().then(loadLiveDetail);
}
document.addEventListener("visibilitychange", wakeUp);
if (bridge && bridge.onVisibleChange) bridge.onVisibleChange((shown) => { windowShown = shown; wakeUp(); });

start();
