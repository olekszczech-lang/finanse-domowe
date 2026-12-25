import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

const korzen = new URL('../', import.meta.url);
test('sw.js zna każdy plik aplikacji i żaden nie jest zmyślony', () => {
  const pliki = readFileSync(new URL('sw.js', korzen), 'utf8').match(/PLIKI = \[([^\]]+)\]/)[1].match(/'[^']+'/g).map(p => p.slice(1, -1));
  for (const p of pliki) assert.ok(existsSync(new URL(p, korzen)), 'brak pliku ' + p);
  for (const k of ['js', 'css', 'fonts', 'icons'])
    for (const p of readdirSync(new URL(k, korzen), { recursive: true }))
      if (/\.\w+$/.test(p) && !p.endsWith('.txt')) assert.ok(pliki.includes(k + '/' + p.replaceAll('\\', '/')), 'dopisz do PLIKI: ' + k + '/' + p);
});
