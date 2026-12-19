"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Database } = require("../src/database");
const { backupIfDue } = require("../src/backup");

test("backupIfDue: záloha jednou za týden, drží se poslední čtyři a obsahuje data", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bak-"));
  try {
    const db = new Database(path.join(dir, "tipy.sqlite3"));
    db.saveAlias("ocpam", "olympique");
    const zal = path.join(dir, "zalohy");
    const day = (n) => new Date(Date.UTC(2026, 11, 1 + n, 12));
    assert.equal(backupIfDue({ db, dir: zal, now: day(0) }), "tipy-2026-12-01.sqlite3");
    assert.equal(backupIfDue({ db, dir: zal, now: day(3) }), null);                 // ještě není týden
    for (const n of [8, 16, 24, 32, 40]) assert.ok(backupIfDue({ db, dir: zal, now: day(n) }));
    assert.deepEqual(fs.readdirSync(zal).sort(), ["tipy-2026-12-17.sqlite3", "tipy-2026-12-25.sqlite3", "tipy-2027-01-02.sqlite3", "tipy-2027-01-10.sqlite3"]);
    const copy = new Database(path.join(zal, "tipy-2027-01-10.sqlite3"));
    assert.deepEqual(copy.learnedAliases().map((a) => a.key), ["ocpam"]);            // záloha je plnohodnotná databáze
    copy.db.close(); db.db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
