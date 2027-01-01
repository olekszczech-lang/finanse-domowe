import test from 'node:test';
import assert from 'node:assert/strict';
import { stanCelu } from '../js/cele.js';
import { budzet } from '../js/budzet.js';
import { przelew } from '../js/pieniadze.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const dane = {
  kategorie: mapa([{ id: 'kino', grupa: 'zachcianki' }, { id: 'lokata', grupa: 'majatek' }, { id: 'pensja', grupa: 'przychod' }]),
  konta: mapa([{ id: 'k' }, { id: 'o', oszczednosci: true, horyzont: 'dlugo' }, { id: 'eur', waluta: 'EUR' }]), osoby: new Map(),
};
const cel = { id: 'c', kwota_celu: 10000 };
const t = (typ, kwota, o = {}) => ({ typ, kwota, konto_id: 'k', data: '2026-01-10', status: 'zapisana', cel_id: 'c', ...o });

test('na cel na długi termin liczy się to samo, co w budżecie jako Majątek, i każda złotówka raz', () => {
  const [wyplyw, wplyw] = przelew({ z: 'k', na: 'o', kwota: 4000, data: '2026-01-10' });
  const transakcje = [{ ...wyplyw, filar: 'majatek', cel_id: 'c' }, wplyw, t('wydatek', 1000, { kategoria_id: 'lokata' }),
    t('wydatek', 3000, { kategoria_id: 'kino' }), t('przychod', 500, { kategoria_id: 'kino' }), t('przychod', 700, { kategoria_id: 'pensja' }),
    t('przelew-wyplyw', 9, { filar: 'majatek', status: 'anulowana' }), t('przelew-wyplyw', 9, { filar: 'majatek', konto_id: 'eur' })];
  const s = stanCelu(cel, transakcje, dane);
  assert.deepEqual([s.odlozone, s.wydane, s.zostalo, s.procent, s.wpisy.length, s.inneWaluty], [5000, 2500, 5000, 50, 6, 1]);
  const b = budzet('2026-01', { ...dane, transakcje, otwarte: [], podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 }, dochod: null, dzis: '2026-01-15' });
  assert.equal(b.odlozone, s.odlozone);
});

test('100% dopiero po odłożeniu całości, a nadwyżka nie daje ujemnej reszty', () => {
  const stan = kwota => { const s = stanCelu(cel, [t('przelew-wyplyw', kwota, { filar: 'majatek' })], dane); return [s.procent, s.zostalo]; };
  assert.deepEqual([stan(9999), stan(10000), stan(12000)], [[99, 1], [100, 0], [100, 0]]);
});
