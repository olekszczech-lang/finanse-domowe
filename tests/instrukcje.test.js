import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INSTRUKCJE } from '../js/instrukcje.js';

test('każdy ekran z menu ma instrukcję, a każda instrukcja ma treść', () => {
  const menu = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').match(/const MENU = \[([\s\S]*?)\n\];/)[1];
  const ekrany = [...menu.matchAll(/^\s*\['(\w+)'/gm)].map(m => m[1]).filter(id => id !== 'instrukcje');
  assert.ok(ekrany.length > 10);
  for (const id of [...ekrany, 'dodaj']) assert.ok(Object.hasOwn(INSTRUKCJE, id), 'dopisz instrukcję w js/instrukcje.js: ' + id);
  for (const [id, i] of Object.entries(INSTRUKCJE)) assert.ok(i.tytul && i.kroki.length && i.kroki.every(k => k.length === 2 && k.every(Boolean)), id);
});
