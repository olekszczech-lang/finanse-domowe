import test from 'node:test';
import assert from 'node:assert/strict';
import { serwer } from './arkusz-na-niby.js';

const z = (tabela, id, pola) => ({ tabela, id, pola });
const przygotowany = () => {
  const s = serwer(), { wlasciciel: A, partner: B } = s.tokeny;
  s.wywolaj(A, 'zapisz', { zmiany: [
    z('KONTA', 'k-moje', { nazwa: 'Moje', wlasciciel_id: 'osoba-1' }),
    z('KONTA', 'k-wsp', { nazwa: 'Wspólne', wlasciciel_id: 'wspolne' }),
    z('TRANSAKCJE', 't1', { konto_id: 'k-moje', kwota: 500, data: '2026-01-02' }),
    z('TRANSAKCJE', 't2', { konto_id: 'k-wsp', kwota: 700, data: '2026-01-02', nazwa: '=1+1' }),
  ] });
  return { s, A, B };
};
const idy = o => o.wiersze.map(w => w.dane.id).sort().join();

test('zły lub pusty token nic nie dostaje', () => {
  const { s } = przygotowany();
  for (const t of ['', undefined, null, 'zly']) assert.equal(s.wywolaj(t, 'pobierz').ok, false);
  assert.equal(JSON.parse(s.surowo('nie json')).ok, false);
});

test('tekst, data i kwota wracają bez zmian, a pobranie jest przyrostowe', () => {
  const { s, A } = przygotowany();
  const o = s.wywolaj(A, 'pobierz', { od: 0 });
  const t2 = o.wiersze.find(w => w.dane.id === 't2').dane;
  assert.deepEqual([t2.nazwa, t2.data, t2.kwota], ['=1+1', '2026-01-02', 700]);
  assert.equal(s.wywolaj(A, 'pobierz', { od: o.kursor }).wiersze.length, 0);
  s.wywolaj(A, 'zapisz', { zmiany: [z('TRANSAKCJE', 't1', { kwota: 600 })] });
  const p = s.wywolaj(A, 'pobierz', { od: o.kursor });
  assert.equal(p.wiersze.length, 1);
  assert.deepEqual([p.wiersze[0].dane.kwota, p.wiersze[0].dane.data], [600, '2026-01-02'], 'zmiana jednego pola nie rusza reszty');
});

test('druga osoba nie widzi i nie zmieni kont właściciela', () => {
  const { s, A, B } = przygotowany();
  assert.equal(idy(s.wywolaj(B, 'pobierz')), 'k-wsp,t2');
  const { bledy } = s.wywolaj(B, 'zapisz', { zmiany: [
    z('KONTA', 'k-moje', { nazwa: 'x' }), z('TRANSAKCJE', 't1', { kwota: 1 }), z('TRANSAKCJE', 't2', { konto_id: 'k-moje' }),
    z('TRANSAKCJE', 't3', { konto_id: 'k-moje', kwota: 1 }), z('USTAWIENIA', 'partner_widzi_wszystko', { wartosc: 'true' }),
    z('OSOBY', 'osoba-1', { nazwa: 'x' }), z('USTAWIENIA', 'konto_domyslne:osoba-2', { wartosc: '"k-wsp"' }), z('TRANSAKCJE', 't2', { kwota: 800 }),
  ] });
  assert.equal(bledy.length, 6);
  const zakres = s.wywolaj(B, 'pobierz').zakres;
  s.wywolaj(A, 'zapisz', { zmiany: [z('USTAWIENIA', 'partner_widzi_wszystko', { wartosc: 'true' })] });
  const po = s.wywolaj(B, 'pobierz');
  assert.match(idy(po), /k-moje.*t1/);
  assert.notEqual(po.zakres, zakres, 'telefon musi wiedzieć, że ma pobrać wszystko od nowa');
});

test('wpis przeniesiony na ukryte konto znika drugiej osobie', () => {
  const { s, A, B } = przygotowany();
  const { kursor } = s.wywolaj(B, 'pobierz');
  s.wywolaj(A, 'zapisz', { zmiany: [z('TRANSAKCJE', 't2', { konto_id: 'k-moje' })] });
  assert.deepEqual(s.wywolaj(B, 'pobierz', { od: kursor }).ukryte, [{ tabela: 'TRANSAKCJE', id: 't2' }]);
});

test('złe dane są odrzucane pojedynczo, dobre z tej samej paczki przechodzą', () => {
  const { s, A } = przygotowany();
  const { bledy } = s.wywolaj(A, 'zapisz', { zmiany: [
    z('LOG', 'a', { x: 1 }), z('TRANSAKCJE', 'a b', { x: 1 }), z('TRANSAKCJE', 'a', { kwota: 1.5 }), z('TRANSAKCJE', 'a', { kwota: -1 }),
    z('TRANSAKCJE', 'a', { rew: 9 }), z('TRANSAKCJE', 'a', { x: { y: 1 } }), z('TRANSAKCJE', 'dobry', { kwota: 1 }),
  ] });
  assert.equal(bledy.length, 6);
  assert.match(idy(s.wywolaj(A, 'pobierz')), /dobry/);
});

test('karta rośnie ponad 1000 wierszy, a LOG pamięta poprzednią wartość', () => {
  const { s, A } = przygotowany();
  for (let p = 0; p < 6; p++) assert.equal(s.wywolaj(A, 'zapisz', { zmiany: Array.from({ length: 200 }, (_, i) => z('TRANSAKCJE', `d${p}-${i}`, { kwota: i })) }).ok, true);
  assert.equal(s.wywolaj(A, 'pobierz').wiersze.length, 1204);
  s.wywolaj(A, 'zapisz', { zmiany: [z('TRANSAKCJE', 't1', { kwota: 9 })] });
  assert.equal(s.ss.getSheetByName('LOG').k.at(-1)[4], '{"kwota":500}');
});

test('odtworzenie z kopii: nowy skrypt oddaje te same dane, ma nowe tokeny i liczy zmiany dalej', () => {
  const { s, A, B } = przygotowany(), przed = s.wywolaj(A, 'pobierz'), n = serwer();
  // Kopia Arkusza ma karty, ale nie właściwości skryptu.
  for (const k of [...n.ss.getSheets()]) n.ss.deleteSheet(k);
  for (const k of s.ss.getSheets()) n.ss.insertSheet(k.nazwa).k = structuredClone(k.k);
  n.wlasc.clear();
  n.g.przygotuj();
  const A2 = n.wlasc.get('TOKEN_osoba-1'), po = n.wywolaj(A2, 'pobierz');
  assert.deepEqual(po.wiersze, przed.wiersze);
  assert.equal(n.wywolaj(A, 'pobierz').ok, false, 'stary token nie działa');
  assert.equal(idy(n.wywolaj(n.wlasc.get('TOKEN_osoba-2'), 'pobierz')), idy(s.wywolaj(B, 'pobierz')), 'druga osoba nadal nie widzi kont właściciela');
  assert.equal(n.wywolaj(A2, 'pobierz', { od: po.kursor }).wiersze.length, 0);
  n.wywolaj(A2, 'zapisz', { zmiany: [z('TRANSAKCJE', 't1', { kwota: 1 })] });
  assert.equal(idy(n.wywolaj(A2, 'pobierz', { od: po.kursor })), 't1');
});

test('wyciągi z Dysku: tylko właściciel i tylko pliki wyglądające na wyciąg', () => {
  const s = serwer(), plik = (id, nazwa, dzien) => ({ getId: () => id, getName: () => nazwa, getLastUpdated: () => new Date(dzien), getSize: () => 3, getBlob: () => ({ getBytes: () => Buffer.from('a,b') }) });
  const lista = l => { const x = [...l]; return { hasNext: () => x.length > 0, next: () => x.shift() }; };
  const folder = [plik('1', 'konto.csv', '2027-01-01'), plik('2', 'umowa.pdf', '2027-01-03'), plik('3', 'card-stmt-monthly-x-202612.pdf', '2027-01-02'), plik('4', 'Wycia\u0328g grudzien\u0301.pdf', '2026-12-31'), plik('7', 'historia_2027-01-01_0000.pdf', '2026-12-30'), plik('5', 'paragon.jpg', '2027-01-04')];
  s.g.DriveApp.searchFolders = () => lista([{ searchFiles: () => lista(folder) }]);
  s.dysk.push(plik('6', 'poza-folderem.csv', '2027-01-05'));
  const w = s.tokeny.wlasciciel;
  assert.deepEqual(s.wywolaj(w, 'wyciagi').pliki.map(f => f.id), ['3', '1', '4', '7']);
  assert.equal(s.wywolaj(w, 'wyciagi', { id: '1' }).tresc, Buffer.from('a,b').toString('base64'));
  for (const id of ['2', '6']) assert.equal(s.wywolaj(w, 'wyciagi', { id }).ok, false, 'innego pliku z Dysku nie odda');
  assert.equal(s.wywolaj(s.tokeny.partner, 'wyciagi').ok, false);
});
