import test from 'node:test';
import assert from 'node:assert/strict';
import { wydziel, noweSubkonto } from '../js/subkonta.js';
import { rozbierz } from '../js/transakcje.js';
import { rodzajKonta, zmianaRodzaju } from '../js/oszczednosci.js';

test('subkonto przejmuje wpisy i saldo, a operacje krypto idą do konta głównego', () => {
  const k = { id: 'okx', nazwa: 'OKX', waluta: 'PLN', saldo_startowe: 5000, wlasciciel_id: 'wspolne', do_wydania: true, kolejnosc: 5 };
  const operacje = [{ id: 'a', rodzaj: 'kupno', konto_id: 'okx' }, { id: 'b', rodzaj: 'platnosc', konto_id: 'okx' }, { id: 'c', rodzaj: 'przeniesienie', konto_id: 'bybit', konto_za_id: 'okx' }, { id: 'd', rodzaj: 'kupno', konto_id: 'bybit' }];
  const [glowne, pay, ...reszta] = wydziel(k, 'Pay', { id: 'nowe', dzis: '2026-01-10', operacje });
  assert.deepEqual([glowne.id, glowne.pola.nazwa, glowne.pola.saldo_startowe, glowne.pola.do_wydania], ['nowe', 'OKX', 0, false]);
  assert.deepEqual([pay.id, pay.pola], ['okx', { nazwa: 'OKX Pay', nadrzedne_id: 'nowe', kolejnosc: 5.5 }]);
  assert.deepEqual(reszta.map(z => [z.id, z.pola]), [['a', { konto_id: 'nowe' }], ['c', { konto_za_id: 'nowe' }]]);
});

test('szybkie pole: nazwa konta głównego wskazuje subkonto do wydatków', () => {
  const konta = [{ id: 'g', nazwa: 'OKX' }, { id: 'pay', nazwa: 'OKX Pay', nadrzedne_id: 'g' }, { id: 'a', nazwa: 'Allegro Pay' }];
  const r = rozbierz('kawa 12 okx', konta, []);
  assert.deepEqual([r.konto_id, r.nazwa], ['pay', 'Kawa']);
});

test('rodzaj konta: termin to oszczędności poza kwotą do wydania, a wybór można cofnąć i przełączyć osobno', () => {
  const zmien = (k, h) => ({ ...k, ...zmianaRodzaju(k, h) }), zwykle = { do_wydania: true }, krotkie = zmien(zwykle, 'krotko');
  assert.deepEqual(krotkie, { do_wydania: false, oszczednosci: true, horyzont: 'krotko' });
  assert.deepEqual(zmien(krotkie, 'biezace'), { do_wydania: true, oszczednosci: false, horyzont: 'biezace' });
  assert.equal(zmien({ ...krotkie, do_wydania: true }, 'srednio').do_wydania, true);
  assert.equal(zmien({ do_wydania: false }, 'biezace').do_wydania, false);
  assert.deepEqual([{}, krotkie, { oszczednosci: true }, { oszczednosci: true, horyzont: 'biezace' }].map(rodzajKonta), ['biezace', 'krotko', '', '']);
});

test('nowe subkonto zaczyna od zera, a nazwa banku dalej wskazuje konto do wydania', () => {
  const k = { id: 'b', nazwa: 'Erste', saldo_startowe: 5000, wlasciciel_id: 'wspolne', do_wydania: true, kolejnosc: 1 };
  const { pola } = noweSubkonto(k, 'krótki termin', { dzis: '2026-01-10', ile: 0, pola: zmianaRodzaju({}, 'krotko') });
  assert.deepEqual([pola.nazwa, pola.nadrzedne_id, pola.saldo_startowe, pola.do_wydania, pola.horyzont, pola.wlasciciel_id], ['Erste krótki termin', 'b', 0, false, 'krotko', 'wspolne']);
  const gdzie = (tekst, ...inne) => rozbierz(tekst, [{ id: 's', ...pola }, k, ...inne], []).konto_id;
  assert.equal(gdzie('kawa 12 erste'), 'b');
  assert.equal(gdzie('kawa 12 revolut', { id: 'rs', nazwa: 'Revolut średni', oszczednosci: true }, { id: 'r', nazwa: 'Revolut', do_wydania: true }), 'r');
  assert.equal(rozbierz('kawa 12 erste', [{ id: 's', ...pola, oszczednosci: false, do_wydania: true }, k], []).konto_id, 'b');
});
