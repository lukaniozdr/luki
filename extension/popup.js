const $ = s => document.querySelector(s);
const send = msg => chrome.runtime.sendMessage(msg);
const fmt = v => v == null ? '–' : Number(v).toFixed(2).replace('.', ',');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dt = ms => new Date(ms).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const tm = ms => new Date(ms).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function left(ms) {
  const d = ms - Date.now(); if (d <= 0) return 'teraz';
  const h = Math.floor(d / 36e5), D = Math.floor(h / 24);
  return D ? `za ${D} d ${h % 24} h` : h ? `za ${h} h ${Math.floor(d / 6e4) % 60} min` : `za ${Math.floor(d / 6e4)} min`;
}
const pctOf = (v, b) => (v == null || b == null) ? null : (v - b) / b * 100;

let S = {}; const open = new Set();

async function loadAll() {
  S = await chrome.storage.local.get(['settings', 'sel', 'matches', 'history', 'alerts', 'unread', 'lastRun', 'ghLast']);
  S.settings = S.settings || { urls: ['https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4', 'https://www.betclic.pl/pilka-nozna-sfootball/bundesliga-c5'], th: { 30: true, 50: true, 80: true }, intervalMin: 5, autoSel: true, minOdds: 1.4, ntfyOn: true, ntfyTopic: 'betclic-luki-fb9fedb55365' };
  S.sel = S.sel || {}; S.matches = S.matches || {}; S.history = S.history || []; S.alerts = S.alerts || []; S.lastRun = S.lastRun || {};
  render();
}

function render() { renderMatches(); renderAlerts(); renderStatus(); }

function visibleMatches() {
  const q = $('#q').value.trim().toLowerCase(), lg = $('#league').value, only = $('#onlySel').checked;
  return Object.values(S.matches)
    .filter(m => (!q || m.name.toLowerCase().includes(q)) && (!lg || m.league === lg) && (!only || S.sel[m.id]))
    .sort((a, b) => a.dateMs - b.dateMs);
}

function renderMatches() {
  const leagues = [...new Set(Object.values(S.matches).map(m => m.league))].sort();
  const lsel = $('#league'), cur = lsel.value;
  lsel.innerHTML = '<option value="">Wszystkie ligi</option>' + leagues.map(l => `<option ${l === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
  const list = visibleMatches();
  $('#noMatches').hidden = Object.keys(S.matches).length > 0;
  const hist = {}; for (const h of S.history) (hist[h.id] = hist[h.id] || []).push(h);
  $('#rows').innerHTML = list.map(m => {
    const cells = [0, 1, 2].map(i => {
      const v = m.odds[i], b = m.base[i], p = pctOf(v, b);
      const cls = p == null || Math.abs(p) < 0.05 ? '' : p > 0 ? 'up' : 'down';
      const low = v != null && v < (S.settings.minOdds || 0);
      const hot = !low && p != null && Math.abs(p) >= 30 ? (p > 0 ? 'hot-up' : 'hot-down') : '';
      const sub = p == null ? 'zawieszony' : Math.abs(p) < 0.05 ? `baza ${fmt(b)}` : `<span class="${cls}">${p > 0 ? '+' : ''}${p.toFixed(1)}%</span> z ${fmt(b)}`;
      return `<td class="o ${hot} ${low ? 'low' : ''}" title="${esc(m.labels[i] || '')} · baza ${fmt(b)} (od ${tm(m.baseT)})${low ? ' · poniżej min. kursu – bez alarmów' : ''}">${fmt(v)}<small>${sub}</small></td>`;
    }).join('');
    const last = m.last ? `<span class="mut">${tm(m.last.t)}</span> [${m.last.lbl}] ${fmt(m.last.from)}→<b class="${m.last.to > m.last.from ? 'up' : 'down'}">${fmt(m.last.to)}</b>` : '<span class="mut">bez zmian</span>';
    let row = `<tr class="m"><td><input type="checkbox" data-sel="${m.id}" ${S.sel[m.id] ? 'checked' : ''}></td>
      <td style="white-space:nowrap">${esc(dt(m.dateMs))}<div class="lg">${left(m.dateMs)}</div></td>
      <td><span class="name" data-open="${m.id}" title="Pokaż wykres i historię zmian">📈 ${esc(m.name)}</span><a class="ext" href="${esc(m.link)}" target="_blank" title="Otwórz na Betclic">↗</a><div class="lg">${esc(m.league)}${m.round ? ' · ' + esc(m.round) : ''}${m.changes ? ` · zmian: ${m.changes}` : ''}</div></td>
      ${cells}<td style="font-size:11px">${last}</td>
      <td><button data-reset="${m.id}" title="Ustaw obecne kursy jako nową bazę">↺</button></td></tr>`;
    if (open.has(m.id)) {
      const hs = (hist[m.id] || []).slice(-60).reverse();
      row += `<tr class="hist"><td colspan="8"><div class="viz" data-chart="${m.id}"></div>
        <div class="hist-list">${hs.length ? hs.map(h => `${tm(h.t)} &nbsp;[${h.lbl}] ${fmt(h.from)} → <b class="${h.to > h.from ? 'up' : 'down'}">${fmt(h.to)}</b> <span class="mut">(${(pctOf(h.to, h.base) > 0 ? '+' : '') + pctOf(h.to, h.base).toFixed(1)}% od bazy)</span>`).join('<br>') : 'Brak zmian od początku śledzenia (' + tm(m.first) + ').'}</div></td></tr>`;
    }
    return row;
  }).join('');
  document.querySelectorAll('[data-chart]').forEach(el => mountChart(el, S.matches[el.dataset.chart], hist[el.dataset.chart] || []));
}

// ---------- wykres zmian kursu ----------
let chartMode = 'odds'; // 'odds' = kurs, 'pct' = % od bazy
const COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)'];

function buildSeries(m, events) {
  const now = Date.now();
  return [0, 1, 2].map(i => {
    const ev = events.filter(h => h.lbl === ['1', 'X', '2'][i]).sort((a, b) => a.t - b.t);
    const start = ev.length ? ev[0].from : m.odds[i];
    if (start == null) return [];
    const pts = [{ t: m.first, v: start }];
    ev.forEach(h => pts.push({ t: h.t, v: h.to }));
    if (m.odds[i] != null) pts.push({ t: Math.max(now, pts[pts.length - 1].t), v: m.odds[i] });
    return pts;
  });
}
const valAt = (pts, t) => { let v = null; for (const p of pts) { if (p.t <= t) v = p.v; else break; } return v; };

function mountChart(el, m, events) {
  if (!m) return;
  const raw = buildSeries(m, events);
  const conv = (v, i) => chartMode === 'pct' ? (v - m.base[i]) / m.base[i] * 100 : v;
  const series = raw.map((pts, i) => pts.map(p => ({ t: p.t, v: conv(p.v, i) })));
  const W = 740, H = 210, L = 46, R = 74, T = 10, B = 24;
  const all = series.flat();
  const t0 = m.first, t1 = Math.max(Date.now(), t0 + 60000);
  let lo = Math.min(...all.map(p => p.v)), hi = Math.max(...all.map(p => p.v));
  if (chartMode === 'pct') { lo = Math.min(lo, -35); hi = Math.max(hi, 35); }
  const pad = (hi - lo) * 0.08 || (chartMode === 'pct' ? 5 : 0.1); lo -= pad; hi += pad;
  const x = t => L + (t - t0) / (t1 - t0) * (W - L - R);
  const y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  const yFmt = v => chartMode === 'pct' ? `${v > 0 ? '+' : ''}${Math.round(v)}%` : v.toFixed(2).replace('.', ',');

  // siatka Y
  const step = niceStep((hi - lo) / 5);
  let grid = '';
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    grid += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)" stroke-width="1"/>` +
      `<text x="${L - 6}" y="${y(v) + 3.5}" text-anchor="end" fill="var(--axis)" font-size="10">${yFmt(v)}</text>`;
  }
  // progi w trybie %
  let thr = '';
  if (chartMode === 'pct') {
    thr += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#666" stroke-width="1"/>`;
    [30, 50, 80].filter(t => S.settings.th[t]).forEach(t => [t, -t].forEach(v => {
      if (v < lo || v > hi) return;
      thr += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#777" stroke-width="1" stroke-dasharray="4 4"/>` +
        `<text x="${L + 4}" y="${y(v) - 3}" fill="var(--axis)" font-size="9">próg ${v > 0 ? '+' : '−'}${t}%</text>`;
    }));
  }
  // oś X
  let xt = '';
  const span = t1 - t0;
  for (let k = 0; k <= 4; k++) {
    const t = t0 + span * k / 4;
    const lab = span < 36e5 * 20 ? new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : tm(t);
    xt += `<text x="${x(t)}" y="${H - 6}" text-anchor="${k === 0 ? 'start' : k === 4 ? 'end' : 'middle'}" fill="var(--axis)" font-size="10">${lab}</text>`;
  }
  // linie schodkowe (kurs obowiązuje do następnej zmiany)
  const paths = series.map((pts, i) => {
    if (!pts.length) return '';
    let d = `M${x(pts[0].t)},${y(pts[0].v)}`;
    for (let j = 1; j < pts.length; j++) d += `H${x(pts[j].t)}V${y(pts[j].v)}`;
    return `<path d="${d}" fill="none" stroke="${COLORS[i]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join('');
  // etykiety na końcach linii (rozsunięte, żeby się nie nakładały)
  const ends = series.map((pts, i) => pts.length ? { i, v: pts[pts.length - 1].v, yy: y(pts[pts.length - 1].v) } : null).filter(Boolean).sort((a, b) => a.yy - b.yy);
  for (let j = 1; j < ends.length; j++) if (ends[j].yy - ends[j - 1].yy < 12) ends[j].yy = ends[j - 1].yy + 12;
  const endLabels = ends.map(e => `<circle cx="${x(t1)}" cy="${y(e.v)}" r="3.5" fill="${COLORS[e.i]}" stroke="#101010" stroke-width="2"/>` +
    `<text x="${x(t1) + 8}" y="${e.yy + 3.5}" fill="var(--txt)" font-size="10.5" font-weight="600">${['1', 'X', '2'][e.i]} ${yFmt(e.v)}</text>`).join('');

  const legend = [0, 1, 2].map(i => `<span class="lg-item"><span class="sw" style="background:${COLORS[i]}"></span>${['1', 'X', '2'][i]} · ${esc(m.labels[i] || '')}</span>`).join('');
  el.innerHTML = `<div class="viz-head">${legend}
      <span class="seg"><button data-mode="odds" class="${chartMode === 'odds' ? 'on' : ''}">Kurs</button><button data-mode="pct" class="${chartMode === 'pct' ? 'on' : ''}">% od bazy</button></span></div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Zmiana kursów ${esc(m.name)} w czasie">
      ${grid}${thr}${paths}${endLabels}${xt}
      <line class="xh" y1="${T}" y2="${H - B}" stroke="#aaa" stroke-width="1" visibility="hidden"/>
      <rect class="hit" x="${L}" y="${T}" width="${W - L - R}" height="${H - T - B}" fill="transparent"/>
    </svg><div class="tip"></div>`;
  if (events.length === 0) el.querySelector('.viz-head').insertAdjacentHTML('beforeend', '<span class="mut" style="width:100%">Na razie bez zmian – linie wypełnią się w miarę ruchów kursu.</span>');

  el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { chartMode = b.dataset.mode; renderMatches(); });
  const svg = el.querySelector('svg'), hit = el.querySelector('.hit'), xh = el.querySelector('.xh'), tip = el.querySelector('.tip');
  hit.addEventListener('mousemove', ev => {
    const r = svg.getBoundingClientRect(), sx = (ev.clientX - r.left) / r.width * W;
    const t = t0 + (sx - L) / (W - L - R) * (t1 - t0);
    xh.setAttribute('x1', sx); xh.setAttribute('x2', sx); xh.setAttribute('visibility', 'visible');
    tip.innerHTML = `<div class="mut" style="margin-bottom:3px">${new Date(t).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</div>` +
      raw.map((pts, i) => { const v = valAt(pts, t); if (v == null) return ''; const p = (v - m.base[i]) / m.base[i] * 100;
        return `<div class="r"><span class="sw" style="background:${COLORS[i]}"></span><b>${['1', 'X', '2'][i]}</b> ${fmt(v)} <span class="mut">(${p > 0 ? '+' : ''}${p.toFixed(1)}%)</span></div>`; }).join('');
    tip.style.display = 'block';
    const px = (ev.clientX - el.getBoundingClientRect().left);
    tip.style.left = Math.min(px + 12, el.clientWidth - tip.offsetWidth - 4) + 'px';
    tip.style.top = '34px';
  });
  hit.addEventListener('mouseleave', () => { xh.setAttribute('visibility', 'hidden'); tip.style.display = 'none'; });
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1))), n = raw / p;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * p;
}

function renderAlerts() {
  const u = S.unread || 0;
  $('#unread').hidden = !u; $('#unread').textContent = u;
  const list = S.alerts.slice().reverse();
  $('#alerts').innerHTML = list.length ? list.map((a, idx) => a.kind === 'drop' ? `
    <div class="alert ${idx < u ? 'new' : ''}">
      <span class="tag down">🔻 ≤ ${fmt(a.lvl)}</span>
      <div style="flex:1"><b>${esc(a.name)}</b> <a class="ext" href="${esc(a.link)}" target="_blank">↗</a>
        <div>[${a.lbl}] ${esc(a.team)}: najwyżej ${fmt(a.hi)} → <b class="down">${fmt(a.v)}</b> (${a.pct.toFixed(1)}%) · baza ${fmt(a.base)}</div>
        <div class="lg">${esc(a.league)} · mecz ${esc(dt(a.dateMs))}</div></div>
      <span class="mut" style="white-space:nowrap">${esc(tm(a.t))}</span>
    </div>` : `
    <div class="alert ${idx < u ? 'new' : ''}">
      <span class="tag ${a.up ? 'up' : 'down'}">${a.up ? '▲ +' : '▼ −'}${a.th}%</span>
      <div style="flex:1"><b>${esc(a.name)}</b> <a class="ext" href="${esc(a.link)}" target="_blank">↗</a>
        <div>[${a.lbl}] ${esc(a.team)}: ${fmt(a.base)} → <b class="${a.up ? 'up' : 'down'}">${fmt(a.v)}</b> (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1)}%)</div>
        <div class="lg">${esc(a.league)} · mecz ${esc(dt(a.dateMs))}</div></div>
      <span class="mut" style="white-space:nowrap">${esc(tm(a.t))}</span>
    </div>`).join('') : '<div class="empty">Brak alarmów. Pojawią się, gdy kurs śledzonego meczu zmieni się o ±30/50/80% od bazy.</div>';
}

function renderStatus() {
  const runs = Object.entries(S.lastRun);
  const last = runs.length ? Math.max(...runs.map(([, r]) => r.t)) : 0;
  const errs = runs.filter(([, r]) => !r.ok);
  const nSel = Object.keys(S.matches).filter(id => S.sel[id]).length;
  $('#status').innerHTML = `Ostatnie pobranie: ${last ? tm(last) : '—'} · meczów: ${Object.keys(S.matches).length} · śledzonych: ${nSel} · co ${S.settings.intervalMin} min · min. kurs ${fmt(S.settings.minOdds ?? 1.4)} · progi: ${[30, 50, 80].filter(t => S.settings.th[t]).map(t => '±' + t + '%').join(', ') || 'brak'}` +
    (errs.length ? ` · <span class="err">błąd: ${esc(errs[0][1].err)}</span>` : '') +
    (S.settings.ghOn && S.ghLast ? (S.ghLast.ok ? ` · GitHub ✅ ${tm(S.ghLast.t)}` : ` · <span class="err">GitHub: ${esc(S.ghLast.err)}</span>`) : '');
  $('#ghStatus').innerHTML = S.ghLast ? (S.ghLast.ok ? `✅ Ostatni zapis na GitHub: ${tm(S.ghLast.t)}` : `<span style="color:var(--down)">❌ ${esc(S.ghLast.err)}</span>`) : '';
  $('#runInfo').innerHTML = runs.map(([u, r]) => `${r.ok ? '✅' : '❌'} ${esc(u)} — ${tm(r.t)} ${r.ok ? `(${r.n} nadchodzących)` : esc(r.err)}`).join('<br>');
}

function fillSettings() {
  document.querySelectorAll('[data-th]').forEach(c => c.checked = !!S.settings.th[c.dataset.th]);
  $('#urls').value = S.settings.urls.join('\n');
  $('#interval').value = S.settings.intervalMin;
  $('#autoSel').checked = !!S.settings.autoSel;
  $('#minOdds').value = S.settings.minOdds ?? 1.4;
  $('#dropOn').checked = S.settings.dropOn !== false;
  $('#dropHigh').value = S.settings.dropHigh ?? 5;
  $('#dropLevels').value = (S.settings.dropLevels || [3, 2.5]).map(v => String(v).replace('.', ',')).join('; ');
  $('#ntfyOn').checked = S.settings.ntfyOn !== false;
  $('#ntfyTopic').value = S.settings.ntfyTopic || '';
  $('#ghOn').checked = !!S.settings.ghOn;
  $('#ghRepo').value = S.settings.ghRepo || 'lukaniozdr/luki';
  $('#ghBranch').value = S.settings.ghBranch || 'data';
  $('#ghToken').value = S.settings.ghToken || '';
  const link = `https://github.com/${$('#ghRepo').value}/blob/${$('#ghBranch').value}/WYNIKI.md`;
  $('#ghLink').href = link; $('#ghLink').textContent = link;
  const [own, rep] = $('#ghRepo').value.split('/');
  const page = `https://${own}.github.io/${rep}/`;
  $('#pageLink').href = page; $('#pageLink').textContent = page;
}

// ---------- zdarzenia ----------
document.querySelectorAll('nav a').forEach(a => a.onclick = () => {
  document.querySelectorAll('nav a').forEach(x => x.classList.toggle('on', x === a));
  ['matches', 'alerts', 'settings'].forEach(t => $('#tab-' + t).hidden = t !== a.dataset.tab);
  if (a.dataset.tab === 'alerts' && S.unread) setTimeout(() => send({ cmd: 'read' }), 1500);
  if (a.dataset.tab === 'settings') fillSettings();
});
$('#refresh').onclick = async e => { e.target.textContent = '⟳ Pobieram…'; await send({ cmd: 'refresh' }); e.target.textContent = '⟳ Odśwież teraz'; };
['#q', '#league', '#onlySel'].forEach(s => $(s).addEventListener('input', renderMatches));
$('#rows').addEventListener('change', e => { const id = e.target.dataset.sel; if (id) send({ cmd: 'sel', id, v: e.target.checked }); });
$('#rows').addEventListener('click', e => {
  const o = e.target.dataset.open, r = e.target.dataset.reset;
  if (o) { open.has(o) ? open.delete(o) : open.add(o); renderMatches(); }
  if (r) send({ cmd: 'resetBase', id: r });
});
$('#selAll').onclick = () => send({ cmd: 'selMany', ids: visibleMatches().map(m => m.id), v: true });
$('#selNone').onclick = () => send({ cmd: 'selMany', ids: visibleMatches().map(m => m.id), v: false });
$('#clearAlerts').onclick = () => send({ cmd: 'clearAlerts' });
$('#save').onclick = async e => {
  const th = {}; document.querySelectorAll('[data-th]').forEach(c => th[c.dataset.th] = c.checked);
  await send({ cmd: 'settings', refresh: true, settings: { th, urls: $('#urls').value.split('\n'), intervalMin: $('#interval').value, autoSel: $('#autoSel').checked, minOdds: $('#minOdds').value, dropOn: $('#dropOn').checked, dropHigh: $('#dropHigh').value, dropLevels: $('#dropLevels').value, ntfyOn: $('#ntfyOn').checked, ntfyTopic: $('#ntfyTopic').value, ...ghSettings() } });
  e.target.textContent = '✔ Zapisano'; setTimeout(() => e.target.textContent = '💾 Zapisz ustawienia', 1500); fillSettings();
};
$('#resetAll').onclick = () => { if (confirm('Ustawić obecne kursy wszystkich meczów jako nową bazę? Procenty zaczną się liczyć od zera.')) send({ cmd: 'resetBase' }); };
$('#wipe').onclick = () => { if (confirm('Usunąć wszystkie mecze, historię i alarmy?')) send({ cmd: 'clearAll' }); };
$('#test').onclick = () => send({ cmd: 'testNotif' });
$('#panel').onclick = () => send({ cmd: 'openPanel' });
function ghSettings() { return { ghOn: $('#ghOn').checked, ghRepo: $('#ghRepo').value.trim(), ghBranch: $('#ghBranch').value.trim() || 'data', ghToken: $('#ghToken').value.trim() }; }
$('#ghTest').onclick = async e => {
  e.target.textContent = 'Wysyłam…';
  await send({ cmd: 'settings', refresh: false, settings: ghSettings() });
  await send({ cmd: 'ghTest' });
  e.target.textContent = 'Zapisz i wyślij teraz';
};
$('#csv').onclick = () => {
  const head = 'czas;mecz;liga;termin_meczu;typ;kurs_przed;kurs_po;kurs_bazowy;zmiana_od_bazy_%\n';
  const rows = S.history.map(h => [new Date(h.t).toLocaleString('pl-PL'), h.name, h.league, new Date(h.dateMs).toLocaleString('pl-PL'), h.lbl, fmt(h.from), fmt(h.to), fmt(h.base), pctOf(h.to, h.base).toFixed(1).replace('.', ',')].map(x => `"${String(x).replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + head + rows], { type: 'text/csv;charset=utf-8' }));
  a.download = `historia-kursow-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
};
chrome.storage.onChanged.addListener(() => loadAll());
setInterval(renderStatus, 30000);
loadAll();
