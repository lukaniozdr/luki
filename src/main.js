// Jeden przebieg monitora: dla każdej ligi pobierz -> sparsuj -> porównaj -> zapisz -> powiadom.
// Uruchamiany co ok. 30 min przez GitHub Actions (.github/workflows/monitor.yml).
//   node src/main.js [--state <katalog>] [--dry]
// Zmienne: NTFY_TOPIC (nadpisuje temat z config.json), FIXTURE_HTML (plik zamiast pobierania – testy).
import fs from 'node:fs';
import path from 'node:path';
import { extractMatches } from './parse.js';
import { emptyState, processList, pruneStarted } from './engine.js';
import { sendNtfy, alertMessage } from './notify.js';
import { renderMarkdown, csvLines, CSV_HEAD } from './report.js';

const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const STATE_DIR = args.includes('--state') ? args[args.indexOf('--state') + 1] : 'state';
const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));

const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
if (process.env.NTFY_TOPIC) cfg.ntfy.topic = process.env.NTFY_TOPIC;
const now = Number(process.env.NOW_MS) || Date.now();

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

async function getHtml(url) {
  if (process.env.FIXTURE_HTML) return fs.readFileSync(process.env.FIXTURE_HTML, 'utf8');
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const r = await fetch(url, {
        headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml', 'Accept-Language': 'pl-PL,pl;q=0.9' },
        redirect: 'follow', signal: AbortSignal.timeout(30000)
      });
      if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
      return await r.text();
    } catch (e) {
      lastErr = e;
      if (e.status === 403 || e.status === 429) break; // blokada – nie męczymy serwera
      await new Promise(res => setTimeout(res, 5000));
    }
  }
  throw lastErr;
}

const notify = msg => sendNtfy(cfg.ntfy, msg, { dry: DRY });

async function main() {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  const statePath = path.join(STATE_DIR, 'state.json');
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : emptyState();
  const histBefore = state.history.length;
  const allAlerts = [];
  let okAny = false;

  for (const url of cfg.leagues) {
    const run = state.lastRun[url] || { fails: 0 };
    if (run.until && now < run.until) { console.log('Wstrzymane (backoff) do', new Date(run.until).toISOString(), url); continue; }
    try {
      const list = extractMatches(await getHtml(url));
      const { alerts, upcoming } = processList(state, list, url, now, cfg.thresholds, cfg.minOdds || 0);
      allAlerts.push(...alerts);
      if (run.notifiedBlock) await notify({ title: '✅ Monitor kursów znowu działa', message: `Pobieranie ${url.split('/').pop()} wróciło do normy.`, tags: ['white_check_mark'], priority: 3 });
      state.lastRun[url] = { t: now, ok: true, n: upcoming, all: list.length, fails: 0 };
      okAny = true;
      console.log(`OK ${url}: ${list.length} meczów, ${upcoming} nadchodzących, alarmów: ${alerts.length}`);
    } catch (e) {
      const fails = (run.fails || 0) + 1;
      const blocked = e.status === 403 || e.status === 429;
      const waitMin = blocked ? Math.min(240, 30 * 2 ** (fails - 1)) : 0;
      const next = { t: now, ok: false, err: String(e.message || e), fails, until: waitMin ? now + waitMin * 6e4 : 0, notifiedBlock: run.notifiedBlock };
      if (!run.notifiedBlock && (blocked || fails >= 3)) {
        await notify({ title: '⚠️ Monitor kursów: problem z pobieraniem', message: `${url}\n${next.err} (próba ${fails}).${blocked ? ` Ponowię za ${waitMin} min.` : ''}`, tags: ['warning'], priority: 4 });
        next.notifiedBlock = true;
      }
      state.lastRun[url] = next;
      console.error(`BŁĄD ${url}:`, next.err);
    }
  }
  for (const u in state.lastRun) if (!cfg.leagues.includes(u)) delete state.lastRun[u];
  pruneStarted(state, now);

  // pierwszy udany przebieg -> powiadomienie startowe (sprawdzenie, że telefon odbiera)
  if (!state.startedAt && okAny) {
    state.startedAt = now;
    const n = Object.keys(state.matches).length;
    await notify({ title: '✅ Monitor kursów Betclic działa', message: `Śledzę ${n} nadchodzących meczów. Dostaniesz push, gdy kurs 1/X/2 zmieni się o ±${cfg.thresholds.join('/')}% od bazy. Mecze na żywo pomijam.`, tags: ['soccer'], priority: 3, click: cfg.resultsUrl });
  } else {
    // alarmy progowe
    const top = allAlerts.slice(0, 10);
    for (const a of top) await notify(alertMessage(a));
    if (allAlerts.length > top.length) await notify({ title: `🔔 +${allAlerts.length - top.length} kolejnych alarmów`, message: 'Zobacz pełną listę w WYNIKI.md', click: cfg.resultsUrl, priority: 3 });
  }
  state.alerts.push(...allAlerts);
  state.alerts = state.alerts.slice(-2000);

  // heartbeat raz dziennie
  const pl = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date(now));
  const day = `${pl.find(p => p.type === 'year').value}-${pl.find(p => p.type === 'month').value}-${pl.find(p => p.type === 'day').value}`;
  const hour = Number(pl.find(p => p.type === 'hour').value);
  if (state.startedAt && state.startedAt < now && hour >= cfg.heartbeatHourWarsaw && state.lastHeartbeatDay !== day) {
    const ch = state.history.filter(h => h.t > now - 864e5).length, al = state.alerts.filter(a => a.t > now - 864e5).length;
    await notify({ title: '💚 Monitor kursów działa', message: `${Object.keys(state.matches).length} nadchodzących meczów · ${ch} zmian kursów i ${al} alarmów w 24 h.`, tags: ['green_heart'], priority: 2, click: cfg.resultsUrl });
    state.lastHeartbeatDay = day;
  }
  if (!state.lastHeartbeatDay && state.startedAt === now) state.lastHeartbeatDay = day; // nie dubluj w dniu startu

  // zapis
  const newHist = state.history.slice(histBefore);
  if (state.history.length > cfg.historyMax) state.history = state.history.slice(-cfg.historyMax);
  state.updatedAt = now;
  fs.writeFileSync(statePath, JSON.stringify(state));
  const csvPath = path.join(STATE_DIR, 'historia.csv');
  if (!fs.existsSync(csvPath)) fs.writeFileSync(csvPath, CSV_HEAD);
  if (newHist.length) fs.appendFileSync(csvPath, csvLines(newHist) + '\n');
  fs.writeFileSync(path.join(STATE_DIR, 'WYNIKI.md'), renderMarkdown(state, cfg, now));
  console.log(`Zapisano: ${Object.keys(state.matches).length} meczów, nowych zmian: ${newHist.length}, alarmów: ${allAlerts.length}`);
}

main().catch(e => { console.error(e); process.exit(1); });
