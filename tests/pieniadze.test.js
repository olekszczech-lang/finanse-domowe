import test from 'node:test';
import assert from 'node:assert/strict';
import { grosze, kwotaTxt, saldo, filar, przelew, ruch } from '../js/pieniadze.js';

test('odczyt kwot', () => {
  const ok = { '84,20': 8420, '84.2': 8420, '1 234,56 zł': 123456, '1.234,56': 123456, '1.234': 123400, '0,07': 7, '-12,5': -1250, '12': 1200, '1\u00a0000': 100000, '-0': 0 };
  for (const [t, g] of Object.entries(ok)) assert.equal(grosze(t), g, t);
  for (const t of ['', 'abc', '1,234', '1,2,3', '12zl5', null]) assert.equal(grosze(t), null, String(t));
  assert.equal(kwotaTxt(-123456).replace(/\s/g, ' '), '−1 234,56 zł');
});

const konto = { id: 'k', saldo_startowe: 10000, data_salda: '2026-01-10' };
const t = (typ, kwota, o = {}) => ({ typ, kwota, konto_id: 'k', data: '2026-01-11', status: 'zapisana', ...o });

test('saldo liczy tylko ruchy po dniu salda, bez anulowanych', () => {
  assert.equal(saldo(konto, [t('wydatek', 2500), t('przychod', 100), t('wydatek', 999, { status: 'anulowana' }),
    t('wydatek', 999, { data: '2026-01-10' }), t('wydatek', 999, { konto_id: 'inne' })]), 7600);
  assert.throws(() => ruch(t('nieznany', 1)));
});

test('przelew własny nie zmienia sumy i jest poza budżetem', () => {
  const p = przelew({ z: 'k', na: 'karta', kwota: 3000, data: '2026-01-11' });
  assert.equal(saldo(konto, p), 7000);
  assert.equal(saldo({ id: 'karta' }, p), 3000);
  assert.equal(p[0].id_pary, p[1].id_pary);
  assert.deepEqual(p.map(x => filar(x, new Map())), [null, null]);
  assert.throws(() => przelew({ z: 'k', na: 'k', kwota: 1, data: '' }));
  assert.throws(() => przelew({ z: 'k', na: 'b', kwota: 1.5, data: '' }));
});

test('filar bierze się z kategorii głównej, a pożyczka jest poza 50/30/20', () => {
  const kat = new Map([['jedzenie', { id: 'jedzenie', grupa: 'potrzeby' }], ['obiady', { id: 'obiady', rodzic_id: 'jedzenie' }]]);
  assert.equal(filar(t('wydatek', 1, { kategoria_id: 'obiady' }), kat), 'potrzeby');
  assert.equal(filar(t('wydatek', 1, { kategoria_id: 'obiady', filar: 'zachcianki' }), kat), 'zachcianki');
  assert.equal(filar(t('pozyczka-udzielona', 1, { kategoria_id: 'obiady' }), kat), null);
  assert.equal(filar(t('wydatek', 1), kat), null);
});
