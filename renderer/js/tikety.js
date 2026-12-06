/* Fotbalové tipy – rozhraní: Tikety, Vyhodnocení tiketů a slovní rozbor od Gemini.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Tikety (vytváření) a Vyhodnocení (výsledky, statistiky a slovní rozbor od Gemini) ---------- */
const TK_RANGES = ["tomorrow", "today", "yesterday", "week", "all"];
const tk = {                          // záložka Tikety
  day: ["today", "tomorrow"].includes(store.get("tk-day")) ? store.get("tk-day") : "today",   // pro který den se tikety vytvářejí
  omitted: store.get("tk-omitted"),   // poslední vytvoření: { forDay, analyzed, items } – zápasy, které do tiketů nepřišly
  message: null,                      // { text, error } k poslednímu vytvoření (chyba, nebo že nic nevzniklo)
  warning: "",                        // upozornění k poslednímu vytvoření (chybějící statistiky, zahozené tikety)
  busy: false, step: "", startedAt: 0, timer: null,
  selected: null,                     // tipId zápasu, jehož detail je vpravo
};
const ev = {                          // záložka Vyhodnocení
  range: TK_RANGES.includes(store.get("tk-range")) ? store.get("tk-range") : "all",          // která období se v seznamu ukazují
  selected: null,
  ai: store.get("tk-ai"), aiBusy: false,   // { text, at }: poslední rozbor zůstane i po restartu
};
let ticketHistory = null;             // tikety z databáze (jediný zdroj) i s výsledky, společné pro obě záložky
const savedTickets = () => (ticketHistory && ticketHistory.tickets) || [];
const CERTAINTY_CS = { good: "Vysoká jistota", ok: "Střední jistota", risky: "Nižší jistota" };
const TK_STATUS = { pending: "Čeká", win: "Vyhráno", loss: "Prohráno", void: "Vráceno" };
const LEG_MARK = { win: "✓", loss: "✗", void: "↺" };
const TK_NOTE = "Aplikace vezme tipy z Přehledu a ke každému zápasu stáhne ze SofaScore aktuální statistiky (forma, vzájemné zápasy, góly, zranění, domácí/venkovní výkonnost). Gemini z nich vybere tipy s dobrou oporou v datech a složí tikety. Celkový kurz a pravděpodobnost počítá aplikace; kurzy u Tipsportu se mohou lišit.";

const busyText = () => `${tk.step || "Připravuji tikety…"} (${Math.round((Date.now() - tk.startedAt) / 1000)} s)`;
const tickBusy = () => { const el = $("#tk-busy-text"); if (el) el.textContent = busyText(); };

/** Den (RRRR-MM-DD), pro který se tikety vytvářejí podle přepínače Dnes / Zítra. */
const tkTargetDay = () => { const today = localDay(new Date()); return tk.day === "tomorrow" ? nextDay(today) : today; };

/** Tikety pro den, který je zvolený ve vytváření. */
const tkTickets = () => savedTickets().filter((t) => t.day === tkTargetDay());

/** Uložené tikety za období zvolené ve vyhodnocení (podle dne zápasů). */
function evTickets() {
  const all = savedTickets();
  const today = localDay(new Date());
  if (ev.range === "tomorrow") return all.filter((t) => t.day === nextDay(today));
  if (ev.range === "today") return all.filter((t) => t.day === today);
  if (ev.range === "yesterday") return all.filter((t) => t.day === shiftDay(today, -1));
  if (ev.range === "week") return all.filter((t) => t.day >= shiftDay(today, -6) && t.day <= today);
  return all;
}

const legAttrs = (l) => (Number.isFinite(l.tipId) ? ` data-tip="${l.tipId}" tabindex="0" role="button"` : "");

/** Zápas mimo tikety s doplněným id tipu: starší výsledky ho neměly uložené, tak se najde v Přehledu podle názvu zápasu a tipu. */
const withTipId = (o) => {
  if (Number.isFinite(o.tipId)) return o;
  const t = (state.payload?.tips || []).find((x) => x.matchName === o.matchName && x.tipLabel === o.tipLabel);
  return t ? { ...o, tipId: t.id } : o;
};

/** Tip pro detail: nejnovější údaje z posledního stažení, u starších tiketů záloha z údajů uložených u nohy tiketu. */
function legTip(l) {
  const live = (state.payload?.tips || []).find((x) => x.id === l.tipId);
  if (live) return { ...live, reason: l.reason || "" };
  const [h, a] = l.home && l.away ? [l.home, l.away] : String(l.matchName).split(" – ");
  const scoreParts = /^(\d+):(\d+)$/.test(l.score || "") ? l.score.split(":").map(Number) : [null, null];
  return {
    id: l.tipId, home: h, away: a || "", matchName: l.matchName, league: l.league || "", tipLabel: l.tipLabel, probability: l.probability,
    probClass: l.probability > state.limits.highProbability ? "high" : "mid", probSource: "Scores24", odds: l.odds, oddsEstimated: false,
    kickoff: l.kickoff, status: l.score ? "finished" : "upcoming", homeScore: scoreParts[0], awayScore: scoreParts[1], sofascoreId: l.sofascoreId ?? null,
    url: l.url || "", forebetUrl: l.forebetUrl || "", sofascoreUrl: l.sofascoreUrl || "", outcome: l.outcome ?? null, outcomeSource: null, reason: l.reason || "",
  };
}

const omittedItems = () => ((tk.omitted && tk.omitted.items) || []).map(withTipId);
// zápasy, na které jde kliknout: zápasy mimo tikety (s důvodem) a nohy uložených tiketů
const tkLegs = () => [
  ...omittedItems().map((o) => ({ ...o, reason: `Nezařazeno do tiketů: ${o.reason}` })),
  ...savedTickets().flatMap((t) => t.legs),
];

/** Detail zápasu vedle seznamu tiketů: klik na nohu tiketu (nebo na nezařazený zápas) ukáže statistiky. Vrací funkci, která detail překreslí. */
function legDetail({ st, detailEl, matchEl, lists, onPick = () => {} }) {
  const render = () => {
    const leg = st.selected === null ? null : tkLegs().find((l) => l.tipId === st.selected);
    fillDetail(detailEl, matchEl, leg ? legTip(leg) : null, '<p class="detail__empty">Klikni na zápas v tiketu – ukážu statistiky, formu a vzájemné zápasy.</p>');
    $$(lists.map((sel) => `${sel} [data-tip]`).join(", ")).forEach((el) => el.classList.toggle("is-selected", Number(el.dataset.tip) === st.selected));
  };
  const pick = (e) => {
    if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return;
    const el = e.target.closest("[data-tip]");
    if (!el) return;
    e.preventDefault();
    st.selected = Number(el.dataset.tip);
    onPick();
    render();
  };
  for (const sel of lists) { $(sel).addEventListener("click", pick); $(sel).addEventListener("keydown", pick); }
  detailEl.addEventListener("click", onDetailLink);
  return render;
}
const renderTkDetail = legDetail({ st: tk, detailEl: $("#tk-detail"), matchEl: $("#tk-detail-match"), lists: ["#tk-list", "#tk-omitted"] });

const fmtProfit = (p) => (p === null ? "–" : `${p > 0 ? "+" : p < 0 ? "−" : ""}${nf2.format(Math.abs(p))}`);
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/** Souhrn tiketů za zvolené období: kolik jich je, jak dopadly, úspěšnost, kurz a zisk při vkladu 1 na tiket. */
function tkStatsHtml(list) {
  const n = (status) => list.filter((t) => t.status === status).length;
  const [win, loss, voided, pending] = [n("win"), n("loss"), n("void"), n("pending")];
  const decided = win + loss;
  const settled = win + loss + voided;
  const profit = list.filter((t) => t.profit !== null).reduce((s, t) => s + t.profit, 0);
  const rate = decided ? (100 * win) / decided : null;
  const roi = decided ? (100 * list.filter((t) => t.status === "win" || t.status === "loss").reduce((s, t) => s + t.profit, 0)) / decided : null;
  const roiText = roi === null ? "ROI –" : `ROI ${roi > 0 ? "+" : roi < 0 ? "−" : ""}${nf1.format(Math.abs(roi))} %`;
  const span = (txt) => `<span>${esc(txt)}</span>`;
  // Odhad zdrojů (součin pravděpodobností) bývá hodně nadsazený, proto se tu neukazuje. Smysl má hranice zisku: úspěšnost, při které
  // by sázení vycházelo na nulu při kurzech těchto tiketů (průměr 100 / kurz).
  const decidedList = list.filter((t) => (t.status === "win" || t.status === "loss") && t.totalOdds > 1);
  const breakEven = decidedList.length ? mean(decidedList.map((t) => 100 / t.totalOdds)) : null;
  const tone = rate === null ? "" : breakEven === null ? "warn" : rate >= breakEven + 5 ? "good" : rate >= breakEven ? "warn" : "bad";
  return [
    stat(String(list.length), "tiketů", "stat--accent", { bar: list.length ? [{ w: (100 * settled) / list.length, cls: "is-muted" }] : null, note: span(`${pending} čeká na výsledek`) }),
    stat(String(win), "vyhráno", "", {
      bar: settled ? [{ w: (100 * win) / settled, cls: "is-win" }, { w: (100 * loss) / settled, cls: "is-loss" }, { w: (100 * voided) / settled, cls: "is-void" }] : null,
      note: `<span class="g">${win} V</span><span class="r">${loss} P</span><span class="y">${voided} vr.</span>`,
    }),
    stat(rate === null ? "–" : `${Math.round(rate)} %`, "úspěšnost tiketů", tone ? `stat--${tone}` : "", { bar: rate === null ? null : [{ w: rate, cls: `is-${tone}` }], note: breakEven === null ? "" : `<span title="Úspěšnost, při které by sázení při kurzech těchto tiketů vycházelo na nulu">k nule stačí ${Math.round(breakEven)} %</span>` }),
    stat(list.length ? nf2.format(mean(list.map((t) => t.totalOdds))) : "–", "průměrný kurz tiketu"),
    stat(decided || voided ? fmtProfit(profit) : "–", "zisk (vklad 1 na tiket)", profit > 0 ? "stat--pos" : profit < 0 ? "stat--neg" : "", {
      note: `<span class="stat__chip stat__chip--${profit > 0 ? "pos" : profit < 0 ? "neg" : "muted"}">${esc(roiText)}</span>`,
    }),
  ].join("");
}

function tkCardHtml(t) {
  const [, m, d] = String(t.day).split("-").map(Number);
  const count = t.legs.length;
  const profit = t.status === "pending" ? "čeká" : fmtProfit(t.profit);
  return `<article class="tk-card tk-card--${t.status}">
    <div class="tk-card__head"><strong>${esc(t.name)}</strong>${t.verdict ? `<span class="tk-verdict tk-verdict--${t.verdict}">${CERTAINTY_CS[t.verdict] || ""}</span>` : ""}<small>${d}. ${m}. · ${count} ${count < 5 ? "zápasy" : "zápasů"}</small><span class="tk-chip tk-chip--${t.status}">${TK_STATUS[t.status]}</span></div>
    ${t.summary ? `<p class="tk-card__summary">${esc(t.summary)}</p>` : ""}
    <ul class="tk-legs">${t.legs.map((l) => `<li class="tk-leg is-${l.outcome || "pending"}"${legAttrs(l)}><i>${LEG_MARK[l.outcome] || "…"}</i>
      <span class="tk-leg__match">${esc(l.matchName)}</span><span class="tk-leg__tip">${esc(l.tipLabel)}</span><span class="tk-leg__score">${esc(l.score || "–")}</span><span class="tk-leg__odds">${esc(nf2.format(l.odds))}</span></li>`).join("")}</ul>
    <div class="tk-card__foot"><span>Kurz tiketu <b>${esc(nf2.format(t.totalOdds))}</b></span>${t.effectiveOdds && t.effectiveOdds !== t.totalOdds ? `<span>Skutečný kurz <b>${esc(nf2.format(t.effectiveOdds))}</b></span>` : ""}<span>Pravděpodobnost <b>${esc(nf1.format(t.jointProbability))} %</b></span>
      <span>Zisk <b class="${t.profit > 0 ? "is-pos" : t.profit < 0 ? "is-neg" : ""}">${esc(profit)}</b></span></div>
  </article>`;
}

/** Zápasy, které skončily mimo tikety, každý s důvodem; jdou rozkliknout. Ukazují se u dne, pro který se tikety vytvářejí. */
function omittedHtml() {
  const o = tk.omitted;
  if (!o || o.forDay !== tkTargetDay() || !o.items.length) return "";
  const [, m, d] = o.forDay.split("-").map(Number);
  return `<section class="tk-omitted"><h3 class="tk-omitted__title">Nezařazeno do tiketů na ${d}. ${m}.: ${o.items.length} z ${o.analyzed} zápasů – proč?</h3><ul>${omittedItems().map((it) => `<li${legAttrs(it)}>
    <span class="tk-omitted__match">${esc(it.matchName)}</span><span class="tk-omitted__tip">${esc(it.tipLabel)} · ${esc(nf2.format(it.odds))}</span><span class="tk-omitted__why">${esc(it.reason)}</span></li>`).join("")}</ul></section>`;
}

function renderTickets() {
  $$("#tk-day [data-tkday]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tkday === tk.day)));
  const list = tkTickets();

  const status = $("#tk-status");
  if (tk.busy) {
    status.innerHTML = `<div class="tk-busy"><span class="tk-busy__spin" aria-hidden="true"></span><p class="tk-busy__text" id="tk-busy-text">${esc(busyText())}</p>
      <p class="tk-busy__hint">Aplikace stahuje ze SofaScore statistiky zápasů a Gemini je pak vyhodnotí a složí tikety. Obvykle to trvá do dvou minut, mezitím můžeš přepnout na jinou záložku.</p></div>`;
  } else if (tk.message) {
    status.innerHTML = `<p class="empty tk-msg${tk.message.error ? " is-error" : ""}">${esc(tk.message.text)}</p>`;
  } else if (!ticketHistory) {
    status.innerHTML = `<p class="empty tk-msg">${bridge ? "Načítám tikety…" : "Tikety jsou dostupné jen v aplikaci."}</p>`;
  } else if (!list.length) {
    status.innerHTML = '<p class="empty tk-msg">Na tento den ještě nejsou tikety. Zvol den a klikni na „Vytvořit tikety (AI)“.</p>';
  } else {
    status.innerHTML = "";
  }
  const note = $("#tk-note");
  note.textContent = tk.warning || (ticketHistory && !savedTickets().length ? TK_NOTE : "");   // upozornění jen při potížích; vysvětlení, dokud nejsou žádné tikety
  note.hidden = !note.textContent;

  $("#tk-list").innerHTML = list.map(tkCardHtml).join("");
  $("#tk-omitted").innerHTML = omittedHtml();
  renderIcons();
}

function renderEvaluation() {
  $$("#ev-range [data-evrange]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.evrange === ev.range)));
  const list = evTickets();
  $("#ev-stats").innerHTML = tkStatsHtml(list);
  $("#ev-status").innerHTML = !ticketHistory
    ? `<p class="empty tk-msg">${bridge ? "Načítám tikety…" : "Tikety jsou dostupné jen v aplikaci."}</p>`
    : list.length ? "" : '<p class="empty tk-msg">V tomto období nejsou žádné uložené tikety. Vytvoř je v záložce Tikety.</p>';
  $("#ev-list").innerHTML = list.map(tkCardHtml).join("");
  renderIcons();
}

async function loadTicketHistory() {
  if (!bridge) return;
  const res = await bridge.tickets.history();
  if (res.ok) { ticketHistory = res.data; renderTickets(); renderEvaluation(); renderTkDetail(); }
}

function loadTickets() {
  renderTickets();
  renderTkDetail();
  loadTicketHistory();
}

function loadEvaluation() {
  renderEvaluation();
  renderEvAi();
  loadTicketHistory();
}

$$("#tk-day [data-tkday]").forEach((b) => b.addEventListener("click", () => {
  tk.day = b.dataset.tkday;
  store.set("tk-day", tk.day);
  renderTickets();
}));
$$("#ev-range [data-evrange]").forEach((b) => b.addEventListener("click", () => {
  ev.range = b.dataset.evrange;
  store.set("tk-range", ev.range);
  renderEvaluation();
}));
if (bridge) bridge.tickets.onProgress((message) => { tk.step = message; tickBusy(); });

$("#tk-create").addEventListener("click", async () => {
  if (!bridge || tk.busy) return;
  if (!geminiKey.has) { openKey(); toast("Nejdřív zadej Gemini API klíč (vlevo dole).", "error"); return; }
  const forDay = tkTargetDay(); // den platí pro to, co se právě žádá, i kdyby se mezitím přepnul filtr
  tk.busy = true;
  tk.step = "";
  tk.message = null;
  tk.warning = "";
  tk.startedAt = Date.now();
  tk.timer = setInterval(tickBusy, 1000);
  $("#tk-create").disabled = true;
  renderTickets();
  const res = await bridge.tickets.create({ day: tk.day, review: ev.ai && ev.ai.text ? ev.ai.text : "" });
  clearInterval(tk.timer);
  tk.busy = false;
  $("#tk-create").disabled = false;
  if (res.ok) {
    const r = res.data;
    tk.omitted = { forDay, analyzed: r.analyzed, items: r.omitted || [] };
    store.set("tk-omitted", tk.omitted);
    tk.message = r.tickets.length ? null : { text: `Gemini nenašel žádné tipy s dostatečnou oporou ve statistikách, žádný tiket nevznikl.${r.note ? ` ${r.note}` : ""}` };
    // upozornění se ukážou jen při potížích (chybějící statistiky, zahozené tikety)
    const parts = [];
    if (r.covered < r.analyzed) parts.push(`Statistiky se našly jen k ${r.covered} z ${r.analyzed} zápasů`);
    if (r.rejected) parts.push(`${r.rejected} ${r.rejected === 1 ? "tiket navržený" : "tiketů navržených"} AI porušil${r.rejected === 1 ? "" : "o"} pravidla a ${r.rejected === 1 ? "byl zahozen" : "bylo zahozeno"}`);
    tk.warning = parts.length ? `${parts.join(" · ")}.` : "";
    if (r.reused) toast("Podklady se od minula nezměnily – použila se předchozí odpověď Gemini, nový dotaz se neposlal.");
  } else {
    tk.message = { text: res.error, error: true };
  }
  renderTickets();
  loadTicketHistory();
});

/* ---------- Slovní vyhodnocení tiketů (Gemini) – panel ve vyhodnocení ---------- */
function renderEvAi(errorText = "") {
  const out = $("#ev-ai-out");
  const note = $("#ev-ai-note");
  const btn = $("#ev-ai-run");
  btn.disabled = ev.aiBusy;
  btn.classList.toggle("is-busy", ev.aiBusy);
  $("span", btn).textContent = ev.aiBusy ? "Vyhodnocuji…" : "Vyhodnotit pomocí AI";
  note.textContent = "";
  if (ev.aiBusy) { out.innerHTML = "<p>AI rozebírá tikety…</p>"; return; }
  if (errorText) { out.innerHTML = `<p class="is-error">${esc(errorText)}</p>`; return; }
  if (ev.ai && ev.ai.text) {
    out.innerHTML = aiHtml(cleanAi(ev.ai.text));
    note.textContent = `Vytvořeno ${fmtKickoff(ev.ai.at)}`;
    return;
  }
  out.innerHTML = '<p class="detail__empty">Klikni na „Vyhodnotit pomocí AI“ – Gemini slovně rozebere tvoje vyhodnocené tikety: co je špatně a na co si dát pozor.</p>';
}

$("#ev-ai-run").addEventListener("click", async () => {
  if (!bridge || ev.aiBusy) return;
  if (!geminiKey.has) { openKey(); renderEvAi("Nejdřív zadej Gemini API klíč (vlevo dole)."); return; }
  ev.aiBusy = true;
  renderEvAi();
  let res;
  try { res = await bridge.analysis.run(); } catch (err) { res = { ok: false, error: err.message }; }
  ev.aiBusy = false;
  if (res.ok) {
    ev.ai = { text: res.data, at: new Date().toISOString() };
    store.set("tk-ai", ev.ai);
    renderEvAi();
  } else renderEvAi(res.error);
});

/** Starší rozbory: bez úvodního upozornění před prvním nadpisem a bez části „Jak tikety dopadly“ (bez nadpisů zůstane text celý). */
function cleanAi(text) {
  const headingOf = (t) => { const m = /^(?:#+\s*)?\*\*(.+?)\*\*:?$|^#+\s*(.+?):?$/.exec(t); return m ? (m[1] || m[2]) : null; };
  const out = [];
  let skip = true;
  let found = false;
  for (const line of String(text).split(/\n+/)) {
    const h = headingOf(line.trim());
    if (h !== null) { found = true; skip = /jak tikety dopadly/i.test(h); }
    if (!skip) out.push(line);
  }
  return found && out.length ? out.join("\n") : text;
}

/** Jednoduché zobrazení textu od AI: odstavce, odrážky „- “ a **tučné**. */
function aiHtml(text) {
  const bold = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  const out = [];
  let list = [];
  const flush = () => { if (list.length) { out.push(`<ul>${list.join("")}</ul>`); list = []; } };
  for (const line of text.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    if (/^[-*•]\s+/.test(t)) list.push(`<li>${bold(t.replace(/^[-*•]\s+/, ""))}</li>`);
    else { flush(); out.push(`<p>${bold(t.replace(/^#+\s*/, ""))}</p>`); }
  }
  flush();
  return out.join("");
}
