# 📱 Telefon: wyniki i powiadomienia push

## 1. Wyniki – otwórz na telefonie

**https://github.com/lukaniozdr/luki/blob/data/WYNIKI.md**

Tabela wszystkich nadchodzących meczów z kursami 1 / X / 2, zmianą od kursu bazowego (▲/▼ %),
ostatnimi alarmami, mini-wykresami ruchu kursu i listą zmian. **Aktualizuje się co 5 min** – zapisuje ją wtyczka Chrome
(v1.3), więc odświeża się, gdy laptop i Chrome są włączone. Godzina „Aktualizacja” na górze pokazuje, jak świeże są dane.

### Jednorazowe ustawienie zapisu z wtyczki (3 min)
1. GitHub (w przeglądarce) → zdjęcie profilu → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token**.
2. Nazwa: `monitor-kursow`, ważność: np. 1 rok, **Repository access: Only select repositories → luki**,
   **Permissions → Repository permissions → Contents: Read and write** → **Generate token** → skopiuj (`github_pat_…`).
3. Wtyczka „Monitor kursów” → **Ustawienia** → sekcja „🌐 Wyniki na telefonie”: zaznacz **aktualizuj WYNIKI.md na GitHubie**,
   wklej token → **Zapisz i wyślij teraz**. Ma się pojawić „✅ Ostatni zapis na GitHub”.
Dodaj stronę do ekranu głównego (przeglądarka → Udostępnij → „Dodaj do ekranu początkowego”).
Jeśli repozytorium jest prywatne – zaloguj się na GitHub w przeglądarce telefonu albo użyj aplikacji GitHub.

## 2. Powiadomienia push (2 minuty, bez rejestracji)

1. Zainstaluj aplikację **ntfy**:
   - Android: Google Play → „ntfy” (autor: Philipp Heckel)
   - iPhone: App Store → „ntfy”
2. W aplikacji kliknij **+** (Subscribe to topic) i wpisz temat:

   ```
   betclic-luki-fb9fedb55365
   ```
   serwer zostaw domyślny (ntfy.sh) → **Subscribe**.
3. Gotowe. Dostaniesz:
   - **▲ WZROST / ▼ SPADEK o 30% / 50% / 80%** – kurs 1/X/2 meczu zmienił się tyle od bazy
     (80% = najwyższy priorytet). Dotknięcie powiadomienia otwiera mecz na Betclic.
   - **✅ Monitor kursów Betclic działa** – raz, przy pierwszym udanym przebiegu w chmurze.
   - **💚 codziennie ok. 9:00** – „monitor działa: X meczów, Y zmian w 24 h”.
   - **⚠️ problem z pobieraniem** – gdyby Betclic zablokował pobieranie (wtedy monitor sam zwalnia).

Android: w ustawieniach aplikacji ntfy wyłącz optymalizację baterii, żeby powiadomienia przychodziły od razu.

## Prywatność tematu
Temat ntfy działa jak hasło – kto go zna, widzi powiadomienia. Jeśli repo jest publiczne i chcesz go ukryć:
GitHub → repo → Settings → Secrets and variables → Actions → **New repository secret** `NTFY_TOPIC` = własny, długi temat,
i zasubskrybuj w aplikacji ten nowy temat. Sekret ma pierwszeństwo przed `config.json`.

## Zmiany ustawień
- Ligi: dopisz adres strony ligi z betclic.pl do `leagues` w `config.json` (np. `https://www.betclic.pl/pilka-nozna-sfootball/premier-league-c3`).
- Progi: `thresholds` w `config.json`.
- Ręczne uruchomienie: GitHub → Actions → „Monitor kursów Betclic” → **Run workflow**.
