// Párování názvů týmů mezi zdroji („Brighton & Hove Albion“ vs. „Brighton“).
"use strict";

// Zkratky a předpony, které nenesou informaci o klubu.
const NOISE = new Set(["fc", "cf", "sc", "ac", "as", "afc", "ssc", "us", "rc", "rcd", "fk", "sk", "cd", "ud",
  "sv", "vfb", "vfl", "tsg", "fsv", "calcio", "club", "de", "the", "ii"]);

// Ustálené odlišnosti, které se podobností řetězců nechytí.
const ALIASES = {
  "manchester utd": "manchester united", "man united": "manchester united", "man utd": "manchester united",
  "man city": "manchester city", spurs: "tottenham hotspur", tottenham: "tottenham hotspur",
  wolves: "wolverhampton wanderers", newcastle: "newcastle united", internazionale: "inter",
  "inter milan": "inter", hamarkameratene: "hamkam", az: "az alkmaar",
  "atletico madrid": "atletico", "athletic club": "athletic bilbao",
  // reprezentace: SofaScore píše Czechia a Türkiye, Scores24 Czech Republic a Turkey
  "czech republic": "czechia", turkey: "turkiye",
  // přejmenované / zkrácené kluby (Scores24 × SofaScore)
  "ofi crete": "ofi", "ofi heraklion": "ofi", aarhus: "agf", "aarhus gf": "agf", "agf aarhus": "agf",   // SofaScore × Scores24
  saburtalo: "iberia 1999", "saburtalo tbilisi": "iberia 1999", "strasbourg koenigshoffen": "fcos koenigshoffen",
  ocpam: "olympique charleville prix ardenne metropole",
  "borussia monchengladbach": "monchengladbach", gladbach: "monchengladbach", psg: "paris saint germain",
  "paris sg": "paris saint germain", "olympique marseille": "marseille", "olympique lyon": "lyon",
  "olympique lyonnais": "lyon", "sparta prague": "sparta praha", "slavia prague": "slavia praha",
  // názvy, které se mezi zdroji liší (přejmenované kluby, anglický × domácí název)
  cologne: "koln", "amed sportif faaliyetler": "amedspor", lisen: "artis brno", "fastav zlin": "trinity zlin",
  "royal charleroi": "charleroi", "sporting charleroi": "charleroi", "oud heverlee": "leuven", "oud heverlee leuven": "leuven", "oh leuven": "leuven",
  "k benhavn": "copenhagen", kobenhavn: "copenhagen", "psv eindhoven": "psv", "feyenoord rotterdam": "feyenoord", "sporting lisbon": "sporting cp", "heart of midlothian": "hearts",
};

const stripAccents = (text) => text.normalize("NFKD").replace(/[̀-ͯ]/g, "");

const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/** Malá písmena, bez diakritiky a interpunkce, bez bezvýznamných zkratek (FC, CF…); bez aliasů. */
function clean(name) {
  let s = stripAccents(String(name)).toLowerCase().replace(/ı/g, "i").replace(/&/g, " and "); // tureckou tečkovanou/netečkovanou řeší i
  s = s.replace(/[^a-z0-9 ]+/g, " ");
  return s.split(/\s+/).filter((t) => t && !NOISE.has(t)).join(" ");
}

// Názvy, které se aplikace naučila za běhu (zápas se spároval podle času a druhého týmu): klíč = název bez aliasů → cíl.
// Ukládají se do databáze; do klíče tipu (normalizeBase) nevstupují, aby se jejich učením nezměnila identita už uložených tipů.
const LEARNED = new Map();
const LEARNED_MAX = 2000;
const learnListeners = [];

/** Jednotný tvar názvu bez naučených aliasů (stálé jsou součástí): používá se pro klíč tipu. */
function normalizeBase(name) {
  const s = clean(name);
  return has(ALIASES, s) ? ALIASES[s] : s;
}

/** Jednotný tvar názvu pro porovnávání: stálé i naučené aliasy. */
function normalize(name) {
  const s = clean(name);
  if (has(ALIASES, s)) return ALIASES[s];
  return LEARNED.has(s) ? LEARNED.get(s) : s;
}

/**
 * Naučí se, že `from` (název v jednom zdroji) je týž tým jako `to` (název v druhém zdroji). Vrací { key, target }, nebo null,
 * když není co učit (už se shodují, alias už existuje, název je příliš krátký, nebo je dosažen strop).
 */
function learnAlias(from, to) {
  const key = clean(from);
  const target = normalize(to);
  if (key.length < 3 || !target || key === target || normalize(from) === target) return null;
  if (has(ALIASES, key) || LEARNED.has(key) || LEARNED.size >= LEARNED_MAX) return null;
  LEARNED.set(key, target);
  const learned = { key, target };
  for (const fn of learnListeners) { try { fn(learned); } catch { /* ukládání nesmí shodit párování */ } }
  return learned;
}

/** Obnoví naučené aliasy z databáze (řádky { key, target }). */
function restoreAliases(rows) {
  for (const r of rows || []) if (r && r.key && r.target && !has(ALIASES, r.key)) LEARNED.set(r.key, r.target);
}

/** Zaregistruje funkci, která se zavolá při každém novém naučeném aliasu (uložení do databáze). */
function onLearn(fn) { learnListeners.push(fn); }

/** Jen pro testy: zapomene všechny naučené aliasy a odběratele. */
function resetLearned() { LEARNED.clear(); learnListeners.length = 0; }

/**
 * Totéž co Python difflib.SequenceMatcher(None, a, b).ratio(): 2·M / T, kde M je počet znaků
 * ve shodných blocích nalezených rekurzivně od nejdelšího společného podřetězce.
 */
function sequenceRatio(a, b) {
  const total = a.length + b.length;
  if (total === 0) return 1.0;
  return (2.0 * matchCount(a, 0, a.length, b, 0, b.length)) / total;
}

function longestMatch(a, alo, ahi, b, blo, bhi) {
  // nejdelší společný blok; při shodě délky ten, co začíná nejdřív v a, pak nejdřív v b
  let bestI = alo, bestJ = blo, bestK = 0;
  let prev = new Array(bhi - blo + 1).fill(0);
  for (let i = alo; i < ahi; i++) {
    const cur = new Array(bhi - blo + 1).fill(0);
    for (let j = blo; j < bhi; j++) {
      if (a[i] === b[j]) {
        const k = prev[j - blo] + 1;
        cur[j - blo + 1] = k;
        if (k > bestK) { bestI = i - k + 1; bestJ = j - k + 1; bestK = k; }
      }
    }
    prev = cur;
  }
  return [bestI, bestJ, bestK];
}

function matchCount(a, alo, ahi, b, blo, bhi) {
  if (alo >= ahi || blo >= bhi) return 0;
  const [i, j, k] = longestMatch(a, alo, ahi, b, blo, bhi);
  if (k === 0) return 0;
  return k + matchCount(a, alo, i, b, blo, j) + matchCount(a, i + k, ahi, b, j + k, bhi);
}

function differOnlyByDistinctWord(a, b) {
  // Dva víceslovné názvy sdílí první (nebo poslední) slovo, ale zbytek je jiný klub.
  if (a.length < 2 || b.length < 2) return false;
  const pairs = [
    [a[0], b[0], a.slice(1), b.slice(1)],
    [a[a.length - 1], b[b.length - 1], a.slice(0, -1), b.slice(0, -1)],
  ];
  return pairs.some(([ha, hb, ra, rb]) => ha === hb && sequenceRatio(ra.join(" "), rb.join(" ")) < 0.6);
}

/** Podobnost dvou názvů týmů 0–1. */
function teamSimilarity(a, b) {
  const na = normalize(a);
  const nb = normalize(b);
  if (!na || !nb) return 0.0;
  if (na === nb) return 1.0;
  const ta = new Set(na.split(" "));
  const tb = new Set(nb.split(" "));
  const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  // „Brighton“ ⊂ „Brighton and Hove Albion“; krátké zbytky typu „al“ ale neberem.
  const smallLen = [...small].reduce((n, t) => n + t.length, 0);
  if ([...small].every((t) => big.has(t)) && smallLen >= 4) return 0.92;
  if (differOnlyByDistinctWord(na.split(" "), nb.split(" "))) return 0.5; // Manchester City ≠ Manchester United
  return sequenceRatio(na, nb);
}

/**
 * Skóre 0–1, že jde o týž zápas (domácí vs. domácí, hosté vs. hosté). Vrací 0, pokud některý z týmů
 * nesedí aspoň z 60 %; jinak průměr obou podobností. Zrcadlový zápas je jiný zápas.
 */
function sameMatch(homeA, awayA, homeB, awayB) {
  const h = teamSimilarity(homeA, homeB);
  const a = teamSimilarity(awayA, awayB);
  if (h < 0.6 || a < 0.6) return 0.0;
  return (h + a) / 2;
}

module.exports = { normalize, normalizeBase, teamSimilarity, sameMatch, learnAlias, restoreAliases, onLearn, resetLearned };
