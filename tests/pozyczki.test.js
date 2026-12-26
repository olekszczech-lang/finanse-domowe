import test from 'node:test';
import assert from 'node:assert/strict';
import { pokrycie, zmianaKwoty, calyZakup, rozliczoneWczesniej, postep } from '../js/pozyczki.js';
import { rozliczenie, ruch } from '../js/pieniadze.js';

const p = (id, kwota, data, r) => ({ id, osoba_id: 'o', typ: 'pozyczka-udzielona', kwota, data, ...r });
const z = (id, kwota, data, r) => p(id, kwota, data, { typ: 'splata-otrzymana', ...r });
const zostalo = l => pokrycie('o', 'pozyczka-udzielona', l).pozyczki.map(x => x.zostalo);

test('zwrot zamyka wskazane zakupy, a bez wskazania najstarsze', () => {
  const zakupy = [p('b', 200, '2026-01-02'), p('a', 100, '2026-01-01'), p('c', 300, '2026-01-03'), p('x', 50, '2026-01-01', { osoba_id: 'inna' })];
  assert.deepEqual(zostalo(zakupy), [100, 200, 300]);
  assert.deepEqual(zostalo([...zakupy, z('z', 150, '2026-01-04')]), [0, 150, 300]);
  assert.deepEqual(zostalo([...zakupy, z('z', 250, '2026-01-04', { rozlicza: 'c' })]), [100, 200, 50]);
  assert.deepEqual(zostalo([...zakupy, z('z', 350, '2026-01-04', { rozlicza: 'c,nieznany' })]), [50, 200, 0], 'nadwyżka idzie na najstarsze');
  assert.deepEqual(zostalo([...zakupy, z('y', 100, '2026-01-04'), z('z', 100, '2026-01-05', { rozlicza: 'a' })]), [0, 100, 300], 'wskazane mają pierwszeństwo');
  assert.deepEqual(zostalo([...zakupy, z('z', 600, '2026-01-04', { status: 'anulowana' })]), [100, 200, 300]);
  const lista = [...zakupy, z('z', 250, '2026-01-04', { rozlicza: 'c' })];
  assert.equal(zostalo(lista).reduce((a, b) => a + b), rozliczenie('o', lista).oddaje);
  assert.equal(pokrycie('o', 'pozyczka-udzielona', [...zakupy, z('z', 700, '2026-01-04')]).zwroty[0].wolne, 100);
});

test('zwrot bez wskazania zamyka wpis o tej samej kwocie, a nie najstarsze', () => {
  const zakupy = [p('a', 100, '2026-01-01'), p('b', 500, '2026-01-02'), p('c', 300, '2026-01-03'), p('d', 700, '2026-01-09')];
  assert.deepEqual(zostalo([...zakupy, z('z', 300, '2026-01-03')]), [100, 500, 0, 700]);
  assert.deepEqual(zostalo([...zakupy, z('z', 700, '2026-01-04')]), [0, 0, 200, 700], 'zakup po zwrocie się nie liczy');
  assert.deepEqual(zostalo([...zakupy, z('y', 300, '2026-01-04', { rozlicza: 'c' }), z('z', 300, '2026-01-05')]), [0, 300, 0, 700]);
});

test('zmiana kwoty do zwrotu nie rusza salda, a kwotę da się przywrócić', () => {
  const m = new Map([['a', p('a', 1000, '2026-01-01', { odcisk: 'q', konto_id: 'k', kategoria_id: 'kat' })]]);
  const zmien = kwota => { for (const x of zmianaKwoty(m.get('a'), kwota, m)) m.set(x.id, { ...m.get(x.id), id: x.id, ...x.pola }); };
  const saldo = () => [...m.values()].reduce((s, t) => s + ruch(t), 0);
  zmien(600);
  const w = m.get('wlasne:a');
  assert.deepEqual([w.typ, w.kwota, w.odcisk, w.kategoria_id, w.platnosc_id === m.get('a').platnosc_id], ['wydatek', 400, 'q', 'kat', true]);
  assert.equal(saldo(), -1000);
  zmien(750);
  assert.deepEqual([m.get('wlasne:a').kwota, calyZakup(m.get('a'), m), saldo()], [250, 1000, -1000]);
  assert.throws(() => zmien(1001), /najwyżej/);
  zmien(1000);
  assert.deepEqual([m.get('wlasne:a').status, m.get('a').kwota, saldo()], ['anulowana', 1000, -1000]);
  zmien(400);
  zmien(0);
  assert.deepEqual([m.get('a').typ, m.get('a').osoba_id, m.get('a').kwota, m.get('wlasne:a').status, saldo()], ['wydatek', null, 1000, 'anulowana', -1000]);
});

test('zakup dziecka: mniejsza kwota do oddania obniża też wydatek na jego koncie', () => {
  const m = new Map([['r', p('r', 1000, '2026-01-01', { id_pary: 'x', konto_id: 'dom' })], ['d', { id: 'd', typ: 'wydatek', kwota: 1000, data: '2026-01-01', id_pary: 'x', konto_id: 'dz', kategoria_id: 'kk' }]]);
  const zmien = kwota => { for (const x of zmianaKwoty(m.get('r'), kwota, m)) m.set(x.id, { ...m.get(x.id), id: x.id, ...x.pola }); };
  const saldo = k => [...m.values()].filter(t => t.konto_id === k).reduce((s, t) => s + ruch(t), 0);
  zmien(700);
  assert.deepEqual([saldo('dom'), saldo('dz'), m.get('wlasne:r').kategoria_id], [-1000, -700, 'kk']);
  zmien(0);
  assert.deepEqual([saldo('dom'), saldo('dz'), m.get('r').typ, m.get('r').id_pary], [-1000, 0, 'wydatek', null]);
});

test('rozliczone wcześniej zamyka dług bez ruchu na koncie i nie zabiera zwrotów innym wpisom', () => {
  let l = [p('a', 100, '2026-01-01'), p('b', 200, '2026-01-02'), p('c', 300, '2026-01-03'), z('z', 50, '2026-01-04')];
  const przed = l.reduce((s, t) => s + ruch(t), 0), oznacz = idy => { for (const x of rozliczoneWczesniej(pokrycie('o', 'pozyczka-udzielona', l).pozyczki.filter(y => idy.includes(y.t.id)))) l = l.map(t => t.id === x.id ? { ...t, ...x.pola } : t); };
  oznacz(['a', 'c']);
  assert.deepEqual(zostalo(l), [0, 200, 0]);
  assert.equal(rozliczenie('o', l).oddaje, 200);
  assert.equal(l.reduce((s, t) => s + ruch(t), 0), przed);
  l = l.map(t => t.id === 'c' ? { ...t, kwota_rozliczona: null } : t);
  assert.deepEqual(zostalo(l), [0, 200, 300]);
  assert.deepEqual(zostalo([p('a', 40, '2026-01-01', { kwota_rozliczona: 100 }), p('b', 10, '2026-01-02')]), [0, 10], 'zmniejszona kwota nie robi nadpłaty');
});

test('postęp serii: częściowe wpłaty, zaległe i pominięte', () => {
  const w = (kiedy, kwota, zaplacono, otwarte) => ({ kiedy, kwota, zaplacono, zostalo: Math.max(0, kwota - zaplacono), otwarte });
  assert.deepEqual(postep([w('2026-01-01', 100, 110, false), w('2026-02-01', 100, 30, true), w('2026-03-01', 100, 0, false), w('2026-04-01', 100, 0, true)], '2026-02-15'), { zostalo: 170, razem: 310, zalega: 70 });
});
