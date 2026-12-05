// Odczyt meczów z HTML strony ligi Betclic (Angular SSR -> <script id="ng-state">).
// Port 1:1 z extension/background.js (sprawdzone na prawdziwych danych 2026-12-05).

export function extractMatches(html) {
  const m = html.match(/<script[^>]*id="ng-state"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error('Brak danych ng-state na stronie (zmiana strony albo blokada)');
  let st;
  try {
    st = JSON.parse(m[1]);
  } catch {
    st = JSON.parse(
      m[1].replace(/&q;/g, '"').replace(/&l;/g, '<').replace(/&g;/g, '>').replace(/&s;/g, "'").replace(/&a;/g, '&')
    );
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
