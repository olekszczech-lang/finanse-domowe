import test from 'node:test';
import assert from 'node:assert/strict';
import { fundusz, odlozoneW, czySubskrypcja, rocznie } from '../js/odkladanie.js';
import { majatek } from '../js/majatek.js';
import { pasujeKwota, powtorka, transakcjeCsv } from '../js/transakcje.js';

const konta = new Map([['k', { id: 'k', do_wydania: true }], ['odlozone', { id: 'odlozone' }]]);
const w = (kwota, kiedy, p) => ({ kiedy, zostalo: kwota, p: { typ: 'wydatek', konto_id: 'k', ...p } });

test('fundusz rozkłada rzadkie wydatki na miesiące i jest gotowy miesiąc przed terminem', () => {
  const roczna = w(1200, '2026-12-15', { powtarzanie: 'rok' }), licz = (otwarte, dzis, od = '2025-01-01') => fundusz(otwarte, { od, koniec: '2026-01-09', dzis, konta });
  assert.deepEqual(['2025-11-30', '2025-12-01', '2026-06-10', '2026-11-01', '2026-12-01'].map(d => licz([roczna], d).odlozone), [0, 100, 700, 1200, 1200]);
  assert.deepEqual([licz([w(900, '2026-04-01')], '2026-01-10', '2026-01-10')].map(f => [f.miesiecznie, f.odlozone]), [[300, 300]], 'zbieranie zaczyna się w miesiącu włączenia');
  const pomijane = [w(9, '2026-01-09'), w(9, '2026-02-01', { powtarzanie: 'miesiac', co_ile: 3 }), w(9, '2026-02-01', { typ: 'przychod' }), w(9, '2026-02-01', { konto_do_id: 'x' }), w(9, '2026-02-01', { konto_id: 'odlozone' })];
  assert.equal(licz(pomijane, '2026-01-05').odlozone, 0);
});

test('odłożone w miesiącu liczy się jak Majątek w budżecie', () => {
  const t = (typ, kwota, r) => ({ typ, kwota, konto_id: 'k', data: '2026-01-10', ...r }), dane = { kategorie: new Map(), konta, osoby: new Map() };
  assert.equal(odlozoneW('2026-01', [t('przelew-wyplyw', 500, { filar: 'majatek' }), t('przelew-wyplyw', 7), t('wydatek', 30, { filar: 'majatek' }), t('wydatek', 7, { filar: 'majatek', data: '2025-12-31' })], dane), 530);
});

test('subskrypcja: ręczny wybór wygrywa z kategorią, a koszt jest roczny', () => {
  const p = { typ: 'wydatek', kwota: 3000, powtarzanie: 'miesiac', kategoria_id: 'kat-rozrywka-sport-subskrypcje-oprogramowanie-i-subskrypcje' };
  assert.deepEqual([czySubskrypcja(p), czySubskrypcja({ ...p, subskrypcja: false }), czySubskrypcja({ ...p, kategoria_id: 'x' }), czySubskrypcja({ ...p, kategoria_id: 'x', subskrypcja: true })], [true, false, false, true]);
  assert.deepEqual([rocznie(p), rocznie({ ...p, co_ile: 3 }), rocznie({ ...p, powtarzanie: 'rok' })], [36000, 12000, 3000]);
});

test('majątek netto: giełda liczy się raz, Allegro Pay to dług, brak kursu nie jest zerem po cichu', () => {
  const m = majatek({ konta: [{ id: 'k', saldo: 1000 }, { id: 'eur', waluta: 'EUR', saldo: 100 }, { id: 'usd', waluta: 'USD', saldo: 5 }, { id: 'gielda', saldo: 700 }, { id: 'allegro', splata_z: 'k', saldo: -200 }],
    kursy: { EUR: 4 }, operacje: [{ konto_id: 'gielda', rodzaj: 'kupno' }, { konto_id: 'k', rodzaj: 'kupno', status: 'anulowana' }], krypto: 800, pozyczki: { oddaje: 50, oddajesz: 3000 } });
  assert.deepEqual(m, { konta: 1400, krypto: 800, pozyczone: 50, dlugi: 3200, pominiete: ['gielda'], bezKursu: ['usd'], razem: -950 });
});

test('szukanie po kwocie i powtórzony wpis', () => {
  assert.deepEqual(['84', '84,2', '84.20', '84,20 zł', '8', '4,20', 'kawa', '1 084'].map(q => pasujeKwota(q, 8420)), [true, true, true, true, false, false, false, false]);
  const jest = { typ: 'wydatek', kwota: 500, konto_id: 'k', data: '2026-01-31' }, nowy = r => powtorka({ ...jest, data: '2026-02-02', ...r }, [jest]);
  assert.equal(nowy(), jest);
  for (const r of [{ data: '2026-02-03' }, { kwota: 501 }, { konto_id: 'x' }, { typ: 'przychod' }]) assert.equal(nowy(r), undefined);
  assert.equal(powtorka(jest, [{ ...jest, status: 'anulowana' }]), undefined);
});

test('eksport: znak kwoty, przecinek i tekst, którego Excel nie uruchomi', () => {
  const csv = transakcjeCsv([{ typ: 'wydatek', kwota: 1234, data: '2026-01-02', nazwa: '=1+1;"x"', konto_id: 'k', opis: '-SUMA(A1)' }], { nazwa: (_, id) => id, waluta: () => 'PLN', para: () => null, rodzaj: () => 'Wydatek' });
  assert.equal(csv.split('\r\n')[1], `"2026-01-02";"Wydatek";"'=1+1;""x""";"-12,34";"PLN";"k";"";"";"";"";"'-SUMA(A1)"`);
});
