# 📊 Monitor kursów Betclic

Śledzi kursy 1X2 **nadchodzących** meczów na betclic.pl (mecze na żywo pomijane) i wysyła **push na telefon**,
gdy kurs zmieni się o **±30% / ±50% / ±80%** względem kursu bazowego. Działa w **GitHub Actions** – laptop może być wyłączony.

## 📱 Na telefonie
- **Wyniki (tabela, alarmy, wykresy), odświeżane co 5 min przez wtyczkę Chrome v1.3:** https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md
- **Powiadomienia:** aplikacja **ntfy** → subskrybuj temat `betclic-luki-fb9fedb55365` – szczegóły: [docs/TELEFON.md](docs/TELEFON.md)

## Jak to działa
- Co ok. 30 min workflow [`.github/workflows/monitor.yml`](.github/workflows/monitor.yml) uruchamia `node src/main.js`.
- `src/parse.js` czyta dane meczów z JSON `ng-state` na stronie ligi (bez przeglądarki).
- `src/engine.js` – kurs bazowy, historia zmian, alarmy (każdy próg raz w każdą stronę).
- `src/notify.js` – push przez ntfy.sh · `src/report.js` – raport `WYNIKI.md` + `historia.csv`.
- Stan (`state.json`), raport i historia lądują na gałęzi **`data`** (gałąź `main` = sam kod).

| Część | Stan |
|---|---|
| Rozszerzenie Chrome v1.1 (`extension/`) – działa przy włączonym komputerze | ✅ |
| Monitor + push ntfy + raport na telefon – kod gotowy; **Betclic blokuje GitHub Actions (403)** → uruchom w domu: [docs/DOM.md](docs/DOM.md) | ⚠️ |
| Część 2: sygnały, dziennik zakładów, analiza (bez automatycznego obstawiania) | 🔜 |

## Lokalnie
```bash
npm test            # testy na prawdziwej próbce danych (tests/fixtures)
npm run dry         # przebieg bez wysyłania powiadomień, stan w ./state
```

Wytyczne dla Claude Code: [`CLAUDE.md`](CLAUDE.md) · zapis rozmowy: [`docs/WATEK.md`](docs/WATEK.md)
