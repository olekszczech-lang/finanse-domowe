import test from 'node:test';
import assert from 'node:assert/strict';
import { kieszonkowe, zakupDziecka, rozliczenie, saldo } from '../js/pieniadze.js';
import { wystapienia } from '../js/planowane.js';
import { budzet } from '../js/budzet.js';
import { bezDrugiejStrony } from '../js/transakcje.js';

const mapa = l => new Map(l.map(x => [x.id, x]));
const seria = { id: 's', typ: 'wydatek', kwota: 1000, konto_id: 'dom', konto_dziecka_id: 'dz', kategoria_id: 'kk', termin: '2026-01-03', powtarzanie: 'tydzien', status: 'aktywna' };
const wyplata = kieszonkowe({ typ: 'wydatek', kwota: 1000, data: '2026-01-03', nazwa: 'Kieszonkowe', konto_id: 'dom', kategoria_id: 'kk', planowana_id: 's', planowany_termin: '2026-01-03' }, 'dz');

test('wypłata schodzi z konta rodzica, trafia do dziecka i zamyka jeden termin', () => {
  assert.equal(saldo({ id: 'dom' }, wyplata), -1000);
  assert.equal(saldo({ id: 'dz' }, wyplata), 1000);
  assert.deepEqual(wystapienia([seria], [], wyplata, '2026-01-10').map(w => [w.termin, w.zostalo]), [['2026-01-03', 0], ['2026-01-10', 1000]]);
  assert.equal(wyplata[0].id_pary, wyplata[1].id_pary);
  assert.equal(bezDrugiejStrony(wyplata).length, 1);
  assert.throws(() => kieszonkowe({ konto_id: 'dz' }, 'dz'), /ze swojego konta/);
});

test('w budżecie domu kieszonkowe liczy się raz, a wydatki dziecka wcale', () => {
  const transakcje = [...wyplata, { typ: 'wydatek', kwota: 400, data: '2026-01-04', konto_id: 'dz', kategoria_id: 'kk' }];
  const w = budzet('2026-01', { transakcje, otwarte: [], kategorie: mapa([{ id: 'kk', grupa: 'zachcianki' }]), konta: mapa([{ id: 'dom' }, { id: 'dz', wlasciciel_id: 'd' }]),
    osoby: mapa([{ id: 'd', rola: 'dziecko' }]), podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 }, dochod: null, dzis: '2026-01-10' });
  assert.equal(w.filary.zachcianki.wydane, 1000);
  assert.equal(w.wplywy, 0);
});

test('zakup z pieniędzy rodzica i potrącenie z wypłaty: rodzic traci tyle, ile kieszonkowe, a budżet liczy je raz', () => {
  const zakup = zakupDziecka({ kwota: 300, data: '2026-01-02', nazwa: 'Lody', konto_id: 'dom', kategoria_id: 'kk', platnosc_id: 'paragon:1' }, { osoba_id: 'd', konto_dziecka_id: 'dz' });
  assert.equal(rozliczenie('d', zakup).oddaje, 300);
  assert.deepEqual(zakup.map(t => t.platnosc_id), ['paragon:1', undefined]);
  assert.deepEqual(bezDrugiejStrony(zakup).map(t => t.konto_id), ['dom']);
  assert.deepEqual(bezDrugiejStrony([zakup[1]]).map(t => t.konto_id), ['dz']);
  const transakcje = [...zakup, ...wyplata, { typ: 'splata-otrzymana', kwota: 300, data: '2026-01-03', konto_id: 'dom', osoba_id: 'd' }];
  assert.equal(rozliczenie('d', transakcje).oddaje, 0);
  assert.equal(saldo({ id: 'dom' }, transakcje), -1000);
  assert.equal(saldo({ id: 'dz' }, transakcje), 700);
  const w = budzet('2026-01', { transakcje, otwarte: [], kategorie: mapa([{ id: 'kk', grupa: 'zachcianki' }]), konta: mapa([{ id: 'dom' }, { id: 'dz', wlasciciel_id: 'd' }]),
    osoby: mapa([{ id: 'd', rola: 'dziecko' }]), podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 }, dochod: null, dzis: '2026-01-10' });
  assert.equal(w.wydatki, 1000);
  assert.equal(w.wplywy, 0);
});
