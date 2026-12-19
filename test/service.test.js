// Služba nad databází: doplnění zápasů ze SofaScore při vytváření tiketů.
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { TipService } = require("../src/service");
const { newResult } = require("../src/models");
const { sofaEvent } = require("./helpers/html");

const TS = Math.floor(Date.UTC(2026, 9, 18, 15, 30) / 1000);
const tipOf = (home, away, o = {}) => ({
  home, away, leagueKey: "EPL", league: "Anglie – Premier League", kickoff: new Date(TS * 1000), tipCode: "1", tipLabel: "Výhra domácích (1)", rawLabel: "", probability: 80, odds: 1.5,
  oddsEstimated: false, sources: ["Scores24"], probForebet: null, status: "upcoming", homeScore: null, awayScore: null, url: "", sofascoreUrl: "", sofascoreId: null, ...o,
});

test("linkSofaScore: tipům bez zápasu na SofaScore si ho aplikace najde sama a uloží, ostatní nechá", async () => {
  const http = { calls: 0, async getJson() { this.calls += 1; return { events: [sofaEvent(77, "Arsenal", "Everton", TS)] }; } };
  const svc = new TipService({ dbFile: ":memory:", http, browser: {} });
  svc.db.saveRun({ ...newResult(new Date()), tips: [tipOf("Arsenal", "Everton"), tipOf("Chelsea", "Fulham", { sofascoreId: 5, sofascoreUrl: "u" })], finishedAt: new Date(), statuses: {} });
  const all = svc.db.tipsOfLatestRun().map((t) => ({ ...t, kickoff: t.kickoff.toISOString() }));
  assert.equal(await svc.linkSofaScore(all), 1);
  assert.equal(all[0].sofascoreId, 77);
  assert.equal(all[1].sofascoreId, 5);                                    // už spárovaný zápas se nehledá znovu
  assert.equal(http.calls, 1);
  assert.equal(svc.db.tipsOfLatestRun().find((t) => t.home === "Arsenal").sofascoreId, 77);   // uloženo i v databázi
  assert.equal(await svc.linkSofaScore(all), 0);                          // podruhé není co hledat a nic se nestahuje
  assert.equal(http.calls, 1);
  svc.close();
});

test("linkSofaScore: výpadek SofaScore není fatální", async () => {
  const http = { async getJson() { throw new Error("síť"); } };
  const svc = new TipService({ dbFile: ":memory:", http, browser: {} });
  svc.db.saveRun({ ...newResult(new Date()), tips: [tipOf("Arsenal", "Everton")], finishedAt: new Date(), statuses: {} });
  const all = svc.db.tipsOfLatestRun().map((t) => ({ ...t, kickoff: t.kickoff.toISOString() }));
  assert.equal(await svc.linkSofaScore(all), 0);
  assert.equal(all[0].sofascoreId ?? null, null);
  svc.close();
});

test("refresh: Forebet blokuje Cloudflare → uložená data zůstanou, automatika se pozastaví, ruční stažení ji ignoruje", async () => {
  const pipeline = require("../src/pipeline");
  const original = pipeline.Pipeline.prototype.run;
  const svc = new TipService({ dbFile: ":memory:", http: { async getJson() { return { events: [] }; } }, browser: {} });
  const mkResult = (tips, forebet) => ({
    ...newResult(new Date()), tips, finishedAt: new Date(), warnings: [],
    statuses: { Scores24: { name: "Scores24", state: "ok", message: "ok" }, Forebet: forebet, SofaScore: { name: "SofaScore", state: "ok", message: "ok" } },
  });
  const ok = { name: "Forebet", state: "ok", message: "10 zápasů" };
  const blocked = { name: "Forebet", state: "failed", message: "Forebet: Cloudflare kontrola neprošla." };
  let calls = 0;
  let next = mkResult([tipOf("Arsenal", "Everton")], ok);
  pipeline.Pipeline.prototype.run = async function run() { calls += 1; return next; };
  try {
    await svc.refresh();
    assert.equal(calls, 1);
    assert.deepEqual(svc.db.tipsOfLatestRun().map((t) => t.home), ["Arsenal"]);

    next = mkResult([tipOf("Arsenal", "Everton"), tipOf("Chelsea", "Fulham")], blocked);   // zablokovaný běh: tipy bez pravděpodobností
    const p2 = await svc.refresh(() => {}, { auto: true });
    assert.equal(calls, 2);
    assert.deepEqual(svc.db.tipsOfLatestRun().map((t) => t.home), ["Arsenal"]);              // nic se nepřepsalo
    assert.equal(p2.fromCache, true);
    assert.ok(svc.forebetBlockedUntil > Date.now());

    const p3 = await svc.refresh(() => {}, { auto: true });                                  // během pauzy se na síť nesahá
    assert.equal(calls, 2);
    assert.ok(p3.warnings.some((w) => /pozastaven/.test(w)));

    await svc.refresh();                                                                      // ruční stažení zkusí Forebet i tak
    assert.equal(calls, 3);

    next = mkResult([tipOf("Arsenal", "Everton"), tipOf("Chelsea", "Fulham")], ok);          // Forebet je zase dostupný
    await svc.refresh();
    assert.equal(svc.forebetBlockedUntil, 0);
    assert.deepEqual(svc.db.tipsOfLatestRun().map((t) => t.home).sort(), ["Arsenal", "Chelsea"]);
    await svc.refresh(() => {}, { auto: true });
    assert.equal(calls, 5);                                                                   // automatika zase běží
  } finally {
    pipeline.Pipeline.prototype.run = original;
    svc.close();
  }
});
