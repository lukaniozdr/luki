# Monitor kursów Betclic

Śledzi kursy 1X2 **nadchodzących** meczów na betclic.pl (mecze na żywo są pomijane) i powiadamia,
gdy kurs zmieni się o **±30% / ±50% / ±80%** względem kursu bazowego. Zbiera historię zmian do analizy.

| Część | Stan |
|---|---|
| `extension/` – rozszerzenie Chrome v1.1 (działa przy włączonym komputerze) | ✅ gotowe |
| Usługa 24/7 na serwerze + powiadomienia na telefon (Telegram/ntfy) | ⏳ do zrobienia w Claude Code – plan w [`CLAUDE.md`](CLAUDE.md) |
| Część 2: sygnały, dziennik zakładów, analiza (bez automatycznego obstawiania) | 🔜 później |

- Wytyczne dla Claude Code: [`CLAUDE.md`](CLAUDE.md)
- Zapis rozmowy i ustaleń: [`docs/WATEK.md`](docs/WATEK.md)
- Instalacja rozszerzenia: [`extension/INSTRUKCJA.txt`](extension/INSTRUKCJA.txt)

## Start w Claude Code
```bash
git clone <adres-repo> && cd betclic-kursy
claude
# pierwsza wiadomość: „Przeczytaj CLAUDE.md i docs/WATEK.md, zadaj mi pytania startowe i zacznij od kroku 0.”
```
