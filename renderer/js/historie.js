/* Fotbalové tipy – rozhraní: Historie tipů a automatické vyhodnocení výsledků.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Historie ---------- */
const histBody = $("#history-body");
const OUTCOME_VIEW = {
  win: { icon: "circle-check", text: "Výhra" },
  loss: { icon: "circle-x", text: "Prohra" },
  void: { icon: "rotate-ccw", text: "Vráceno" },
};

/** Rozsah dnů pro filtr historie: dnes / vybraný den / tento kalendářní měsíc. */
const historyRange = () => {
  const today = localDay(new Date());
  if (state.range === "today") return { from: today, to: today };
  if (state.range === "yesterday") { const y = shiftDay(today, -1); return { from: y, to: y }; }
  if (state.range === "date") { const d = state.date || today; return { from: d, to: d }; }
  const [y, m] = today.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(last).padStart(2, "0")}` };
};
const fetchHistory = async (days, range = null) => {
  if (!bridge) return null;
  const res = await bridge.history.list(range || days);
  return res.ok ? res.data : null;
};

async function loadHistory() {
  const data = await fetchHistory(null, historyRange());
  if (data) state.history = data;
  renderHistory();
}
const statTiles = (s) => {
  const rate = s.hitRate === null ? "–" : `${Math.round(s.hitRate)} %`;
  const profit = s.profit === null ? "–" : fmtSigned(s.profit);
  const roiText = s.roiPct === null ? "bez skutečných kurzů" : `ROI ${s.roiPct > 0 ? "+" : s.roiPct < 0 ? "−" : ""}${nf1.format(Math.abs(s.roiPct))} %`;
  const tone = s.profit > 0 ? "pos" : s.profit < 0 ? "neg" : "muted";
  const rateTone = s.hitRate === null ? "" : s.hitRate >= 60 ? "good" : s.hitRate >= 45 ? "warn" : "bad";
  return {
    rate, profit, roi: roiText, profitCls: s.profit > 0 ? "stat--pos" : s.profit < 0 ? "stat--neg" : "",
    roiChip: `<span class="stat__chip stat__chip--${tone}">${esc(roiText)}</span>`,
    rateCls: rateTone ? `stat--${rateTone}` : "",
    rateBar: s.hitRate === null ? null : [{ w: s.hitRate, cls: `is-${rateTone}` }],
    // výhry / prohry / vrácené jako dělený pruh a barevná legenda
    outcomeBar: s.evaluated ? [{ w: (100 * s.wins) / s.evaluated, cls: "is-win" }, { w: (100 * s.losses) / s.evaluated, cls: "is-loss" }, { w: (100 * s.voids) / s.evaluated, cls: "is-void" }] : null,
    outcomeNote: `<span class="g">${s.wins} V</span><span class="r">${s.losses} P</span><span class="y">${s.voids} vr.</span>`,
  };
};

function renderHistory() {
  const h = state.history;
  $$("#hist-range [data-range]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.range === state.range)));
  const dateEl = $("#hist-date");
  dateEl.hidden = state.range !== "date";
  dateEl.value = state.date || localDay(new Date());
  markSort($("#history-table"), "data-hsort", state.hsort);
  if (!h) {
    $("#history-stats").innerHTML = "";
    histBody.innerHTML = "";
    $("#history-empty").hidden = false;
    $("#history-empty").textContent = bridge ? "Historie se načítá…" : "Historie je dostupná jen v aplikaci.";
      return;
  }
  const s = h.stats;
  const v = statTiles(s);
  // doplňky do prázdných míst dlaždic: čeká / soutěže, očekávaná vs. skutečná úspěšnost, rozpětí kurzů, zisk na tip
  const pending = Math.max(0, s.total - s.evaluated);
  const leagues = new Set(h.tips.map((t) => t.leagueKey)).size;
  const decided = h.tips.filter((t) => t.outcome === "win" || t.outcome === "loss");
  const expected = decided.length ? decided.reduce((a, t) => a + t.probability, 0) / decided.length : null;
  const odds = h.tips.filter((t) => t.odds && !t.oddsEstimated).map((t) => t.odds);
  const span = (txt) => `<span>${esc(txt)}</span>`;
  $("#history-stats").innerHTML = [
    stat(String(s.total), "tipů v období", "stat--accent", {
      bar: s.total ? [{ w: (100 * s.evaluated) / s.total, cls: "is-muted" }] : null,
      note: span(`${pending} čeká na výsledek`) + span(`${leagues} ${leagues === 1 ? "soutěž" : leagues > 0 && leagues < 5 ? "soutěže" : "soutěží"}`),
    }),
    stat(String(s.evaluated), "vyhodnoceno", "", { bar: v.outcomeBar, note: v.outcomeNote }),
    stat(v.rate, "úspěšnost", v.rateCls, { bar: v.rateBar, note: expected === null ? "" : span(`odhad zdrojů ${Math.round(expected)} %`) }),
    stat(s.avgOdds === null ? "–" : nf2.format(s.avgOdds), "průměrný kurz", "", {
      bar: s.avgOdds ? [{ w: 100 / s.avgOdds, cls: "is-muted" }] : null,
      note: odds.length ? span(`kurz značí ${Math.round(100 / s.avgOdds)} %`) + span(`${nf2.format(Math.min(...odds))}–${nf2.format(Math.max(...odds))}`) : "",
    }),
    stat(v.profit, "zisk (vklad 1)", v.profitCls, { note: v.roiChip + (s.evaluated && s.profit !== null ? span(`${fmtSigned(s.profit / s.evaluated)} na tip`) : "") }),
  ].join("");
  renderIcons();

  const list = sortList(h.tips.filter((t) => matchesQuery(t) && inLeagueFilter(t.leagueKey)), HIST_SORT, state.hsort);
  if (!list.some((t) => t.id === state.hselected)) state.hselected = null;
  histBody.innerHTML = list.map((t) => {
    const postponed = t.status === "postponed";   // odložený nebo zrušený zápas: sázka se vrací, ale píše se „Odloženo“
    const ov = postponed ? { icon: "clock", text: "Odloženo" } : OUTCOME_VIEW[t.outcome];
    const outcome = ov
      ? `<span class="outcome outcome--${postponed ? "void" : t.outcome}"><i data-lucide="${ov.icon}"></i>${ov.text}</span>`
      : `<span class="outcome outcome--none"${t.resultNote ? ` title="${esc(t.resultNote)}"` : ""}>—</span>`;
    const sel = t.id === state.hselected;
    return `<tr class="trow${t.outcome ? ` is-${t.outcome}` : ""}${sel ? " is-selected" : ""}" data-key="${esc(t.id)}" tabindex="${sel ? 0 : -1}" aria-selected="${sel}">
      <td class="c-time">${esc(fmtKickoff(t.kickoff))}</td>
      <td class="c-match"><span class="match">${esc(t.matchName)}</span></td>
      <td class="c-tip">${esc(t.tipLabel)}</td>
      <td class="c-score">${esc(fmtScore(t) || "–")}</td>
      <td class="c-prob"><span class="pill pill--${t.probClass}">${esc(fmtPct(t.probability))}</span></td>
      <td class="c-odds">${esc(fmtOdds(t))}</td>
      <td class="c-outcome">${outcome}</td></tr>`;
  }).join("");
  if (list.length && !$(`tr[tabindex="0"]`, histBody)) histBody.firstElementChild.tabIndex = 0;
  const empty = $("#history-empty");
  empty.hidden = list.length > 0;
  empty.textContent = h.tips.length ? "Hledání neodpovídá žádný tip." : "V tomto období nejsou žádné tipy.";
  $("#history-table").hidden = list.length === 0;
  renderCats();
  renderIcons();
}

const selectHistory = (key, { focus = false } = {}) => {
  const id = Number(key);
  state.hselected = id;
  $$("tr", histBody).forEach((tr) => {
    const on = Number(tr.dataset.key) === id;
    tr.classList.toggle("is-selected", on);
    tr.tabIndex = on ? 0 : -1;
    tr.setAttribute("aria-selected", String(on));
    if (on && focus) { tr.focus({ preventScroll: true }); tr.scrollIntoView({ block: "nearest" }); }
  });
};
bindRows(histBody, selectHistory, (key) => {
  const t = state.history?.tips.find((x) => x.id === Number(key));
  if (t) openExternal(t.url || t.sofascoreUrl);
});
bindSort($("#history-table"), "data-hsort", () => state.hsort, (s) => { state.hsort = s; store.set("hsort", s); }, () => renderHistory());

$$("#hist-range [data-range]").forEach((b) => b.addEventListener("click", () => {
  state.range = b.dataset.range;
  store.set("hist-range", state.range);
  loadHistory();
}));
$("#hist-date").addEventListener("change", (e) => {
  state.date = e.target.value;
  loadHistory();
});

/** Výsledky tipů a tiketů se na pozadí doplní při otevření Historie a Vyhodnocení (nejvýš jednou za 5 minut, bez hlášení). */
let lastAutoEvaluate = 0;
async function autoEvaluate() {
  if (!bridge || state.busy || Date.now() - lastAutoEvaluate < 5 * 60e3) return;
  lastAutoEvaluate = Date.now();
  try {
    const res = await bridge.history.evaluate();
    if (res.ok) { await loadHistory(); await loadTicketHistory(); }
  } catch { /* tiše: výsledky se doplní i při dalším stahování */ }
}
