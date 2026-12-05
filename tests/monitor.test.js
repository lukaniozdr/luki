import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { extractMatches } from '../src/parse.js';
import { emptyState, processList, pruneStarted } from '../src/engine.js';
import { alertMessage } from '../src/notify.js';

const FIX = new URL('./fixtures/ligue1-2026-12-05.html', import.meta.url).pathname;
const URL_L1 = 'https://www.betclic.pl/pilka-nozna-sfootball/ligue-1-c4';
const NOW = Date.parse('2026-12-05T20:40:00Z');
const load = () => extractMatches(fs.readFileSync(FIX, 'utf8'));

test('parser: 16 meczów, deduplikacja matchInfo', () => {
  const list = load();
  assert.equal(list.length, 16);
  assert.equal(list.filter(m => m.isLive).length, 4);
});

test('mecze na żywo i rozpoczęte są pomijane', () => {
  const st = emptyState();
  const { upcoming } = processList(st, load(), URL_L1, NOW, [30, 50, 80]);
  assert.equal(upcoming, 12);
  assert.equal(Object.keys(st.matches).length, 12);
  assert.ok(!st.matches['1287941803495424'], 'Monaco – Angers (live) nie może być śledzone');
  // po starcie Troyes – Lyon (6.12 14:00 UTC) znika
  pruneStarted(st, Date.parse('2026-12-06T14:00:01Z'));
  assert.ok(!st.matches['1287942572113920']);
});

test('link do meczu i kurs bazowy', () => {
  const st = emptyState();
  processList(st, load(), URL_L1, NOW, [30, 50, 80]);
  const m = st.matches['1294286707519488'];
  assert.equal(m.name, 'Lorient – Lille');
  assert.deepEqual(m.base, [3.18, 3.1, 2.15]);
  assert.equal(m.link, URL_L1 + '/x-m1294286707519488');
});

test('progi: −32% i +55% dają alarmy 30% i 50%, bez powtórki', () => {
  const st = emptyState();
  const list = load();
  assert.equal(processList(st, list, URL_L1, NOW, [30, 50, 80]).alerts.length, 0);
  const L = list.find(m => m.name === 'Lorient - Lille');
  L.market.mainSelections[2].odds = +(2.15 * 1.55).toFixed(2); // 3.33
  const T = list.find(m => m.name === 'Troyes - Lyon');
  T.market.mainSelections[0].odds = +(3.65 * 0.68).toFixed(2); // 2.48
  const r2 = processList(st, list, URL_L1, NOW + 6e4, [30, 50, 80]).alerts;
  assert.deepEqual(r2.map(a => [a.name, a.lbl, a.th, a.up]).sort(), [['Lorient – Lille', '2', 50, true], ['Troyes – Lyon', '1', 30, false]]);
  assert.equal(processList(st, list, URL_L1, NOW + 12e4, [30, 50, 80]).alerts.length, 0, 'bez powtórki');
  assert.equal(st.history.length, 2);
  // spadek z powrotem poniżej progu i ponownie w górę – próg 50 już zgłoszony, brak alarmu
  L.market.mainSelections[2].odds = 2.5; processList(st, list, URL_L1, NOW + 18e4, [30, 50, 80]);
  L.market.mainSelections[2].odds = 3.4;
  assert.equal(processList(st, list, URL_L1, NOW + 24e4, [30, 50, 80]).alerts.length, 0);
  // +80% -> nowy alarm
  L.market.mainSelections[2].odds = 3.9;
  const r3 = processList(st, list, URL_L1, NOW + 30e4, [30, 50, 80]).alerts;
  assert.equal(r3.length, 1); assert.equal(r3[0].th, 80);
  const msg = alertMessage(r3[0]);
  assert.match(msg.title, /WZROST o 80%\+ · Lorient – Lille/);
  assert.match(msg.message, /Lille: 2,15 → 3,90 \(\+81,4%\)/);
  assert.equal(msg.priority, 5);
});

test('kursy poniżej 1,40 nie alarmują', () => {
  const st = emptyState();
  const list = load();
  processList(st, list, URL_L1, NOW, [30, 50, 80], 1.4);
  const P = list.find(m => m.name === 'Paris Saint-Germain - Paris FC');
  P.market.mainSelections[0].odds = 0.95; // 1,43 -> 0,95 (−33,6%) – poniżej minimum, bez alarmu
  assert.equal(processList(st, list, URL_L1, NOW + 6e4, [30, 50, 80], 1.4).alerts.length, 0);
  const L = list.find(m => m.name === 'Lorient - Lille');
  L.market.mainSelections[0].odds = 2.2; // 3,18 -> 2,20 (−30,8%) – powyżej minimum, alarm
  const a = processList(st, list, URL_L1, NOW + 12e4, [30, 50, 80], 1.4).alerts;
  assert.equal(a.length, 1); assert.equal(a[0].th, 30);
});

test('zawieszony kurs to nie zmiana', () => {
  const st = emptyState();
  const list = load();
  processList(st, list, URL_L1, NOW, [30]);
  const L = list.find(m => m.name === 'Lorient - Lille');
  L.market.mainSelections[0].status = 2;
  processList(st, list, URL_L1, NOW + 6e4, [30]);
  assert.equal(st.history.length, 0);
  assert.equal(st.matches['1294286707519488'].odds[0], 3.18);
});

test('main.js: pełny przebieg na fixture (dry-run) tworzy WYNIKI.md, state.json, historia.csv', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kursy-'));
  const run = () => execFileSync('node', ['src/main.js', '--dry', '--state', dir], {
    cwd: path.dirname(path.dirname(FIX.replace('/fixtures', ''))) ,
    env: { ...process.env, FIXTURE_HTML: FIX, NOW_MS: String(NOW) }, encoding: 'utf8'
  });
  const out1 = run();
  assert.match(out1, /Monitor kursów Betclic działa/);
  const md = fs.readFileSync(path.join(dir, 'WYNIKI.md'), 'utf8');
  assert.match(md, /Lorient – Lille/);
  assert.doesNotMatch(md, /Monaco – Angers/);
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'state.json'), 'utf8'));
  assert.equal(Object.keys(st.matches).length, 12);
  assert.ok(fs.readFileSync(path.join(dir, 'historia.csv'), 'utf8').startsWith('﻿czas;'));
  const out2 = run();
  assert.doesNotMatch(out2, /działa/, 'drugi przebieg bez powiadomienia startowego');
});
