/* Fotbalové tipy – rozhraní: Gemini API klíč, vykreslení všeho, mřížka Přehledu, ovládání okna, diagnostika a nová verze.
 * Soubory ve složce js/ se načítají za sebou (viz index.html) a sdílejí společný globální rozsah platnosti. */
"use strict";

/* ---------- Gemini API klíč (levý panel; společný pro Tikety a AI analýzu) ---------- */
const geminiKey = { has: false };
const keyForm = $("#key-form");
const keyBtn = $("#key-btn");
function renderKey() {
  $("#key-label").textContent = geminiKey.has ? "Uložen" : "Nenastaven – klikni";
  $("#key-remove").hidden = !geminiKey.has;
}
async function loadKey() {
  if (!bridge) return;
  geminiKey.has = await bridge.analysis.hasKey();
  renderKey();
}
function openKey(open = true) {
  keyForm.hidden = !open;
  keyBtn.setAttribute("aria-expanded", String(open));
  if (open) $("#key-input").focus();
}
keyBtn.addEventListener("click", () => openKey(keyForm.hidden));
$("#key-close").addEventListener("click", () => openKey(false));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !keyForm.hidden) openKey(false); });
document.addEventListener("mousedown", (e) => { if (!keyForm.hidden && !keyForm.contains(e.target) && !keyBtn.contains(e.target)) openKey(false); });
keyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const key = $("#key-input").value.trim();
  if (!key || !bridge) return;
  const res = await bridge.analysis.setKey(key);
  $("#key-input").value = "";
  if (res.ok) { openKey(false); toast("API klíč je uložený (šifrovaně)."); loadKey(); } else toast(res.error, "error");
});
$("#key-remove").addEventListener("click", async () => {
  if (!bridge) return;
  await bridge.analysis.setKey("");
  toast("API klíč je odebraný.");
  openKey(false);
  loadKey();
});
/* ---------- Vykreslení všeho ---------- */
function renderAll() {
  renderTips();
  renderNotice();
  renderCats();
  renderChip();
  renderUpdated();
}

/* ---------- Mřížka Přehledu (GridStack, pevné rozložení) ---------- */
const setupBoard = () => {
  const GS = window.GridStack?.GridStack || window.GridStack;
  const boardEl = $("#board");
  if (!GS || !boardEl) return;

  const ROWS = 48; // jemná mřížka 24 × 48

  // Výška řádku tak, aby všechny řádky přesně vyplnily okno pod horní lištou (a případným upozorněním).
  const rowHeight = () => {
    const top = $(".topbar").getBoundingClientRect().height;
    return Math.max(10, Math.round(((window.innerHeight - top - 17) / ROWS) * 100) / 100);
  };

  const grid = GS.init({
    column: 24,
    cellHeight: rowHeight(),
    margin: 8,                     // 16 px mezi bloky – stejně jako na ostatních záložkách
    float: false,
    animate: false,
    staticGrid: true,              // rozložení je pevné
  }, boardEl);
  window.addEventListener("resize", () => grid.cellHeight(rowHeight()));
};
setupBoard();

/* ---------- Desktop (Electron): ovládání okna ---------- */
if (bridge) {
  document.documentElement.classList.add("is-desktop");

  $('[data-win="minimize"]').addEventListener("click", bridge.minimize);
  $('[data-win="maximize"]').addEventListener("click", bridge.toggleMaximize);
  $('[data-win="close"]').addEventListener("click", bridge.close);

  const maxBtn = $('[data-win="maximize"]');
  bridge.onMaximizedChange((maximized) => {
    maxBtn.setAttribute("aria-label", maximized ? "Obnovit" : "Maximalizovat");
    maxBtn.innerHTML = `<i data-lucide="${maximized ? "copy" : "square"}"></i>`;
    renderIcons();
  });
}

/* ---------- Diagnostika pro vývojáře: Ctrl + Shift + D zkopíruje do schránky stav zdrojů a ladicí soubory ---------- */
document.addEventListener("keydown", async (e) => {
  if (!(e.ctrlKey && e.shiftKey && e.code === "KeyD") || !bridge) return;
  e.preventDefault();
  const res = await bridge.diagnostics.copy();
  if (res.ok) toast(`Diagnostika je zkopírovaná do schránky (${nf1.format(res.data.chars / 1000)} tis. znaků) – vlož ji do zprávy.`);
  else toast(`Diagnostiku se nepodařilo zkopírovat: ${res.error}`, "error");
});

/* ---------- Nová verze: štítek v horní liště a tlačítko Aktualizace vlevo dole ---------- */
const updateChip = $("#update-chip");
const updateBtn = $("#update-btn");
const updateBtnLabel = $(".side-btn__title", updateBtn);
const updateBtnSub = $("#build-label");
let updateInfo = null;   // zjištěná novější verze { current, latest, url }
let appBuild = 0;        // číslo verze této aplikace
let upToDate = false;    // poslední kontrola potvrdila, že je to nejnovější verze

const updateBtnIcon = $(".side-btn__icon", updateBtn);
let updateIcon = "refresh-cw";
let installPercent = null; // průběh stahování nové verze (0–100), null = nestahuje se

function renderUpdateBtn(checking = false) {
  updateBtn.disabled = checking;
  updateBtn.classList.toggle("side-btn--busy", checking);
  updateBtn.classList.toggle("side-btn--found", Boolean(updateInfo) && !checking);
  updateBtn.classList.toggle("side-btn--ok", upToDate && !updateInfo && !checking);
  const icon = upToDate && !updateInfo && !checking ? "circle-check" : "refresh-cw";
  if (icon !== updateIcon) {
    updateIcon = icon;
    updateBtnIcon.innerHTML = `<i data-lucide="${icon}"></i>`;
    renderIcons();
  }
  updateBtnLabel.textContent = installPercent !== null ? `Stahuji ${installPercent} %` : checking ? "Hledám…" : updateInfo ? `Aktualizovat na ${updateInfo.latest}` : upToDate ? "Máš aktuální verzi" : "Aktualizace";
  updateBtnSub.textContent = installPercent !== null ? "pak se sama restartuje" : checking ? "kontroluji GitHub" : updateInfo ? "klikni pro aktualizaci" : appBuild ? `verze ${appBuild}` : upToDate ? "nejnovější verze" : "Vyhledat novou verzi";
  updateBtn.title = checking ? "Hledám novou verzi programu…"
    : updateInfo ? `Je k dispozici verze ${updateInfo.latest} (máš ${updateInfo.current}). Klikni pro aktualizaci.` : upToDate ? "Máš nejnovější verzi programu. Klikni pro novou kontrolu." : "Vyhledat novou verzi programu";
}

function showUpdate(info) {
  if (!info || !info.available) return;
  updateInfo = info;
  upToDate = false;
  updateChip.hidden = false;
  $("span", updateChip).textContent = `Nová verze ${info.latest}`;
  updateChip.title = `Je k dispozici verze ${info.latest} (máš ${info.current}). Klikni pro aktualizaci.`;
  renderUpdateBtn();
}

function downloadUpdate() {
  if (!updateInfo || installPercent !== null) return;
  // Přenosná aplikace se aktualizuje sama (stáhne, ukončí se, přepíše se a znovu spustí); jinak se otevře stažení v prohlížeči.
  const inBrowser = (reason = "") => {
    openExternal(updateInfo.url);
    toast(`${reason ? `Automatická aktualizace nešla (${reason}). ` : ""}Stažení se otevřelo v prohlížeči. Po stažení zavři aplikaci a spusť nový FotbalTipy.exe.`, reason ? "error" : "");
  };
  if (!(bridge && bridge.update.install)) { inBrowser(); return; }
  installPercent = 0;
  renderUpdateBtn();
  bridge.update.install().then((res) => {
    if (res.ok) { toast("Nová verze je stažená, aplikace se restartuje…"); return; }   // aplikace se vzápětí sama ukončí
    installPercent = null;
    renderUpdateBtn();
    inBrowser(res.error);
  });
}
if (bridge && bridge.update.onProgress) bridge.update.onProgress((pct) => { installPercent = pct; renderUpdateBtn(); });

updateChip.addEventListener("click", downloadUpdate);
updateBtn.addEventListener("click", async () => {
  if (updateInfo) { downloadUpdate(); return; }       // novější verze už je známá: druhý klik stáhne
  if (!bridge) return;
  renderUpdateBtn(true);
  const res = await bridge.update.check();
  if (res.ok && res.data.available) showUpdate(res.data);
  upToDate = Boolean(res.ok && !res.data.available);
  renderUpdateBtn();
  if (!res.ok) toast(res.error, "error");
  else if (res.data.available) {
    toast(`Je k dispozici verze ${res.data.latest} (máš ${res.data.current}), stahuji ji…`);
    downloadUpdate();                                  // nalezená novější verze se hned stáhne a nainstaluje, bez dalšího kliknutí
  }
});
if (bridge) {
  bridge.update.onAvailable(showUpdate);
  bridge.update.get().then(showUpdate).catch(() => {});
} else {
  updateBtn.hidden = true;
}
