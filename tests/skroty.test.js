import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const plik = p => new URL('../' + p, import.meta.url), tekst = p => readFileSync(plik(p), 'utf8');

test('skróty z ikony aplikacji otwierają istniejący rodzaj wpisu i mają ikony', () => {
  const skrot = new RegExp(/const SKROT = \/(.+)\/;/.exec(tekst('js/ekrany/dodaj.js'))[1]), { shortcuts } = JSON.parse(tekst('manifest.webmanifest'));
  assert.equal(shortcuts.length, 3); // Android pokazuje najwyżej trzy
  for (const { url, icons } of shortcuts) assert.ok(url.startsWith('./#') && skrot.test(url.slice(2)) && existsSync(plik(icons[0].src)) && tekst('sw.js').includes(icons[0].src), url);
});
