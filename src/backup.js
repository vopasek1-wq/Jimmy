// Týdenní záloha databáze: celá historie tipů, výsledky a tikety jsou v jednom souboru, jehož ztráta by znamenala konec statistik.
// Kopie vzniká příkazem SQLite „VACUUM INTO“ (konzistentní i za běhu), do složky `zalohy` ve složce dat; drží se jen poslední čtyři.
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const NAME = /^tipy-(\d{4}-\d{2}-\d{2})\.sqlite3$/;
const DAY_MS = 24 * 3600 * 1000;

/** Vytvoří zálohu, když ta poslední je starší než `everyDays` dní (nebo žádná není); starší než `keep` kusů smaže. Vrací název nové zálohy, nebo null. */
function backupIfDue({ db, dir, now = new Date(), keep = 4, everyDays = 7 }) {
  fs.mkdirSync(dir, { recursive: true });
  const list = () => fs.readdirSync(dir).filter((f) => NAME.test(f)).sort();
  const last = list().at(-1);
  if (last && now - new Date(`${NAME.exec(last)[1]}T00:00:00Z`) < everyDays * DAY_MS) return null;
  const name = `tipy-${now.toISOString().slice(0, 10)}.sqlite3`;
  const file = path.join(dir, name);
  fs.rmSync(file, { force: true });            // VACUUM INTO nepřepisuje existující soubor
  db.db.prepare("VACUUM INTO ?").run(file);
  for (const old of list().slice(0, -keep)) fs.rmSync(path.join(dir, old), { force: true });
  return name;
}

module.exports = { backupIfDue };
