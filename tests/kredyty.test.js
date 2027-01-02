import test from 'node:test';
import assert from 'node:assert/strict';
import { rataRowna, reszta, kapital, procent } from '../js/kredyty.js';

test('rata równa spłaca kredyt w podanej liczbie rat', () => {
  assert.equal(rataRowna(10000000, 6, 360), 59956);
  assert.equal(reszta(10000000, 6, 59956).raty, 360);
  assert.deepEqual(reszta(30000, 0, rataRowna(30000, 0, 3)), { raty: 3, odsetki: 0 });
  assert.equal(reszta(10000000, 6, 50000), null, 'rata nie pokrywa odsetek');
});

test('kapitał: odsetki raz na termin, nadpłata w całości, wpisy sprzed stanu się nie liczą', () => {
  const k = { id: 'k', kwota: 100000, data_stanu: '2026-01-01', oprocentowanie: 12 }, plan = [{ id: 'p', kredyt_id: 'k' }, { id: 'q', kredyt_id: 'inny' }];
  const rata = (kwota, data, termin, r) => ({ planowana_id: 'p', planowany_termin: termin, kwota, data, ...r });
  assert.equal(kapital(k, plan, [rata(6000, '2026-02-01', '2026-02-01'), rata(5000, '2026-02-03', '2026-02-01')]), 90000);
  assert.equal(kapital(k, plan, [{ kredyt_id: 'k', kwota: 40000, data: '2026-01-15' }, rata(10600, '2026-02-01', '2026-02-01')]), 50000);
  assert.equal(kapital(k, plan, [rata(11000, '2026-01-01', '2026-01-01'), rata(11000, '2026-02-01', '2026-02-01', { status: 'anulowana' }), rata(9, '2026-02-01', '2026-02-01', { planowana_id: 'q' })]), 100000);
});

test('kapitał: w dniu stanu liczą się tylko wpłaty zapisane po nim', () => {
  const k = { id: 'k', kwota: 1000, data_stanu: '2026-01-05', stan_czas: '2026-01-05T10:00:00.000Z', oprocentowanie: 0 }, w = (godz, r) => ({ kredyt_id: 'k', kwota: 100, data: '2026-01-05', dodano: `2026-01-05T${godz}:00:00.000Z`, ...r });
  assert.equal(kapital(k, [], [w('09'), w('11'), w('12', { import_id: 'i' })]), 900);
  assert.equal(kapital({ ...k, stan_czas: null }, [], [w('11')]), 1000);
});

test('procent z polskim zapisem', () => assert.deepEqual(['7,25%', '0', ' 12.5 ', 'x', ''].map(procent), [7.25, 0, 12.5, null, null]));

test('rata z dwóch kont: odsetki z jednego terminu liczą się raz', () => {
  const k = { id: 'k', kwota: 100000, data_stanu: '2026-01-01', oprocentowanie: 12 }, plan = [{ id: 'p', kredyt_id: 'k' }, { id: 'r', kredyt_id: 'k' }];
  assert.equal(kapital(k, plan, ['p', 'r'].map(planowana_id => ({ planowana_id, planowany_termin: '2026-02-01', data: '2026-02-01', kwota: 5500 }))), 90000);
});
