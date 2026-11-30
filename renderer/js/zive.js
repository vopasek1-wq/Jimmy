/* Fotbalové tipy – rozhraní: Živé zápasy (SofaScore).
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Živé zápasy (SofaScore) ---------- */
const live = { list: [], selected: null, detail: null, timer: 0, error: null, loaded: false };
const liveListEl = $("#live-list");
const liveDetailEl = $("#live-detail");

const tipsOfMatch = (id) => (state.payload?.tips || []).filter((t) => t.sofascoreId === id);

/** Živé zápasy jen z tipů v Přehledu (spárované přes SofaScore ID). */
const liveOfOverview = () => {
  const ids = new Set((state.payload?.tips || []).map((t) => t.sofascoreId).filter(Boolean));
  return live.list.filter((m) => ids.has(m.id));
};

function renderLiveList() {
  renderCats();
  const shown = liveOfOverview().filter((m) => inLeagueFilter(m.leagueKey));
  $("#live-note").textContent = live.loaded ? `${shown.length} ${shown.length === 1 ? "zápas" : shown.length < 5 && shown.length ? "zápasy" : "zápasů"}` : "";
  if (!shown.length) {
    liveListEl.innerHTML = `<p class="empty">${esc(live.error ? `Živé zápasy se nepodařilo načíst: ${live.error}` : !live.loaded ? "Načítám živé zápasy…"
      : "Právě se nehraje žádný zápas z Přehledu.")}</p>`;
    return;
  }
  let group = "";
  liveListEl.innerHTML = shown.map((m) => {
    const head = m.title;
    const title = head !== group ? `<h3 class="live-group">${esc(head)}</h3>` : "";
    group = head;
    const tips = tipsOfMatch(m.id);
    return `${title}<button type="button" class="live-row${m.id === live.selected ? " is-selected" : ""}" data-id="${m.id}">
      <span class="live-row__min"><i class="live-dot"></i>${esc(m.minute)}</span>
      <span class="live-row__teams"><span>${esc(m.home)}</span><span>${esc(m.away)}</span></span>
      ${tips.length ? `<span class="live-row__tip" title="${esc(tips.map((t) => t.tipLabel).join(", "))}">${esc(tips.map((t) => t.tipLabel).join(", "))}</span>` : "<span></span>"}
      <span class="live-row__score"><span>${m.homeScore}</span><span>${m.awayScore}</span></span></button>`;
  }).join("");
}

/** Graf tlaku: nad osou tlak domácích, pod ní hostů; červená čára = aktuální minuta, dole branky. */
function momentumSvg(graph, incidents) {
  const W = 300;
  const last = graph[graph.length - 1].m;
  const span = Math.max(90, last);
  const X = (m) => (m / span) * W;
  const maxAbs = Math.max(60, ...graph.map((p) => Math.abs(p.v)));
  const k = 38 / maxAbs;
  const area = (sign) => {
    const pts = graph.map((p) => `${X(p.m).toFixed(1)},${(40 - sign * Math.max(0, sign * p.v) * k).toFixed(1)}`);
    return `M${X(graph[0].m).toFixed(1)},40 L${pts.join(" L")} L${X(last).toFixed(1)},40 Z`;
  };
  const goals = incidents.filter((i) => i.kind === "goal").map((g) =>
    `<circle cx="${X(g.minute).toFixed(1)}" cy="86" r="3.2" fill="#fff" stroke="${g.home ? "#36b5f4" : "#ff6b6b"}" stroke-width="1.2"><title>${g.minute}' ${esc(g.player)}</title></circle>`).join("");
  return `<svg class="momentum" viewBox="0 0 ${W} 92" role="img" aria-label="Průběh zápasu">
    <rect x="0" y="0" width="${W}" height="40" fill="rgba(43,210,107,.10)"/><rect x="0" y="40" width="${W}" height="40" fill="rgba(59,143,240,.12)"/>
    <path d="${area(1)}" fill="rgba(43,210,107,.75)"/><path d="${area(-1)}" fill="rgba(59,143,240,.8)"/>
    <line x1="0" y1="40" x2="${W}" y2="40" stroke="rgba(255,255,255,.25)" stroke-width=".5"/>
    <line x1="${X(45)}" y1="0" x2="${X(45)}" y2="80" stroke="rgba(255,255,255,.18)" stroke-width=".5" stroke-dasharray="2 2"/>
    <line x1="${X(last).toFixed(1)}" y1="0" x2="${X(last).toFixed(1)}" y2="80" stroke="#ff3b3b" stroke-width="1.2"/>${goals}</svg>`;
}

function eventsHtml(incidents) {
  if (!incidents.length) return '<p class="empty">Zatím žádné branky ani karty.</p>';
  const text = (i) => {
    if (i.kind === "goal") {
      const score = i.homeScore !== null ? ` (${i.homeScore}:${i.awayScore})` : "";
      return `⚽ ${esc(i.player)}${i.own ? " (vlastní)" : i.penalty ? " (pen.)" : ""}${score}`;
    }
    return `<i class="card-mark card-mark--${i.kind}"></i>${esc(i.player)}`;
  };
  return `<ul class="events">${[...incidents].reverse().map((i) => `<li><span class="ev-home">${i.home ? text(i) : ""}</span><span class="ev-min">${i.minute}'</span><span>${i.home ? "" : text(i)}</span></li>`).join("")}</ul>`;
}

function statsHtml(stats) {
  if (!stats.length) return '<p class="empty">Statistiky zatím nejsou k dispozici.</p>';
  return stats.map((st) => {
    const h = st.homeValue ?? 0;
    const a = st.awayValue ?? 0;
    const total = h + a || 1;
    return `<div class="stat-line"><div class="stat-line__caption"><span>${esc(st.home)}</span><b>${esc(st.label)}</b><span>${esc(st.away)}</span></div>
      <div class="stat-line__bar"><i class="h" style="flex:${h / total} 1 0"></i><i class="a" style="flex:${a / total} 1 0"></i></div></div>`;
  }).join("");
}

function renderLiveDetail() {
  const m = live.list.find((x) => x.id === live.selected);
  $("#live-open").hidden = !m;
  if (!m) {
    liveDetailEl.innerHTML = '<p class="detail__empty">Vyber zápas vlevo – ukážu průběh zápasu, střely na hřišti, branky a statistiky ze SofaScore.</p>';
    return;
  }
  $("#live-open").dataset.url = m.url;
  const d = live.detail && live.detail.id === m.id ? live.detail : null;
  const head = `<div class="live-head"><div class="live-head__team">${esc(m.home)}</div><div class="live-head__score">${m.homeScore} : ${m.awayScore}</div><div class="live-head__team">${esc(m.away)}</div>
    <div class="live-head__meta"><i class="live-dot"></i><span>${esc(m.minute)}</span><span>${esc(m.title)}</span></div></div>`;
  if (!d) {
    liveDetailEl.innerHTML = `${head}<p class="empty">${esc(live.detailError || "Načítám podrobnosti…")}</p>`;
    return;
  }
  liveDetailEl.innerHTML = `${head}
    ${d.graph.length ? `<div class="live-box">${momentumSvg(d.graph, d.incidents)}
      <div class="momentum-teams"><span>▲ ${esc(m.home)}</span><span>▼ ${esc(m.away)}</span></div></div>` : ""}
    <div class="live-box"><div class="live-box__title">Branky a karty</div>${eventsHtml(d.incidents)}</div>
    <div class="live-box"><div class="live-box__title">Statistiky</div>${statsHtml(d.stats)}</div>`;
  renderIcons();
}

async function loadLiveDetail() {
  const id = live.selected;
  if (!desktop || id === null) return;
  const res = await desktop.live.detail(id);
  if (id !== live.selected) return; // mezitím vybrán jiný zápas
  if (res.ok) { live.detail = { id, ...res.data }; live.detailError = null; } else live.detailError = res.error;
  renderLiveDetail();
}

async function loadLiveList() {
  if (!desktop) return;
  const res = await desktop.live.list();
  live.loaded = true;
  if (res.ok) { live.list = res.data; live.error = null; } else live.error = res.error;
  if (live.selected !== null && !live.list.some((m) => m.id === live.selected)) { live.selected = null; live.detail = null; }
  renderLiveList();
  renderLiveDetail();
}

function startLive() {
  stopLive();
  renderLiveList();
  renderLiveDetail();
  loadLiveList().then(loadLiveDetail);
  live.timer = setInterval(() => { if (awake()) loadLiveList().then(loadLiveDetail); }, 30e3);
}
function stopLive() { clearInterval(live.timer); live.timer = 0; }

liveListEl.addEventListener("click", (e) => {
  const row = e.target.closest(".live-row");
  if (!row) return;
  live.selected = Number(row.dataset.id);
  live.detail = null;
  live.detailError = null;
  renderLiveList();
  renderLiveDetail();
  loadLiveDetail();
});
$("#live-open").addEventListener("click", (e) => openExternal(e.currentTarget.dataset.url));
