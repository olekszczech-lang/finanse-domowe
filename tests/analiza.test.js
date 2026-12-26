import test from 'node:test';
import assert from 'node:assert/strict';
import { analiza, analizaPlanu, poprzedni, odcinki, dobierzKrok, podzialka } from '../js/analiza.js';
import { budzet } from '../js/budzet.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const dane = {
  kategorie: mapa([{ id: 'jedzenie', grupa: 'potrzeby' }, { id: 'obiady', rodzic_id: 'jedzenie' }, { id: 'kino', grupa: 'zachcianki' }]),
  konta: mapa([{ id: 'k', do_wydania: true }, { id: 'o' }, { id: 'eur', waluta: 'EUR' }, { id: 'd', wlasciciel_id: 'dz' }]), osoby: mapa([{ id: 'dz', rola: 'dziecko' }]),
};
const t = (typ, kwota, o = {}) => ({ typ, kwota, konto_id: 'k', data: '2026-01-10', status: 'zapisana', nazwa: 'Sklep', ...o });

test('analiza liczy to samo co budżet i zostawia pożyczki poza wydatkami', () => {
  const transakcje = [t('przychod', 9000), t('wydatek', 300, { kategoria_id: 'obiady' }), t('wydatek', 100, { kategoria_id: 'jedzenie', nazwa: 'sklep ' }), t('wydatek', 500, { kategoria_id: 'kino', data: '2026-01-31' }),
    t('przychod', 200, { kategoria_id: 'kino' }), t('wydatek', 7), t('splata-oddana', 40, { planowana_id: 'p' }), t('przelew-wyplyw', 60, { filar: 'majatek' }),
    t('pozyczka-udzielona', 80, { kategoria_id: 'kino', osoba_id: 'x' }), t('wydatek', 9, { konto_id: 'd' }), t('wydatek', 9, { konto_id: 'eur' }), t('wydatek', 9, { status: 'anulowana' }), t('wydatek', 9, { data: '2026-02-01' })];
  const a = analiza({ od: '2026-01-01', doDnia: '2026-01-31' }, { transakcje, ...dane });
  const b = budzet('2026-01', { transakcje, ...dane, otwarte: [], podzial: {}, dzis: '2026-03-01' });
  assert.deepEqual([a.wydatki, a.wplywy, a.odlozone, a.inneWaluty], [b.wydatki, b.wplywy, b.odlozone, b.inneWaluty]);
  assert.deepEqual([a.wydatki, a.dlaInnych, a.slupki.length, a.slupki[30].zachcianki], [747, 80, 31, 500]);
  assert.deepEqual(a.kategorie.get('jedzenie').pod, new Map([['obiady', 300], ['', 100]]));
  assert.equal(a.slupki.reduce((s, x) => s + x.wydatki, 0), a.wydatki);
  assert.equal([...a.kategorie.values()].reduce((s, x) => s + x.kwota, 0), a.wydatki);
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
  assert.deepEqual([a.wydatki, a.wplywy, a.zalegle, a.spoznione, a.inneWaluty], [450, 500, 100, 900, 1]);
  assert.deepEqual([a.stan[0].kwota, a.stan[2].kwota, a.stan.at(-1).kwota, a.stan.length], [250, -50, 450, 22]);
  assert.deepEqual([a.pozycje.get('czynsz').kwota, a.pozycje.get('czynsz').razy, a.slupki[0].wydatki], [450, 3, 100]);
});

test('oś ma okrągłe wartości, zero i mieści dane', () => {
  assert.deepEqual(podzialka(0, 0), [0, 50]);
  for (const [min, max] of [[0, 123456], [-4321, 98765], [-900, 0]]) {
    const p = podzialka(min, max);
    assert.ok(p[0] <= min && p.at(-1) >= max && p.includes(0) && p.length <= 7, String(p));
  }
});
