# Gotowe polecenie do wklejenia w Claude Code

```bash
git clone https://github.com/lukaniozdr/luki && cd luki
claude --chrome        # integracja z wtyczką Claude in Chrome (jeśli Twoja wersja ma tę opcję; inaczej samo: claude)
```

Wklej:

> Przeczytaj CLAUDE.md i docs/WATEK.md. Kontynuujemy „Aktualne zadanie”: kursy mają być odświeżane z mojego Google Chrome
> co 5 minut przez rozszerzenie z folderu extension/ (v1.2), alarmy ±30/50/80% tylko dla kursów od 1,40, push na telefon przez ntfy.
> 1) Przeprowadź mnie przez aktualizację rozszerzenia w Chrome i test powiadomienia na telefonie.
> 2) Dodaj do rozszerzenia synchronizację raportu WYNIKI.md i state.json na gałąź data w repo lukaniozdr/luki (token fine-grained
>    wpisywany w Ustawieniach rozszerzenia), żeby link https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md pokazywał aktualne dane na telefonie.
> 3) Wyłącz harmonogram w GitHub Actions (Betclic blokuje go 403), zostaw ręczne uruchamianie.
> Trzymaj się twardych zasad z CLAUDE.md (bez meczów na żywo, bez automatycznego obstawiania, bez logowania na Betclic).
> Testy: npm test. Commituj małymi krokami po polsku.
