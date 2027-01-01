import test from 'node:test';
import assert from 'node:assert/strict';
import { harmonogram, doPol, stanSerii, planSerii, zmianySerii, zakresPlanu, odstepTxt, skonczona } from '../js/serie.js';
import { wystapienia } from '../js/planowane.js';

const dzis = '2026-03-10', p = { id: 's', nazwa: 'Rata', typ: 'wydatek', kwota: 10000, termin: '2026-01-15', powtarzanie: 'miesiac', co_ile: 1, konto_id: 'e', status: 'aktywna', tagi: 'x' };
const dane = (transakcje = [], wyjatki = []) => ({ transakcje, wyjatki, dzis }), wplata = (termin, kwota = 10000) => ({ planowana_id: 's', planowany_termin: termin, kwota });
const opis = { nazwa: 'Rata', konto_id: 'e' };
/** Plan po zmianach, tak jak zobaczy go ekran. */
function po(p, zmiany, d) {
  const plan = new Map([[p.id, p]]), wyj = new Map(d.wyjatki.map(w => [w.id, w]));
  for (const z of zmiany) { const m = z.tabela === 'PLANOWANE' ? plan : wyj, id = z.id || 'nowa'; m.set(id, { ...m.get(id), id, ...z.pola }); }
  return wystapienia([...plan.values()], [...wyj.values()], d.transakcje, '2026-06-30').filter(w => w.otwarte).map(w => [w.kiedy, w.zostalo]);
}

test('formularz: plan wraca z niego bez zmian, a złe wartości nie przechodzą', () => {
  for (const r of [{ liczba_rat: 5 }, { koniec: '2026-12-31' }, { co_ile: 4 }, { powtarzanie: 'rok', co_ile: 3 }]) {
    const plan = planSerii({ ...p, ...r }, { jak: 'cala' });
    assert.deepEqual(harmonogram(doPol(plan)), plan);
  }
  const f = { kwota: '10', data: '2026-01-15', powtarzanie: 'miesiac', co_ile: '1', konczy: '', razy: '', koniec: '' };
  assert.deepEqual(harmonogram({ ...f, powtarzanie: '', co_ile: '9' }), { kwota: 1000, termin: '2026-01-15', powtarzanie: null, co_ile: null, liczba_rat: null, koniec: null });
  for (const zle of [{ co_ile: '0' }, { co_ile: '1,5' }, { powtarzanie: 'rok', co_ile: '11' }, { konczy: 'razy' }, { konczy: 'dnia', koniec: '2026-01-14' }, { konczy: 'dnia' }, { kwota: '' }, { data: '' }]) assert.throws(() => harmonogram({ ...f, ...zle }), JSON.stringify(zle));
});

test('seria bez wpłat zmienia się cała, a po wpłacie dopiero od następnego terminu', () => {
  const plan = { ...planSerii(p, { jak: 'cala' }), kwota: 20000 };
  assert.deepEqual(po(p, zmianySerii(p, opis, plan, dane()), dane())[0], ['2026-01-15', 20000]);
  const d = dane([wplata('2026-01-15')]), stan = stanSerii(p, d), rata = { ...p, liczba_rat: 5 };
  assert.deepEqual([stan.jak, stan.w.termin], ['dalej', '2026-03-15']);
  const zmiany = zmianySerii(p, opis, { ...planSerii(p, stan), kwota: 20000, co_ile: 2 }, d);
  assert.deepEqual(po(p, zmiany, d), [['2026-02-15', 10000], ['2026-03-15', 20000], ['2026-05-15', 20000]]);
  assert.deepEqual([zmiany[1].pola.seria_id, zmiany[1].pola.tagi], ['s', 'x']);
  assert.equal(planSerii(rata, stanSerii(rata, d)).liczba_rat, 3, 'zostały trzy raty');
  assert.equal(zmianySerii(p, { ...opis, nazwa: 'Inna' }, planSerii(p, stan), d).length, 1, 'sama nazwa nie dzieli serii');
  assert.throws(() => zmianySerii(p, opis, { ...planSerii(p, stan), termin: '2026-03-01' }, d), /przeszłości/);
});

test('przełożona jednorazowa: nowa kwota i termin nie gubią wpłaty', () => {
  const raz = { ...p, powtarzanie: null, co_ile: null }, w = { id: 's:2026-01-15', planowana_id: 's', termin: '2026-01-15', przelozono_na: '2026-04-01', konto_id: 'e' }, d = dane([wplata('2026-01-15', 4000)], [w]);
  const stan = stanSerii(raz, d), plan = planSerii(raz, stan);
  assert.deepEqual([stan.jak, plan.termin], ['termin', '2026-04-01']);
  assert.deepEqual(po(raz, zmianySerii(raz, { ...opis, konto_id: 'r' }, { ...plan, kwota: 15000, termin: '2026-05-01' }, d), d), [['2026-05-01', 11000]]);
  assert.deepEqual(zmianySerii(raz, { ...opis, konto_id: 'r' }, plan, d)[1].pola, { konto_id: 'r' });
});

test('bez kolejnych terminów zmienia się tylko opis', () => {
  const stara = { ...p, koniec: '2026-02-20' }, d = dane([wplata('2026-01-15')]);
  assert.equal(stanSerii(stara, d).jak, 'opis');
  assert.deepEqual(zmianySerii(stara, opis, null, d)[0].pola, opis);
  assert.deepEqual([skonczona(stara, dzis), skonczona({ ...p, koniec: '2026-03-15' }, dzis), skonczona(p, dzis)], [true, false, false]);
});

test('zakresy dat i opis odstępu', () => {
  assert.deepEqual(['miesiac', 'dwa', 'kwartal'].map(r => Object.values(zakresPlanu(r, '2026-12-26')).join(' ')), ['2026-12-01 2026-12-31', '2026-12-01 2027-01-31', '2027-01-01 2027-03-31']);
  assert.equal(Object.values(zakresPlanu('kwartal', '2026-05-31')).join(' '), '2026-07-01 2026-09-30');
  assert.deepEqual([{}, { powtarzanie: 'miesiac' }, { powtarzanie: 'miesiac', co_ile: 3 }, { powtarzanie: 'tydzien', co_ile: 2 }, { powtarzanie: 'miesiac', co_ile: 12 }, { powtarzanie: 'rok', co_ile: 5 }].map(odstepTxt), ['Jednorazowo', 'Co miesiąc', 'Co kwartał', 'Co 2 tygodnie', 'Co 12 miesięcy', 'Co 5 lat']);
});

test('zmiana samego konta obejmuje serię i jej wyjątki, a plan zostaje', () => {
  const p = { id: 'r', konto_id: 'a', typ: 'splata-oddana', kwota: 100, termin: '2026-11-15', powtarzanie: 'miesiac', co_ile: 1, liczba_rat: 6, status: 'aktywna' };
  const wyjatki = [{ id: 'r:2026-11-15', planowana_id: 'r', termin: '2026-11-15', konto_id: 'a', kwota: 100 }], transakcje = [{ status: 'zapisana', planowana_id: 'r', planowany_termin: '2026-11-15', kwota: 40 }];
  for (const dane of [{ wyjatki: [], transakcje: [] }, { wyjatki, transakcje }]) assert.deepEqual(zmianySerii(p, { konto_id: 'b' }, null, { ...dane, dzis: '2027-01-01' }),
    [{ tabela: 'PLANOWANE', id: 'r', pola: { konto_id: 'b' } }, ...dane.wyjatki.map(x => ({ tabela: 'PLANOWANE_WYJATKI', id: x.id, pola: { konto_id: 'b' } }))]);
});
