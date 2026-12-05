// Raport do otwarcia na telefonie: WYNIKI.md (GitHub ładnie renderuje tabele na komórce) + historia.csv.
import { fmt, whenPL } from './notify.js';
import { LBL } from './engine.js';

const SPARK = '▁▂▃▄▅▆▇█';
const pctOf = (v, b) => (v == null || b == null) ? null : (v - b) / b * 100;
const pctTxt = p => p == null ? '' : Math.abs(p) < 0.05 ? '' : `${p > 0 ? '▲ +' : '▼ '}${p.toFixed(1).replace('.', ',')}%`;
const ago = ms => new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

function left(ms, now) {
  const d = ms - now, h = Math.floor(d / 36e5), D = Math.floor(h / 24);
  return D ? `za ${D} d ${h % 24} h` : h ? `za ${h} h` : `za ${Math.max(1, Math.floor(d / 6e4))} min`;
}

// mini-wykres kursu w tekście, np. ▃▃▄▆█ (od pierwszego zobaczonego kursu do teraz)
function sparkline(m, i, history) {
  const ev = history.filter(h => h.id === m.id && h.lbl === LBL[i]);
  const vals = ev.length ? [ev[0].from, ...ev.map(h => h.to)] : [m.odds[i]];
  const pts = vals.slice(-12);
  if (pts.length < 2) return '';
  const lo = Math.min(...pts), hi = Math.max(...pts);
  return pts.map(v => SPARK[hi === lo ? 3 : Math.round((v - lo) / (hi - lo) * 7)]).join('');
}

export function renderMarkdown(state, cfg, now) {
  const ms = Object.values(state.matches).sort((a, b) => a.dateMs - b.dateMs);
  const runs = Object.entries(state.lastRun);
  const errs = runs.filter(([, r]) => !r.ok);
  const L = [];
  L.push('# 📊 Kursy Betclic – nadchodzące mecze');
  L.push('');
  L.push(`**Aktualizacja:** ${ago(now)} · **meczów:** ${ms.length} · **alarmy:** ±${cfg.thresholds.join('% / ±')}% od kursu bazowego · tylko kursy ≥ ${fmt(cfg.minOdds || 1)} · mecze na żywo pominięte`);
  if (errs.length) L.push(`\n> ⚠️ Problem z pobieraniem: ${errs.map(([u, r]) => `${u.split('/').pop()} – ${r.err}`).join('; ')}`);
  L.push('');
  L.push('Kurs bazowy = pierwszy kurs zobaczony przez monitor. Strzałka = zmiana od bazy. Kliknij mecz, żeby otworzyć go na Betclic.');
  L.push('');

  const recent = state.alerts.slice(-10).reverse();
  if (recent.length) {
    L.push('## 🔔 Ostatnie alarmy');
    L.push('');
    for (const a of recent) {
      L.push(`- **${a.up ? '▲ +' : '▼ −'}${a.th}%** · ${ago(a.t)} · [${a.name}](${a.link}) [${a.lbl}] ${a.team}: ${fmt(a.base)} → **${fmt(a.v)}** (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1).replace('.', ',')}%)`);
    }
    L.push('');
  }

  const leagues = [...new Set(ms.map(m => m.league))];
  for (const lg of leagues) {
    L.push(`## ⚽ ${lg || 'Mecze'}`);
    L.push('');
    L.push('| Termin | Mecz | 1 | X | 2 |');
    L.push('|---|---|:-:|:-:|:-:|');
    for (const m of ms.filter(x => x.league === lg)) {
      const cells = [0, 1, 2].map(i => {
        const v = m.odds[i], p = pctOf(v, m.base[i]);
        if (v == null) return 'zawieszony';
        const ch = pctTxt(p);
        const low = v < (cfg.minOdds || 0);
        const hot = !low && p != null && Math.abs(p) >= Math.min(...cfg.thresholds) ? '🔥 ' : '';
        if (low) return `<sub>${fmt(v)} (&lt; ${fmt(cfg.minOdds)})</sub>`;
        return `${hot}**${fmt(v)}**${ch ? `<br>${ch}` : ''}<br><sub>baza ${fmt(m.base[i])}</sub>`;
      });
      L.push(`| ${whenPL(m.dateMs)}<br><sub>${left(m.dateMs, now)}</sub> | [${m.name}](${m.link})<br><sub>${m.round}${m.changes ? ` · zmian: ${m.changes}` : ''}</sub> | ${cells.join(' | ')} |`);
    }
    L.push('');
  }

  // wykresy (tekstowe) dla meczów, które miały zmiany
  const moved = ms.filter(m => m.changes);
  if (moved.length) {
    L.push('## 📈 Jak zmieniał się kurs');
    L.push('');
    L.push('| Mecz | 1 | X | 2 |');
    L.push('|---|---|---|---|');
    for (const m of moved) L.push(`| ${m.name} | ${[0, 1, 2].map(i => `\`${sparkline(m, i, state.history) || '—'}\` ${fmt(m.odds[i])}`).join(' | ')} |`);
    L.push('');
  }

  const hist = state.history.slice(-25).reverse();
  L.push('## 🕒 Ostatnie zmiany kursów');
  L.push('');
  if (!hist.length) L.push('_Na razie bez zmian od startu monitora (' + (state.startedAt ? ago(state.startedAt) : '—') + ')._');
  for (const h of hist) {
    const p = pctOf(h.to, h.base);
    L.push(`- ${ago(h.t)} · ${h.name} [${h.lbl}] ${fmt(h.from)} → **${fmt(h.to)}** (${p > 0 ? '+' : ''}${p.toFixed(1).replace('.', ',')}% od bazy)`);
  }
  L.push('');
  L.push('---');
  L.push(`Pełna historia: [historia.csv](historia.csv) · Stan: [state.json](state.json) · Monitor działa w GitHub Actions co ok. 30 min.`);
  return L.join('\n') + '\n';
}

export function csvLines(entries) {
  const q = x => `"${String(x).replace(/"/g, '""')}"`;
  return entries.map(h => [
    new Date(h.t).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }), h.name, h.league,
    new Date(h.dateMs).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw' }), h.lbl,
    fmt(h.from), fmt(h.to), fmt(h.base), ((h.to - h.base) / h.base * 100).toFixed(1).replace('.', ',')
  ].map(q).join(';')).join('\n');
}
export const CSV_HEAD = '﻿czas;mecz;liga;termin_meczu;typ;kurs_przed;kurs_po;kurs_bazowy;zmiana_od_bazy_%\n';
