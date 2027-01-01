import test from 'node:test';
import assert from 'node:assert/strict';
import { sprawdzDowody, bezDowodu } from '../js/dowody.js';
import { zKarty } from '../js/krypto.js';
import { serwer } from './arkusz-na-niby.js';

const t = (id, data, pola) => ({ id, typ: 'wydatek', status: 'zapisana', konto_id: 'pay', data, kwota: 1000, nazwa: id, ...pola });
const sprawdz = (transakcje, { operacje = [], wyciagi = [], dowody = [] } = {}) =>
  sprawdzDowody({ operacje, platnosci: zKarty(transakcje, new Set(['pay']), new Map(), []).platnosci, wyciagi, dowody });
const wynik = lista => Object.fromEntries(lista.map(p => [p.klucz, p.dowod]));

test('płatność kartą potwierdza wyciąg z jej konta i okresu, paragon albo wgrany plik', () => {
  const wyciag = { status: 'zapisany', konto_id: 'pay', od: '2026-12-01', do: '2026-12-31' };
  const lista = [t('grudzien', '2026-12-31'), t('styczen', '2027-01-01'), t('paragon', '2026-11-02', { platnosc_id: 'paragon:1' }), t('plik', '2026-11-03'), t('import', '2026-11-04', { odcisk: 'okx|1' })];
  const w = sprawdz(lista, { wyciagi: [wyciag], dowody: [{ status: 'zapisany', wpis_id: 'plik' }, { status: 'anulowana', wpis_id: 'styczen' }] });
  assert.deepEqual(wynik(w), { grudzien: 'wyciag', styczen: '', paragon: 'paragon', plik: 'plik', import: '' });
  assert.equal(w.find(p => p.klucz === 'import').wWyciagu, true);
  assert.equal(wynik(sprawdz(lista, { wyciagi: [{ ...wyciag, status: 'pominieta' }] })).grudzien, '');
  assert.equal(wynik(sprawdz(lista, { wyciagi: [{ ...wyciag, konto_id: 'erste' }] })).grudzien, '');
});

test('wyciąg karty nie potwierdza kupna monet, nawet na tym samym koncie', () => {
  const operacje = [{ id: 'btc', rodzaj: 'kupno', konto_id: 'pay', data: '2026-12-10', kwota: 5000 }], okres = { status: 'zapisany', konto_id: 'pay', od: '2026-12-01', do: '2026-12-31' };
  assert.equal(wynik(sprawdz([], { operacje, wyciagi: [okres], dowody: [{ ...okres, co: 'karta', wpis_id: null }] })).btc, '');
  assert.equal(wynik(sprawdz([], { operacje, dowody: [{ ...okres, co: 'gielda', wpis_id: null }] })).btc, 'plik');
});

test('podzielony zakup to jedna płatność, a braki są w grupach miesiąca', () => {
  const lista = sprawdz([t('a', '2026-12-05', { platnosc_id: 'podzial:a' }), t('b', '2026-12-05', { platnosc_id: 'podzial:a', kwota: 500 }), t('c', '2026-12-06'), t('d', '2026-11-06')]);
  assert.deepEqual(bezDowodu(lista).map(g => [g.miesiac, g.pozycje.map(p => p.kwota)]), [['2026-12', [1000, 1500]], ['2026-11', [1000]]]);
  assert.equal(wynik(sprawdz([t('a', '2026-12-05', { platnosc_id: 'podzial:a' }), t('b', '2026-12-05', { platnosc_id: 'podzial:a' })], { dowody: [{ status: 'zapisany', wpis_id: 'b' }] })).a, 'plik');
});

test('kupno pobrane z OKX nie jest brakiem, a plik zastępuje dane z API', () => {
  const operacje = [{ id: 'okx:zlecenie:1', rodzaj: 'kupno', konto_id: 'okx', data: '2026-12-10', kwota: 5000 }, { id: 'reczne', rodzaj: 'kupno', konto_id: 'okx', data: '2026-12-11', kwota: 5000 }], lista = sprawdz([], { operacje });
  assert.deepEqual([bezDowodu(lista), bezDowodu(lista, 'api')].map(g => g.flatMap(x => x.pozycje.map(p => p.klucz))), [['reczne'], ['okx:zlecenie:1']]);
  const okres = { status: 'zapisany', co: 'gielda', konto_id: 'okx', od: '2026-12-01', do: '2026-12-31' };
  assert.deepEqual(wynik(sprawdz([], { operacje, dowody: [okres] })), { 'okx:zlecenie:1': 'plik', reczne: 'plik' });
});

test('screen z OKX potwierdza kupno tej samej monety i ilości, tylko na koncie OKX', () => {
  const o = (id, pola) => ({ id, rodzaj: 'kupno', konto_id: 'okx', data: '2026-12-10', moneta_id: 'bitcoin', ilosc: 0.01, kwota: 5000, ...pola });
  const lista = sprawdzDowody({ platnosci: [], wyciagi: [], dowody: [], kontaOkx: new Set(['okx']), symbol: id => ({ bitcoin: 'BTC' })[id], screeny: [{ id: 's', data: '2026-12-11', symbol: 'BTC', ilosc: 0.01 }, { id: 's2', data: '2026-12-20', symbol: 'BTC' }],
    operacje: [o('zgodna'), o('inna-ilosc', { ilosc: 0.02 }), o('bybit', { konto_id: 'bybit' }), o('bez-ilosci', { data: '2026-12-20', ilosc: 1 }), o('obok', { data: '2026-12-21', ilosc: 1 })] });
  assert.deepEqual(wynik(lista), { zgodna: 'screen', 'inna-ilosc': '', bybit: '', 'bez-ilosci': 'screen', obok: '' });
});

const iter = l => { const k = [...l]; return { hasNext: () => k.length > 0, next: () => k.shift() }; };
const folder = nazwa => ({ nazwa, foldery: [], pliki: [], getFoldersByName(n) { return iter(this.foldery.filter(f => f.nazwa === n)); }, createFolder(n) { const f = folder(n); this.foldery.push(f); return f; },
  getFilesByName(n) { return iter(this.pliki.filter(p => p.nazwa === n)); }, createFile(b) { const p = { nazwa: b.nazwa, typ: b.typ, getId: () => 'plik-' + b.nazwa.length, getSize: () => b.bajty.length }; this.pliki.push(p); return p; } });

test('serwer zapisuje dowód w folderze miesiąca, raz, i tylko właścicielowi', () => {
  const s = serwer(), glowny = folder('Paragony i wyciągi'), dane = { co: 'dowod', miesiac: '2026-12', nazwa: '2026-12 OKX/karta - card-stmt.PDF', tresc: Buffer.from('%PDF-').toString('base64') };
  s.g.DriveApp.searchFolders = () => iter([]);
  assert.match(s.wywolaj(s.tokeny.wlasciciel, 'krypto', dane).blad, /Nie ma na Dysku folderu/);
  s.g.DriveApp.searchFolders = () => iter([glowny]);
  const odp = s.wywolaj(s.tokeny.wlasciciel, 'krypto', dane);
  assert.equal(odp.nazwa, '2026-12 OKX karta - card-stmt.pdf');
  assert.equal(s.wywolaj(s.tokeny.wlasciciel, 'krypto', dane).id, odp.id);
  const miesiac = glowny.foldery[0].foldery[0].foldery[0];
  assert.deepEqual([glowny.foldery[0].nazwa, glowny.foldery[0].foldery[0].nazwa, miesiac.nazwa, miesiac.pliki.length, miesiac.pliki[0].typ], ['Dowody krypto', '2026', '12 grudzień', 1, 'application/pdf']);
  assert.equal(s.wywolaj(s.tokeny.partner, 'krypto', dane).ok, false);
  for (const zle of [{ nazwa: 'x.html' }, { nazwa: 'x.constructor' }, { miesiac: '../2026' }, { tresc: '' }]) assert.equal(s.wywolaj(s.tokeny.wlasciciel, 'krypto', { ...dane, ...zle }).ok, false);
});
