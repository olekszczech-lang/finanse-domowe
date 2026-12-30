import test from 'node:test';
import assert from 'node:assert/strict';
import { horyzont, doZbierania, pozycje, gdzie, plan, podzial } from '../js/oszczednosci.js';
import { przelew } from '../js/pieniadze.js';

const mapa = l => new Map(l.map(x => [x.id, x])), dzis = '2026-01-10', granice = { krotko: 12, srednio: 60 };
const konta = [{ id: 'bank', saldo: 100000 }, { id: 'lokata', saldo: 50000, oszczednosci: true }, { id: 'obligacje', saldo: 30000, oszczednosci: true, horyzont: 'dlugo' }, { id: 'okx', saldo: 70000, oszczednosci: true }, { id: 'dziecko', saldo: 900, oszczednosci: true, wlasciciel_id: 'd' }];
const dane = { kategorie: mapa([{ id: 'dom', grupa: 'potrzeby' }, { id: 'lok', grupa: 'majatek' }]), konta: mapa(konta), osoby: mapa([{ id: 'd', rola: 'dziecko' }]), kursy: {} };
const naCel = (na, kwota, cel_id) => { const [a, b] = przelew({ z: 'bank', na, kwota, data: dzis }); return [{ ...a, filar: 'majatek', cel_id }, b]; };

test('granica należy do bliższego horyzontu, a bez terminu jest krótko', () => {
  assert.deepEqual(['2027-01-31', '2027-02-01', '2031-01-01', '2031-02-01', '2025-01-01', null].map(d => horyzont(d, dzis, granice)), ['krotko', 'srednio', 'srednio', 'dlugo', 'krotko', 'krotko']);
});

test('zbiera się tylko na rzadkie płatności dorosłych, które nie są już w celu ani odkładaniem', () => {
  const p = o => doZbierania({ id: 'p', typ: 'wydatek', konto_id: 'bank', kategoria_id: 'dom', ...o }, dane);
  assert.deepEqual([p({ powtarzanie: 'rok' }), p({}), p({ powtarzanie: 'miesiac', co_ile: 6 })], [true, true, true]);
  assert.deepEqual([p({ powtarzanie: 'miesiac' }), p({ typ: 'przychod' }), p({ cel_id: 'c' }), p({ konto_do_id: 'x' }), p({ konto_id: 'dziecko' }), p({ kategoria_id: 'lok' }), p({ filar: 'majatek' })], Array(7).fill(false));
});

test('każda złotówka leży w jednym miejscu, a saldo giełdy nie dubluje monet', () => {
  const cele = [{ id: 'c', kwota_celu: 40000, termin: '2028-01-01', nazwa: 'Auto' }, { id: 'g', kwota_celu: 90000, horyzont: 'dlugo', nazwa: 'Dom' }];
  const transakcje = [...naCel('lokata', 20000, 'c'), ...naCel('okx', 30000, 'g')];
  const monety = [{ horyzont: 'dlugo', kwota: 25000 }, { horyzont: 'srednio', kwota: 9000 }, { horyzont: null, kwota: 700 }, { horyzont: 'biezace', kwota: 400 }];
  const m = gdzie({ konta, gieldy: new Set(['okx']), monety, cele, transakcje, dzis, granice, dane });
  assert.deepEqual(m.naCele, { krotko: 0, srednio: 25000, dlugo: 25000 });
  assert.deepEqual(m.wolne, { krotko: 30000, srednio: 4000, dlugo: 30000 });
  assert.equal(m.razem, 50000 + 30000 + 25000 + 9000);
  assert.equal(m.bezCelu, 700);
});

test('wolne pokrywają najbliższe potrzeby, reszta dzieli się na miesiące, a fundusz nie odkłada drugi raz', () => {
  const p = (id, o) => ({ id, nazwa: id, typ: 'wydatek', konto_id: 'bank', kategoria_id: 'dom', ...o }), w = (s, kiedy, zostalo) => ({ klucz: s.id + ':' + kiedy, p: s, kiedy, zostalo });
  const oc = p('oc', { powtarzanie: 'rok' }), lista = pozycje({ dane, dzis, granice, koniec: '2026-01-25', transakcje: [], zFunduszu: new Map([['dach:2026-06-01', { odlozone: 1000, miesiecznie: 1800 }]]),
    cele: [{ id: 'c', nazwa: 'Cel', kwota_celu: 24000, termin: '2028-01-05' }, { id: 'poduszka', nazwa: 'Poduszka', kwota_celu: 50000 }, { id: 'x', status: 'anulowana' }],
    otwarte: [w(oc, '2027-01-20', 9000), w(oc, '2026-04-20', 9000), w(p('jutro'), '2026-01-12', 5000), w(p('dach'), '2026-06-01', 10000)] }).lista;
  assert.deepEqual(lista.map(x => [x.id, x.kiedy, x.h]), [['c', '2028-01-05', 'srednio'], ['poduszka', null, 'krotko'], ['oc', '2026-04-20', 'krotko'], ['dach', '2026-06-01', 'krotko']]);
  const r = plan(lista, { krotko: 3000, srednio: 0, dlugo: 500 }, dzis);
  assert.deepEqual(r.krotko.lista.map(x => [x.id, x.zWolnych, x.brakuje, x.miesiecznie]), [['oc', 3000, 6000, 2000], ['dach', 0, 9000, 1800], ['poduszka', 0, 50000, 0]]);
  assert.deepEqual([r.krotko.miesiecznie, r.srednio.miesiecznie, r.miesiecznie, r.dlugo.nadwyzka], [2000, 1000, 3000, 500]);
  assert.deepEqual(podzial(2500, r), { krotko: 2000, srednio: 500, dlugo: 0 });
  assert.deepEqual(podzial(4000, r), { krotko: 3000, srednio: 1000, dlugo: 0 });
});
