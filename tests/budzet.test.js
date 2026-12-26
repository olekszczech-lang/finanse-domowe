import test from 'node:test';
import assert from 'node:assert/strict';
import { budzet, sasiedni } from '../js/budzet.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const dane = {
  kategorie: mapa([{ id: 'jedzenie', grupa: 'potrzeby' }, { id: 'obiady', rodzic_id: 'jedzenie' }, { id: 'kino', grupa: 'zachcianki' }, { id: 'pensja', grupa: 'przychod' }]),
  konta: mapa([{ id: 'k', waluta: 'PLN' }, { id: 'eur', waluta: 'EUR' }, { id: 'd', wlasciciel_id: 'dz' }]), osoby: mapa([{ id: 'dz', rola: 'dziecko' }]),
  podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 }, dochod: null, dzis: '2026-01-15', transakcje: [], otwarte: [],
};
const t = (typ, kwota, o = {}) => ({ typ, kwota, konto_id: 'k', data: '2026-01-10', status: 'zapisana', ...o });

test('budżet liczy każdą złotówkę raz i pomija to, co poza 50/30/20', () => {
  const b = budzet('2026-01', { ...dane, transakcje: [
    t('przychod', 100000), t('wydatek', 3000, { kategoria_id: 'obiady' }), t('wydatek', 500, { kategoria_id: 'jedzenie' }), t('wydatek', 700, { kategoria_id: 'jedzenie', filar: 'zachcianki' }),
    t('splata-oddana', 2000, { planowana_id: 'p' }), t('przelew-wyplyw', 4000, { filar: 'majatek' }), t('wydatek', 90),
    t('splata-oddana', 9), t('przelew-wyplyw', 9), t('przelew-wplyw', 9), t('pozyczka-udzielona', 9, { kategoria_id: 'kino' }), t('splata-otrzymana', 9),
    t('wydatek', 9, { kategoria_id: 'kino', status: 'anulowana' }), t('wydatek', 9, { kategoria_id: 'kino', data: '2025-12-31' }),
    t('wydatek', 9, { kategoria_id: 'kino', konto_id: 'd' }), t('przychod', 9, { konto_id: 'd' }), t('wydatek', 9, { kategoria_id: 'kino', konto_id: 'eur' }), t('przelew-wyplyw', 9, { konto_id: 'eur' }),
  ] });
  assert.deepEqual(b.filary.potrzeby, { wydane: 5500, plan: 0, limit: 50000, kategorie: new Map([['jedzenie', 3500], ['raty', 2000]]) });
  assert.deepEqual(b.filary.zachcianki, { wydane: 700, plan: 0, limit: 30000, kategorie: new Map([['jedzenie', 700]]) });
  assert.deepEqual([b.odlozone, b.bezKategorii, b.wydatki, b.wplywy, b.inneWaluty], [4000, 90, 6290, 100000, 1]);
});

test('plan dolicza się tylko do bieżącego miesiąca, razem z zaległościami', () => {
  const w = (typ, zostalo, kiedy, kategoria_id) => ({ kiedy, zostalo, p: { id: 'p', typ, kategoria_id, konto_id: 'k' } });
  const otwarte = [w('wydatek', 100, '2025-12-20', 'jedzenie'), w('splata-oddana', 50, '2026-01-31'), w('wydatek', 7, '2026-02-01', 'jedzenie'), w('przychod', 60000, '2026-01-28', 'pensja'), w('przychod', 7, '2025-12-28', 'pensja')];
  const transakcje = [t('przychod', 40000)], b = budzet('2026-01', { ...dane, transakcje, otwarte });
  assert.deepEqual([b.filary.potrzeby.plan, b.oczekiwane, b.podstawa, b.filary.majatek.limit], [150, 60000, 100000, 20000]);
  assert.equal(budzet('2026-01', { ...dane, transakcje, otwarte, dzis: '2026-02-01' }).podstawa, 40000);
  assert.equal(budzet('2026-01', { ...dane, transakcje, otwarte, dochod: 500 }).podstawa, 500);
});

test('wypłata z końca miesiąca może iść do następnego, a waluta liczy się po kursie', () => {
  const transakcje = [t('przychod', 1000, { data: '2025-12-30', nastepny_miesiac: true }), t('wydatek', 200, { kategoria_id: 'kino', konto_id: 'eur' })];
  const b = budzet('2026-01', { ...dane, transakcje, kursy: { EUR: 4.25 } });
  assert.deepEqual([b.wplywy, b.filary.zachcianki.wydane, b.inneWaluty], [1000, 850, 0]);
  assert.equal(budzet('2025-12', { ...dane, transakcje }).wplywy, 0);
});

test('zwrot za zakup zmniejsza wydatki, a nie powiększa dochodu', () => {
  const b = budzet('2026-01', { ...dane, transakcje: [t('przychod', 1000, { kategoria_id: 'pensja' }), t('wydatek', 500, { kategoria_id: 'kino' }), t('przychod', 200, { kategoria_id: 'kino' })] });
  assert.deepEqual([b.wplywy, b.filary.zachcianki.wydane, b.wydatki], [1000, 300, 300]);
});

test('sąsiedni miesiąc przechodzi przez rok', () => {
  assert.deepEqual([sasiedni('2026-01', -1), sasiedni('2025-12', 1)], ['2025-12', '2026-01']);
});
