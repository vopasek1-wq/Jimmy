// Samoaktualizace přenosné aplikace (portable .exe): stáhne nové FotbalTipy.exe z vydání „tipy-latest“, spustí ho s parametrem
// --finish-update; nová aplikace počká na konec staré, zkopíruje se přes spuštěný soubor a spustí se znovu (žádný PowerShell ani skript). Nic z toho se nedělá, pokud něco nesedí (vývojová verze,
// jiný systém, chyba stahování) – okno pak nabídne stažení v prohlížeči jako dřív.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const MIN_BYTES = 30 * 1024 * 1024; // zabalená aplikace má desítky MB; menší soubor je chybová stránka nebo utržené stahování

/** Kam se nová verze nainstaluje: cesta k spuštěnému přenosnému .exe, nebo důvod, proč to nejde. */
function planInstall({ platform, isPackaged, env }) {
  if (platform !== "win32") return { reason: "Automatická výměna je jen pro Windows." };
  if (!isPackaged) return { reason: "Vývojová verze se sama nepřepisuje." };
  const target = env && env.PORTABLE_EXECUTABLE_FILE;
  if (!target) return { reason: "Aplikace není spuštěná jako přenosný FotbalTipy.exe." };
  return { target };
}

/**
 * Stáhne soubor po částech do `file` (po chybě se nic nenechá). `onProgress(0–100)`. Kontroluje HTTP stav, velikost
 * (proti hlavičce Content-Length i proti minimu) a hlavičku „MZ“ spustitelného souboru Windows.
 */
async function downloadFile({ fetchFn, url, file, minBytes = MIN_BYTES, onProgress = () => {}, timeoutMs = 10 * 60e3 }) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const part = `${file}.part`;
  let out = null;
  try {
    const resp = await fetchFn(url, { headers: { "User-Agent": "FotbalTipy" }, signal: ctl.signal, redirect: "follow" });
    if (!resp.ok) throw new Error(`stahování selhalo (HTTP ${resp.status})`);
    if (!resp.body) throw new Error("stahování nevrátilo žádná data");
    const total = Number(resp.headers.get("content-length")) || 0;
    out = fs.openSync(part, "w");
    let got = 0;
    let head = Buffer.alloc(0);
    let lastPct = -1;
    const reader = resp.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      if (head.length < 2) head = Buffer.concat([head, chunk.subarray(0, 2 - head.length)]);
      fs.writeSync(out, chunk);
      got += chunk.length;
      if (total) {
        const pct = Math.min(100, Math.floor((got / total) * 100));
        if (pct !== lastPct) { lastPct = pct; onProgress(pct); }
      }
    }
    fs.closeSync(out);
    out = null;
    if (head.toString("latin1") !== "MZ") throw new Error("stažený soubor není program pro Windows");
    if (got < minBytes) throw new Error(`stažený soubor je příliš malý (${Math.round(got / 1024)} kB)`);
    if (total && got !== total) throw new Error("stahování se přerušilo");
    fs.renameSync(part, file);
    onProgress(100);
    return { file, bytes: got };
  } catch (err) {
    if (err && err.name === "AbortError") throw new Error("stahování trvalo příliš dlouho");
    throw err;
  } finally {
    clearTimeout(timer);
    if (out !== null) { try { fs.closeSync(out); } catch { /* nevadí */ } }
    try { fs.rmSync(part, { force: true }); } catch { /* nevadí */ }
  }
}

const FINISH_FLAG = "--finish-update";

/** Z argumentů spuštění pozná „dokončovací“ běh nové verze: --finish-update <pid staré aplikace> <cesta k přepsání>. */
function parseFinishArgs(argv) {
  const i = (argv || []).indexOf(FINISH_FLAG);
  if (i < 0) return null;
  const pid = Number(argv[i + 1]);
  const target = argv[i + 2];
  return Number.isInteger(pid) && pid > 0 && target ? { pid, target } : null;
}

/** Běží proces s tímto PID? (signál 0 nic neposílá, jen zjišťuje existenci) */
function isProcessRunning(pid) {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === "EPERM"; }
}

/**
 * Dokončení aktualizace v nově spuštěné (stažené) aplikaci, bez pomocných skriptů: počká, až stará aplikace skončí, a zkopíruje
 * svůj vlastní soubor `source` přes `target` (spouštěč, který soubor ještě chvíli drží, se zkouší opakovaně).
 * Vrací { ok } nebo { ok: false, error }.
 */
async function finishUpdate({ pid, source, target, isRunning = isProcessRunning, copyFile = fs.copyFileSync, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = () => {}, waitMs = 60000, retries = 60, stepMs = 500 }) {
  if (!source || !target) return { ok: false, error: "chybí cesta k souboru" };
  if (path.resolve(source).toLowerCase() === path.resolve(target).toLowerCase()) return { ok: false, error: "nová aplikace běží ze stejného souboru" };
  log(`čekám na ukončení staré aplikace (pid ${pid}); z: ${source}; do: ${target}`);
  for (let waited = 0; isRunning(pid) && waited < waitMs; waited += stepMs) await sleep(stepMs);
  if (isRunning(pid)) log("stará aplikace pořád běží, zkouším přepsat i tak");
  let error = "";
  for (let i = 0; i < retries; i++) {
    try { copyFile(source, target); log("soubor přepsán"); return { ok: true }; } catch (err) { error = String((err && err.message) || err); await sleep(stepMs); }
  }
  return { ok: false, error };
}

module.exports = { MIN_BYTES, FINISH_FLAG, planInstall, downloadFile, parseFinishArgs, finishUpdate };
