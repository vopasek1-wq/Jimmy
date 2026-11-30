"use strict";
// Hlavní proces se pod zástupným modulem „electron“ musí aspoň načíst: zachytí chyby při startu, např. použití
// proměnné dřív, než je definovaná (zabalená aplikace by se jinak jen tiše ukončila).
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");

test("main.js se načte a zaregistruje obslužné funkce IPC", () => {
  const handlers = new Set();
  const noop = () => {};
  const fake = {
    app: {
      setName: noop, setPath: noop, getPath: () => os.tmpdir(), commandLine: { appendSwitch: noop }, requestSingleInstanceLock: () => true,
      whenReady: () => new Promise(() => {}), on: noop, quit: noop, isPackaged: false, getVersion: () => "1.0.1", userAgentFallback: "x",
    },
    BrowserWindow: class { static fromWebContents() { return null; } }, shell: {}, screen: {}, net: {}, session: {}, clipboard: {}, safeStorage: {},
    Notification: class { static isSupported() { return false; } }, nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
    ipcMain: { handle: (name) => handlers.add(name), on: (name) => handlers.add(name) },
  };
  const key = require.resolve("electron");
  const saved = require.cache[key];
  require.cache[key] = { id: key, filename: key, loaded: true, exports: fake };
  const mainFile = path.join(__dirname, "..", "main.js");
  try {
    delete require.cache[mainFile];
    require(mainFile);
  } finally {
    delete require.cache[mainFile];
    if (saved) require.cache[key] = saved; else delete require.cache[key];
  }
  for (const name of ["tips:refresh", "update:install", "update:check", "tickets:create", "history:evaluate", "app:info"]) assert.ok(handlers.has(name), name);
});
