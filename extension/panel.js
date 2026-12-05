// Panel kursów: działa z wtyczki (chrome-extension://…/panel.html, dane z chrome.storage)
// i jako strona GitHub Pages (dane z dane.json na gałęzi data, odświeżane co 5 min przez wtyczkę).
{
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f2 = v => v == null ? '–' : Number(v).toFixed(2).replace('.', ',');
  const LBL = ['1', 'X', '2'];
  const COL = ['var(--s1)', 'var(--s2)', 'var(--s3)'];
  const dt = ms => new Date(ms).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const dur = ms => { const h = Math.round(Math.abs(ms) / 36e5), d = Math.floor(h / 24); return d ? `${d} d ${h % 24} h` : `${h} h`; };
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? 'przed chwilą' : m < 60 ? `${m} min temu` : `${dur(Date.now() - ms)} temu`; };
  const median = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

  const pl = (n, a, b, c) => `${n} ${n === 1 ? a : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? b : c}`;
  let D = null; const open = new Set();

  async function getData() {
    if (typeof window.DEMO === 'function') return window.DEMO(); // podgląd z przykładowymi danymi
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      const st = await chrome.storage.local.get(['settings', 'matches', 'alerts', 'lastRun', 'archive', 'leagueFirst']);
      st.settings = st.settings || {};
      return buildDash(st, Date.now());
    }
    let url = 'dane.json';
    const h = location.hostname;
    if (h.endsWith('.github.io')) {
      const owner = h.split('.')[0], repo = location.pathname.split('/').filter(Boolean)[0] || owner + '.github.io';
      url = `https://raw.githubusercontent.com/${owner}/${repo}/data/dane.json`;
    }
    const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error('Brak dane.json (' + r.status + ') – włącz w wtyczce zapis na GitHub');
    return r.json();
  }

  // ---------- spadki ----------
  function dropItems() {
    const s = D.settings, out = [];
    for (const m of D.matches) for (let i = 0; i < 3; i++) {
      const hi = m.hi[i], v = m.odds[i];
      if (hi == null || v == null || hi < s.dropHigh) continue;
      const fall = (v - hi) / hi * 100;
      const reached = (s.dropLevels || []).filter(L => v <= L);
      out.push({ m, i, hi, v, fall, reached: reached.length ? Math.min(...reached) : null });
    }
    return out.sort((a, b) => (b.reached != null) - (a.reached != null) || a.fall - b.fall);
  }
  function spark(m, i) {
    const p = m.pts.map(x => [x[0], x[i + 1]]).filter(x => x[1] != null);
    if (!p.length) return '';
    const t0 = m.first, t1 = Math.max(Date.now(), t0 + 6e4);
    const vs = p.map(x => x[1]).concat(D.settings.dropLevels || []);
    let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo) * .1 || .2; lo -= pad; hi += pad;
    const X = t => (t - t0) / (t1 - t0) * 300, Y = v => (hi - v) / (hi - lo) * 56;
    let d = `M0,${Y(p[0][1])}`; for (const [t, v] of p.slice(1)) d += `H${X(t)}V${Y(v)}`; d += `H300`;
    const lv = (D.settings.dropLevels || []).map(L => `<line x1="0" x2="300" y1="${Y(L)}" y2="${Y(L)}" stroke="var(--mut)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>`).join('');
    return `<svg class="spark" viewBox="0 0 300 56" preserveAspectRatio="none" aria-hidden="true">${lv}<path d="${d}" fill="none" stroke="var(--red)" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
  }
  function card(x) {
    const { m, i } = x;
    return `<div class="card">
      <div>${x.reached != null ? `<span class="tag">spadł do ≤ ${f2(x.reached)}</span>` : `<span class="tag soft">${x.fall < -0.5 ? 'spada' : 'wysoko'}</span>`}</div>
      <div class="t">${esc(m.name)}</div>
      <div class="m">[${LBL[i]}] ${esc(m.labels[i] || '')} · ${esc(m.league)}</div>
      <div class="big">${f2(x.hi)}<span class="arr">→</span><mark>${f2(x.v)}</mark></div>
      <div class="m">${x.fall.toFixed(1).replace('.', ',')}% od najwyższego · kurs bazowy ${f2(m.base[i])}</div>
      ${spark(m, i)}
      <div class="m">mecz ${esc(dt(m.dateMs))} (za ${dur(m.dateMs - Date.now())}) · w ofercie od ${esc(dt(m.first))}</div>
      <a class="go" href="${esc(m.link)}" target="_blank" rel="noopener">Otwórz na Betclic ↗</a></div>`;
  }
  function renderDrops() {
    const s = D.settings, items = dropItems();
    const falling = items.filter(x => x.reached != null || x.fall <= -15), watch = items.filter(x => !falling.includes(x));
    $('#dropLead').textContent = `Kurs 1, X lub 2 był ${f2(s.dropHigh)} albo wyżej, teraz spada. Push na telefon przychodzi przy ${(s.dropLevels || []).map(f2).join(' i ')}. Tutaj widać też spadki o 15% i więcej, zanim dojdą do progu.`;
    $('#drops').innerHTML = falling.length ? falling.map(card).join('') : `<div class="empty">Żaden wysoki kurs (≥ ${f2(s.dropHigh)}) nie spadł jeszcze o 15% lub więcej.</div>`;
    $('#watchSum').textContent = `Na celowniku: ${watch.length} kursów ≥ ${f2(s.dropHigh)}, które jeszcze nie spadają`;
    $('#watch').innerHTML = watch.map(card).join('');
    $('#watchBox').hidden = !watch.length;
    return falling;
  }

  // ---------- kiedy pojawiają się kolejki ----------
  function renderLead() {
    const all = D.matches.concat(D.archive);
    const rounds = {};
    for (const m of all) {
      if (!m.fresh) continue;
      const k = m.league + '|' + m.round;
      const r = rounds[k] = rounds[k] || { league: m.league, round: m.round, first: Infinity, win: null, kick: Infinity, n: 0 };
      if (m.first < r.first) { r.first = m.first; r.win = m.win; }
      r.kick = Math.min(r.kick, m.dateMs); r.n++;
    }
    const byL = {};
    for (const r of Object.values(rounds)) (byL[r.league] = byL[r.league] || []).push(r);
    const now = Date.now();
    const rows = D.leagues.map(l => {
      const cur = D.matches.filter(m => m.league === l.name);
      const far = cur.length ? Math.max(...cur.map(m => m.dateMs)) : null;
      const rs = (byL[l.name] || []).sort((a, b) => b.first - a.first);
      const med = median(rs.map(r => r.kick - r.first));
      const nr = new Set(cur.map(m => m.round)).size;
      return `<tr><td data-l="Liga"><b>${esc(l.name)}</b>${l.ok ? '' : `<small class="down">błąd: ${esc(l.err || 'brak danych')}</small>`}</td>
        <td data-l="Teraz w ofercie">${pl(cur.length, 'mecz', 'mecze', 'meczów')}, ${pl(nr, 'kolejka', 'kolejki', 'kolejek')}<small>${far ? 'najdalszy za ' + dur(far - now) : ''}</small></td>
        <td data-l="Nowe kolejki" class="n">${rs.length}</td>
        <td data-l="Wyprzedzenie (mediana)" class="n">${med != null ? `<span class="hl">${dur(med)}</span>` : '<small>czekam na pierwszą</small>'}</td>
        <td data-l="Ostatnia nowa">${rs[0] ? `${esc(rs[0].round)}<small>${winTxt(rs[0])}</small>` : `<small>obserwuję od ${l.since ? esc(dt(l.since)) : '—'}</small>`}</td></tr>`;
    }).join('');
    $('#leadTbl').innerHTML = `<thead><tr><th>Liga</th><th>Teraz w ofercie</th><th class="n">Nowe kolejki</th><th class="n">Wyprzedzenie (mediana)</th><th>Ostatnia nowa</th></tr></thead><tbody>${rows}</tbody>`;
    const list = Object.values(rounds).sort((a, b) => b.first - a.first).slice(0, 30);
    $('#rounds').innerHTML = list.length ? `<details><summary>Dziennik nowych kolejek (${list.length})</summary><div class="scroll"><table class="stack"><thead><tr><th>Liga</th><th>Kolejka</th><th>Pojawiła się</th><th class="n">Meczów</th><th class="n">Przed 1. meczem</th></tr></thead><tbody>${list.map(r => `<tr><td data-l="Liga">${esc(r.league)}</td><td data-l="Kolejka">${esc(r.round)}</td><td data-l="Pojawiła się">${winTxt(r)}</td><td data-l="Meczów" class="n">${r.n}</td><td data-l="Przed 1. meczem" class="n">${dur(r.kick - r.first)}</td></tr>`).join('')}</tbody></table></div></details>` : '';
  }
  const winTxt = r => r.win && r.win[1] - r.win[0] > 15 * 6e4 ? `między ${esc(dt(r.win[0]))} a ${esc(dt(r.win[1]))}` : esc(dt(r.first));

  // ---------- wszystkie mecze ----------
  function renderAll() {
    charts.forEach(ro => ro.disconnect()); charts.clear();
    const s = D.settings, lg = $('#lg').value, q = $('#q').value.trim().toLowerCase(), oh = $('#onlyHigh').checked;
    const list = D.matches.filter(m => (!lg || m.league === lg) && (!q || m.name.toLowerCase().includes(q)) && (!oh || m.hi.some(v => v >= s.dropHigh)));
    const cell = (m, i) => {
      const v = m.odds[i], hi = m.hi[i], lo = m.lo[i], b = m.base[i];
      const cls = v == null || b == null || v === b ? '' : v < b ? 'down' : 'up';
      return `<td class="n" data-l="${LBL[i]} ${esc(m.labels[i] || '')}"><b class="${cls}">${f2(v)}</b><small>${hi !== lo ? `${f2(lo)}–${f2(hi)}` : 'bez zmian'}</small></td>`;
    };
    $('#all').innerHTML = `<thead><tr><th>Termin</th><th>Mecz</th><th class="n">1</th><th class="n">X</th><th class="n">2</th><th>W ofercie od</th></tr></thead><tbody>${list.map(m => {
      let row = `<tr class="m" tabindex="0" data-id="${esc(m.id)}"><td data-l="Termin">${esc(dt(m.dateMs))}<small>za ${dur(m.dateMs - Date.now())}</small></td>
        <td data-l="Mecz"><b>${esc(m.name)}</b><small>${esc(m.league)}${m.round ? ' · ' + esc(m.round) : ''} · zmian: ${m.changes}</small></td>
        ${cell(m, 0)}${cell(m, 1)}${cell(m, 2)}<td data-l="W ofercie od">${esc(dt(m.first))}<small>${m.fresh ? 'nowy – widziany od pojawienia się' : 'był już przy starcie'}</small></td></tr>`;
      if (open.has(m.id)) row += `<tr><td colspan="6"><div class="leg">${[0, 1, 2].map(i => `<span><span class="sw" style="background:${COL[i]}"></span>${LBL[i]} ${esc(m.labels[i] || '')}</span>`).join('')}<a class="go" href="${esc(m.link)}" target="_blank" rel="noopener">Betclic ↗</a></div><div class="fig"><svg data-chart="${esc(m.id)}" role="img" aria-label="Kursy w czasie"></svg></div></td></tr>`;
      return row;
    }).join('') || '<tr><td colspan="6">Brak meczów dla tego filtra.</td></tr>'}</tbody>`;
    document.querySelectorAll('svg[data-chart]').forEach(svg => chart(svg, D.matches.find(m => m.id === svg.dataset.chart)));
  }
  const charts = new Map();
  function chart(svg, m) {
    const draw = () => {
      const W = svg.clientWidth, H = svg.clientHeight; if (!W || !H) return;
      const L = 44, R = 12, T = 10, B = 24, t0 = m.first, t1 = Math.max(Date.now(), t0 + 6e4);
      const ser = [0, 1, 2].map(i => m.pts.map(p => [p[0], p[i + 1]]).filter(p => p[1] != null));
      const vs = ser.flat().map(p => p[1]); if (!vs.length) return;
      let lo = Math.min(...vs), hi = Math.max(...vs); const pad = (hi - lo) * .08 || .2; lo -= pad; hi += pad;
      const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
      const raw = (hi - lo) / 5, p10 = 10 ** Math.floor(Math.log10(raw)), st = (raw / p10 < 1.5 ? 1 : raw / p10 < 3 ? 2 : raw / p10 < 7 ? 5 : 10) * p10;
      let g = '';
      for (let v = Math.ceil(lo / st) * st; v <= hi; v += st) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${f2(v)}</text>`;
      const nt = W < 520 ? 2 : 4;
      for (let k = 0; k <= nt; k++) { const t = t0 + (t1 - t0) * k / nt; g += `<text x="${X(t)}" y="${H - 6}" font-size="11" fill="var(--mut)" text-anchor="${k === 0 ? 'start' : k === nt ? 'end' : 'middle'}">${new Date(t).toLocaleString('pl-PL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</text>`; }
      const paths = ser.map((p, i) => { if (!p.length) return ''; let d = `M${X(p[0][0])},${Y(p[0][1])}`; for (const [t, v] of p.slice(1)) d += `H${X(t)}V${Y(v)}`; d += `H${X(t1)}`; return `<path d="${d}" fill="none" stroke="${COL[i]}" stroke-width="2.2"/>`; }).join('');
      svg.innerHTML = g + paths;
    };
    if (charts.has(svg)) return;
    const ro = new ResizeObserver(draw); ro.observe(svg); charts.set(svg, ro); draw();
  }

  // ---------- alarmy ----------
  function renderAlerts() {
    const a = D.alerts.slice().reverse().slice(0, 60);
    $('#alerts').innerHTML = a.length ? a.map(x => x.kind === 'drop'
      ? `<div class="alert"><span class="tag">≤ ${f2(x.lvl)}</span><span><b>${esc(x.name)}</b> [${esc(x.lbl)}] ${esc(x.team)}: ${f2(x.hi)} → <b class="down">${f2(x.v)}</b></span><span class="when">${esc(dt(x.t))}</span></div>`
      : `<div class="alert"><span class="tag soft">${x.up ? '+' : '−'}${esc(x.th)}%</span><span><b>${esc(x.name)}</b> [${esc(x.lbl)}] ${esc(x.team)}: ${f2(x.base)} → <b class="${x.up ? 'up' : 'down'}">${f2(x.v)}</b></span><span class="when">${esc(dt(x.t))}</span></div>`).join('')
      : '<div class="empty">Na razie bez alarmów.</div>';
  }

  function render() {
    const s = D.settings, falling = renderDrops();
    $('#title').textContent = falling.length ? (falling.length === 1 ? '1 wysoki kurs spada' : pl(falling.length, '', 'wysokie kursy spadają', 'wysokich kursów spada')) : `Obserwuję ${pl(D.matches.length, 'mecz', 'mecze', 'meczów')}, wysokie kursy jeszcze nie spadają`;
    const stale = Date.now() - D.t > Math.max(15, 3 * s.intervalMin) * 6e4;
    $('#sub').textContent = `Wtyczka sprawdza ${pl(D.leagues.length, 'ligę', 'ligi', 'lig')} co ${s.intervalMin} min. Każdy mecz śledzi od pojawienia się w ofercie do pierwszego gwizdka.`;
    const bad = D.leagues.filter(l => !l.ok);
    $('#status').innerHTML = `<span class="chip ${stale ? 'bad' : 'ok'}">Dane: ${esc(ago(D.t))}${stale ? ' – laptop/Chrome wyłączony?' : ''}</span>` +
      `<span class="chip">${pl(D.matches.length, 'mecz', 'mecze', 'meczów')} przed startem</span><span class="chip">${pl(D.archive.length, 'rozpoczęty', 'rozpoczęte', 'rozpoczętych')} w archiwum</span>` +
      (bad.length ? `<span class="chip bad">błąd: ${bad.map(l => esc(l.name)).join(', ')}</span>` : '');
    $('#hiLbl').textContent = f2(s.dropHigh);
    const lsel = $('#lg'), cur = lsel.value;
    lsel.innerHTML = '<option value="">Wszystkie ligi</option>' + [...new Set(D.matches.map(m => m.league))].sort().map(l => `<option ${l === cur ? 'selected' : ''}>${esc(l)}</option>`).join('');
    renderLead(); renderAll(); renderAlerts();
  }

  async function refresh() {
    try { D = await getData(); render(); }
    catch (e) { $('#sub').textContent = 'Nie mogę wczytać danych: ' + e.message; }
  }
  ['#lg', '#q', '#onlyHigh'].forEach(s => $(s).addEventListener('input', () => D && renderAll()));
  const toggle = e => { const tr = e.target.closest('tr.m'); if (!tr || e.target.closest('a')) return; const id = tr.dataset.id; open.has(id) ? open.delete(id) : open.add(id); renderAll(); };
  $('#all').addEventListener('click', toggle);
  $('#all').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(e); } });
  refresh();
  setInterval(refresh, 60000);
}
