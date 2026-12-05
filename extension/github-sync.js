// Zapis raportu WYNIKI.md na gałąź "data" w GitHubie po każdym pobraniu kursów (co 5 min),
// żeby link na telefonie (https://github.com/<repo>/blob/data/WYNIKI.md) pokazywał świeże dane.
// Token: fine-grained, tylko repo luki, uprawnienie Contents: Read and write. Trzymany lokalnie w chrome.storage.

const GH_SPARK = '▁▂▃▄▅▆▇█';
const ghFmt = v => v == null ? '–' : Number(v).toFixed(2).replace('.', ',');
const ghWhen = ms => new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ghAgo = ms => new Date(ms).toLocaleString('pl-PL', { timeZone: 'Europe/Warsaw', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const ghPct = (v, b) => (v == null || b == null) ? null : (v - b) / b * 100;
const ghPctTxt = p => p == null || Math.abs(p) < 0.05 ? '' : `${p > 0 ? '▲ +' : '▼ '}${p.toFixed(1).replace('.', ',')}%`;

function ghLeft(ms, now) {
  const d = ms - now, h = Math.floor(d / 36e5), D = Math.floor(h / 24);
  return D ? `za ${D} d ${h % 24} h` : h ? `za ${h} h` : `za ${Math.max(1, Math.floor(d / 6e4))} min`;
}
function ghSpark(m, i, history) {
  const ev = history.filter(h => h.id === m.id && h.lbl === ['1', 'X', '2'][i]);
  const pts = (ev.length ? [ev[0].from, ...ev.map(h => h.to)] : [m.odds[i]]).slice(-12);
  if (pts.length < 2) return '';
  const lo = Math.min(...pts), hi = Math.max(...pts);
  return pts.map(v => GH_SPARK[hi === lo ? 3 : Math.round((v - lo) / (hi - lo) * 7)]).join('');
}

function renderReport(st, now) {
  const s = st.settings, ths = [30, 50, 80].filter(t => s.th[t]), minO = s.minOdds || 0;
  const ms = Object.values(st.matches).sort((a, b) => a.dateMs - b.dateMs);
  const errs = Object.entries(st.lastRun).filter(([, r]) => !r.ok);
  const L = [];
  L.push('# 📊 Kursy Betclic – nadchodzące mecze', '');
  L.push(`**Aktualizacja:** ${ghAgo(now)} (odświeżanie co ${s.intervalMin} min z wtyczki Chrome) · **meczów:** ${ms.length} · **alarmy:** ±${ths.join('% / ±')}% od kursu bazowego · tylko kursy ≥ ${ghFmt(minO)} · mecze na żywo pominięte`);
  if (errs.length) L.push('', `> ⚠️ Problem z pobieraniem: ${errs.map(([u, r]) => `${u.split('/').pop()} – ${r.err}`).join('; ')}`);
  L.push('', '> Gdy laptop/Chrome jest wyłączony, dane się nie odświeżają – sprawdź godzinę aktualizacji.', '');
  L.push('Kurs bazowy = pierwszy kurs zobaczony przez monitor. Strzałka = zmiana od bazy. Kliknij mecz, żeby otworzyć go na Betclic.', '');

  const recent = st.alerts.slice(-10).reverse();
  if (recent.length) {
    L.push('## 🔔 Ostatnie alarmy', '');
    for (const a of recent) L.push(`- **${a.up ? '▲ +' : '▼ −'}${a.th}%** · ${ghAgo(a.t)} · [${a.name}](${a.link}) [${a.lbl}] ${a.team}: ${ghFmt(a.base)} → **${ghFmt(a.v)}** (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1).replace('.', ',')}%)`);
    L.push('');
  }
  for (const lg of [...new Set(ms.map(m => m.league))]) {
    L.push(`## ⚽ ${lg || 'Mecze'}`, '', '| Termin | Mecz | 1 | X | 2 |', '|---|---|:-:|:-:|:-:|');
    for (const m of ms.filter(x => x.league === lg)) {
      const cells = [0, 1, 2].map(i => {
        const v = m.odds[i], p = ghPct(v, m.base[i]);
        if (v == null) return 'zawieszony';
        if (v < minO) return `<sub>${ghFmt(v)} (&lt; ${ghFmt(minO)})</sub>`;
        const ch = ghPctTxt(p), hot = p != null && ths.length && Math.abs(p) >= Math.min(...ths) ? '🔥 ' : '';
        return `${hot}**${ghFmt(v)}**${ch ? `<br>${ch}` : ''}<br><sub>baza ${ghFmt(m.base[i])}</sub>`;
      });
      L.push(`| ${ghWhen(m.dateMs)}<br><sub>${ghLeft(m.dateMs, now)}</sub> | [${m.name}](${m.link})<br><sub>${m.round}${m.changes ? ` · zmian: ${m.changes}` : ''}</sub> | ${cells.join(' | ')} |`);
    }
    L.push('');
  }
  const moved = ms.filter(m => m.changes);
  if (moved.length) {
    L.push('## 📈 Jak zmieniał się kurs', '', '| Mecz | 1 | X | 2 |', '|---|---|---|---|');
    for (const m of moved) L.push(`| ${m.name} | ${[0, 1, 2].map(i => `\`${ghSpark(m, i, st.history) || '—'}\` ${ghFmt(m.odds[i])}`).join(' | ')} |`);
    L.push('');
  }
  L.push('## 🕒 Ostatnie zmiany kursów', '');
  const hist = st.history.slice(-25).reverse();
  if (!hist.length) L.push('_Na razie bez zmian._');
  for (const h of hist) { const p = ghPct(h.to, h.base); L.push(`- ${ghAgo(h.t)} · ${h.name} [${h.lbl}] ${ghFmt(h.from)} → **${ghFmt(h.to)}** (${p > 0 ? '+' : ''}${p.toFixed(1).replace('.', ',')}% od bazy)`); }
  L.push('', '---', 'Źródło: wtyczka Chrome „Monitor kursów” (v1.3). Pełna historia: eksport CSV w Ustawieniach wtyczki.');
  return L.join('\n') + '\n';
}

function utf8b64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function ghPutFile(s, path, content, message) {
  const api = `https://api.github.com/repos/${s.ghRepo}/contents/${path}`;
  const h = { 'Authorization': `Bearer ${s.ghToken}`, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const cur = await fetch(`${api}?ref=${encodeURIComponent(s.ghBranch)}`, { headers: h, cache: 'no-store' });
  let sha;
  if (cur.ok) sha = (await cur.json()).sha;
  else if (cur.status !== 404) throw new Error(`GitHub ${cur.status}: ${(await cur.text()).slice(0, 120)}`);
  const r = await fetch(api, {
    method: 'PUT', headers: { ...h, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content: utf8b64(content), branch: s.ghBranch, ...(sha ? { sha } : {}) })
  });
  if (!r.ok) throw new Error(`GitHub ${r.status}: ${(await r.text()).slice(0, 160)}`);
}

// wywoływane po każdym pobraniu kursów
async function syncGithub(st, now) {
  const s = st.settings;
  if (!s.ghOn || !s.ghToken || !s.ghRepo) return null;
  try {
    await ghPutFile(s, 'WYNIKI.md', renderReport(st, now), `Kursy (wtyczka): ${new Date(now).toISOString().slice(0, 16).replace('T', ' ')} UTC`);
    return { t: now, ok: true };
  } catch (e) {
    return { t: now, ok: false, err: String(e.message || e) };
  }
}
