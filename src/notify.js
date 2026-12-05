// Powiadomienia push na telefon przez ntfy (aplikacja „ntfy” na Android/iOS, subskrypcja tematu z config.json).
// Wysyłka w formacie JSON, żeby polskie znaki w tytule działały poprawnie.

export const fmt = v => Number(v).toFixed(2).replace('.', ',');
export const whenPL = ms => new Date(ms).toLocaleString('pl-PL', {
  timeZone: 'Europe/Warsaw', weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
});

export function alertMessage(a) {
  const sign = a.pct > 0 ? '+' : '';
  return {
    title: `${a.up ? '▲ WZROST' : '▼ SPADEK'} o ${a.th}%+ · ${a.name}`,
    message: `[${a.lbl}] ${a.team}: ${fmt(a.base)} → ${fmt(a.v)} (${sign}${a.pct.toFixed(1).replace('.', ',')}%)\n${a.league} · ${whenPL(a.dateMs)}`,
    tags: [a.up ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'],
    priority: a.th >= 80 ? 5 : a.th >= 50 ? 4 : 3,
    click: a.link
  };
}

export async function sendNtfy(cfg, msg, { dry = false } = {}) {
  const body = { topic: cfg.topic, ...msg };
  if (dry || !cfg.topic) {
    console.log('[ntfy:dry]', JSON.stringify(body));
    return true;
  }
  try {
    const r = await fetch(cfg.server.replace(/\/$/, '') + '/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!r.ok) console.error('[ntfy] HTTP', r.status, await r.text());
    return r.ok;
  } catch (e) {
    console.error('[ntfy] błąd', e.message);
    return false;
  }
}
