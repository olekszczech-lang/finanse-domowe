import test from 'node:test';
import assert from 'node:assert/strict';
import { analiza, analizaPlanu, idKategoriiPlanu, potrzebyKont, skadPrzelac, planKont, bilansPlanu, kartkaMiesiaca, poprzedni, odcinki, dobierzKrok, podzialka } from '../js/analiza.js';
import { budzet } from '../js/budzet.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const dane = {
  kategorie: mapa([{ id: 'jedzenie', grupa: 'potrzeby' }, { id: 'obiady', rodzic_id: 'jedzenie' }, { id: 'kino', grupa: 'zachcianki' }]),
  konta: mapa([{ id: 'k', do_wydania: true }, { id: 'o', oszczednosci: true, horyzont: 'dlugo' }, { id: 'eur', waluta: 'EUR' }, { id: 'd', wlasciciel_id: 'dz' }]), osoby: mapa([{ id: 'dz', rola: 'dziecko' }]),
};
const t = (typ, kwota, o = {}) => ({ typ, kwota, konto_id: 'k', data: '2026-01-10', status: 'zapisana', nazwa: 'Sklep', ...o });

test('analiza liczy to samo co budżet i zostawia pożyczki poza wydatkami', () => {
  const transakcje = [t('przychod', 9000), t('wydatek', 300, { kategoria_id: 'obiady' }), t('wydatek', 100, { kategoria_id: 'jedzenie', nazwa: 'sklep ' }), t('wydatek', 500, { kategoria_id: 'kino', data: '2026-01-31' }),
    t('przychod', 200, { kategoria_id: 'kino' }), t('wydatek', 7), t('splata-oddana', 40, { planowana_id: 'p' }), t('przelew-wyplyw', 60, { filar: 'majatek', id_pary: 'x' }), t('przelew-wplyw', 60, { konto_id: 'o', id_pary: 'x' }),
    t('pozyczka-udzielona', 80, { kategoria_id: 'kino', osoba_id: 'x' }), t('wydatek', 9, { konto_id: 'd' }), t('wydatek', 9, { konto_id: 'eur' }), t('wydatek', 9, { status: 'anulowana' }), t('wydatek', 9, { data: '2026-02-01' })];
  const a = analiza({ od: '2026-01-01', doDnia: '2026-01-31' }, { transakcje, ...dane });
  const b = budzet('2026-01', { transakcje, ...dane, otwarte: [], podzial: {}, dzis: '2026-03-01' });
  assert.deepEqual([a.wydatki, a.wplywy, a.odlozone, a.inneWaluty], [b.wydatki, b.wplywy, b.odlozone, b.inneWaluty]);
  assert.deepEqual([a.wydatki, a.dlaInnych, a.slupki.length, a.slupki[30].zachcianki], [747, 80, 31, 500]);
  const { kategorie } = a.strony.wydatki;
  assert.deepEqual(kategorie.get('jedzenie').pod, new Map([['obiady', 300], ['', 100]]));
  assert.equal(a.slupki.reduce((s, x) => s + x.wydatki, 0), a.wydatki);
  assert.equal([...kategorie.values()].reduce((s, x) => s + x.kwota, 0), a.wydatki);
  assert.deepEqual(['wpisy', 'kwota'].map(p => a.strony.wplywy.kategorie.get('bez')[p]), [[transakcje[0]], 9000]);
});

test('cashflow: wynik to zmiana pieniędzy domu, a rata z planu liczy się raz', () => {
  const transakcje = [t('przychod', 1000, { data: '2026-01-01' }), t('wydatek', 300, { data: '2026-01-02' }), t('przelew-wyplyw', 100, { filar: 'majatek' }), t('przelew-wyplyw', 77), t('przelew-wplyw', 77, { konto_id: 'o' }),
    t('pozyczka-udzielona', 200), t('splata-otrzymana', 50), t('splata-oddana', 40, { planowana_id: 'p' }), t('splata-oddana', 10), t('pozyczka-otrzymana', 9, { konto_id: 'd' }), t('pozyczka-otrzymana', 9, { konto_id: 'eur' })];
  const a = analiza({ od: '2026-01-01', doDnia: '2026-01-31' }, { transakcje, ...dane });
  assert.deepEqual([a.wplywy, a.wydatki, a.odlozone, a.pozyczki, a.wynik, a.inneWaluty], [1000, 340, 100, -160, 400, 1]);
  assert.deepEqual([a.slupki[0].narastajaco, a.slupki[1].wynik, a.slupki.at(-1).narastajaco], [1000, -300, 400]);
});

test('konta: dołożyć trzeba na najgorszy dzień, a nie na sam koniec', () => {
  const w = (typ, zostalo, kiedy, konto_id = 'k') => ({ kiedy, zostalo, p: { nazwa: 'x', typ, konto_id } });
  const [k, eur, bez, ...reszta] = potrzebyKont([w('przychod', 900, '2026-01-20'), w('wydatek', 500, '2026-01-20'), w('wydatek', 100, '2026-01-02'), w('przychod', 70, '2026-01-02'), w('wydatek', 300, '2026-01-25'), w('wydatek', 200, '2026-01-12', 'eur'), w('przychod', 5, '2026-01-20', 'o'), w('wydatek', 5, '2026-01-20', 'd'), w('wydatek', 6, '2026-01-20', 'brak'), w('wydatek', 5, '2026-03-01')],
    { dzis: '2026-01-10', doDnia: '2026-01-31', saldo: id => id === 'k' ? 350 : 200, ...dane });
  assert.deepEqual([k.id, k.zaplata, k.wplywy, k.jest, k.brakuje, k.kiedyBrak, k.terminy.length], ['k', 900, 900, 350, 250, '2026-01-20', 4]);
  assert.deepEqual([k.wolne, eur.wolne], [0, 0]);
  assert.deepEqual([eur.id, eur.brakuje, eur.kiedyBrak, bez.id, bez.jest, bez.zaplata, reszta.length], ['eur', 0, null, '', null, 6, 0]);
});

test('poprzedni okres ma te same dni, a pełny miesiąc porównuje się z pełnym', () => {
  const p = (od, doDnia, m) => Object.values(poprzedni({ od, doDnia }, m));
  assert.deepEqual(p('2026-12-01', '2026-12-26'), ['2026-11-01', '2026-11-26']);
  assert.deepEqual(p('2026-03-01', '2026-03-30'), ['2026-02-01', '2026-02-28']);
  assert.deepEqual(p('2026-02-01', '2026-02-28'), ['2026-01-01', '2026-01-31']);
  assert.deepEqual(p('2026-10-01', '2026-12-26'), ['2026-07-01', '2026-09-26']);
  assert.deepEqual(p('2026-01-01', '2026-03-10', 12), ['2025-01-01', '2025-03-10']);
  assert.deepEqual(p('2026-01-05', '2026-01-11'), ['2025-12-29', '2026-01-04']);
});

test('odcinki pokrywają cały okres bez dziur, także na przełomie roku', () => {
  assert.deepEqual(odcinki({ od: '2026-12-26', doDnia: '2027-01-05' }, 'tydzien'), [{ od: '2026-12-26', doDnia: '2026-12-27' }, { od: '2026-12-28', doDnia: '2027-01-03' }, { od: '2027-01-04', doDnia: '2027-01-05' }]);
  assert.deepEqual(odcinki({ od: '2025-11-15', doDnia: '2026-01-02' }, 'kwartal'), [{ od: '2025-11-15', doDnia: '2025-12-31' }, { od: '2026-01-01', doDnia: '2026-01-02' }]);
  assert.deepEqual([['2026-01-01', '2026-01-31'], ['2026-07-01', '2026-09-30'], ['2025-01-01', '2026-12-31'], ['2024-01-01', '2026-12-31']].map(([od, doDnia]) => dobierzKrok({ od, doDnia })), ['dzien', 'tydzien', 'miesiac', 'kwartal']);
});

test('plan: zaległe schodzą dziś, spóźniony wpływ nie poprawia stanu konta', () => {
  const w = (typ, zostalo, kiedy, konto_id = 'k') => ({ kiedy, zostalo, p: { id: typ + kiedy, nazwa: 'Czynsz', typ, konto_id } });
  const a = analizaPlanu([w('wydatek', 100, '2026-01-02'), w('przychod', 900, '2026-01-03'), w('wydatek', 300, '2026-01-12'), w('przychod', 500, '2026-01-20'), w('splata-oddana', 50, '2026-01-20', 'o'), w('wydatek', 5, '2026-01-20', 'eur'), w('przychod', 5, '2026-01-20', 'd'), w('wydatek', 5, '2026-03-01')],
    { dzis: '2026-01-10', doDnia: '2026-01-31', naKontach: 350, ...dane });
  assert.equal(idKategoriiPlanu({ typ: 'przelew-wyplyw', konto_do_id: 'ap' }, dane.kategorie), 'odroczone');
  assert.deepEqual([a.wydatki, a.wplywy, a.zalegle, a.spoznione, a.inneWaluty], [450, 500, 100, 900, 1]);
  assert.deepEqual([a.stan[0].kwota, a.stan[2].kwota, a.stan.at(-1).kwota, a.stan.length], [250, -50, 450, 22]);
  assert.deepEqual([a.kategorie.get('bez').kwota, a.kategorie.get('raty').kwota, a.kategorie.get('bez').terminy.length, a.slupki[0].wydatki], [400, 50, 2, 100]);
});

test('oś ma okrągłe wartości, zero i mieści dane', () => {
  assert.deepEqual(podzialka(0, 0), [0, 50]);
  for (const [min, max] of [[0, 123456], [-4321, 98765], [-900, 0]]) {
    const p = podzialka(min, max);
    assert.ok(p[0] <= min && p.at(-1) >= max && p.includes(0) && p.length <= 7, String(p));
  }
});

test('skadPrzelac: bierze tylko wolne pieniądze w tej samej walucie i nie liczy ich dwa razy', () => {
  const k = (id, wolne, brakuje = 0, waluta = 'PLN') => ({ id, waluta, wolne, brakuje });
  const w = skadPrzelac([k('a', 0, 70), k('b', 0, 50), k('c', 60), k('d', 40), k('e', 900, 0, 'EUR')]);
  assert.deepEqual([...w], [['a', { z: [{ id: 'c', kwota: 60 }, { id: 'd', kwota: 10 }], brakuje: 0 }], ['b', { z: [{ id: 'd', kwota: 30 }], brakuje: 20 }]]);
});

test('bilansPlanu: wpływy minus płatności, zaległe wliczone, bez kursu osobno', () => {
  const w = (typ, zostalo, kiedy) => ({ p: { typ }, zostalo, kiedy });
  const lista = [w('wydatek', 30000, '2026-01-01'), w('wydatek', 10000, '2026-01-10'), w('przychod', 15000, '2026-01-05'), w('wydatek', null, '2026-01-10')];
  assert.deepEqual(bilansPlanu(lista, '2026-01-10', x => x.zostalo), { zaplata: 40000, zaplataPo: 30000, zLimitow: 0, wplywy: 15000, wplywyPo: 15000, bezKursu: 1, bilans: -25000 });
});

test('planKont: okres razem z zaległymi, obce konta pod pustym kluczem', () => {
  const w = (typ, kiedy, konto_id = 'k') => ({ kiedy, zostalo: 1, p: { typ, konto_id } }), ile = m => [...m].map(([id, x]) => [id, x.zaplata.length, x.wplywy.length]);
  const lista = [w('wydatek', '2026-01-02'), w('przychod', '2026-01-02'), w('wydatek', '2026-01-15'), w('wydatek', '2026-02-03'), w('przychod', '2026-02-04'), w('wydatek', '2026-02-05', 'obce'), w('wydatek', '2026-03-01')];
  assert.deepEqual(ile(planKont(lista, { od: '2026-02-01', doDnia: '2026-02-28' }, '2026-01-10', ['k', 'o'])), [['k', 2, 2], ['o', 0, 0], ['', 1, 0]]);
  assert.deepEqual(ile(planKont(lista, { doDnia: '2026-01-20' }, '2026-01-10', ['k'])), [['k', 2, 1]]);
});

test('kartkaMiesiaca zaczyna tydzień w poniedziałek i zna rok przestępny', () => {
  const k = m => { const { puste, dni } = kartkaMiesiaca(m); return [puste, dni[0], dni.at(-1)]; };
  assert.deepEqual([k('2027-01'), k('2027-02'), k('2027-08'), k('2028-02')], [[4, '2027-01-01', '2027-01-31'], [0, '2027-02-01', '2027-02-28'], [6, '2027-08-01', '2027-08-31'], [1, '2028-02-01', '2028-02-29']]);
});
