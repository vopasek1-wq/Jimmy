"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { planInstall, downloadFile, replaceScript, powershellArgs } = require("../src/selfupdate");

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "selfupd-"));
const exeBytes = (n) => Buffer.concat([Buffer.from("MZ"), Buffer.alloc(n - 2, 1)]);
const respond = (buf, { status = 200, length = true } = {}) => async () => new Response(status === 200 ? buf : "chyba", { status, headers: length ? { "content-length": String(buf.length) } : {} });

test("planInstall: jen zabalené přenosné Windows, jinak důvod", () => {
  assert.deepEqual(planInstall({ platform: "win32", isPackaged: true, env: { PORTABLE_EXECUTABLE_FILE: "C:\\a\\FotbalTipy.exe" } }), { target: "C:\\a\\FotbalTipy.exe" });
  assert.match(planInstall({ platform: "linux", isPackaged: true, env: {} }).reason, /Windows/);
  assert.match(planInstall({ platform: "win32", isPackaged: false, env: {} }).reason, /Vývojová/);
  assert.match(planInstall({ platform: "win32", isPackaged: true, env: {} }).reason, /přenosný/);
});

test("downloadFile: uloží soubor, hlásí postup a nenechá po sobě .part", async () => {
  const dir = tmp();
  const file = path.join(dir, "u", "FotbalTipy.exe");
  const progress = [];
  const r = await downloadFile({ fetchFn: respond(exeBytes(5000)), url: "https://x/y.exe", file, minBytes: 1000, onProgress: (p) => progress.push(p) });
  assert.equal(r.bytes, 5000);
  assert.equal(fs.statSync(file).size, 5000);
  assert.equal(progress.at(-1), 100);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ["FotbalTipy.exe"]);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("downloadFile: HTTP chyba, malý soubor a soubor, který není .exe, se odmítnou a nic nezůstane", async () => {
  const dir = tmp();
  const file = path.join(dir, "FotbalTipy.exe");
  await assert.rejects(downloadFile({ fetchFn: respond(exeBytes(5000), { status: 404 }), url: "u", file, minBytes: 1000 }), /HTTP 404/);
  await assert.rejects(downloadFile({ fetchFn: respond(exeBytes(500)), url: "u", file, minBytes: 1000 }), /příliš malý/);
  await assert.rejects(downloadFile({ fetchFn: respond(Buffer.from("<html>".padEnd(5000, " "))), url: "u", file, minBytes: 1000 }), /není program/);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true, force: true });
});

test("replaceScript: čeká na proces, ošetří apostrofy v cestách a vybere záložní spuštění", () => {
  const script = replaceScript({ pid: 4321, from: "C:\\Temp\\New.exe", to: "C:\\Users\\O'Brien\\Fotbal Tipy.exe" });
  assert.match(script, /Wait-Process -Id 4321/);
  assert.match(script, /\$to = 'C:\\Users\\O''Brien\\Fotbal Tipy\.exe'/);
  assert.match(script, /\$run = \$to/);
  assert.match(script, /\$run = \$from/);                 // záložní spuštění staženého souboru
  assert.match(script, /Unblock-File -LiteralPath \$to/);
  assert.match(script, /update\.log/);                      // záznam kroků pro hledání chyb
  assert.match(script, /explorer\.exe/);                    // viditelná záchrana, když se program nespustí
  const args = powershellArgs(script);
  assert.equal(args.at(-2), "-EncodedCommand");
  assert.equal(Buffer.from(args.at(-1), "base64").toString("utf16le"), script);
});
