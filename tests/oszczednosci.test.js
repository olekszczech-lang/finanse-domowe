import test from 'node:test';
import assert from 'node:assert/strict';
import { podpowiedz, doZbierania, pozycje, gdzie, plan, podzial, wedlugWag } from '../js/oszczednosci.js';
import { przelew } from '../js/pieniadze.js';

const mapa = l => new Map(l.map(x => [x.id, x])), dzis = '2026-01-10';
const konta = [{ id: 'bank', saldo: 100000 }, { id: 'portfel', saldo: 5000 }, { id: 'lokata', saldo: 50000, oszczednosci: true, horyzont: 'krotko' }, { id: 'nowe', saldo: 1100, oszczednosci: true }, { id: 'biezace', saldo: 2200, oszczednosci: true, horyzont: 'biezace' }, { id: 'obligacje', saldo: 30000, oszczednosci: true, horyzont: 'dlugo' }, { id: 'okx', saldo: 70000, oszczednosci: true }, { id: 'dziecko', saldo: 900, oszczednosci: true, wlasciciel_id: 'd' }];
const dane = { kategorie: mapa([{ id: 'dom', grupa: 'potrzeby' }, { id: 'lok', grupa: 'majatek' }]), konta: mapa(konta), osoby: mapa([{ id: 'd', rola: 'dziecko' }]), kursy: {} };
const naCel = (na, kwota, cel_id) => { const [a, b] = przelew({ z: 'bank', na, kwota, data: dzis }); return [{ ...a, filar: 'majatek', cel_id }, b]; };

test('data tylko podpowiada, a bez niej nie ma podpowiedzi', () => {
  assert.deepEqual(['2027-01-31', '2027-02-01', '2031-01-01', '2031-02-01', '2025-01-01', null].map(d => podpowiedz(d, dzis)), ['krotko', 'srednio', 'srednio', 'dlugo', 'krotko', null]);
});

test('zbiera się tylko na rzadkie płatności dorosłych, które nie są już w celu ani odkładaniem', () => {
  const p = o => doZbierania({ id: 'p', typ: 'wydatek', konto_id: 'bank', kategoria_id: 'dom', ...o }, dane);
  assert.deepEqual([p({ powtarzanie: 'rok' }), p({}), p({ powtarzanie: 'miesiac', co_ile: 6 })], [true, true, true]);
  assert.deepEqual([p({ powtarzanie: 'miesiac' }), p({ typ: 'przychod' }), p({ cel_id: 'c' }), p({ konto_do_id: 'x' }), p({ konto_id: 'dziecko' }), p({ kategoria_id: 'lok' }), p({ filar: 'majatek' })], Array(7).fill(false));
});

test('każda złotówka leży w jednym miejscu, a saldo giełdy nie dubluje monet', () => {
  const cele = [{ id: 'c', kwota_celu: 40000, horyzont: 'srednio' }, { id: 'n', kwota_celu: 500 }, { id: 'g', kwota_celu: 90000, horyzont: 'dlugo' }];
  const transakcje = [...naCel('lokata', 20000, 'c'), ...naCel('okx', 30000, 'g'), ...naCel('portfel', 300, 'n')];
  const monety = [{ horyzont: 'dlugo', kwota: 25000 }, { horyzont: 'srednio', kwota: 9000 }, { horyzont: null, kwota: 700 }, { horyzont: 'biezace', kwota: 400 }];
  const m = gdzie({ konta, gieldy: new Set(['okx']), monety, cele, transakcje, dane });
  assert.deepEqual(m.naCele, { krotko: 0, srednio: 25000, dlugo: 25000 });
  assert.deepEqual(m.wolne, { krotko: 30000, srednio: 4000, dlugo: 30000 });
  assert.equal(m.razem, 50000 + 30000 + 25000 + 9000);
  assert.deepEqual([m.nieprzypisane, m.monetyBez], [700 + 1100 + 300, 700]);
});

test('wolne pokrywają najbliższe potrzeby, reszta dzieli się na miesiące, a fundusz nie odkłada drugi raz', () => {
  const p = (id, o) => ({ id, nazwa: id, typ: 'wydatek', konto_id: 'bank', kategoria_id: 'dom', ...o }), w = (s, kiedy, zostalo) => ({ klucz: s.id + ':' + kiedy, p: s, kiedy, zostalo });
  const oc = p('oc', { powtarzanie: 'rok', horyzont: 'krotko' }), lista = pozycje({ dane, koniec: '2026-01-25', transakcje: [], zFunduszu: new Map([['dach:2026-06-01', { odlozone: 1000, miesiecznie: 1800 }]]),
    cele: [{ id: 'c', nazwa: 'Cel', kwota_celu: 24000, termin: '2028-01-05', horyzont: 'srednio' }, { id: 'poduszka', nazwa: 'Poduszka', kwota_celu: 50000, horyzont: 'krotko' }, { id: 'x', status: 'anulowana' }],
    otwarte: [w(oc, '2027-01-20', 9000), w(oc, '2026-04-20', 9000), w(p('jutro'), '2026-01-12', 5000), w(p('dach', { horyzont: 'krotko' }), '2026-06-01', 10000), w(p('bez'), '2026-07-01', 700), w(p('tu', { horyzont: 'biezace' }), '2026-08-01', 800)] }).lista;
  assert.deepEqual(lista.map(x => [x.id, x.kiedy, x.h]), [['c', '2028-01-05', 'srednio'], ['poduszka', null, 'krotko'], ['oc', '2026-04-20', 'krotko'], ['dach', '2026-06-01', 'krotko'], ['bez', '2026-07-01', null], ['tu', '2026-08-01', 'biezace']]);
  const r = plan(lista, { krotko: 3000, srednio: 0, dlugo: 500 }, dzis);
  assert.deepEqual(r.krotko.lista.map(x => [x.id, x.zWolnych, x.brakuje, x.miesiecznie]), [['oc', 3000, 6000, 2000], ['dach', 0, 9000, 1800], ['poduszka', 0, 50000, 0]]);
  assert.deepEqual([r.krotko.miesiecznie, r.srednio.miesiecznie, r.miesiecznie, r.dlugo.nadwyzka], [2000, 1000, 3000, 500]);
  assert.deepEqual(podzial(2500, r), { krotko: 2000, srednio: 500, dlugo: 0 });
  assert.deepEqual(podzial(4000, r), { krotko: 3000, srednio: 1000, dlugo: 0 });
});

test('pula dzieli się co do grosza według wag, a nadmiar z pełnego celu idzie do pozostałych', () => {
  const c = (brak, waga) => ({ brak, waga });
  assert.deepEqual(wedlugWag(6000, [c(9000, 3), c(9000, 2), c(9000, 1)]), [3000, 2000, 1000]);
  assert.deepEqual(wedlugWag(6000, [c(600, 3), c(9000, 2), c(9000, 1)]), [600, 3600, 1800]);
  assert.deepEqual(wedlugWag(1000, [c(100, 1), c(200, 1)]), [100, 200]);
  for (const pula of [1, 2, 100, 101, 9999]) assert.equal(wedlugWag(pula, [c(5000, 1), c(5000, 1), c(5000, 1)]).reduce((s, x) => s + x), pula);
});

test('płatność z planu jest przed celami, a sposób podziału zmienia tylko cele', () => {
  const cel = (id, priorytet, odlozone = 0) => ({ rodzaj: 'cel', id, priorytet, h: 'krotko', kiedy: null, kwota: 10000, odlozone });
  const lista = [cel('niski', 'niski'), cel('wysoki', 'wysoki', 1000), { rodzaj: 'plan', id: 'oc', h: 'krotko', kiedy: '2026-06-01', kwota: 2000, odlozone: 0 }];
  const licz = sposob => plan(lista, { krotko: 6000, srednio: 0, dlugo: 0 }, dzis, sposob).krotko.lista.map(x => [x.id, x.zWolnych, Math.round(x.udzial * 100)]);
  assert.deepEqual(licz('wagi'), [['oc', 2000, 29], ['wysoki', 3000, 57], ['niski', 1000, 14]]);
  assert.deepEqual(licz('kolejno'), [['oc', 2000, 29], ['wysoki', 4000, 71], ['niski', 0, 0]]);
});
