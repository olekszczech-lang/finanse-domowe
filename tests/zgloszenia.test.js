import test from 'node:test';
import assert from 'node:assert/strict';
import { serwer } from './arkusz-na-niby.js';

const zgloszenie = { rodzaj: 'problem', ekran: 'budzet', tresc: '=Limit znika\npo odświeżeniu', status: 'nowe', osoba_id: 'osoba-2', wersja: '1.2.3', urzadzenie: 'iPhone', dodano: '2026-01-02T10:00:00.000Z' };

test('zgłoszenie drugiej osoby widzi właściciel, a odpowiedź wraca do niej', () => {
  const s = serwer(), { wlasciciel, partner } = s.tokeny;
  const zapisz = (token, pola) => assert.deepEqual(s.wywolaj(token, 'zapisz', { zmiany: [{ tabela: 'ZGLOSZENIA', id: 'z1', pola }] }).bledy, []);
  const wiersz = token => s.wywolaj(token, 'pobierz', { od: 0 }).wiersze.find(w => w.tabela === 'ZGLOSZENIA').dane;
  zapisz(partner, zgloszenie);
  assert.equal(wiersz(wlasciciel).tresc, zgloszenie.tresc);
  zapisz(wlasciciel, { status: 'zrobione', odpowiedz: 'Poprawione.' });
  assert.equal(wiersz(partner).odpowiedz, 'Poprawione.');
});

test('zrzut w czterech pełnych komórkach wraca bez zmian, a pusty znika', () => {
  const s = serwer(), t = s.tokeny.wlasciciel, czesc = '/9j+'.repeat(12000), pola = { czesc_1: czesc, czesc_2: czesc, czesc_3: czesc, czesc_4: czesc };
  const zapisz = p => assert.deepEqual(s.wywolaj(t, 'zapisz', { zmiany: [{ tabela: 'ZRZUTY', id: 'z1', pola: p }] }).bledy, []);
  const wiersz = () => s.wywolaj(t, 'pobierz', { od: 0 }).wiersze.find(w => w.tabela === 'ZRZUTY').dane;
  zapisz(pola);
  assert.equal(wiersz().czesc_4, czesc);
  zapisz(Object.fromEntries(Object.keys(pola).map(k => [k, null])));
  assert.equal(wiersz().czesc_1, undefined);
});

test('odznaczenie wpisane prosto w Arkuszu dociera do aplikacji dzięki wyższemu rew', () => {
  const s = serwer(), { wlasciciel, partner } = s.tokeny;
  s.wywolaj(partner, 'zapisz', { zmiany: [{ tabela: 'ZGLOSZENIA', id: 'z1', pola: zgloszenie }] });
  const od = s.wywolaj(partner, 'pobierz', { od: 0 }).kursor, karta = s.ss.getSheetByName('ZGLOSZENIA').k;
  const ustaw = (pole, v) => { karta[1][karta[0].indexOf(pole)] = v; };
  ustaw('status', 'zrobione');
  assert.equal(s.wywolaj(partner, 'pobierz', { od }).wiersze.length, 0);
  ustaw('rew', od + 10);
  assert.equal(s.wywolaj(partner, 'pobierz', { od }).wiersze[0].dane.status, 'zrobione');
  s.wywolaj(wlasciciel, 'zapisz', { zmiany: [{ tabela: 'ZGLOSZENIA', id: 'z1', pola: { status: 'nowe' } }] });
  assert.equal(s.wywolaj(partner, 'pobierz', { od }).wiersze[0].dane.status, 'nowe');
});
