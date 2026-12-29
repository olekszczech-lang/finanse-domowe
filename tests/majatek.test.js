import test from 'node:test';
import assert from 'node:assert/strict';
import { podReka } from '../js/majatek.js';
import { przelew } from '../js/pieniadze.js';

test('pod ręką: bez dzieci, oszczędności, długu odroczonego i pieniędzy na cele', () => {
  const konta = [{ id: 'bank', saldo: 100000 }, { id: 'portfel', saldo: 5000 }, { id: 'eur', waluta: 'EUR', saldo: 1000 }, { id: 'usd', waluta: 'USD', saldo: 700 },
    { id: 'lokata', saldo: 90000, oszczednosci: true }, { id: 'dziecko', saldo: 3000, wlasciciel_id: 'd' }, { id: 'pay', saldo: -8000, splata_z: 'bank' }];
  const dane = { konta: new Map(konta.map(k => [k.id, k])), osoby: new Map([['d', { id: 'd', rola: 'dziecko' }]]), kategorie: new Map([['kino', { id: 'kino', grupa: 'zachcianki' }]]), kursy: { EUR: 4 } };
  const naCel = (z, na, kwota, cel_id) => { const [a, b] = przelew({ z, na, kwota, data: '2026-01-10' }); return [{ ...a, filar: 'majatek', cel_id }, b]; };
  const cele = [{ id: 'c' }, { id: 'stary', status: 'anulowana' }];
  const licz = transakcje => { const w = podReka({ konta, transakcje, cele, dane }); return [w.razem, w.naCele]; };
  const w = podReka({ konta, transakcje: [], cele, dane });
  assert.deepEqual([w.konta.map(x => x.k.id), w.razem, w.bezKursu], [['bank', 'portfel', 'eur', 'usd'], 109000, ['usd']]);

  const odlozone = naCel('portfel', 'bank', 20000, 'c');
  assert.deepEqual(licz(odlozone), [89000, 20000]);
  assert.deepEqual(licz([...odlozone, { typ: 'wydatek', kwota: 5000, konto_id: 'bank', kategoria_id: 'kino', data: '2026-01-11', cel_id: 'c' }]), [94000, 15000]);
  // Na koncie oszczędnościowym pieniędzy już nie ma w sumie, a zakończony cel je zwalnia.
  assert.deepEqual(licz([...naCel('bank', 'lokata', 20000, 'c'), ...naCel('portfel', 'bank', 20000, 'stary')]), [109000, 0]);
  // Konta nie da się obniżyć poniżej zera.
  assert.deepEqual(licz(naCel('bank', 'portfel', 7000, 'c')), [104000, 5000]);
});
