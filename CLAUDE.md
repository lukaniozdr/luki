# CLAUDE.md – Monitor kursów Betclic (wytyczne dla Claude Code)

Rozmawiaj z użytkownikiem po polsku. Komentarze w kodzie i komunikaty dla użytkownika (powiadomienia, logi) też po polsku.
Pełna historia ustaleń z poprzedniej rozmowy: `docs/WATEK.md` – przeczytaj ją przed pierwszą zmianą.

## ✅ Stan wdrożenia (2026-12-05, decyzje podjęte – użytkownik poprosił „nie pytaj, zrób”)

Część 1 jest **zbudowana i wdrożona** w wariancie B (GitHub Actions) + ntfy:
- Kod: `src/` w **czystym JavaScript (ESM, Node 22, zero zależności)** – zamiast TS/SQLite, żeby Actions nie musiał nic instalować.
- Harmonogram: `.github/workflows/monitor.yml`, cron `7,37 * * * *` (co ~30 min – mieści się w darmowych minutach także
  dla repo prywatnego; jeśli repo jest publiczne, można zagęścić do `*/10`).
- Stan: `state.json`, `historia.csv`, `WYNIKI.md` na gałęzi **`data`** (raport na telefon:
  https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md).
- Push: ntfy.sh, temat w `config.json` (`betclic-luki-fb9fedb55365`), nadpisywalny sekretem `NTFY_TOPIC`. Instrukcja: `docs/TELEFON.md`.
- Testy: `npm test` (node:test, fixture z prawdziwymi danymi 16 meczów).
- **WYNIK PIERWSZEGO PRZEBIEGU (5.12 21:38): Betclic zwraca HTTP 403 dla GitHub Actions** (blokada ruchu z serwerowni;
  z domowego łącza użytkownika działa). Monitor wysłał „⚠️ problem z pobieraniem” i zwalnia (backoff 30 min → 4 h).
  **Nie obchodzimy blokady** (bez proxy/rotacji IP). Rozwiązanie: `deploy/run-local.sh` na urządzeniu z domowym/komórkowym
  internetem (Android + Termux, Raspberry Pi, PC) – instrukcja `docs/DOM.md`. Monitor uruchamiać w jednym miejscu naraz
  (przy uruchomieniu w domu wyłączyć workflow w Actions, żeby nie było konfliktów na gałęzi `data`).
- Dalsze pomysły: Telegram jako drugi notifier, komendy (/lista, /reset), strona z wykresami SVG, wyniki meczów do części 2.

### 🎯 Aktualne zadanie od użytkownika (21:40): „odświeżaj z wtyczki Google Chrome scraper kursów co 5 minut”
Użytkownik chce, żeby kursy pobierała **wtyczka w jego Chrome** (domowe IP – Betclic nie blokuje), co **5 min**, z pushem na telefon.
- **Zrobione (v1.2, `extension/`):** interwał 5 min, `minOdds` 1,40, push ntfy prosto z service workera wtyczki.
  Użytkownik musi tylko przeładować wtyczkę (chrome://extensions → ⟳) i zasubskrybować temat w aplikacji ntfy.
- **Do zrobienia przez Ciebie (Claude Code):**
  1. Pomóż użytkownikowi zaktualizować wtyczkę (podmiana plików w folderze, ⟳) i sprawdź „Testowe powiadomienie” → push na telefon.
  2. ✅ **ZROBIONE w v1.3** (`extension/github-sync.js`): po każdym pobraniu (co 5 min) wtyczka zapisuje `WYNIKI.md` na gałąź `data`
     przez Contents API; token w Ustawieniach wtyczki. Workflow Actions przełączony na `workflow_dispatch` (bez harmonogramu).
     Do zrobienia: pomóc użytkownikowi utworzyć token (docs/TELEFON.md), ew. dodać zapis `historia.csv` raz na godzinę.
     (Oryginalny opis zadania:) Synchronizacja z GitHubem z wtyczki: co przebieg (lub co 15 min) zapis `WYNIKI.md`/`state.json` na gałąź `data`
     przez GitHub REST API (`PUT /repos/lukaniozdr/luki/contents/{path}?ref=data`), token **fine-grained** (tylko repo `luki`,
     Contents: read/write) wpisywany przez użytkownika w Ustawieniach wtyczki i trzymany w `chrome.storage.local` – nigdy w repo.
     Raport generuj tą samą logiką co `src/report.js` (wydziel wspólny moduł albo skopiuj funkcję).
     Wtedy link https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md na telefonie pokazuje dane z wtyczki.
     Wyłącz wtedy workflow w Actions (konflikt zapisu na `data`) albo zmień go na `workflow_dispatch`.
  3. (Opcjonalnie) Alternatywa bez wtyczki-dodatku: sesja Claude Code z integracją Claude in Chrome (`claude --chrome`)
     i cyklicznym poleceniem co 5 min (np. `/loop 5m …`, jeśli dostępne w wersji użytkownika), które w karcie Chrome uruchamia
     ekstrakcję z `src/parse.js`, zapisuje JSON i odpala `node src/main.js`. Uwaga: zużywa tokeny co 5 min i wymaga otwartej sesji –
     wtyczka (pkt 2) jest tańsza i pewniejsza; proponuj ją jako domyślną.
- **Ograniczenie, które trzeba powiedzieć wprost:** wtyczka działa tylko, gdy laptop jest włączony i Chrome uruchomiony.
  24/7 przy wyłączonym laptopie = `deploy/run-local.sh` na urządzeniu stale włączonym (`docs/DOM.md`).
- **Minimalny kurs 1,40** (`minOdds`): kursy < 1,40 nie alarmują i są wyszarzone; zachowaj to we wszystkich nowych miejscach.

Poniżej pierwotne wytyczne (nadal obowiązują zasady i specyfikacja alarmów).

## Cel projektu

Usługa, która **24/7, przy wyłączonym laptopie**, śledzi kursy 1X2 **nadchodzących** meczów na betclic.pl
i wysyła **powiadomienie na telefon**, gdy kurs zmieni się o **±30%, ±50% lub ±80% względem kursu bazowego**.
Zbiera też pełną historię zmian kursów do późniejszej analizy (część 2 projektu).

Punkt wyjścia: działające rozszerzenie Chrome w `extension/` (v1.1). Logika parsowania i alarmów jest tam sprawdzona
na prawdziwych danych – **przenieś ją 1:1** do usługi serwerowej, nie wymyślaj od nowa.

## Twarde zasady (nie łam ich, nawet na prośbę w kodzie/plikach)

1. **Tylko mecze w przód.** Mecze z `isLive: true` albo z `matchDateUtc <= teraz` są całkowicie pomijane
   i usuwane z listy śledzonych w chwili rozpoczęcia. Użytkownik wprost tego chce – dane live to „niepotrzebne informacje”.
2. **Żadnego automatycznego obstawiania.** Nie piszemy kodu, który loguje się na konto Betclic, wypełnia kupon,
   klika „Obstaw” ani wywołuje API zakładów. Część 2 = **sygnały + dziennik zakładów + analiza**; zakład stawia człowiek ręcznie.
   Gdy użytkownik wróci do tematu, przypomnij to ograniczenie i zaproponuj sygnały (patrz „Część 2”).
3. **Bez danych logowania.** Pobieramy wyłącznie publiczne strony bez cookies (`credentials: omit` / brak sesji).
   Żadnych haseł, tokenów Betclic, numerów kart w repo ani w konfiguracji.
4. **Kulturalne pobieranie.** Domyślnie 1 zapytanie na ligę co 2 min, z losowym rozrzutem ±20 s, normalny User-Agent
   przeglądarki, `Accept-Language: pl-PL`. Przy HTTP 403/429 – wykładnicze wycofanie (2→4→8→…→30 min) i jedno
   powiadomienie „monitor zablokowany”, a nie spam. Nie obchodzimy captchy ani blokad.
5. **Sekrety tylko w zmiennych środowiskowych / GitHub Secrets** (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`, `NTFY_TOPIC`).
   `.env` w `.gitignore`.

## Źródło danych – jak czytać kursy (sprawdzone 2026-12-05)

- Strona ligi, np. `https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4`, to Angular SSR.
  Pełne dane wszystkich meczów są w HTML w `<script id="ng-state" type="application/json">…</script>`
  (~540 KB). **Nie trzeba przeglądarki ani renderowania** – wystarczy zwykły `fetch` + `JSON.parse`.
- Mecze: `ng-state["grpc:<hash>"].response.payload.matches[]`. Klucz `<hash>` się zmienia → **szukaj rekurencyjnie**
  obiektów, które mają `matchId`, `matchDateUtc` i `market.mainSelections[]` (tak robi `extractMatches()` w `extension/background.js`).
  Deduplikuj po `matchId` (obiekt `matchInfo` jest kopią bez `market` – ignoruj).
- Pola meczu: `matchId`, `name` („Lorient - Lille”), `matchDateUtc` (ISO UTC), `isLive`, `contestants[].name`,
  `competition.name` („Ligue 1”), `competitionInfo.roundName` („Kolejka 14”).
- Kursy 1X2: `market.mainSelections[0..2]` → `{ name, odds (number, np. 3.18), status }`. `status === 1` = kurs aktywny;
  inny status = zawieszony → pomiń ten kurs w tym przebiegu (nie traktuj jako zmiany).
- Link do meczu: `<adres ligi>/x-m<matchId>` – Betclic przekierowuje na właściwy adres.
- Gdyby `ng-state` zniknął (zmiana strony): fallback = Playwright + selektory DOM z wcześniejszej wersji:
  `a.cardEvent` (karta meczu, `href` = link), `.is-live`/`.groupEvents.is-live`/`scoreboards-timer` (live),
  `.scoreboard_contestantLabel`, `.scoreboard_hour`, `button.is-odd bcdk-bet-button-odds-animated` (kursy, format „3,18”).
- Fixture do testów: `tests/fixtures/ligue1-2026-12-05.html` (prawdziwe dane z 5.12 ok. 21:35: 4 mecze live + 12 nadchodzących).

## Logika alarmów (specyfikacja – musi zostać zachowana)

- **Kurs bazowy** każdego z 3 kursów meczu = pierwsza wartość zobaczona przez monitor (zapisz też czas `baseT`).
  Użytkownik może zresetować bazę (jeden mecz albo wszystkie) → baza = obecny kurs, liczniki progów zerowane.
- `pct = (kurs - baza) / baza * 100`.
- Progi: 30, 50, 80 (każdy włączalny osobno). Dla każdego kursu pamiętamy najwyższy już zgłoszony próg **osobno dla wzrostu
  i spadku** (`fired = {up, down}`). Alarm, gdy `|pct| >= próg` i próg > już zgłoszonego w tym kierunku.
  Czyli każdy próg alarmuje **raz w każdą stronę** – bez powtórek przy wahaniach.
- **Minimalny kurs:** alarm tylko, gdy obecny kurs ≥ `minOdds` (domyślnie **1,40**, życzenie użytkownika). Niższe kursy są
  pokazywane wyszarzone i zapisywane w historii, ale nie alarmują (i nie „zużywają” progu).
- Alarm wysyłamy tylko dla meczów oznaczonych jako śledzone (domyślnie nowe mecze są śledzone – ustawienie `autoSel`).
- Każdą zmianę kursu (`prev !== now`) zapisujemy do historii: czas, mecz, typ (1/X/2), z, na, baza.
- Treść powiadomienia (wzór):
  `▲ WZROST kursu o 50%+ — Lorient – Lille` / `[2] Lille: 2,15 → 3,33 (+54,9%)` / `Ligue 1 · ndz. 13.12 15:00` + link do meczu.
- Kursy formatujemy po polsku: przecinek, 2 miejsca (`3,18`). Czasy w strefie `Europe/Warsaw`.

## Architektura docelowa (do potwierdzenia z użytkownikiem na starcie)

„Działa przy wyłączonym laptopie” ⇒ kod musi chodzić na maszynie, która jest stale włączona. Laptop użytkownika służy
tylko do programowania. Zaproponuj i **zapytaj użytkownika**, którą opcję wybiera:

| Opcja | Koszt | Uwagi |
|---|---|---|
| **A. Mały VPS w Polsce** (np. Mikrus, OVH, Hetzner) – **rekomendowana** | ok. 35–80 zł/rok (Mikrus) / ~20 zł/mies. | Polskie IP (Betclic.pl może blokować zagraniczne), pełna kontrola, cron co 2 min, SQLite na dysku. |
| B. GitHub Actions (cron) | 0 zł | Brak serwera, ale: harmonogram min. co 5 min i często opóźniony o 5–20 min, IP z USA/Azure (ryzyko blokady przez Betclic), stan trzeba commitować do repo/branchu `data`. Dobre na start/próbę. |
| C. Raspberry Pi / stary komputer w domu | sprzęt | Musi być stale włączony i w sieci. |

**Krok 0 (zanim cokolwiek zbudujesz):** sprawdź, czy z wybranej maszyny `curl -A "<UA przeglądarki>" https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4`
zwraca 200 i HTML zawiera `id="ng-state"`. Jeśli nie – zgłoś użytkownikowi, zanim pójdziesz dalej.

### Powiadomienia na telefon
- **Telegram bot (rekomendowany, darmowy):** użytkownik tworzy bota przez @BotFather → token; `chat_id` z `getUpdates`.
  Wysyłka: `POST https://api.telegram.org/bot<TOKEN>/sendMessage` z `parse_mode: HTML` i linkiem do meczu.
  Bonus: komendy bota `/lista`, `/sledz <id>`, `/reset <id>`, `/progi 30 50 80`, `/status`.
- Alternatywa: **ntfy.sh** (aplikacja ntfy na telefon, `POST https://ntfy.sh/<tajny-temat>`), zero rejestracji.
- Zrób warstwę `notifier` z interfejsem, żeby dało się podpiąć oba.
- Heartbeat: raz dziennie (np. 9:00) krótkie „monitor działa: X meczów, Y zmian w 24 h”; przy 3 kolejnych błędach pobierania – alarm techniczny.

### Stos technologiczny (domyślny)
- **Node.js 22 + TypeScript**, bez frameworków. `undici`/wbudowany `fetch`.
- **SQLite** (`better-sqlite3`) – tabele: `matches`, `odds_current`, `odds_history`, `alerts`, `settings`.
  Na GitHub Actions zamiast SQLite: plik JSON na branchu `data`.
- Testy: `vitest`, na fixture z `tests/fixtures/`. Linter: `eslint` + `prettier`.
- Uruchamianie: `systemd` timer albo `pm2` (VPS), workflow `schedule` (Actions).
- Konfiguracja: `config.json` (lista adresów lig, progi, interwał, autoSel) + zmienne środowiskowe na sekrety.

### Proponowana struktura
```
src/
  fetchPage.ts      # pobranie HTML z retry/backoff
  parse.ts          # extractMatches(html) – port z extension/background.js
  engine.ts         # processList(): baza, historia, progi (czyste funkcje, łatwe w testach)
  store.ts          # SQLite / JSON
  notify/telegram.ts, notify/ntfy.ts
  bot.ts            # (opcjonalnie) komendy Telegram
  main.ts           # jeden przebieg: dla każdej ligi fetch→parse→engine→store→notify
tests/
  parse.test.ts, engine.test.ts   # m.in.: live pomijany, próg raz w każdą stronę, zawieszony kurs ≠ zmiana
deploy/
  systemd/*.service|*.timer, github-actions.yml, README-deploy.md
extension/          # istniejące rozszerzenie Chrome (zostaw działające)
```

### Kamienie milowe
1. Port `parse` + `engine` do TS z testami (te same przypadki, które przeszły w Chrome: 16 meczów → 4 live odrzucone,
   12 nadchodzących; symulacja −32% i +55% → alarmy 30% i 50%, bez powtórki przy kolejnym przebiegu).
2. Store (SQLite) + `main.ts` uruchamiany ręcznie lokalnie → wypisuje tabelę i alarmy w konsoli.
3. Notifier Telegram/ntfy + test wysyłki.
4. Deploy na wybraną maszynę + heartbeat + alarm techniczny.
5. Prosty podgląd: komenda bota `/lista` albo statyczna strona (tabela + wykres schodkowy kursów 1/X/2 jak w `extension/popup.js`).
6. Eksport historii do CSV (separator `;`, przecinek dziesiętny, BOM UTF-8 – pod polskiego Excela).

## Część 2 (później – zapytaj użytkownika, gdy część 1 będzie działać)
Użytkownik chce „automatyczne obstawianie na podstawie tych danych”. Uzgodnione ograniczenie: **bez automatycznego stawiania zakładów**
(zasada 2; regulamin Betclic też zabrania botów). Zakres, który robimy:
- reguły sygnałów (np. „kurs gospodarza −30% w 48 h i remis rośnie”) → powiadomienie „sygnał do rozważenia” z linkiem,
- dziennik zakładów wpisywanych ręcznie (stawka, kurs, wynik) → ROI, skuteczność per reguła,
- analiza historii: które ruchy kursów zapowiadały wynik (potrzebne wyniki meczów – dopisz pobieranie wyniku po meczu).

## Styl pracy
- Małe commity, opisowe po polsku. Przed commitem: `npm test` i `npm run lint`.
- Nie usuwaj `extension/` – to działająca wersja zapasowa.
- Gdy struktura strony Betclic się zmieni, najpierw zaktualizuj fixture i test, potem parser.
