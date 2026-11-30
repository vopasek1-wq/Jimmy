/* Fotbalové tipy – rozhraní: Přehled: filtry, tabulka tipů a detail tipu (forma, H2H, absence).
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Tipy: filtry ---------- */
const applyDayFilter = (t, today, tomorrow) => {
  switch (state.day) {
    case "today": return t.day === today;
    case "tomorrow": return t.day === tomorrow;
    default: return true;
  }
};

const computeVisible = () => {
  const tips = state.payload?.tips || [];
  const now = Date.now();
  const today = localDay(new Date(now));
  const tomorrow = nextDay(today);
  const list = tips.filter((t) => {
    if (!applyDayFilter(t, today, tomorrow)) return false;
    if (!inLeagueFilter(t.leagueKey)) return false;
    if (state.live) {
      const kind = matchState(t, now).kind;
      const playing = kind === "live" || kind === "started";
      if (state.live === "only" ? !playing : kind !== "wait") return false;   // „Nadcházející“ = jen zápasy, které ještě nezačaly
    }
    return matchesQuery(t);
  });
  return sortList(list, TIP_SORT, state.sort);
};

$$("#day-control [data-day]").forEach((b) => {
  b.addEventListener("click", () => {
    state.day = b.dataset.day;
    store.set("day", state.day);
    renderTips();
  });
});
$$("#live-control [data-live]").forEach((b) => {
  b.addEventListener("click", () => {
    state.live = state.live === b.dataset.live ? "" : b.dataset.live;   // druhé kliknutí filtr vypne
    store.set("live", state.live);
    renderTips();
  });
});
bindSort($("#tips-table"), "data-sort", () => state.sort, (s) => { state.sort = s; store.set("sort", s); }, () => renderTips());

/* ---------- Tipy: tabulka ---------- */
const tipsBody = $("#tips-body");

/** Název zápasu; u živého zápasu blikající červená tečka, u rozehraného i skončeného aktuální skóre. */
const matchHtml = (t, ms) => {
  const score = fmtScore(t);
  const live = ms.kind === "live" || ms.kind === "started";
  return `${live ? '<i class="live-dot" title="Právě se hraje"></i>' : ""}${esc(t.matchName)}${score && (live || ms.kind === "done") ? ` <b class="score${live ? " score--live" : ""}">${esc(score)}</b>` : ""}`;
};

const rowHtml = (t, now) => {
  const ms = matchState(t, now);
  const key = tipUid(t);
  const selected = key === state.selected;
  return `<tr class="trow is-${t.probClass}${selected ? " is-selected" : ""}${ms.kind === "done" ? " is-done" : ""}${ms.kind === "live" || ms.kind === "started" ? " is-live" : ""}" data-key="${esc(key)}" tabindex="${selected ? 0 : -1}" aria-selected="${selected}">
    <td class="c-time">${esc(fmtKickoff(t.kickoff))}</td>
    <td class="c-match"><span class="match">${matchHtml(t, ms)}</span></td>
    <td class="c-tip">${esc(t.tipLabel)}</td>
    <td class="c-prob"><span class="pill pill--${t.probClass}"${t.probSource !== "Scores24" ? ` title="Scores24 procento neuvedl – hodnota z ${esc(t.probSource)}"` : ""}>${esc(fmtPct(t.probability))}</span></td>
    <td class="c-odds"${t.oddsEstimated ? ' title="Odhad z pravděpodobnosti – zdroj kurz neuvedl"' : ""}>${esc(fmtOdds(t))}</td>
    <td class="c-value ${valueOf(t) === null ? "" : valueOf(t) > 0 ? "is-pos" : valueOf(t) < 0 ? "is-neg" : ""}">${esc(fmtValue(valueOf(t)))}</td>
  </tr>`;
};

const emptyTipsText = () => {
  const p = state.payload;
  const total = p?.tips.length || 0;
  if (state.busy && !total) return "Stahuji tipy…";
  if (!total) {
    if (!p || !p.updatedAt) return state.error || (p && !p.success) ? "Tipy se nepodařilo načíst – viz upozornění nahoře." : "Zatím nejsou stažené žádné tipy. Klikni na „Obnovit tipy“.";
    return `Zdroje teď neobsahují žádný zápas, který splňuje filtry (nad ${state.limits.minProbability} %, kurz alespoň ${nf2.format(state.limits.minOdds)}).`;
  }
  if (state.live === "only") return "Právě se nehraje žádný zápas z tipů. Druhé kliknutí na „Živě“ filtr vypne.";
  if (state.live === "hide") return "Žádný nadcházející zápas – všechny už začaly nebo skončily. Druhé kliknutí na „Nadcházející“ filtr vypne.";
  return `Výběru neodpovídá žádný tip (celkem ${total}). Zkus jiný den, nebo vypni filtry.`;
};

function renderTips() {
  state.visible = computeVisible();
  const keys = state.visible.map(tipUid);
  if (!keys.includes(state.selected)) state.selected = keys[0] ?? null;

  const hadFocus = tipsBody.contains(document.activeElement);
  const now = Date.now();
  tipsBody.innerHTML = state.visible.map((t) => rowHtml(t, now)).join("");
  if (hadFocus && state.selected) $(`tr[tabindex="0"]`, tipsBody)?.focus({ preventScroll: true });
  if (state.visible.length && !$(`tr[tabindex="0"]`, tipsBody)) tipsBody.firstElementChild.tabIndex = 0;

  const empty = $("#tips-empty");
  empty.hidden = state.visible.length > 0;
  empty.textContent = state.visible.length ? "" : emptyTipsText();
  $("#tips-table").hidden = state.visible.length === 0;

  $$("#day-control [data-day]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.day === state.day)));
  $$("#live-control [data-live]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.live === state.live)));
  markSort($("#tips-table"), "data-sort", state.sort);

  const p = state.payload;
  const total = p?.tips.length || 0;
  $("#tips-note").textContent = p && p.updatedLabel
    ? `${state.visible.length} z ${total} · aktualizováno ${p.updatedLabel}`
    : (total ? `${state.visible.length} z ${total}` : "");

  renderDetail();
  renderCats();
}

const selectTip = (key, { focus = false } = {}) => {
  if (key === state.selected && !focus) return;
  state.selected = key;
  $$("tr", tipsBody).forEach((tr) => {
    const on = tr.dataset.key === key;
    tr.classList.toggle("is-selected", on);
    tr.tabIndex = on ? 0 : -1;
    tr.setAttribute("aria-selected", String(on));
    if (on && focus) { tr.focus({ preventScroll: true }); tr.scrollIntoView({ block: "nearest" }); }
  });
  renderDetail();
};

const tipByKey = (key) => state.visible.find((t) => tipUid(t) === key);

const bindRows = (body, onSelect, onOpen) => {
  body.addEventListener("click", (e) => {
    const tr = e.target.closest("tr[data-key]");
    if (tr) onSelect(tr.dataset.key);
  });
  body.addEventListener("dblclick", (e) => {
    const tr = e.target.closest("tr[data-key]");
    if (tr) onOpen(tr.dataset.key);
  });
  body.addEventListener("keydown", (e) => {
    const tr = e.target.closest("tr[data-key]");
    if (!tr) return;
    const rows = $$("tr[data-key]", body);
    const i = rows.indexOf(tr);
    let next = null;
    if (e.key === "ArrowDown") next = rows[Math.min(rows.length - 1, i + 1)];
    else if (e.key === "ArrowUp") next = rows[Math.max(0, i - 1)];
    else if (e.key === "Home") next = rows[0];
    else if (e.key === "End") next = rows[rows.length - 1];
    else if (e.key === "Enter") { e.preventDefault(); onOpen(tr.dataset.key); return; }
    if (next) {
      e.preventDefault();
      onSelect(next.dataset.key, { focus: true });
    }
  });
};

bindRows(
  tipsBody,
  (key, opts) => selectTip(key, opts),
  (key) => { const t = tipByKey(key); if (t) openExternal(t.url || t.sofascoreUrl); },
);

/* ---------- Detail tipu ---------- */
const detailEl = $("#detail");
const detailMatch = $("#detail-match");

/* ---------- Forma, H2H a absence v detailu tipu (SofaScore) ---------- */
const detailStats = new Map(); // sofascoreId → { loading } | { data } | { error }

const formChips = (form) => form.split(" ").reverse() // nejnovější vpravo
  .map((r) => `<i class="fchip fchip--${r}" title="${r === "V" ? "výhra" : r === "R" ? "remíza" : "prohra"}">${esc(r)}</i>`).join("");

const teamFormRow = (name, f, venueLabel, venue) => {
  if (!f) return "";
  const goals = f.goly_na_zapas ? `Ø ${nf1.format(f.goly_na_zapas.dal)} : ${nf1.format(f.goly_na_zapas.obdrzel)} gólu` : "";
  const where = venue ? `${venueLabel} ${venue.V} V · ${venue.R} R · ${venue.P} P` : "";
  const last = (f.posledni_zapasy || []).map((x) => `• ${x}`).join("\n");
  return `<div class="dform" title="${esc(last)}"><span class="dform__team">${esc(name)}</span><span class="dform__chips">${formChips(f.forma)}</span>
    <span class="dform__meta">${esc([goals, where].filter(Boolean).join(" · "))}</span></div>`;
};

/** Prstencový koláč: `pct` % výseče barvy `cls` (is-over / is-yes), ve středu procenta. */
const donut = (pct, cls) => {
  const r = 20;
  const c = 2 * Math.PI * r;
  return `<svg class="donut ${cls}" viewBox="0 0 52 52" aria-hidden="true"><circle class="donut__bg" cx="26" cy="26" r="${r}"/>
    <circle class="donut__fg" cx="26" cy="26" r="${r}" stroke-dasharray="${((pct / 100) * c).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 26 26)"/>
    <text x="26" y="30.5" text-anchor="middle">${Math.round(pct)} %</text></svg>`;
};

/** Góly v posledních zápasech obou týmů: více / méně než 1,5, 2,5 a 3,5 gólu a oba týmy skórovaly (koláče z Forebetu, jinak ze SofaScore). */
function goalChartsHtml(t, ch) {
  if (!ch || !ch.home || !ch.away) return "";
  const cell = (s, key, cls) => `<div class="dgoals__cell">${donut(s[key], cls)}</div>`;
  const rows = [["over15", "1,5"], ["over25", "2,5"], ["over35", "3,5"]].map(([key, label]) => `<div class="dgoals__row">
    ${cell(ch.home, key, "is-over")}<div class="dgoals__mid"><b>${label}</b><small>gólu</small></div>${cell(ch.away, key, "is-over")}</div>`).join("");
  const btts = Number.isFinite(ch.home.btts) && Number.isFinite(ch.away.btts)
    ? `<div class="dgoals__row dgoals__row--btts">${cell(ch.home, "btts", "is-yes")}<div class="dgoals__mid"><small>oba týmy<br>skórovaly</small></div>${cell(ch.away, "btts", "is-yes")}</div>` : "";
  return `<div class="dstats__title">${ch.n ? `Posledních ${ch.n} zápasů` : "Poslední zápasy"} <small>góly v zápase, podle ${esc(ch.zdroj)}</small></div>
    <div class="dgoals"><div class="dgoals__head"><span>${esc(t.home)}</span><span>${esc(t.away)}</span></div>${rows}${btts}</div>`;
}

function detailStatsBody(t, st, charts) {
  const parts = [];
  parts.push(`<div class="dstats__title">Forma <small>posledních 5 zápasů, nejnovější vpravo</small></div>`
    + (teamFormRow(t.home, st.forma_domaci, "doma", st.forma_domaci && st.forma_domaci.doma) || '<p class="dstats__none">Forma domácích není k dispozici.</p>')
    + (teamFormRow(t.away, st.forma_hoste, "venku", st.forma_hoste && st.forma_hoste.venku) || '<p class="dstats__none">Forma hostů není k dispozici.</p>'));
  const h = st.h2h;
  if (h && h.zapasu) {
    const total = h.domaci_vyhry + h.remizy + h.hoste_vyhry;
    const w = (n) => `${total ? (100 * n) / total : 0}%`;
    const extra = [h.goly_na_zapas !== undefined ? `Ø ${nf1.format(h.goly_na_zapas)} gólu` : "", h.oba_skorovaly !== undefined ? `oba skórovali ${h.oba_skorovaly}×` : ""].filter(Boolean).join(" · ");
    parts.push(`<div class="dstats__title">Vzájemné zápasy <small>${h.zapasu} ${h.zapasu === 1 ? "zápas" : h.zapasu < 5 ? "zápasy" : "zápasů"}</small></div>
      <div class="dh2h" title="${esc((h.posledni || []).join("\n"))}"><div class="dh2h__bar"><i class="is-home" style="width:${w(h.domaci_vyhry)}"></i><i class="is-draw" style="width:${w(h.remizy)}"></i><i class="is-away" style="width:${w(h.hoste_vyhry)}"></i></div>
      <div class="dh2h__legend"><span>${esc(t.home)} ${h.domaci_vyhry}</span><span>remíz ${h.remizy}</span><span>${esc(t.away)} ${h.hoste_vyhry}</span></div>${extra ? `<div class="dh2h__extra">${esc(extra)}</div>` : ""}</div>`);
  } else if (h) {
    parts.push('<div class="dstats__title">Vzájemné zápasy</div><p class="dstats__none">Dřív spolu nehráli (nebo data nejsou).</p>');
  }
  parts.push(goalChartsHtml(t, charts));
  const z = st.zraneni;
  if (z) {
    const side = (name, list) => `<div class="dmiss__row"><b>${esc(name)}</b><span>${list.length ? esc(list.join(" · ")) : "bez hlášených absencí"}</span></div>`;
    parts.push(`<div class="dstats__title">Absence <small>podle SofaScore, mohou být neúplné</small></div><div class="dmiss">${side(t.home, z.domaci)}${side(t.away, z.hoste)}</div>`);
  }
  return parts.join("");
}

/** Obsah sekce se statistikami: z mezipaměti, nebo „načítám“ (a načtení se spustí). */
function detailStatsHtml(t) {
  if (!bridge) return "";
  if (!t.sofascoreId) return '<p class="dstats__none">Zápas není spárovaný se SofaScore, statistiky nejsou.</p>';
  const c = detailStats.get(t.sofascoreId);
  if (!c) { loadDetailStats(t); return '<p class="dstats__none">Načítám formu a vzájemné zápasy…</p>'; }
  if (c.loading) return '<p class="dstats__none">Načítám formu a vzájemné zápasy…</p>';
  if (c.error) return `<p class="dstats__none">Statistiky se nepodařilo načíst (${esc(c.error)}).</p>`;
  return detailStatsBody(t, c.data, c.charts);
}

async function loadDetailStats(t) {
  detailStats.set(t.sofascoreId, { loading: true });
  let entry;
  try {
    const res = await bridge.tips.stats(t.sofascoreId, t.forebetUrl);
    entry = res.ok && res.data.complete ? { data: res.data.stats, charts: res.data.charts } : { error: res.ok ? "chybí údaje o formě" : res.error };
  } catch (err) {
    entry = { error: err.message || String(err) };
  }
  if (entry.error) detailStats.delete(t.sofascoreId); else detailStats.set(t.sofascoreId, entry); // při chybě se příště zkusí znovu
  $$(`.dstats[data-sofa="${t.sofascoreId}"]`).forEach((box) => {
    box.innerHTML = entry.error ? `<p class="dstats__none">Statistiky se nepodařilo načíst (${esc(entry.error)}).</p>` : detailStatsBody(t, entry.data, entry.charts);
  });
}

/** Detail tipu `t` v kartě (`box` = obsah, `matchEl` = název zápasu v záhlaví); stejný pro Přehled i Tikety. */
function fillDetail(box, matchEl, t, emptyHtml) {
  box._tip = t || null;
  matchEl.textContent = t ? t.matchName : "";
  matchEl.title = t ? t.matchName : "";
  if (!t) { box.innerHTML = emptyHtml; return; }
  const now = Date.now();
  const ms = matchState(t, now);
  const kickoff = Date.parse(t.kickoff);
  const when = `${fmtKickoff(t.kickoff)} · ${ms.kind === "wait" ? untilText(kickoff - now) : ms.text}`;
  const facts = [];
  if (t.outcome) {
    const names = { win: "Výhra", loss: "Prohra", void: "Vráceno" };
    facts.push(["Výsledek", `${names[t.outcome] || t.outcome}${t.outcomeSource && t.outcomeSource !== "manual" ? " (automaticky)" : ""}`]);
  } else if (t.resultNote) {
    facts.push(["Bez výsledku", t.resultNote]);   // proč se výsledek zatím nenašel
  }
  const hi = state.limits.highProbability;
  const val = valueOf(t);
  const kpis = [
    stat(fmtPct(t.probability), "Pravděpodobnost", "stat--accent"),
    stat(t.odds ? nf2.format(t.odds) : "–", t.oddsEstimated ? "Kurz (odhad)" : "Kurz"),
    stat(fmtValue(val), "Výhoda", val === null ? "" : val > 0 ? "stat--pos" : val < 0 ? "stat--neg" : ""),
  ].join("");
  const links = [["scores24", "Scores24", t.url], ["forebet", "Forebet", t.forebetUrl], ["sofascore", "SofaScore", t.sofascoreUrl]]
    .map(([act, name, url]) => `<button class="btn btn--ghost btn--sm" type="button" data-act="${act}"${url ? "" : ` disabled title="${name}: zápas nenalezen"`}><i data-lucide="external-link"></i>${name}</button>`).join("");
  box.innerHTML = `
    <div class="detail__when">Začátek <b>${esc(when)}</b></div>
    <div class="detail__tip">${esc(t.tipLabel)}<span class="detail__state is-${t.probClass}">${t.probClass === "high" ? `NAD ${hi} %` : `${state.limits.minProbability}–${hi} %`}</span></div>
    ${t.reason ? `<p class="detail__why">${esc(t.reason)}</p>` : ""}
    <div class="stat-row stat-row--detail">${kpis}</div>
    ${facts.length ? `<dl class="facts">${facts.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
    <div class="detail__actions">${links}</div>
    <div class="dstats" data-sofa="${t.sofascoreId || ""}">${detailStatsHtml(t)}</div>`;
  renderIcons();
}

function renderDetail() {
  const t = tipByKey(state.selected);
  fillDetail(detailEl, detailMatch, t, `<p class="detail__empty">${state.visible.length ? "Vyber tip v tabulce." : "Žádný tip k zobrazení."}<br>Dvojklik na řádek otevře zápas na Scores24.</p>`);
}

/** Tlačítka s odkazy v detailu (Přehled i Tikety): odkaz podle tipu, který je v kartě právě zobrazený. */
const onDetailLink = (e) => {
  const btn = e.target.closest("button[data-act]");
  const t = e.currentTarget._tip;
  if (!btn || !t) return;
  const url = { scores24: t.url, forebet: t.forebetUrl, sofascore: t.sofascoreUrl }[btn.dataset.act];
  if (url) openExternal(url);
};
detailEl.addEventListener("click", onDetailLink);
