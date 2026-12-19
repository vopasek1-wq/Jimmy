# Fotbalové tipy

Desktopová aplikace pro Windows (**Electron, `.exe` bez instalace**), která po spuštění sama stáhne fotbalové tipy,
vyfiltruje je podle kvality a ukáže je v přehledné tabulce. Zaměřuje se na top evropské ligy a poháry UEFA
a jako cílovou sázkovou kancelář počítá s **Tipsportem**. Vzhled: tmavé téma, okno bez rámečku, levé menu, karty.

| Zdroj | K čemu slouží | Jak se čte |
|---|---|---|
| [Scores24](https://scores24.live/en) | tipy, míra shody (%) a kurzy | HTTP; sbalené ligy se rozbalí ve skrytém okně aplikace |
| [Forebet](https://www.forebet.com/) | statistické pravděpodobnosti 1 / X / 2 a gólů (Over/Under, oba týmy skórují) | HTTP, jinak okno aplikace (je za Cloudflare) |
| [SofaScore](https://www.sofascore.com/cs) | přesný začátek, stav, skóre, výsledky | veřejný JSON endpoint webu |

## Stažení a spuštění (Windows)

`.exe` se sestavuje na GitHubu (Actions → **Fotbalové tipy – Windows build**) a po každém sestavení se nahraje do
vydání **`tipy-latest`**:

> `https://github.com/vopasek1-wq/Jimmy/releases/download/tipy-latest/FotbalTipy.exe`

1. Stáhněte `FotbalTipy.exe` a dvakrát na něj klikněte. Nic se neinstaluje.
2. Pokud Windows SmartScreen zobrazí varování (aplikace není podepsaná): **Další informace → Přesto spustit**. Pokud se aplikace vůbec
   neotevře, protože „není důvěryhodná“: pravým tlačítkem na soubor → **Vlastnosti** → dole zaškrtnout **Odblokovat** → OK (nebo v PowerShellu
   `Unblock-File .\FotbalTipy.exe`). Stačí jednou: další verze si aplikace stahuje sama (tlačítko **Aktualizovat**) a takový soubor Windows neblokují.
3. Okno se otevře hned s posledními uloženými daty a tipy se na pozadí stáhnou (obvykle 20–40 s). Když jsou
   uložená data mladší než 15 minut, znovu se nestahuje. Při otevřeném (viditelném) okně se tipy **obnovují samy na pozadí**, když jsou starší než 3 hodiny (po neúspěchu nejdřív za 10 minut). Když Forebet blokuje Cloudflare, automatické stahování se na 3 hodiny pozastaví (Forebet má desítky dotazů a opakované pokusy blokaci jen prodlužují) a uložená data se nepřepíšou seznamem bez pravděpodobností; ruční „Obnovit tipy“ a „Ověřit Forebet“ pauzu ignorují; tlačítko **Obnovit tipy** zůstává pro okamžité stažení. Okno se vždy otevře maximalizované, a to na monitoru, kde bylo naposledy (poloha se ukládá do `window.json` ve složce dat; když monitor není připojený, otevře se na hlavním).
4. **Nová verze:** aplikace při startu (a pak každých 6 hodin) zjistí na GitHubu, jestli je ve vydání `tipy-latest` novější
   sestavení. Pokud ano, v horní liště se objeví štítek **Nová verze**. Klik na štítek (nebo na tlačítko **Aktualizace** vlevo dole,
   které se změní na „Aktualizovat na N“) aplikaci **aktualizuje jedním klikem**: stáhne nový `FotbalTipy.exe` (průběh je v tlačítku),
   ukončí se, nová verze (spuštěná s parametrem `--finish-update`) počká na konec staré, zkopíruje se přes soubor, ze kterého byla stará spuštěná, a sama se znovu spustí (bez PowerShellu a skriptů; průběh je v `%APPDATA%\FotbalTipy\update.log`); data (databáze, klíč) zůstávají. Funguje u
   přenosného `FotbalTipy.exe`; kdyby se něco nepovedlo (nedostupný GitHub, soubor jen pro čtení…), otevře se stažení v prohlížeči
   jako dřív. Klik na **Aktualizace** vyhledá novou verzi a když ji najde, rovnou ji stáhne a nainstaluje (bez dalšího kliknutí). Když novější sestavení není, tlačítko se zezelená a změní na „Máš aktuální verzi“
   (pod ním je číslo vaší verze; další klik zkontroluje znovu). Verze aplikace je `1.0.<číslo sestavení>` (workflow ho dosadí z čísla běhu).
   Zjišťuje se jedním dotazem na GitHub API; když se kontrola nepodaří, aplikace ukáže skutečný důvod (stav HTTP, chyba spojení).
   Automatická kontrola běží jen v zabalené aplikaci a funguje až od sestavení, které ji obsahuje.

Data (databáze `tipy.sqlite3`, nastavení okna) jsou ve `%APPDATA%\FotbalTipy`; vydání se nijak neváže na složku
s `.exe`. Pro zkoušení lze složku přesměrovat proměnnou prostředí `TIPSTER_DATA_DIR`.

> Kdyby vydání `tipy-latest` chybělo, stačí spustit *Actions → Fotbalové tipy – Windows build → Run workflow*.

## Vzhled

Aplikace má „skleněný“ vzhled (verze 3): tmavé pozadí, průhledné rozmazané panely se zářivými rohy
a tlumeně modrá tlačítka bez záře. Styly jsou v `renderer/styles.css` (poslední sekce „Skleněný vzhled“, barvy v tokenech na začátku souboru).

## Ovládání

Záložky pod vyhledáváním: **Přehled** (tabulka tipů a vedle ní detail vybraného tipu; vedle přepínače Dnes / Zítra je filtr **Živě** – jen právě hrané zápasy – a **Nadcházející** – jen zápasy, které ještě nezačaly (bez živých i skončených); druhé kliknutí filtr vypne), **Živé zápasy** (právě hrané zápasy z Přehledu (podle SofaScore); po kliknutí graf průběhu zápasu, branky a karty a statistiky; obnovuje se každých 30 s) a **Historie**. V levém sloupci jsou **soutěže** (ligy podle zemí s **vlajkou** – Anglie, Francie…; evropské poháry pod svým názvem se zkratkou; vlajky jsou z [flag-icons](https://github.com/lipis/flag-icons), licence MIT, `renderer/vendor/flags`) s počty zápasů – klik na soutěž filtruje tabulku tipů, živé zápasy i historii (hvězdička = všechny). Stav zdrojů se ukazuje jen v pruhu nahoře, když nějaký selže.

* **Dnes / Zítra** – přepínač dne hned za nadpisem „Tipy po filtraci“ (volba se pamatuje).
* Kliknutí na záhlaví sloupce řadí (pravděpodobnost, kurz, čas, …); hledání v horní liště (**Ctrl + K**) filtruje
  podle týmu, soutěže nebo tipu.
* Řádek vybereš kliknutím nebo šipkami ↑ ↓; **dvojklik / Enter** otevře zápas na Scores24.
* Karta **Detail tipu**: název zápasu a začátek, pravděpodobnost, kurz a value a odkazy na zápas na Scores24, Forebet a SofaScore. Pod tím se po kliknutí na tip načte ze SofaScore **forma** obou týmů (posledních 5 zápasů V/R/P, nejnovější vpravo, průměr gólů, bilance doma/venku), **vzájemné zápasy**, **koláče gólů z posledních zápasů** (více / méně než 1,5, 2,5 a 3,5 gólu a oba týmy skórovaly; když je stránka zápasu na Forebetu v mezipaměti, bere se z ní, jinak se počítá ze SofaScore) a **absence** hráčů; po najetí myší na formu se ukážou konkrétní zápasy. Data se 30 minut pamatují (sdílí je i tikety).
* Aplikace se po spuštění vždy otevře **maximalizovaná** (přes celou pracovní plochu, hlavní panel Windows zůstává vidět).
* **Obnovit tipy** stáhne data znovu.

## Co aplikace zobrazí

Tip se objeví, **jen když platí všechno** z následujícího (konstanty jsou v `src/config.js`):

* soutěž je mezi sledovanými – Premier League, La Liga, Serie A, Bundesliga, Ligue 1, Liga mistrů,
  Evropská liga, Konferenční liga, Liga národů UEFA (reprezentace), Eredivisie, Liga Portugal, belgická Pro League, Süper Lig,
  skotská Premiership, česká 1. liga, norská Eliteserien a bulharská První liga, k tomu domácí poháry těchto zemí (FA Cup, EFL Cup, Copa del Rey, Coppa Italia, DFB-Pokal,
  Coupe de France, KNVB Beker, Taça de Portugal a Taça da Liga, belgický, turecký, český pohár, Scottish Cup a Scottish League Cup;
  v levém sloupci jsou pod svou zemí). Ženské soutěže se nesledují (seznam upravíte v `LEAGUES`),
* pravděpodobnost je **striktně větší než 60 %**,
* kurz je **alespoň 1,50**.
* nejde o **ženský zápas** (týmy typu „… W“, „… Women“, „Femenina“, „Frauen“ se vyřazují; dříve uložené se při spuštění z historie smažou).

Řádek je **zelený** při pravděpodobnosti nad 75 %, **žlutý** v pásmu 60–75 %. Živé zápasy mají modrou tečku,
skončené jsou ztlumené.

### Jak číst pravděpodobnost (důležité)

* **„Pravděp.“** je údaj ze Scores24 – míra shody jejich tipu, **ne kalibrovaná pravděpodobnost** výsledku.
  U tipovaných zápasů bývá velmi vysoká, proto je většina řádků zelená. Scores24 občas ukáže i hodnotu nad 100
  (naměřeno 101) – v aplikaci se omezí na 100 %.
* **Sloupec „Forebet“** je statistický model. Pro 1 / X / 2 a dvojitou šanci (1X, X2, 12) se bere z přehledu
  Forebetu; pro **Over/Under a oba týmy skórují** aplikace otevře stránku zápasu na Forebetu (až 25 stránek za běh)
  a přečte z ní pravděpodobnosti gólů. Celočíselnou linii (např. Under 3, kde se při přesně 3 gólech sázka vrací) dopočte jako spodní odhad z nejbližší půlené linie (Under 3 ≈ Under 2,5); nikdy nepřecení. Týmové totaly a handicapy Forebet nehodnotí (v tabulce „n/a“). Jediná výjimka je **handicap 0**
  („sázka bez remízy“): ten se dopočítá z 1 / X / 2 jako výhra týmu při vyřazení remízy, tj. `p / (p1 + p2)` (např. 45 / 28 / 27 → domácí 62,5 %,
  hosté 37,5 %). Je to odhad, ne údaj Forebetu; ve sloupci Forebet se ukáže vždy a jako pravděpodobnost tipu se bere, jen když Scores24 procento neuvedl.
  
* Když Forebet doporučí výsledek s pravděpodobností nad 60 %, který Scores24 nemá, přidá se jako samostatný
  tip se zdrojem „Forebet“.

### Sloupec Výhoda (dřív Value)

**Výhoda** = odhadovaná pravděpodobnost (Scores24, popř. Forebet) minus pravděpodobnost odvozená z kurzu (1 / kurz),
v procentních bodech; kladné je zeleně, záporné červeně. U odhadnutého kurzu (`~`) se neukazuje (je z pravděpodobnosti
dopočítaný, rozdíl by nic neříkal). Protože „Pravděp.“ ze Scores24 není kalibrovaná pravděpodobnost, jde o orientační
ukazatel, ne záruku výhodné sázky.

### Kurzy a Tipsport

Tipsport nemá veřejné API, a proto aplikace jeho kurzy **nestahuje**. Kurz v tabulce je orientační
(Scores24, resp. Forebet) a **vždy ho ověřte přímo u Tipsportu**. Když zdroj kurz neuvede, odhadne se
z pravděpodobnosti (férový kurz zmenšený o marži 6 %) a v tabulce je označen vlnovkou, např. `~1,52`.

## Historie a statistiky

Každý nalezený tip se ukládá do SQLite. Stránka **Historie** ukazuje uložené tipy za **dnes**, **včera**, vybraný **den** (kalendář) nebo **tento měsíc**,
včetně sloupce **Výsledek**, který doplňuje aplikace sama podle SofaScore při každém stahování a na pozadí i při otevření Historie.
Vyhodnocují se běžné trhy (1X2, dvojitá šance, Over/Under, oba týmy skórují, týmové totaly, celočíselné handicapy, góly celkem v 1. / 2. poločase (ze skóre po poločase), rohy a žluté karty celkem i jednoho týmu – ty podle počtů z podrobností zápasu na SofaScore, případně Scores24);
čtvrtinové linie a neznámé trhy zůstávají bez výsledku. Zisk a ROI se počítají při vkladu 1 na tip, jen z tipů se skutečným
(ne odhadnutým) kurzem.

## Tikety (Gemini)

Záložka **Tikety** nechá Gemini poskládat kombinace (tikety) z tipů v Přehledu, které pak ručně zadáš do Tipsportu (ten nemá API). Jak tikety dopadly, ukazuje samostatná záložka **Vyhodnocení**. Všechny tikety se ukládají do databáze a seznamy se berou jen z ní.

**Záložka Tikety (jen vytváření):** vlevo je ovládání (**Vytvořit pro Dnes / Zítra**, **Vytvořit tikety (AI)**) a tikety pro zvolený den. U každého tiketu je jistota a shrnutí od AI, u každého zápasu konečné skóre a kurz; dole kurz tiketu, pravděpodobnost a zisk. Pod tikety je seznam **Nezařazeno do tiketů** s důvodem, proč zápas do tiketu nepřišel. Vpravo je po kliknutí na zápas (v tiketu i v seznamu nezařazených) stejná karta jako v Přehledu (pravděpodobnost, kurz, odkazy, forma, vzájemné zápasy, koláče gólů, absence) se zdůvodněním od AI.

**Záložka Vyhodnocení:** vlevo je souhrn za zvolené období (**Zítra / Dnes / Včera / 7 dní / Vše**: počet tiketů, kolik vyhrálo / prohrálo / bylo vráceno, úspěšnost a hranice zisku („k nule stačí N %“ – úspěšnost, při které by sázení při kurzech těchto tiketů vycházelo na nulu; odhad zdrojů se u tiketů neukazuje, bývá nadsazený), průměrný kurz tiketu, zisk při vkladu 1 na tiket s ROI) a seznam tiketů s výsledkem (Vyhráno / Prohráno / Vráceno / Čeká) a značkou ✓ / ✗ / ↺ u každého zápasu. Prohra jednoho zápasu znamená prohru celého tiketu, vrácený zápas se z kurzu vyjme. Vpravo je **slovní vyhodnocení**: stručný rozbor vyhodnocených tiketů od Gemini ve dvou částech – **Co nefunguje** (skupiny, které to nevychází, s čísly) a **Pravidla pro nové tikety** (4–6 konkrétních pravidel se zdůvodněním a čísly); opírá se o statistiky úspěšnosti podle typu tipu, soutěže, počtu zápasů a jistoty. Pravidla jsou formulovaná jako priority (ne zákazy) a hodnotí skupiny vůči průměru všech tipů, protože odhady zdroje bývají nadsazené všude; při vytváření dalších tiketů je AI dostane jako priority. Poslední rozbor zůstane i po restartu.
**Názvy týmů se učí samy:** když se zápas na SofaScore nenajde podle obou jmen, ale sedí čas (±15 min) a jeden tým a je takový zápas jediný, aplikace ho spáruje a druhý název si zapamatuje (tabulka `aliases` v databázi, výpis v diagnostice Ctrl+Shift+D). Příště už se páruje obyčejně; klíč tipu se tím nemění, takže se tipy nezdvojují. Stálé aliasy jsou v `src/names.js`.

Výsledek se hledá postupně: 1) SofaScore (podle uloženého ID, v soutěži, mezi všemi zápasy dne), 2) záloha – stránka zápasu na Scores24 (odkaz je uložený u tipu; skóre po základní hrací době, stav a počty rohů). Co se nenajde ani tam, zůstane čekat a hledá se znovu čím dál řidčeji (do 6 h od zápasu po 5 minutách, do dne po hodině, do tří dnů po 6 hodinách, pak jednou denně; po spuštění aplikace se zkusí všechno znovu), aby se zbytečně nestahovalo; stručný důvod („zápas se na SofaScore nenašel; Scores24: zápas ještě neskončil“…) je v detailu tipu (řádek „Bez výsledku“) a jako tip nad pomlčkou v Historii, podrobnosti v `vysledky-diagnostika.txt` (Ctrl+Shift+D).
Výsledky zápasů se ze SofaScore zjišťují samy (při každém stahování tipů a na pozadí při otevření Historie nebo Vyhodnocení, nejvýš jednou za 5 minut) a tikety se podle nich přepočítají; žádné tlačítko k tomu netřeba.

Zvolíš den (Dnes / Zítra) a klikneš na **Vytvořit tikety (AI)** – počet tipů ani tiketů se nezadává, určí je Gemini. Postup:

1. **Statistiky ze SofaScore.** Z tipů v Přehledu se vezmou ty, které ještě nezačaly a mají **skutečný** kurz (ne odhadnutý; nejvýš 20 nejlepších
   podle pravděpodobnosti a Výhody). Ke každému zápasu aplikace sama stáhne ze SofaScore formu obou týmů (posledních 5 zápasů), vzájemné zápasy
   (H2H), střeleckou produktivitu (góly na zápas), domácí výkonnost domácího a venkovní výkonnost hostujícího týmu a zranění/absence hráčů.
   Zápasy, které ještě nemají přiřazená data ze SofaScore, si aplikace při vytváření tiketů najde a stáhne sama (nalezené si uloží i do Přehledu); zápas, ke kterému se statistiky přesto nepodaří získat, se do tiketů nedostane. Průběh a uplynulý čas jsou vidět v okně
   (celé to trvá obvykle do dvou minut). Podrobnosti o tom, co se stáhlo, jsou v souboru `ladeni\tikety-statistiky.txt` ve složce dat aplikace.
2. **Gemini vybírá.** Jediný dotaz do Gemini dostane tipy se statistikami. U každého zápasu posoudí, jak statistiky podporují právě daný tip
   (silná / střední / slabá / nedostatečná data). Do tiketů zařadí zápasy se silnou a střední oporou, slabé a bez dat vynechá a zařazené
   rozdělí tak, že nejjistější tipy jsou pohromadě (první tiket je nejjistější). Tipy samotné **neupravuje** (nemění typ sázky ani kurz),
   jen je hodnotí. Pod tikety je rozbalovací seznam **Nezařazeno do tiketů – proč?**: u každého zápasu, který v tiketu není, je důvod
   (od Gemini, nebo že se k němu statistiky nepodařilo stáhnout / tiket byl zahozen pro porušení pravidel).
   Při posuzování zohlední **domácí a venkovní výkonnost**, formu, H2H, góly obou týmů vůči lince tipu, **absence** (souhrn: kolik hráčů chybí
   a zda mezi nimi je brankář nebo útočník; u chybějících hráčů se z posledních 3 zápasů týmu zjistí, jestli patřili do základu a s jakým hodnocením, takže ztráta základního hráče váží víc než chybějící náhradník) a **dny od posledního zápasu** (únava). K tomu dostane **moje dosavadní výsledky z Vyhodnocení**:
   úspěšnost po pásmech pravděpodobnosti, podle typu tipu a soutěže (od 3 vyhodnocených tipů) a výsledky uložených tiketů podle počtu zápasů
   a jistoty. Skupiny, které zaostávají za odhadem o víc než 10 p. b., zařazuje jen s oporou „silná“ a jejich pravděpodobnost bere jako nadhodnocenou.
   Dostane i **zkrácené poučení z posledního slovního vyhodnocení** (Vyhodnocení → Slovní vyhodnocení): oddíly „Co je špatně“, „Na co si dát pozor“ a „Co dělat jinak“, z každého první tři body.

**Šetření limitu Gemini API (bezplatný klíč má denní i minutový limit):** tikety se sestavují **jedním dotazem** na všechny zápasy. Přemýšlení modelu je omezené (jeho tokeny se počítají do limitu odpovědi i do kvóty) a zdůvodnění jsou krátká. Když se zadání do 20 minut nezmění (stejné zápasy, kurzy i statistiky), použije se předchozí odpověď a **žádný nový dotaz se neposílá** (stejně u **Vyhodnotit pomocí AI**). Useklá odpověď se zopakuje jen s větším limitem, nevolá se nadarmo víckrát. Každý dotaz má vlastní časový limit (75 s u analýzy, 110 s u tiketů): model, který se zasekne, se opustí a zkusí se záložní, takže se nečeká celé čtyři minuty na jeden.

Pravidla, která aplikace u odpovědi **kontroluje** (tiket, který je porušuje, zahodí): 2–3 zápasy na tiket, kombinovaný kurz alespoň 2,00,
každý zápas nejvýš v jednom tiketu a žádné neznámé tipy. **U každého tipu v tiketu** je jeho vlastní krátké zdůvodnění (1–2 věty, forma týmů, H2H, góly, zranění; ukáže se v detailu zápasu vpravo nad pravděpodobností), u tiketu jednověté shrnutí
a úroveň jistoty; **celkový kurz, pravděpodobnost (součin) a odhad výnosu počítá aplikace sama**. Používá se stejný Gemini klíč
jako u slovního vyhodnocení; poslední tikety zůstanou po restartu.

**Uložené tikety a jejich výsledky.** Každý vytvořený tiket se uloží (stejná sada tipů ve stejný den jen jednou). Ve **Vyhodnocení** je
seznam všech tiketů s výsledkem: tiket je *vyhraný*, když vyjdou všechny jeho tipy, *prohraný* hned po první prohře, vrácený tip se
z kurzu vyjme. Výsledky tipů se berou z automatického vyhodnocení.
Patnáct minut před začátkem zápasu z čekajícího tiketu přijde
systémové oznámení (jednou na zápas).

Statistiky se záměrně nehledají přes „vyhledávání na webu“ v Gemini API (Grounding with Google Search) – to u **bezplatného klíče** u novějších
modelů není k dispozici. Gemini proto dostane jen běžný textový dotaz, který zdarma funguje. Když Google dotaz odmítne, aplikace ukáže skutečný
důvod (vyčerpaný denní/minutový limit, model bez limitu na bezplatném klíči, přetížení) včetně původní hlášky Googlu.

> Pravděpodobnost tiketu je součin odhadů zdroje, které nejsou kalibrované, takže bývá optimistická; kurzy u Tipsportu se mohou lišit
> a výnos není zaručen. Sázení je jen pro osoby starší 18 let.

## Slovní vyhodnocení (Gemini)

Tlačítko **Vyhodnotit pomocí AI** (panel **Slovní vyhodnocení** v záložce Vyhodnocení) pošle **vyhodnocené tikety** (nejvýš 25 nejnovějších: zápasy, tipy, kurzy, výsledky, skóre a původní zdůvodnění) do **Google Gemini API** **tvým vlastním
klíčem** a zobrazí **slovní vyhodnocení**: co nefunguje (skupiny tipů a tiketů, které vycházejí hůř, než se čekalo) a pravidla pro nové tikety. Bez vyhodnocených tiketů se analýza nespustí. Když je Gemini přetížené (HTTP 503), aplikace zkusí všechny modely a pak celé kolo ještě 3× po 45 s (při tvorbě tiketů to ukazuje v průběhu); teprve potom vypíše česky, že je přetížené. Klíč si vytvoříš zdarma v Google AI Studio
(aistudio.google.com → *Get API key*), v aplikaci ho zadáš v levém panelu pod tlačítkem **Aktualizace** (tlačítko „Gemini API klíč“). Jeden klíč platí pro Tikety i AI analýzu; když chybí, kliknutí na „Vytvořit tikety“ nebo „Vyhodnotit pomocí AI“ okno pro zadání otevře. Ukládá se šifrovaně (Windows DPAPI) a nikam
jinam se neposílá. Zda je volání zpoplatněné, závisí na tarifu tvého Google účtu (Gemini API má bezplatný limit, jeho výši určuje Google);
bez klíče AI část nefunguje, statistiky ano.

## Co se stahuje a co ne

Aplikace stahuje jen to, co potřebuje, aby bylo obnovení rychlé a zdroje nezatěžovala:

* Stránky zápasů na Forebetu (pravděpodobnosti gólů) se otevírají jen u tipů, které by prošly filtry (nad 60 %, kurz od 1,50, sledovaná
  soutěž, mužský zápas, ještě nezačal). Už stažené hodnoty se 4 hodiny berou z mezipaměti (`forebet-goals-v2.json`), takže další obnovení
  je u nich okamžité.
* Z Forebetu se načítají jen stránky lig, které Scores24 právě nabízí. Okno prohlížeče se otevírá jen tehdy, když obyčejné HTTP nestačí.
* Statistiky pro tikety (SofaScore) se po dobu 30 minut pamatují, takže opakované vytvoření tiketů nestahuje nic nového.
* Živé skóre se každou minutu aktualizuje jen tehdy, když nějaký tip právě hraje; výsledky se dotahují jen u tipů, které na ně čekají.
* Scores24 i Forebet sdílejí **jedno skryté okno prohlížeče**: otevře se při prvním použití a po 45 s nečinnosti se zavře (mezi použitími je prázdné).
* Když je okno aplikace **minimalizované** nebo skryté, nic se neobnovuje (živé zápasy, skóre, hodiny); po návratu se vše doplní hned.
* Složka `ladeni` se uklízí: soubory starší než 7 dní se mažou a celá složka má strop 2 MB (maže se od nejstarších).
* V horní liště je při stahování vidět, který zdroj se právě stahuje (Scores24 → Forebet → SofaScore), po dokončení „Aktualizováno před 3 min“.
* `ladeni/zdroje-diagnostika.txt` obsahuje řádek **Doba kroků** (Scores24 / Forebet / SofaScore), podle něj je vidět, co obnovení zdržuje.

## Bez internetu a při výpadku zdroje

* Po startu se hned ukážou poslední uložená data (v horní liště je štítek „z mezipaměti“).
* Bez internetu nebo při selhání Scores24 zůstanou na obrazovce poslední uložená data a nahoře se objeví pruh
  s důvodem. Selhání Forebetu nebo SofaScore nic nerozbije – tip se zobrazí i bez nich. Selhání se ukáže v pruhu nahoře.
* Požadavky mají pauzy mezi dotazy na stejný server, opakování při chybě a rozpoznání ochrany proti robotům.

## Forebet a Cloudflare

Forebet je chráněný Cloudflare. Aplikace nejdřív zkusí obyčejný dotaz, pak skryté okno. Přehled „dnes“
(`football-tips-and-predictions-for-today`) obsahuje jen malou část zápasů a žádnou ze sledovaných lig, proto z jeho nabídky
aplikace vezme odkazy na stránky lig (`…-for-england/premier-league` apod.) a načte přímo stránky těch sledovaných lig, které
právě nabízí Scores24 (když odkaz v nabídce není, zkusí odhad adresy). Zbylé stránky lig se při ověření Cloudflare projdou v jednom
skrytém okně. Když kontrola nepřejde,
objeví se pruh s tlačítkem **Ověřit Forebet**: otevře se okno, ve kterém kontrolu dokončíte (až 90 s), a aplikace
si ověření pamatuje.

> **Ověřeno na živých stránkách:** Cloudflare při vývoji nepustil Forebet z datacentrové IP, ale u uživatele na domácím
> internetu se seznamy zápasů i stránky zápasů načítají (diagnostika z verze 1.0.118: góly u 7 z 7 zápasů). Pravděpodobnosti
> gólů se čtou z viditelného textu („Over 2.5 … 55 %“, „Both teams to score … Yes … No …“), ne podle tříd. Když na stránce
> zápasu nic takového nenajde, ukáže se nahoře upozornění (`parseGoals` v `src/scrapers/forebet.js`).

### Diagnostika pro vývojáře

Když něco nefunguje (Forebet, statistiky pro tikety, …), stiskněte v aplikaci **Ctrl + Shift + D**: do schránky se zkopíruje
textový souhrn (verze, stav zdrojů posledního stahování, kolik tipů se spárovalo s Forebetem a které ne a proč, pokrytí SofaScore,
obsah ladicích souborů) a uloží se i do `%APPDATA%\FotbalTipy\ladeni\diagnostika.txt`. Stačí ho vložit do zprávy. Neobsahuje
API klíč ani nic osobního. Ladicí soubory ve složce `ladeni` se přepisují při každém stahování:

| Soubor | Co v něm je |
|---|---|
| `zdroje-diagnostika.txt` | stav zdrojů, **zahozené tipy a proč** (souhrn podle důvodů a až 40 nezačatých nebo živých tipů s důvodem: pravděpodobnost není nad 60 %, bez pravděpodobnosti, kurz pod 1,50, …), přehled načtených stránek Forebetu (odkud, kolik zápasů, jak se našly sledované ligy), párování tipů s Forebetem (časový rozsah, nespárované tipy s nejbližším zápasem), pokrytí SofaScore |
| `tikety-statistiky.txt` | co se stáhlo ze SofaScore pro tikety (po zápasech) |
| `vysledky-diagnostika.txt` | proč tipy zůstaly bez výsledku (zápas nenalezen, ještě neskončil, trh nelze vyhodnotit); výsledek se bere podle uloženého ID zápasu na SofaScore, jinak podle týmů a času |

## Vývoj

Potřebujete Node.js 22+ (aplikace používá vestavěné `node:sqlite` z Electronu).

```bat
npm install
npm start          :: spustí aplikaci
npm test           :: testy (parsery, filtry, databáze, pipeline, HTTP, tikety)
npm run dist       :: portable .exe do dist\ (na Windows)
```

`npm run dist` sestaví Windows `.exe`; na jiném systému to nejde bez Wine, proto ho sestavuje GitHub Actions
(`.github/workflows/tipy-windows.yml`: testy → sestavení → zkušební spuštění → vydání `tipy-latest`).

```
main.js, preload.js     hlavní proces Electronu (okno bez rámečku, IPC) a bezpečný most do okna
src/
  config.js             prahy filtrů, seznam lig, adresy zdrojů
  markets.js, odds.js,  typy tipů a vyhodnocení výsledku, převod kurzů, párování názvů týmů
  names.js, filters.js, models.js, timeutil.js, dom.js
  http.js, browser.js   HTTP klient (pauzy, opakování, detekce blokace) a sdílené skryté okno prohlížeče
  scrapers/             scores24.js, forebet.js, sofascore.js
  pipeline.js           sloučení zdrojů → filtry → obohacení; automatické vyhodnocení výsledků
  matchstats.js, live.js  statistiky zápasů a živé zápasy ze SofaScore
  tickets.js, analysis.js  tikety přes Gemini, kalibrace odhadů a slovní vyhodnocení
  database.js           SQLite: běhy, tipy, tikety, historie, statistiky
  service.js            propojení všeho pro okno
  updates.js, diagnostics.js, housekeeping.js, goalscache.js, windowstate.js  kontrola nové verze, diagnostika, úklid, mezipaměť, poloha okna
renderer/               rozhraní (index.html, styles.css, js/ = skripty po oddílech, vendor/ = GridStack, Lucide, Roboto)
test/                   node:test + ukázkové stránky ve struktuře živých webů
```

## Řešení potíží

| Příznak | Co zkusit |
|---|---|
| Okno se otevře, ale tabulka je prázdná | Podívejte se na pruh nahoře a na stav zdrojů; filtr *Dnes* ukazuje jen dnešní zápasy – zkuste *Dnes a zítra* nebo *Vše*. |
| „Forebet: Cloudflare kontrola neprošla“ | Klikněte na **Ověřit Forebet**, nebo Forebet nechte být. |
| „Forebet: … pravděpodobnosti gólů“ nahoře | Struktura stránky zápasu se liší od předpokladu – stiskněte **Ctrl + Shift + D** a pošlete diagnostiku. |
| Forebet se u většiny tipů nezobrazuje | Stiskněte **Ctrl + Shift + D**: v `zdroje-diagnostika.txt` je vidět, kolik tipů se s Forebetem spárovalo a u nespárovaných nejbližší zápas (rozdílné jméno týmu, čas nebo liga). |
| Chybí konkrétní zápas, který Scores24 nabízí | Stiskněte **Ctrl + Shift + D** a v části „Zahozené tipy podle filtrů“ najděte zápas: je tam uvedený důvod (např. „pravděpodobnost 55 % (Forebet) není nad 60 %“ nebo „bez pravděpodobnosti (Forebet: zápas nenalezen)“). |
| Windows SmartScreen aplikaci blokuje | *Další informace → Přesto spustit* (aplikace není podepsaná). |
| Zápasy mají posunutý čas | Časy se převádějí z UTC do `Europe/Prague`; zkontrolujte systémové datum a čas. |
| „Struktura webu se změnila“ | Weby se mění; parsery jsou v `src/scrapers/`, testy ukazují očekávaný tvar dat. |

## Upozornění

* Aplikace čte veřejně dostupné stránky zdrojů. Dodržujte jejich podmínky použití a nezvyšujte četnost dotazů
  (aplikace úmyslně dělá pauzy). Zdroje změní strukturu stránek bez varování, takže scrapery může být nutné opravit.
* Tipy nejsou záruka výhry. Sázení je určeno osobám starším 18 let a může vést k závislosti – sázejte jen to,
  o co si můžete dovolit přijít. Pomoc: Národní linka pro odvykání 800 350 000 (všední dny 10–18).
* Electron verze byla vyvíjena a testována na Linuxu (Xvfb) proti živým webům Scores24 a SofaScore; `.exe` se
  sestavuje až v GitHub Actions a přímo ve Windows tu vyzkoušeno nebylo.

## Záloha dat

Celá historie (tipy, výsledky, tikety, naučené názvy týmů) je v jednom souboru `%APPDATA%\FotbalTipy\tipy.sqlite3`. Aplikace z něj krátce po spuštění vytvoří **týdenní zálohu** do složky `%APPDATA%\FotbalTipy\zalohy` (`tipy-RRRR-MM-DD.sqlite3`, drží se poslední čtyři). Obnova: zavřít aplikaci a zkopírovat vybranou zálohu přes `tipy.sqlite3` (přejmenovat na tento název).
