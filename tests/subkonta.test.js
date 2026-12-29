import test from 'node:test';
import assert from 'node:assert/strict';
import { wydziel } from '../js/subkonta.js';
import { rozbierz } from '../js/transakcje.js';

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
