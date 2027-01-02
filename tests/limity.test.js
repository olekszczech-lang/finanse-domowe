import test from 'node:test';
import assert from 'node:assert/strict';
import { limitW, stanLimitow, terminyLimitow, raport, ponadLimit, historia, propozycje, czesteKonto } from '../js/limity.js';
import { bilansPlanu } from '../js/analiza.js';
import { budzet } from '../js/budzet.js';
import { wystapienia } from '../js/planowane.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const t = (data, kwota, kategoria_id, o = {}) => ({ typ: 'wydatek', kwota, kategoria_id, konto_id: 'k', data, status: 'zapisana', ...o });
const limit = (kategoria_id, od, kwota, o = {}) => ({ kategoria_id, od, kwota, z_konta_id: 'k', status: 'zapisana', ...o });
const PLAN = [{ id: 'bilet', nazwa: 'Bilet', typ: 'wydatek', kwota: 10000, kategoria_id: 'bilety', konto_id: 'k', termin: '2026-01-20', powtarzanie: 'miesiac', status: 'aktywna' }, { id: 'rata', typ: 'splata-oddana', kwota: 5000, konto_id: 'k', termin: '2026-01-05', powtarzanie: 'miesiac', status: 'aktywna' }];
const dane = ({ planowane = PLAN, transakcje = [], doDnia = '2026-12-31', ...o } = {}) => ({
  kategorie: mapa([{ id: 'jedzenie', nazwa: 'Jedzenie', grupa: 'potrzeby' }, { id: 'auto', nazwa: 'Auto', grupa: 'potrzeby' }, { id: 'paliwo', nazwa: 'Paliwo', rodzic_id: 'auto' }, { id: 'bilety', nazwa: 'Bilety', rodzic_id: 'auto' }, { id: 'kino', nazwa: 'Kino', grupa: 'zachcianki' }]),
  konta: mapa([{ id: 'k' }, { id: 'eur', waluta: 'EUR' }, { id: 'd', wlasciciel_id: 'dz' }]), osoby: mapa([{ id: 'dz', rola: 'dziecko' }]), kursy: { EUR: 4 }, dzis: '2026-01-11', limity: [], planowane, transakcje, terminy: wystapienia(planowane, [], transakcje, doDnia), ...o });

test('zmiana limitu działa od swojego miesiąca, a wcześniejsze zostają', () => {
  const k = { id: 'auto', kwota_limitu: 100 }, l = [limit('auto', '2026-02', 300), limit('auto', '2026-04', null), limit('auto', '2026-03', 999, { status: 'anulowana' }), limit('kino', '2026-01', 7)];
  assert.deepEqual(['2026-01', '2026-02', '2026-03', '2026-05'].map(m => limitW(k, m, l).kwota), [100, 300, 300, 0]);
});

test('reszta limitu pomija zakupy i płatności, które już są w planie', () => {
  const d = dane({ limity: [limit('auto', '2026-01', 50000), limit('paliwo', '2026-01', 40000)], transakcje: [t('2026-01-03', 15000, 'paliwo'), t('2026-01-04', 900, 'paliwo', { filar: 'zachcianki' }), t('2026-01-04', 900, 'paliwo', { konto_id: 'd' })] });
  assert.deepEqual(stanLimitow('2026-01', d).map(x => [x.k.id, x.wydane, x.otwarte, x.zostalo]), [['auto', 15000, 10000, 25000]]);
  const zaplacony = [...d.transakcje, t('2026-01-10', 10000, 'bilety', { planowana_id: 'bilet', planowany_termin: '2026-01-20' })];
  assert.equal(stanLimitow('2026-01', dane({ limity: d.limity, transakcje: zaplacony }))[0].zostalo, 25000);
  assert.deepEqual(stanLimitow('2026-01', { ...d, limity: [limit('paliwo', '2026-01', 40000)] }).map(x => [x.k.id, x.zostalo]), [['paliwo', 25000]]);
  assert.equal(stanLimitow('2026-01', { ...d, limity: [limit('paliwo', '2026-01', 100)] })[0].zostalo, 0);
});

test('terminy limitów: część miesiąca, następne miesiące i waluta konta', () => {
  const d = dane({ limity: [limit('jedzenie', '2026-01', 31000)], transakcje: [t('2026-01-02', 10000, 'jedzenie')] });
  assert.deepEqual(terminyLimitow('2026-01-17', d).map(x => [x.kiedy, x.zostalo, x.czesc]), [['2026-01-17', 7000, true]]);
  assert.deepEqual(terminyLimitow('2026-02-28', d).map(x => [x.kiedy, x.zostalo]), [['2026-01-31', 21000], ['2026-02-28', 31000]]);
  assert.deepEqual(terminyLimitow('2026-01-31', { ...d, limity: [limit('jedzenie', '2026-01', 31000, { z_konta_id: 'eur' })] }).map(x => [x.p.konto_id, x.zostalo]), [['eur', 5250]]);
  assert.deepEqual(terminyLimitow('2026-01-31', { ...d, kursy: {}, limity: [limit('jedzenie', '2026-01', 31000, { z_konta_id: 'eur' })] }).map(x => [x.p.konto_id, x.zostalo]), [[null, 21000]]);
  const s = bilansPlanu(terminyLimitow('2026-01-31', d), d.dzis, w => w.zostalo);
  assert.deepEqual([s.zaplata, s.zLimitow, s.bilans], [21000, 21000, -21000]);
});

test('raport porównuje limity i plan z wydatkami, a suma zgadza się z budżetem', () => {
  const transakcje = [t('2026-01-03', 45000, 'paliwo'), t('2026-01-20', 12000, 'bilety', { planowana_id: 'bilet', planowany_termin: '2026-01-20' }), t('2026-01-05', 5000, null, { typ: 'splata-oddana', planowana_id: 'rata', planowany_termin: '2026-01-05' }), t('2026-01-06', 700, 'kino'), t('2026-01-07', 50, null), t('2026-01-08', 30, 'jedzenie', { filar: 'zachcianki' })];
  const d = dane({ dzis: '2026-02-03', limity: [limit('paliwo', '2026-01', 40000)], transakcje }), r = raport('2026-01', d);
  assert.deepEqual([r.plan, r.wydane, r.pozaPlanem], [55000, 62780, 780]);
  assert.deepEqual(r.wiersze[0], { id: 'auto', plan: 50000, wydane: 57000, limit: false, pod: [{ id: 'paliwo', plan: 40000, wydane: 45000, limit: true, pod: [] }, { id: 'bilety', plan: 10000, wydane: 12000, limit: false, pod: [] }] });
  assert.deepEqual(ponadLimit(r).map(x => x.id), ['paliwo']);
  assert.equal(r.wydane, budzet('2026-01', { ...d, otwarte: [], podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 } }).wydatki);
});

test('propozycje biorą średnią z regularnych zakupów i pomijają same rachunki z planu', () => {
  const miesiace = ['2025-10', '2025-11', '2025-12'];
  const d = dane({ transakcje: [...miesiace.flatMap((m, i) => [t(m + '-05', 10000 + i * 1000, 'jedzenie'), t(m + '-06', 10000, 'bilety')]), t('2025-12-07', 9000, 'kino'), t('2025-12-08', 400, 'jedzenie', { konto_id: 'eur' })] }), h = historia('2026-01', d);
  assert.deepEqual(h.map(x => x.miesiac), miesiace);
  // (100 + 110 + 120 + 16 zł) / 3 = 115,33 → 120 zł
  assert.deepEqual(propozycje('2026-01', d, h).map(x => [x.k.id, x.kwota]), [['jedzenie', 12000]]);
  assert.deepEqual(propozycje('2026-01', { ...d, limity: [limit('jedzenie', '2026-01', 1)] }, h), []);
  assert.deepEqual([czesteKonto('jedzenie', '2025-10-01', new Set(['k', 'eur']), d), czesteKonto('jedzenie', '2025-10-01', new Set(['eur']), d), czesteKonto('kino', '2026-01-01', new Set(['k']), d)], ['k', 'eur', null]);
  assert.deepEqual(historia('2026-01', { ...d, transakcje: [] }), []);
});
