/* Fotbalové tipy – rozhraní: Základ: pomocné funkce, formátování, stav aplikace a drobnosti UI.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";


const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const renderIcons = () => window.lucide?.createIcons();
const bridge = window.desktop; // pozor: window.desktop z preloadu je nepřepsatelná vlastnost okna, proto se globální proměnná nesmí jmenovat stejně

/* Ukládání nastavení mezi spuštěními (localStorage je v Electronu trvalý). */
const store = {
  get(key) {
    try { return JSON.parse(localStorage.getItem(`tips:${key}`)); } catch { return null; }
  },
  set(key, value) {
    try { localStorage.setItem(`tips:${key}`, JSON.stringify(value)); } catch { /* bez úložiště */ }
  },
};
// Zbytky nastavení z dřívějších verzí (rozložení karet, starší tikety…) se při startu smažou.
try {
  const KEPT = new Set(["day", "live", "league", "sort", "hsort", "hist-range", "tk-day", "tk-range", "tk-omitted", "tk-ai"]);
  Object.keys(localStorage).filter((k) => k.startsWith("tips:") && !KEPT.has(k.slice(5))).forEach((k) => localStorage.removeItem(k));
} catch { /* bez úložiště */ }

/* Všechna data ze zdrojů se do HTML vkládají jen přes esc(). */
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]);

/* ---------- Formátování (česky, čas Europe/Prague jako v backendu) ---------- */
const TZ = "Europe/Prague";
const kickoffParts = new Intl.DateTimeFormat("cs-CZ", {
  timeZone: TZ, weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
const dayFormat = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });
const nf2 = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf1 = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 1 });

const fmtKickoff = (iso) => {
  const p = Object.fromEntries(kickoffParts.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return `${p.weekday} ${p.day}.${p.month}. ${p.hour}:${p.minute}`;
};
const localDay = (date) => dayFormat.format(date);
const shiftDay = (day, delta) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};
const nextDay = (day) => shiftDay(day, 1);
const fmtPct = (v) => (v === null || v === undefined ? "–" : `${nf1.format(v)} %`);
/** Value = odhadovaná pravděpodobnost − pravděpodobnost z kurzu (v p. b.); u odhadnutého kurzu nemá smysl. */
const valueOf = (t) => (t.odds && !t.oddsEstimated ? t.probability - 100 / t.odds : null);
const fmtValue = (v) => (v === null ? "–" : `${v > 0 ? "+" : v < 0 ? "−" : ""}${nf1.format(Math.abs(v))} %`);
const fmtOdds = (t) => (t.odds ? `${t.oddsEstimated ? "~" : ""}${nf2.format(t.odds)}` : "–");
const fmtSigned = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + nf2.format(Math.abs(v));
const fmtScore = (t) => (t.homeScore !== null && t.awayScore !== null ? `${t.homeScore}:${t.awayScore}` : "");
const untilText = (ms) => {
  const min = Math.round(ms / 60000);
  if (min < 1) return "za chvíli";
  if (min < 60) return `za ${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  if (h < 24) return rest ? `za ${h} h ${rest} min` : `za ${h} h`;
  const d = Math.floor(h / 24);
  return `za ${d} ${d < 5 ? "dny" : "dní"}`;
};

/* ---------- Stav aplikace ---------- */
const DAYS = ["today", "tomorrow"];

const state = {
  payload: null,            // poslední data z hlavního procesu
  error: null,              // chyba celého stahování (text)
  busy: false,
  limits: { minProbability: 60, minOdds: 1.5, highProbability: 75 },
  day: DAYS.includes(store.get("day")) ? store.get("day") : "today",
  live: ["only", "hide"].includes(store.get("live")) ? store.get("live") : "",   // "only" = jen živé, "hide" = bez živých, "" = všechny
  query: "",
  league: store.get("league") || "",   // vybraná soutěž z levého sloupce ("" = všechny)
  leagues: [],
  sort: store.get("sort") || { key: "time", dir: "asc" },
  selected: null,           // klíč vybraného tipu
  visible: [],              // právě zobrazené tipy (po filtrech a řazení)
  history: null,            // { tips, stats } pro vybrané období
  mini: null,               // totéž za 30 dní (karta na Přehledu)
  range: ["today", "yesterday", "date", "month"].includes(store.get("hist-range")) ? store.get("hist-range") : "month",
  date: "",                 // vybraný den (RRRR-MM-DD) pro „Datum“
  hsort: store.get("hsort") || { key: "time", dir: "desc" },
  hselected: null,          // id vybraného řádku historie
};

const tipUid = (t) => `${t.kickoff}|${t.home}|${t.away}|${t.tipCode}`;
const norm = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

/** Stav zápasu podle dat ze zdroje a hodin počítače. */
const matchState = (t, now = Date.now()) => {
  const score = fmtScore(t);
  if (t.status === "postponed") return { kind: "done", text: "Odloženo", order: 3 };
  if (t.status === "finished") return { kind: "done", text: score ? `Skončil ${score}` : "Skončil", order: 3 };
  if (t.status === "live") return { kind: "live", text: score ? `Živě ${score}` : "Živě", order: 1 };
  const kickoff = Date.parse(t.kickoff);
  if (now < kickoff) return { kind: "wait", text: "Před zápasem", order: 2 };
  if (now - kickoff > 3.5 * 3600e3) return { kind: "done", text: "Skončil?", order: 3 };
  return { kind: "started", text: "Zahájen?", order: 1.5 };
};

/* ---------- Drobnosti UI ---------- */
const app = $("#app");
const toastEl = $("#toast");
let toastTimer = 0;
const toast = (message, kind = "") => {
  toastEl.textContent = message;
  toastEl.classList.toggle("is-error", kind === "error");
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toastEl.hidden = true; }, kind === "error" ? 7000 : 4500);
};

const openExternal = (url) => {
  if (!/^https?:\/\//i.test(url || "")) return;
  if (bridge) bridge.openExternal(url);
  else window.open(url, "_blank", "noopener");
};

document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-external], a[href^='http']");
  if (!a) return;
  e.preventDefault();
  openExternal(a.getAttribute("href"));
});

/**
 * Dlaždice se statistikou. `extra`: bar (pole { w: šířka v %, cls: is-win|is-loss|is-void|is-good|is-warn|is-bad }),
 * note (HTML pod tím, vkládá se jen z hodnot, které už prošly přes esc()).
 */
const stat = (value, label, cls = "", extra = {}) => `<div class="stat ${cls}">
  <div class="stat__value">${esc(value)}</div><div class="stat__label" title="${esc(label)}">${esc(label)}</div>
  ${extra.bar ? `<div class="stat__bar">${extra.bar.map((p) => `<i class="${p.cls}" style="width:${Math.max(0, Math.min(100, p.w))}%"></i>`).join("")}</div>` : ""}
  ${extra.note ? `<div class="stat__note">${extra.note}</div>` : ""}</div>`;
