// Logika monitora: tylko mecze w przód, kurs bazowy, historia zmian, alarmy progowe.
// Każdy próg alarmuje raz w każdą stronę (wzrost / spadek) dla danego kursu.

export const LBL = ['1', 'X', '2'];

export function emptyState() {
  return { version: 2, startedAt: null, matches: {}, history: [], alerts: [], lastRun: {}, lastHeartbeatDay: null };
}

export function processList(state, list, url, now, thresholds, minOdds = 0) {
  const baseUrl = url.split('?')[0].replace(/\/$/, '');
  const ths = [...thresholds].sort((a, b) => b - a);
  const alerts = [];
  let upcoming = 0;
  for (const m of list) {
    const id = String(m.matchId);
    const date = Date.parse(m.matchDateUtc);
    if (m.isLive || !(date > now)) { delete state.matches[id]; continue; } // live i rozpoczęte – pomijamy
    const sels = m.market.mainSelections.slice(0, 3);
    if (!sels.length) continue;
    upcoming++;
    const odds = sels.map(s => (s.status === 1 && typeof s.odds === 'number') ? Math.round(s.odds * 100) / 100 : null);
    let r = state.matches[id];
    if (!r) {
      r = state.matches[id] = {
        id,
        name: String(m.name || '').replace(' - ', ' – '),
        labels: sels.map(s => String(s.name || '').trim()),
        league: m.competition?.name || '',
        round: m.competitionInfo?.roundName || '',
        dateMs: date,
        link: `${baseUrl}/x-m${id}`,
        base: odds.slice(),
        baseT: now,
        odds: [],
        fired: sels.map(() => ({ up: 0, down: 0 })),
        first: now,
        last: null,
        changes: 0
      };
    }
    r.dateMs = date;
    r.seen = now;
    odds.forEach((v, i) => {
      if (v == null) return; // kurs zawieszony – to nie jest zmiana
      if (r.base[i] == null) r.base[i] = v;
      if (!r.fired[i]) r.fired[i] = { up: 0, down: 0 };
      const prev = r.odds[i];
      if (prev != null && prev !== v) {
        state.history.push({ t: now, id, name: r.name, league: r.league, dateMs: date, lbl: LBL[i], from: prev, to: v, base: r.base[i] });
        r.last = { t: now, lbl: LBL[i], from: prev, to: v };
        r.changes++;
      }
      r.odds[i] = v;
      const pct = (v - r.base[i]) / r.base[i] * 100;
      const dir = pct >= 0 ? 'up' : 'down';
      const hit = ths.find(th => Math.abs(pct) >= th);
      // kursy poniżej minimum (config.minOdds, domyślnie 1,40) nie alarmują
      if (hit && hit > r.fired[i][dir] && v >= minOdds) {
        r.fired[i][dir] = hit;
        alerts.push({ t: now, id, name: r.name, league: r.league, dateMs: date, link: r.link,
          lbl: LBL[i], team: r.labels[i], base: r.base[i], v, pct, th: hit, up: dir === 'up' });
      }
    });
  }
  return { alerts, upcoming };
}

export function pruneStarted(state, now) {
  for (const id in state.matches) if (!(state.matches[id].dateMs > now)) delete state.matches[id];
}
