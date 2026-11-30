"use strict";
// Kontroly rozhraní bez prohlížeče: skripty ve složce renderer/js se načítají jako běžné <script> a sdílejí globální rozsah.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const dir = path.join(__dirname, "..", "renderer");
const files = fs.readdirSync(path.join(dir, "js")).filter((f) => f.endsWith(".js"));

test("rozhraní: index.html načítá všechny skripty z js/ a žádný navíc", () => {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  const listed = [...html.matchAll(/<script defer src="js\/([^"]+)"><\/script>/g)].map((m) => m[1]).sort();
  assert.deepEqual(listed, [...files].sort());
});

test("rozhraní: globální proměnná se nesmí jmenovat jako window.desktop (preload ji definuje jako nepřepsatelnou, skript by spadl)", () => {
  // window.desktop z contextBridge nejde překrýt deklarací const/let/var/function na nejvyšší úrovni → SyntaxError a prázdné okno.
  for (const f of files) {
    const src = fs.readFileSync(path.join(dir, "js", f), "utf8");
    assert.doesNotMatch(src, /^(?:const|let|var|function|async function|class)\s+desktop\b/m, f);
  }
});

test("rozhraní: bez inline obslužných funkcí (CSP je zablokuje)", () => {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  assert.doesNotMatch(html, /\son[a-z]+\s*=\s*"/i);
});
