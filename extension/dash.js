// Dane dla panelu (panel.html): ten sam obiekt idzie do dane.json na GitHubie
// i jest liczony na miejscu, gdy panel otwiera się z wtyczki.
// Używane przez background.js (importScripts) i panel.js (<script src>).

function buildDash(st, now) {
  const s = st.settings || {};
  const slim = r => ({
    id: r.id, name: r.name, league: r.league, round: r.round || '', link: r.link, labels: r.labels || [],
    dateMs: r.dateMs, first: r.first, fresh: !!r.fresh, win: r.win || null,
    base: r.base, odds: r.odds, hi: r.hi || r.base, lo: r.lo || r.base, changes: r.changes || 0
  });
  const matches = Object.values(st.matches || {}).sort((a, b) => a.dateMs - b.dateMs)
    .map(r => ({ ...slim(r), pts: r.pts || [[r.first, ...r.base]] }));
  const archive = (st.archive || []).slice(-600).map(slim);
  const leagues = (s.urls || []).map(u => {
    const r = (st.lastRun || {})[u] || {};
    const names = matches.concat(archive).filter(m => m.link && m.link.startsWith(u.split('?')[0].replace(/\/$/, '')));
    return {
      url: u, slug: u.split('/').pop(), name: (names[0] && names[0].league) || u.split('/').pop().replace(/-c\d+$/, ''),
      ok: r.ok !== false && !!r.t, err: r.err || '', t: r.t || null, okT: r.okT || null, n: r.n || 0,
      since: (st.leagueFirst || {})[u] || null
    };
  });
  return {
    v: 1, t: now,
    settings: { dropOn: s.dropOn !== false, dropHigh: s.dropHigh || 5, dropLevels: s.dropLevels || [3, 2.5], th: s.th || {}, intervalMin: s.intervalMin || 5, minOdds: s.minOdds || 0 },
    leagues, matches, archive,
    alerts: (st.alerts || []).slice(-300)
  };
}

if (typeof module !== 'undefined') module.exports = { buildDash };
