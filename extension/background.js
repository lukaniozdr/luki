// Betclic – monitor kursów. Pobiera strony lig w tle (bez otwartej karty),
// czyta dane meczów z JSON-a "ng-state", pomija mecze na żywo i rozpoczęte,
// liczy zmianę każdego kursu względem kursu bazowego i powiadamia przy progach ±30/50/80%.

importScripts('github-sync.js'); // renderReport() + syncGithub(): WYNIKI.md na GitHub co przebieg

const LBL = ['1', 'X', '2'];
const DEF_SETTINGS = {
  urls: ['https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4'],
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

async function load() {
  const s = await chrome.storage.local.get(['settings', 'sel', 'matches', 'history', 'alerts', 'unread', 'lastRun']);
  const settings = { ...DEF_SETTINGS, ...(s.settings || {}) };
  settings.th = { ...DEF_SETTINGS.th, ...((s.settings && s.settings.th) || {}) };
  return {
    settings,
    sel: s.sel || {},
    matches: s.matches || {},
    history: s.history || [],
    alerts: s.alerts || [],
    unread: s.unread || 0,
    lastRun: s.lastRun || {}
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
function processList(st, list, url, now, newAlerts) {
  const baseUrl = url.split('?')[0].replace(/\/$/, '');
  let count = 0;
  for (const m of list) {
    const id = String(m.matchId);
    const date = Date.parse(m.matchDateUtc);
    if (m.isLive || !(date > now)) { delete st.matches[id]; continue; } // tylko mecze w przód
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
        last: null,
        changes: 0
      };
      if (st.sel[id] === undefined) st.sel[id] = !!st.settings.autoSel;
    }
    r.dateMs = date;
    r.seen = now;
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
      const n = processList(st, list, url, now, newAlerts);
      st.lastRun[url] = { t: now, ok: true, n };
    } catch (e) {
      st.lastRun[url] = { t: now, ok: false, err: String((e && e.message) || e) };
    }
  }
  // usuń mecze, które już się zaczęły
  for (const id in st.matches) if (!(st.matches[id].dateMs > now)) delete st.matches[id];
  for (const u in st.lastRun) if (!st.settings.urls.includes(u)) delete st.lastRun[u];

  if (st.history.length > MAX_HISTORY) st.history = st.history.slice(-MAX_HISTORY);
  st.alerts.push(...newAlerts);
  if (st.alerts.length > MAX_ALERTS) st.alerts = st.alerts.slice(-MAX_ALERTS);
  st.unread += newAlerts.length;

  await chrome.storage.local.set({
    matches: st.matches, sel: st.sel, history: st.history, alerts: st.alerts,
    unread: st.unread, lastRun: st.lastRun
  });
  updateBadge(st.unread, Object.values(st.lastRun).some(x => !x.ok));
  for (const a of newAlerts) notify(a, st.settings);
  // raport na telefon: WYNIKI.md na gałęzi data (co przebieg = co 5 min)
  const gh = await syncGithub(st, now);
  if (gh) await chrome.storage.local.set({ ghLast: gh });
}

const fmt = v => Number(v).toFixed(2).replace('.', ',');
function notify(a, settings) {
  if (settings) pushPhone(a, settings);
  const when = new Date(a.dateMs).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  chrome.notifications.create('k|' + a.link + '|' + a.t + '|' + Math.random().toString(36).slice(2, 6), {
    type: 'basic',
    iconUrl: 'icon128.png',
    title: `${a.up ? '▲ WZROST' : '▼ SPADEK'} kursu o ${a.th}%+ — ${a.name}`,
    message: `[${a.lbl}] ${a.team}: ${fmt(a.base)} → ${fmt(a.v)} (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1)}%)`,
    contextMessage: `${a.league} · ${when}`,
    priority: 2,
    requireInteraction: true
  });
}
// push na telefon przez ntfy (aplikacja ntfy -> subskrypcja tematu z Ustawień)
function pushPhone(a, s) {
  if (!s.ntfyOn || !s.ntfyTopic) return;
  const when = new Date(a.dateMs).toLocaleString('pl-PL', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  fetch('https://ntfy.sh/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      topic: s.ntfyTopic,
      title: `${a.up ? '▲ WZROST' : '▼ SPADEK'} o ${a.th}%+ · ${a.name}`,
      message: `[${a.lbl}] ${a.team}: ${fmt(a.base)} → ${fmt(a.v)} (${a.pct > 0 ? '+' : ''}${a.pct.toFixed(1).replace('.', ',')}%)\n${a.league} · ${when}`,
      tags: [a.up ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'],
      priority: a.th >= 80 ? 5 : a.th >= 50 ? 4 : 3,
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
        await chrome.storage.local.set({ matches: {}, history: [], alerts: [], unread: 0, lastRun: {} });
        await runAll(true);
        break;
      case 'ghTest': {
        const gh = await syncGithub(st, Date.now());
        await chrome.storage.local.set({ ghLast: gh || { t: Date.now(), ok: false, err: 'Włącz synchronizację i wpisz token' } });
        break;
      }
      case 'testNotif':
        notify({ t: Date.now(), link: 'https://www.betclic.pl/', name: 'TEST – Lorient – Lille', league: 'Ligue 1', dateMs: Date.now() + 864e5, lbl: '2', team: 'Lille', base: 1.5, v: 2.15, pct: 43.3, th: 30, up: true }, st.settings);
        break;
    }
  }).then(() => send({ ok: true }));
  return true;
});
