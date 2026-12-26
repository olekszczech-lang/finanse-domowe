import test from 'node:test';
import assert from 'node:assert/strict';
import { doSkopiowania } from '../js/zgloszenia.js';
import { serwer } from './arkusz-na-niby.js';

const zgloszenie = { rodzaj: 'problem', ekran: 'budzet', tresc: '=Limit znika\npo odświeżeniu', status: 'nowe', osoba_id: 'osoba-2', wersja: '1.2.3', urzadzenie: 'iPhone', dodano: '2026-01-02T10:00:00.000Z' };

test('tekst do skopiowania ma treść, ekran i wersję, a nie ma osoby', () => {
  const t = doSkopiowania([zgloszenie, { ...zgloszenie, rodzaj: 'pomysl', wersja: undefined, tresc: 'Drugie' }], id => ({ budzet: 'Budżet' })[id]);
  assert.match(t, /1\. Problem, Budżet, 2026-01-02, wersja 1\.2\.3, iPhone\n=Limit znika\npo odświeżeniu\n\n2\. Pomysł, Budżet, 2026-01-02, iPhone\nDrugie$/);
  assert.doesNotMatch(t, /osoba-2/);
});

test('zgłoszenie drugiej osoby widzi właściciel, a odpowiedź wraca do niej', () => {
  const s = serwer(), { wlasciciel, partner } = s.tokeny;
  const zapisz = (token, pola) => assert.deepEqual(s.wywolaj(token, 'zapisz', { zmiany: [{ tabela: 'ZGLOSZENIA', id: 'z1', pola }] }).bledy, []);
  const wiersz = token => s.wywolaj(token, 'pobierz', { od: 0 }).wiersze.find(w => w.tabela === 'ZGLOSZENIA').dane;
  zapisz(partner, zgloszenie);
  assert.equal(wiersz(wlasciciel).tresc, zgloszenie.tresc);
  zapisz(wlasciciel, { status: 'zrobione' });
  assert.equal(wiersz(partner).status, 'zrobione');
});
