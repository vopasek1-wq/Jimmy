"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { planInstall, downloadFile, parseFinishArgs, finishUpdate, FINISH_FLAG } = require("../src/selfupdate");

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

test("parseFinishArgs: pozná dokončovací spuštění, jinak null", () => {
  assert.deepEqual(parseFinishArgs(["x.exe", FINISH_FLAG, "4321", "C:\\Users\\Me\\FotbalTipy.exe"]), { pid: 4321, target: "C:\\Users\\Me\\FotbalTipy.exe" });
  assert.equal(parseFinishArgs(["x.exe"]), null);
  assert.equal(parseFinishArgs(["x.exe", FINISH_FLAG, "abc", "t"]), null);
  assert.equal(parseFinishArgs(["x.exe", FINISH_FLAG, "5"]), null);
});

test("finishUpdate: počká na konec staré aplikace, přepis zkouší opakovaně a hlásí průběh", async () => {
  let alive = 3;
  const copies = [];
  const logs = [];
  let failures = 2;
  const r = await finishUpdate({
    pid: 7, source: "C:\\Temp\\new.exe", target: "C:\\App\\FotbalTipy.exe", stepMs: 1, sleep: async () => {},
    isRunning: () => alive-- > 0,
    copyFile: (a, b) => { if (failures-- > 0) throw new Error("EBUSY"); copies.push([a, b]); },
    log: (m) => logs.push(m),
  });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(copies, [["C:\\Temp\\new.exe", "C:\\App\\FotbalTipy.exe"]]);
  assert.ok(logs.some((l) => /soubor přepsán/.test(l)));
});

test("finishUpdate: po vyčerpání pokusů vrátí poslední chybu; stejný soubor se nepřepisuje", async () => {
  const r = await finishUpdate({ pid: 7, source: "a.exe", target: "b.exe", sleep: async () => {}, isRunning: () => false, retries: 3, copyFile: () => { throw new Error("EPERM zamčeno"); } });
  assert.deepEqual(r, { ok: false, error: "EPERM zamčeno" });
  assert.match((await finishUpdate({ pid: 7, source: "C:\\A\\x.exe", target: "c:\\a\\X.EXE", sleep: async () => {} })).error, /stejného souboru/);
  assert.match((await finishUpdate({ pid: 7, source: "", target: "t" })).error, /chybí/);
});
