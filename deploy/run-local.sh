#!/usr/bin/env bash
# Jeden przebieg monitora na urządzeniu z domowym/komórkowym internetem (telefon z Termux, Raspberry Pi, stary PC).
# Pobiera kursy, wysyła push (ntfy), zapisuje stan i WYNIKI.md na gałąź "data" w GitHubie (raport na telefon).
# Uruchamiaj co 10–30 min (cron / termux-job-scheduler). Wymaga: node >= 20, git z dostępem do zapisu w repo.
set -euo pipefail
cd "$(dirname "$0")/.."

git pull -q --ff-only origin main || echo "Uwaga: nie udało się zaktualizować kodu (pracuję na obecnym)."

if [ ! -e state/.git ]; then
  git fetch -q origin data
  git worktree add -f -B data state origin/data
fi
git -C state fetch -q origin data && git -C state reset -q --hard origin/data || echo "Uwaga: brak połączenia z GitHubem – używam lokalnego stanu."

node src/main.js --state state

git -C state add -A
if ! git -C state diff --cached --quiet; then
  git -C state -c user.name="monitor-kursow (dom)" -c user.email="monitor@localhost" commit -q -m "Kursy (dom): $(date -u +'%Y-%m-%d %H:%M') UTC"
  git -C state push -q origin data || echo "Uwaga: nie udało się wysłać stanu na GitHub (powiadomienia i tak poszły)."
fi
