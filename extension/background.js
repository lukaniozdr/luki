// Betclic – monitor kursów. Pobiera strony lig w tle (bez otwartej karty),
// czyta dane meczów z JSON-a "ng-state", pomija mecze na żywo i rozpoczęte,
// liczy zmianę każdego kursu względem kursu bazowego i powiadamia przy progach ±30/50/80%.

importScripts('dash.js', 'github-sync.js'); // buildDash(), renderReport() + syncGithub(): WYNIKI.md, dane.json, panel na GitHub

const LBL = ['1', 'X', '2'];
const LEAGUES = ['ligue-1-c4', 'bundesliga-c5', 'premier-league-c3', 'la-liga-c7', 'serie-a-c6', 'ekstraklasa-c221']
  .map(s => 'https://www.betclic.pl/pilka-nozna-sfootball/' + s);
const DEF_SETTINGS = {
  urls: LEAGUES.slice(),
  dropOn: true,       // alarm „spadek z wysokiego kursu”
  dropHigh: 5,        // kurs, który musiał być widziany (np. 5,00 lub wyżej)…
  dropLevels: [3, 2.5], // …i poziomy, przy których przychodzi alarm, gdy kurs do nich spadnie
  th: { 30: true, 50: true, 80: true },
  intervalMin: 5,
  autoSel: true,
  minOdds: 1.4,
  ntfyOn: true,
  ntfyTopic: 'betclic-luki-fb9fedb55365',
  ghOn: false,
  ghRepo: 'lukaniozdr/luki',
  ghBranch: 'data',
  ghToken: ''
};
const MAX_HISTORY = 50000;
const MAX_ALERTS = 2000;
const MAX_ARCHIVE = 2000;
const MAX_PTS = 400;

async function load() {
  const s = await chrome.storage.local.get(['settings', 'sel', 'matches', 'history', 'alerts', 'unread', 'lastRun', 'archive', 'leagueFirst', 'pageV']);
  const settings = { ...DEF_SETTINGS, ...(s.settings || {}) };
  settings.th = { ...DEF_SETTINGS.th, ...((s.settings && s.settings.th) || {}) };
  return {
    settings,
    sel: s.sel || {},
    matches: s.matches || {},
    history: s.history || [],
    alerts: s.alerts || [],
    unread: s.unread || 0,
    lastRun: s.lastRun || {},
    archive: s.archive || [],         // mecze, które już się zaczęły (do badania, kiedy pojawiają się kolejki)
    leagueFirst: s.leagueFirst || {}, // pierwszy udany przebieg każdej ligi
    pageV: s.pageV || ''
  };
}

// Wszystkie operacje na danych po kolei, żeby się nie nadpisywały.
let queue = Promise.resolve();
const serial = fn => (queue = queue.then(fn).catch(e => console.error('[Kursy]', e)));

// aktualizacja z v1.0/1.1: odświeżanie co 5 min, min. kurs 1,40, push na telefon (ntfy)
chrome.runtime.onInstalled.addListener(async d => {
  if (d.reason !== 'update') return;
  const { settings } = await chrome.storage.local.get('settings');
  if (settings && !settings.v12) {
    await chrome.storage.local.set({ settings: { ...settings, intervalMin: 5, minOdds: 1.4, ntfyOn: true, ntfyTopic: DEF_SETTINGS.ntfyTopic, v12: true } });
  }
});

// v1.4: dopisz 6 głównych lig do już zapisanej listy (jednorazowo)
chrome.runtime.onInstalled.addListener(async () => {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings || settings.v14) return;
  const urls = settings.urls || [];
  for (const u of LEAGUES) if (!urls.some(x => x.includes(u.split('/').pop()))) urls.push(u);
  await chrome.storage.local.set({ settings: { ...settings, urls, v14: true } });
});

function setup() {
  chrome.alarms.create('tick', { periodInMinutes: 1 });
  serial(() => runAll(true));
}
chrome.runtime.onInstalled.addListener(setup);
chrome.runtime.onStartup.addListener(setup);
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'tick') serial(() => runAll(false)); });

// ---------- parsowanie ----------
function extractMatches(html) {
  const m = html.match(/<script[^>]*id="ng-state"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Brak danych ng-state na stronie');
  let st;
  try { st = JSON.parse(m[1]); }
  catch (e) {
    st = JSON.parse(m[1].replace(/&q;/g, '"').replace(/&l;/g, '<').replace(/&g;/g, '>').replace(/&s;/g, "'").replace(/&a;/g, '&'));
  }
  const out = new Map();
  const seen = new Set();
  (function walk(o) {
    if (!o || typeof o !== 'object' || seen.has(o)) return;
    seen.add(o);
    if (o.matchId && o.matchDateUtc && o.market && Array.isArray(o.market.mainSelections)) {
      if (!out.has(o.matchId)) out.set(o.matchId, o);
    }
    for (const k in o) walk(o[k]);
  })(st);
  return [...out.values()];
}

// ---------- logika ----------
function processList(st, list, url, now, newAlerts, prevRunT) {
  const baseUrl = url.split('?')[0].replace(/\/$/, '');
  // mecz „nowy” = pojawił się po pierwszym przebiegu tej ligi (wtedy wiemy, kiedy wszedł do oferty)
  const lf = st.leagueFirst[url];
  let count = 0;
  for (const m of list) {
    const id = String(m.matchId);
    const date = Date.parse(m.matchDateUtc);
    if (m.isLive || !(date > now)) { // tylko mecze w przód; rozpoczęty trafi do archiwum
      if (st.matches[id]) st.matches[id].dateMs = Math.min(st.matches[id].dateMs, now);
      continue;
    }
    const sels = m.market.mainSelections.slice(0, 3);
    if (!sels.length) continue;
    count++;
    const odds = sels.map(s => (s.status === 1 && typeof s.odds === 'number') ? Math.round(s.odds * 100) / 100 : null);
    let r = st.matches[id];
    if (!r) {
      r = st.matches[id] = {
        id,
        name: String(m.name || '').replace(' - ', ' – '),
        labels: sels.map(s => String(s.name || '').trim()),
        league: (m.competition && m.competition.name) || '',
        round: (m.competitionInfo && m.competitionInfo.roundName) || '',
        dateMs: date,
        link: baseUrl + '/x-m' + id,
        market: m.market.name || '',
        base: odds.slice(),
        baseT: now,
        odds: [],
        fired: sels.map(() => ({ up: 0, down: 0 })),
        first: now,
        fresh: !!(lf && now - lf > 60000),
        win: prevRunT ? [prevRunT, now] : null, // pojawił się między poprzednim a tym sprawdzeniem
        last: null,
        changes: 0
      };
      if (st.sel[id] === undefined) st.sel[id] = !!st.settings.autoSel;
    }
    r.dateMs = date;
    r.seen = now;
    r.url = url;
    if (!r.hi) { r.hi = r.base.slice(); r.lo = r.base.slice(); r.dropFired = sels.map(() => []); }
    if (!r.pts) r.pts = [[r.first, ...r.base]];
    if (odds.some((v, i) => v != null && v !== r.odds[i]) && r.odds.length) {
      r.pts.push([now, ...odds]);
      if (r.pts.length > MAX_PTS) r.pts.splice(1, r.pts.length - MAX_PTS);
    }
    odds.forEach((v, i) => {
      if (v == null) return; // kurs zawieszony
      if (r.base[i] == null) r.base[i] = v;
      if (!r.fired[i]) r.fired[i] = { up: 0, down: 0 };
      const prev = r.odds[i];
      if (prev != null && prev !== v) {
        st.history.push({ t: now, id, name: r.name, league: r.league, dateMs: date, lbl: LBL[i], from: prev, to: v, base: r.base[i] });
        r.last = { t: now, lbl: LBL[i], from: prev, to: v };
        r.changes++;
      }
      r.odds[i] = v;
      if (r.hi[i] == null || v > r.hi[i]) r.hi[i] = v;
      if (r.lo[i] == null || v < r.lo[i]) r.lo[i] = v;
      // spadek z wysokiego kursu: był ≥ dropHigh (np. 5,00), teraz zszedł do 3,00 / 2,50 → jeden alarm na poziom
      const s = st.settings;
      if (!r.dropFired[i]) r.dropFired[i] = [];
      if (s.dropOn !== false && r.hi[i] >= s.dropHigh) {
        const hit = (s.dropLevels || []).filter(L => v <= L && !r.dropFired[i].includes(L));
        if (hit.length) {
          r.dropFired[i].push(...hit);
          const lvl = Math.min(...hit);
          if (st.sel[id]) newAlerts.push({
            kind: 'drop', t: now, id, name: r.name, league: r.league, dateMs: date, link: r.link,
            lbl: LBL[i], team: r.labels[i], base: r.base[i], hi: r.hi[i], v, lvl,
            pct: (v - r.hi[i]) / r.hi[i] * 100, th: 'drop', up: false
          });
        }
      }
      const pct = (v - r.base[i]) / r.base[i] * 100;
      const dir = pct >= 0 ? 'up' : 'down';
      const f = r.fired[i];
      const hit = [80, 50, 30].find(th => st.settings.th[th] && Math.abs(pct) >= th);
      // kursy poniżej minimum (domyślnie 1,40) nie alarmują – próg nie jest też „zużywany”
      if (hit && hit > f[dir] && v >= (st.settings.minOdds || 0)) {
        f[dir] = hit;
        if (st.sel[id]) newAlerts.push({
          t: now, id, name: r.name, league: r.league, dateMs: date, link: r.link,
          lbl: LBL[i], team: r.labels[i], base: r.base[i], v, pct, th: hit, up: dir === 'up'
        });
      }
    });
  }
  return count;
}

async function runAll(force) {
  const st = await load();
  const now = Date.now();
  const due = st.settings.urls.filter(u => force || !st.lastRun[u] || now - st.lastRun[u].t >= st.settings.intervalMin * 60000 - 5000);
  if (!due.length) return;
  const newAlerts = [];
  for (const url of due) {
    try {
      const r = await fetch(url, { credentials: 'omit', cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = extractMatches(await r.text());
      const prev = st.lastRun[url];
      const n = processList(st, list, url, now, newAlerts, prev && prev.ok ? (prev.okT || prev.t) : (prev && prev.okT) || null);
      if (!st.leagueFirst[url]) st.leagueFirst[url] = now;
      st.lastRun[url] = { t: now, ok: true, n, okT: now };
    } catch (e) {
      const prev = st.lastRun[url];
      st.lastRun[url] = { t: now, ok: false, err: String((e && e.message) || e), okT: prev && prev.okT };
    }
  }
  // mecze, które już się zaczęły → archiwum (bez pełnej historii punktów, żeby nie puchło)
  for (const id in st.matches) {
    const r = st.matches[id];
    if (r.dateMs > now) continue;
    st.archive.push({
      id, name: r.name, league: r.league, round: r.round, link: r.link, url: r.url, labels: r.labels,
      first: r.first, fresh: !!r.fresh, win: r.win || null, dateMs: r.dateMs,
      base: r.base, hi: r.hi, lo: r.lo, odds: r.odds, changes: r.changes, dropFired: r.dropFired
    });
    delete st.matches[id];
  }
  if (st.archive.length > MAX_ARCHIVE) st.archive = st.archive.slice(-MAX_ARCHIVE);
  for (const u in st.lastRun) if (!st.settings.urls.includes(u)) delete st.lastRun[u];

  if (st.history.length > MAX_HISTORY) st.history = st.history.slice(-MAX_HISTORY);
  st.alerts.push(...newAlerts);
  if (st.alerts.length > MAX_ALERTS) st.alerts = st.alerts.slice(-MAX_ALERTS);
  st.unread += newAlerts.length;

  await chrome.storage.local.set({
    matches: st.matches, sel: st.sel, history: st.history, alerts: st.alerts,
    unread: st.unread, lastRun: st.lastRun, archive: st.archive, leagueFirst: st.leagueFirst
  });
  updateBadge(st.unread, Object.values(st.lastRun).some(x => !x.ok));
  for (const a of newAlerts) notify(a, st.settings);
  // telefon: WYNIKI.md + dane.json na gałęzi data (co przebieg), panel (index.html) na gałęzi strona
  const gh = await syncGithub(st, now);
  if (gh) await chrome.storage.local.set({ ghLast: gh, ...(gh.pageV ? { pageV: gh.pageV } : {}) });
}

const fmt = v => Number(v).toFixed(2).replace('.', ',');
// treść powiadomienia – wspólna dla Windows i telefonu
function alertText(a) {
  if (a.kind === 'drop') return {
    title: `🔻 KURS SPADA z ${fmt(a.hi)} do ${fmt(a.v)} — ${a.name}`,
    msg: `[${a.lbl}] ${a.team}: najwyżej ${fmt(a.hi)} → teraz ${fmt(a.v)} (≤ ${fmt(a.lvl)}, ${a.pct.toFixed(0)}%) · baza ${fmt(a.base)}`
  };
  return {
    title: `${a.up ? '▲ WZROST' : '▼ SPADEK'} kursu o ${a.th}%+ — ${a.name}`,
    msg: `[${a.lbl}] ${a.team}: ${fmt(a.base)} → ${fmt(a.v)} (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1).replace('.', ',')}%)`
  };
}
function notify(a, settings) {
  if (settings) pushPhone(a, settings);
  const when = new Date(a.dateMs).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const tx = alertText(a);
  chrome.notifications.create('k|' + a.link + '|' + a.t + '|' + Math.random().toString(36).slice(2, 6), {
    type: 'basic',
    iconUrl: 'icon128.png',
    title: tx.title,
    message: tx.msg,
    contextMessage: `${a.league} · ${when}`,
    priority: 2,
    requireInteraction: true
  });
}
// push na telefon przez ntfy (aplikacja ntfy -> subskrypcja tematu z Ustawień)
function pushPhone(a, s) {
  if (!s.ntfyOn || !s.ntfyTopic) return;
  const when = new Date(a.dateMs).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const tx = alertText(a);
  fetch('https://ntfy.sh/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: s.ntfyTopic,
      title: tx.title,
      message: `${tx.msg}\n${a.league} · ${when}`,
      tags: [a.kind === 'drop' ? 'rotating_light' : a.up ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'],
      priority: a.kind === 'drop' ? 5 : a.th >= 80 ? 5 : a.th >= 50 ? 4 : 3,
      click: a.link
    })
  }).catch(e => console.error('[Kursy] ntfy', e));
}

chrome.notifications.onClicked.addListener(nid => {
  if (nid.startsWith('k|')) chrome.tabs.create({ url: nid.split('|')[1] });
  chrome.notifications.clear(nid);
});

function updateBadge(unread, err) {
  chrome.action.setBadgeBackgroundColor({ color: err ? '#888' : '#e30613' });
  chrome.action.setBadgeText({ text: unread ? String(Math.min(unread, 999)) : (err ? '!' : '') });
}

// ---------- komendy z popupu ----------
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  serial(async () => {
    const st = await load();
    switch (msg.cmd) {
      case 'refresh':
        await runAll(true);
        break;
      case 'sel':
        st.sel[msg.id] = !!msg.v;
        await chrome.storage.local.set({ sel: st.sel });
        break;
      case 'selMany':
        msg.ids.forEach(id => { st.sel[id] = !!msg.v; });
        await chrome.storage.local.set({ sel: st.sel });
        break;
      case 'settings': {
        const s = { ...st.settings, ...msg.settings };
        s.intervalMin = Math.max(1, Math.min(60, parseInt(s.intervalMin, 10) || 5));
        s.minOdds = Math.max(1, parseFloat(String(s.minOdds).replace(',', '.')) || 1.4);
        s.ntfyTopic = String(s.ntfyTopic || '').trim();
        s.v12 = true;
        s.urls = (s.urls || []).map(u => u.trim()).filter(u => /^https:\/\/www\.betclic\.pl\//.test(u));
        s.dropHigh = Math.max(1.5, parseFloat(String(s.dropHigh).replace(',', '.')) || 5);
        s.dropLevels = (Array.isArray(s.dropLevels) ? s.dropLevels : String(s.dropLevels || '').split(/[;\s]+/))
          .map(x => parseFloat(String(x).replace(',', '.'))).filter(x => x > 1 && x < s.dropHigh).sort((a, b) => b - a);
        s.v14 = true;
        await chrome.storage.local.set({ settings: s });
        if (msg.refresh) await runAll(true);
        break;
      }
      case 'resetBase': {
        const now = Date.now();
        for (const id in st.matches) {
          if (msg.id && msg.id !== id) continue;
          const r = st.matches[id];
          r.base = r.odds.slice(); r.baseT = now;
          r.fired = r.base.map(() => ({ up: 0, down: 0 }));
        }
        await chrome.storage.local.set({ matches: st.matches });
        break;
      }
      case 'read':
        await chrome.storage.local.set({ unread: 0 });
        updateBadge(0, Object.values(st.lastRun).some(x => !x.ok));
        break;
      case 'clearAlerts':
        await chrome.storage.local.set({ alerts: [], unread: 0 });
        updateBadge(0, false);
        break;
      case 'clearAll':
        await chrome.storage.local.set({ matches: {}, history: [], alerts: [], unread: 0, lastRun: {}, archive: [], leagueFirst: {} });
        await runAll(true);
        break;
      case 'ghTest': {
        const gh = await syncGithub(st, Date.now());
        await chrome.storage.local.set({ ghLast: gh || { t: Date.now(), ok: false, err: 'Włącz synchronizację i wpisz token' }, ...(gh && gh.pageV ? { pageV: gh.pageV } : {}) });
        break;
      }
      case 'testNotif':
        notify({ kind: 'drop', t: Date.now(), link: 'https://www.betclic.pl/', name: 'TEST – Lorient – Lille', league: 'Ligue 1', dateMs: Date.now() + 864e5, lbl: '1', team: 'Lorient', base: 5.2, hi: 5.5, v: 2.95, lvl: 3, pct: -46.4, th: 'drop', up: false }, st.settings);
        break;
      case 'openPanel':
        await chrome.tabs.create({ url: chrome.runtime.getURL('panel.html') });
        break;
    }
  }).then(() => send({ ok: true }));
  return true;
});
