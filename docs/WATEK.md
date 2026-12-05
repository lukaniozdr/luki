# Zapis wątku – monitor kursów Betclic (5.12.2026, 20:50–21:45)

Podsumowanie rozmowy użytkownika z Claude (claude.ai, z dostępem do Chrome przez rozszerzenie Claude in Chrome).
Zawiera ustalenia, decyzje i wiedzę techniczną potrzebną do dalszej pracy w Claude Code.

## Chronologia

1. **Prośba:** „zrób mi scraper za pomocą wtyczki Google Chrome z kursami na bieżąco, żeby informował mnie, jak się zmieni kurs”.
   Pierwszy mecz: Lorient – Lille (Ligue 1, ndz. 13.12.2026 15:00),
   `https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4/lorient-lille-m1294286707519488`.
   - Zrobione: skrypt wstrzyknięty na stronę meczu, panel z logiem zmian, dźwięk, powiadomienie, miganie tytułu.
     Rynki na stronie meczu: `div.marketBox`, kursy w `button.btn.is-odd` (60 kursów).
2. **„Zrób mi wszystkie mecze w tabeli, żebym miał do wyboru”** → tabela wszystkich meczów Ligue 1 (strona ligi)
   z kursami 1/X/2 i checkboxem „śledź”.
3. **„Nie chcę meczów na żywo, chcę mecze w przód, żeby zaplanować sobie ich wynik”** → mecze live usunięte.
   Mecz znika z tabeli w chwili rozpoczęcia.
4. **„Informuj mnie o wzrostach lub spadkach kursów 50, 30 lub 80%”** → alarmy progowe względem kursu bazowego,
   każdy próg raz w każdą stronę. Test sztuczną bazą 1,50 dla Lille (kurs 2,15) → alarm +30% (+43,3%), potem baza przywrócona.
5. **„Czy to są dane historyczne?”** → Nie. 1,50 było wartością testową. Baza = kurs z chwili uruchomienia monitora
   (5.12 ok. 20:57). Betclic nie pokazuje historii kursów; monitor zbiera ją od momentu startu.
6. **„Chcę w stanie faktycznym, jak odzwierciedla sytuację, bo to może trwać cały tydzień; nie bierz pod uwagę meczów live”**
   → zbudowane **rozszerzenie Chrome MV3** (`extension/`), które pobiera dane w tle przez service worker, bez otwartej karty.
7. **„W drugiej części projektu będziemy robić automatyczne obstawianie na podstawie tych danych, zapytaj mnie o to w przyszłości”**
   → Claude odpowiedział: nie postawi zakładów sam ani nie napisze bota, który stawia je automatycznie
   (zakłady na prawdziwe pieniądze; regulamin Betclic też zabrania botów – ryzyko blokady konta).
   Może pomóc w: regułach sygnałów z powiadomieniem i linkiem (zakład stawia człowiek), dzienniku zakładów z ROI, analizie danych.
8. **„Ukazuj wykres, jak zmienia się kurs”** → v1.1: wykres schodkowy 1/X/2 w czasie po kliknięciu 📈,
   przełącznik „Kurs” / „% od bazy” z liniami progów, tooltip z kursami i % w danym momencie.
9. **„Daj wytyczne dla Claude Code, zapisz wątek; zaprogramujemy tam tę aplikację lokalnie, żeby pracowała przy wyłączonym
   laptopie i dawała powiadomienia na telefon; daję dostęp do GitHub”** → ten plik + `CLAUDE.md` + repozytorium.

10. **„Daj dostęp do GitHub do repo https://github.com/lukaniozdr/luki”** → po podłączeniu konta i instalacji aplikacji Claude
    na GitHubie projekt wypchnięty na `main`.
11. **„Wrzucaj scraper na GitHub ze skryptem o powiadomieniach push na telefon; zrób, co potrzebne; nie pytaj”** +
    **„daj mi gotowy wynik do otworzenia na telefonie, zapisz do repo luki”** → zbudowany monitor serwerowy (`src/`, Node 22,
    zero zależności), workflow GitHub Actions co ~30 min, push przez **ntfy** (temat `betclic-luki-fb9fedb55365`),
    raport **WYNIKI.md** na gałęzi `data`: https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md
12. **Pierwszy przebieg w Actions: Betclic zwraca HTTP 403** (blokuje ruch z serwerowni; z domowego łącza działa).
    Nie obchodzimy blokady. Dodano `deploy/run-local.sh` + `docs/DOM.md` (Termux na Androidzie / Raspberry Pi / PC).
13. **„Zapisz wątek i daj mi do Claude Code, żeby odświeżał z wtyczki Google Chrome scraper kursów co 5 minut”** →
    rozszerzenie **v1.2**: odświeżanie co **5 min**, **push na telefon przez ntfy** prosto z wtyczki (domowe łącze = brak blokady),
    zadanie dla Claude Code w `CLAUDE.md` i gotowy prompt `docs/PROMPT-CLAUDE-CODE.md`.
14. **„Kursy niech będą nie mniejsze niż 1,40”** → ustawienie `minOdds = 1.4` (wtyczka + serwer): kursy < 1,40 nie alarmują
    i są wyszarzone w tabelach (nadal widoczne i zapisywane w historii). Test w `tests/monitor.test.js`.

15. **„Chodzi o to, żeby dane odświeżały się co 5 min”** (na telefonie) → wtyczka **v1.3**: po każdym pobraniu (co 5 min)
    zapisuje `WYNIKI.md` na gałąź `data` przez GitHub API (token fine-grained w Ustawieniach wtyczki). Harmonogram GitHub Actions
    wyłączony (403 od Betclic; zostało ręczne uruchamianie). Link na telefon bez zmian:
    https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md – świeży, gdy laptop i Chrome są włączone.

## Kluczowe odkrycia techniczne

- Strona ligi Betclic zawiera **pełne dane meczów w JSON `ng-state`** (Angular SSR) – nie trzeba renderować strony.
  Lista kart w DOM jest leniwie ładowana przy przewijaniu (10 z 16 kart widocznych bez przewinięcia), a `ng-state` ma wszystkie 16.
- Struktura i pola: patrz `CLAUDE.md` → „Źródło danych”. Fixture: `tests/fixtures/ligue1-2026-12-05.html`.
- `…/ligue-1-c4/x-m<matchId>` przekierowuje na właściwy adres meczu (sprawdzone: HTTP 200).
- Pobranie strony ligi bez cookies (`credentials: omit`) zwraca 200 i pełne dane (z polskiego IP użytkownika).
  **Niesprawdzone**: zachowanie z zagranicznego IP (GitHub Actions/VPS poza PL).
- Mecze live: `isLive: true` w danych (w DOM: klasa `is-live`, grupa „Teraz”, element `scoreboards-timer`).
- Kursy jako liczby (`3.18`), `status: 1` = aktywny.

## Stan na koniec wątku (21:45)

- **Wtyczka Chrome v1.2** (`extension/`): co 5 min, min. kurs 1,40, push ntfy na telefon – działa, gdy laptop i Chrome są włączone.
- **Monitor serwerowy** (`src/`): gotowy i przetestowany, ale GitHub Actions dostaje 403 – do uruchomienia w domu (`docs/DOM.md`).

### Wcześniej (ok. 21:10)

- `extension/` – rozszerzenie Chrome v1.1 (Load unpacked), działające lokalnie w Chrome użytkownika:
  pobieranie co 2 min, tylko mecze w przód, progi ±30/50/80%, powiadomienia Chrome, badge, historia, wykres, eksport CSV,
  wiele lig (adresy w Ustawieniach). Ograniczenie: działa tylko przy włączonym komputerze z uruchomionym Chrome.
- Dane śledzone na start: Ligue 1 – 12 nadchodzących meczów (kolejki 13 i 14), m.in.:
  Troyes – Lyon (6.12 15:00; 3,70 / 3,53 / 1,94), Rennes – Brest (6.12 17:15; 2,03 / 3,70 / 3,25),
  Lorient – Lille (13.12 15:00; 3,18 / 3,10 / 2,15).

## Następny krok (Claude Code)

Przenieść logikę na stale działającą maszynę + powiadomienia na telefon (Telegram/ntfy). Plan, zasady i kamienie milowe – `CLAUDE.md`.
Pytania do użytkownika na start:
1. Gdzie ma działać: VPS w Polsce (rekomendacja) / GitHub Actions / Raspberry Pi?
2. Powiadomienia: Telegram czy ntfy?
3. Które ligi poza Ligue 1?
4. Czy nowe mecze mają być od razu śledzone, czy wybierane ręcznie?
