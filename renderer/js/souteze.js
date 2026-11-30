/* Fotbalové tipy – rozhraní: Levý sloupec: soutěže jako filtr.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Levý sloupec: soutěže jako filtr ---------- */
const catsEl = $("#cats");
const badgeOf = (short) => {
  const words = short.split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : short.slice(0, 2)).toUpperCase();
};

// Levý sloupec: ligy se jmenují podle zemí (Francie, Itálie…), evropské poháry zůstávají pod svým názvem.
// Vlajky (flag-icons, MIT; soubory ve vendor/flags): emoji vlajky Windows neukazuje. Poháry nejsou země, ty zůstávají se zkratkou.
const COUNTRY_FLAG = { EPL: "gb-eng", LALIGA: "es", SERIEA: "it", BUNDESLIGA: "de", LIGUE1: "fr", EREDIVISIE: "nl", PORTUGAL: "pt", BELGIE: "be", TURECKO: "tr", SKOTSKO: "gb-sct", CESKO: "cz", NORSKO: "no", BULHARSKO: "bg" };
const leagueLabel = (l) => (String(l.nameCs || "").includes(" – ") ? l.nameCs.split(" – ")[0] : l.short);
// Domácí poháry jsou v levém sloupci pod svou zemí: filtr je skupina (klíč hlavní ligy země), ne jednotlivá soutěž.
const groupOfKey = new Map();
const inLeagueFilter = (leagueKey) => !state.league || (groupOfKey.get(leagueKey) || leagueKey) === state.league;

/** Počty zápasů podle soutěže pro právě otevřenou záložku. */
function leagueCounts() {
  const view = app.dataset.view;
  const counts = {};
  let list = [];
  if (view === "live") list = liveOfOverview();
  else if (view === "history") list = (state.history?.tips || []).filter(matchesQuery);
  else {
    const today = localDay(new Date());
    const tomorrow = nextDay(today);
    list = (state.payload?.tips || []).filter((t) => applyDayFilter(t, today, tomorrow) && matchesQuery(t));
  }
  for (const x of list) { const g = groupOfKey.get(x.leagueKey) || x.leagueKey; counts[g] = (counts[g] || 0) + 1; }
  return { counts, total: list.length };
}

function renderCats() {
  if (!state.leagues.length) { catsEl.innerHTML = ""; return; }
  const { counts, total } = leagueCounts();
  const item = (key, name, badge, count, title = name) => `<button type="button" class="cat${state.league === key ? " is-active" : ""}${count ? "" : " is-empty"}" data-league="${esc(key)}" title="${esc(title)}" aria-pressed="${state.league === key}">
    ${badge.startsWith("flag:") ? `<span class="cat__badge cat__badge--flag"><img src="vendor/flags/${esc(badge.slice(5))}.svg" alt="" width="26" height="26"></span>` : `<span class="cat__badge">${esc(badge)}</span>`}<span class="cat__name">${esc(name)}</span><span class="cat__count">${count}</span></button>`;
  catsEl.innerHTML = `<div class="cats__title">Soutěže</div>${item("", "Všechny soutěže", "★", total)}${state.leagues.filter((l) => l.group === l.key && (counts[l.key] || state.league === l.key)).map((l) => item(l.key, leagueLabel(l), COUNTRY_FLAG[l.key] ? `flag:${COUNTRY_FLAG[l.key]}` : badgeOf(l.short), counts[l.key] || 0, state.leagues.filter((x) => x.group === l.key).map((x) => (x.key === l.key ? x.nameCs || x.short : x.short)).join(", "))).join("")}`;
}

catsEl.addEventListener("click", (e) => {
  const btn = e.target.closest(".cat");
  if (!btn) return;
  state.league = btn.dataset.league;
  store.set("league", state.league);
  renderTips();
  renderHistory();
  renderLiveList();
});
