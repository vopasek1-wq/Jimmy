/* Fotbalové tipy – rozhraní: Navigace mezi záložkami, hledání (Ctrl + K) a řazení tabulek.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Navigace ---------- */
const VIEWS = ["overview", "live", "tickets", "evaluation", "history"];
const showView = (view) => {
  if (!VIEWS.includes(view)) view = "overview";
  app.dataset.view = view;
  $$(".nav__link").forEach((l) => {
    const active = l.dataset.view === view;
    l.classList.toggle("is-active", active);
    if (active) l.setAttribute("aria-current", "page");
    else l.removeAttribute("aria-current");
  });
  $("#main").scrollTop = 0;
  window.scrollTo(0, 0);
  try { sessionStorage.setItem("tips:view", view); } catch { /* bez úložiště */ }
  if (view === "history") loadHistory();
  if (view === "history" || view === "evaluation") autoEvaluate();
  if (view === "live") startLive();
  else stopLive();
  if (view === "tickets") loadTickets();
  if (view === "evaluation") loadEvaluation();
  renderCats();
};

$$(".nav__link").forEach((link) => {
  link.title = link.textContent.trim();
  link.addEventListener("click", (e) => {
    e.preventDefault();
    showView(link.dataset.view);
  });
});
$(".brand").addEventListener("click", (e) => {
  e.preventDefault();
  showView("overview");
});

/* ---------- Hledání (Ctrl + K) ---------- */
const search = $("#search");
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    e.preventDefault();
    search.focus();
    search.select();
  }
});
search.form.addEventListener("submit", (e) => e.preventDefault()); // Enter v hledání nesmí odeslat formulář (stránka by se načetla znovu); inline onsubmit by CSP zablokovala
search.addEventListener("input", () => {
  state.query = norm(search.value.trim());
  renderTips();
  renderHistory();
});
search.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && search.value) {
    search.value = "";
    search.dispatchEvent(new Event("input"));
    e.stopPropagation();
  }
});

const matchesQuery = (t) => {
  if (!state.query) return true;
  const hay = norm(`${t.matchName} ${t.league} ${t.leagueShort} ${t.tipLabel} ${t.sources.join(" ")}`);
  return state.query.split(/\s+/).every((w) => hay.includes(w));
};

/* ---------- Řazení ---------- */
const OUTCOME_ORDER = { win: 1, loss: 2, void: 3 };
const TIP_SORT = {
  time: (t) => Date.parse(t.kickoff),
  match: (t) => t.matchName,
  league: (t) => t.league,
  tip: (t) => t.tipLabel,
  prob: (t) => t.probability,
  odds: (t) => t.odds,
  value: valueOf,
  source: (t) => t.sources.join(" + "),
  status: (t) => matchState(t).order,
};
const HIST_SORT = {
  ...TIP_SORT,
  score: (t) => (t.homeScore !== null && t.awayScore !== null ? t.homeScore * 100 + t.awayScore : null),
  outcome: (t) => OUTCOME_ORDER[t.outcome] ?? null,
};
const DESC_FIRST = new Set(["prob", "odds", "value", "score"]);

const sortList = (list, table, { key, dir }) => {
  const value = table[key] || table.time;
  const sign = dir === "desc" ? -1 : 1;
  return list.slice().sort((a, b) => {
    const x = value(a);
    const y = value(b);
    const nx = x === null || x === undefined;
    const ny = y === null || y === undefined;
    if (nx || ny) {
      if (nx && ny) return 0;
      return nx ? 1 : -1; // chybějící hodnoty vždy na konec
    }
    const diff = typeof x === "string" ? x.localeCompare(y, "cs") : x - y;
    if (diff) return diff * sign;
    return Date.parse(a.kickoff) - Date.parse(b.kickoff) || b.probability - a.probability;
  });
};

const markSort = (table, attr, sort) => {
  $$(`th`, table).forEach((th) => {
    const btn = $(`button[${attr}]`, th);
    if (!btn) return;
    if (btn.getAttribute(attr) === sort.key) th.setAttribute("aria-sort", sort.dir === "asc" ? "ascending" : "descending");
    else th.removeAttribute("aria-sort");
  });
};

const bindSort = (table, attr, getSort, setSort, rerender) => {
  table.addEventListener("click", (e) => {
    const btn = e.target.closest(`button[${attr}]`);
    if (!btn) return;
    const key = btn.getAttribute(attr);
    const cur = getSort();
    const first = DESC_FIRST.has(key) || (attr === "data-hsort" && key === "time") ? "desc" : "asc";
    setSort(cur.key === key ? { key, dir: cur.dir === "asc" ? "desc" : "asc" } : { key, dir: first });
    rerender();
  });
};
