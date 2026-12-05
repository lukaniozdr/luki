# 🏠 Uruchomienie z domowego internetu (bo Betclic blokuje serwery GitHuba)

**Stan 5.12.2026, 21:38:** pierwszy przebieg w GitHub Actions dostał od Betclic **HTTP 403** – strona odrzuca ruch
z serwerowni (z polskiego, domowego łącza działa normalnie). Monitor nie obchodzi blokad (bez proxy, bez zmiany IP).
Rozwiązanie: uruchamiać ten sam kod na urządzeniu, które i tak jest stale włączone i ma zwykły internet.
Workflow w Actions zostaje włączony – sprawdza co ~30 min (z wycofaniem do 4 h) i gdyby blokada zniknęła,
przyśle push „✅ Monitor kursów znowu działa”.

> Uruchamiaj monitor **w jednym miejscu naraz**. Gdy włączysz go w domu, wyłącz workflow w GitHubie:
> repo → **Actions** → „Monitor kursów Betclic” → **⋯** → **Disable workflow**.

## Opcja 1: telefon z Androidem (Termux) – za darmo, telefon i tak jest zawsze włączony
1. Zainstaluj **Termux** z F-Droid (wersja z Google Play jest przestarzała) i **Termux:API**.
2. W Termux:
   ```bash
   pkg update && pkg install -y nodejs-lts git gh termux-api
   gh auth login                      # zaloguj się na konto lukaniozdr (HTTPS)
   gh repo clone lukaniozdr/luki && cd luki
   bash deploy/run-local.sh           # pierwszy przebieg – powinien przyjść push „✅ Monitor kursów Betclic działa”
   ```
3. Automat co 15 min:
   ```bash
   termux-job-scheduler --job-id 1 --period-ms 900000 --persisted true \
     --script "$HOME/luki/deploy/run-local.sh"
   ```
4. Ustawienia Androida → Aplikacje → Termux → Bateria → **bez ograniczeń**.

## Opcja 2: Raspberry Pi / stary komputer z Linuxem
```bash
sudo apt install -y git nodejs   # node >= 20 (ew. przez nvm)
git clone https://github.com/lukaniozdr/luki && cd luki
bash deploy/run-local.sh
crontab -e
# dopisz:
*/15 * * * * cd $HOME/luki && bash deploy/run-local.sh >> $HOME/monitor.log 2>&1
```
(Do `git push` potrzebny dostęp do repo: `gh auth login` albo token/SSH.)

## Opcja 3: komputer z Windows, który stoi włączony
Zainstaluj Node.js i Git for Windows, sklonuj repo i dodaj w Harmonogramie zadań co 15 min:
`"C:\Program Files\Git\bin\bash.exe" -lc "cd ~/luki && bash deploy/run-local.sh"`

## Opcja 4: VPS w Polsce
Też możliwe (np. Mikrus) – ale serwerownia może być zablokowana tak samo jak GitHub. Najpierw sprawdź:
`curl -s -o /dev/null -w "%{http_code}\n" -A "Mozilla/5.0" https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4` → musi być `200`.

## Do tego czasu
Rozszerzenie Chrome z `extension/` działa normalnie, gdy laptop jest włączony (powiadomienia na komputerze).
