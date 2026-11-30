// Samoaktualizace přenosné aplikace (portable .exe): stáhne nové FotbalTipy.exe z vydání „tipy-latest“, po ukončení
// aplikace přepíše jím spuštěný soubor a spustí ho znovu. Nic z toho se nedělá, pokud něco nesedí (vývojová verze,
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

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;

/**
 * Skript PowerShellu: počká na ukončení aplikace (a přenosného spouštěče, který soubor ještě chvíli drží), přepíše
 * `to` novým souborem `from` a spustí ho. Nejde-li soubor přepsat ani za 30 s, spustí se aspoň stažená verze.
 */
function replaceScript({ pid, from, to }) {
  return [
    "$ErrorActionPreference = 'SilentlyContinue'",
    `$from = ${psQuote(from)}`,
    `$to = ${psQuote(to)}`,
    "$log = Join-Path (Split-Path $from) 'update.log'",
    "function Log($m) { Add-Content -LiteralPath $log -Value (\"{0:HH:mm:ss} {1}\" -f (Get-Date), $m) }",
    "Set-Content -LiteralPath $log -Value ''",
    `Log \"start, čekám na proces ${Number(pid)}; z: $from; do: $to\"`,
    `Wait-Process -Id ${Number(pid)} -Timeout 60`,
    "Log 'aplikace skončila'",
    "Unblock-File -LiteralPath $from",
    "$ok = $false",
    "for ($i = 0; $i -lt 60 -and -not $ok; $i++) {",
    "  try { Copy-Item -LiteralPath $from -Destination $to -Force -ErrorAction Stop; $ok = $true } catch { $err = $_.Exception.Message; Start-Sleep -Milliseconds 500 }",
    "}",
    // soubor stažený aplikací nemá značku „z internetu“ (Windows by jinak ukázalo varování); Unblock-File ji pro jistotu odstraní
    "if ($ok) { Log 'soubor přepsán'; Unblock-File -LiteralPath $to; Remove-Item -LiteralPath $from -Force; $run = $to } else { Log \"přepsání se nepovedlo: $err\"; $run = $from }",
    "try { Start-Process -FilePath $run -WorkingDirectory (Split-Path $run) -ErrorAction Stop; Log \"spuštěno: $run\" }",
    // nejde-li program spustit (blokuje ho systém), otevře se aspoň složka s ním, ať je vidět, co se stalo
    "catch { Log \"spuštění se nepovedlo: $($_.Exception.Message)\"; Start-Process explorer.exe -ArgumentList \"/select,`\"$run`\"\" }",
  ].join("\r\n");
}

/** Argumenty pro spuštění powershell.exe se skriptem (kódovaným, aby se nemusely řešit uvozovky v cestách). */
function powershellArgs(script) {
  return ["-NoProfile", "-NonInteractive", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")];
}

module.exports = { MIN_BYTES, planInstall, downloadFile, replaceScript, powershellArgs };
