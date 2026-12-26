import test from 'node:test';
import assert from 'node:assert/strict';
import { zeSplatami, splata, rozloz, poStatusie, poEdycji, pierwszaRata } from '../js/odroczone.js';
import { wystapienia, bezpiecznie } from '../js/planowane.js';
import { saldo } from '../js/pieniadze.js';
import { budzet } from '../js/budzet.js';
import { dopasuj, doZapisu } from '../js/wyciagi.js';

const lista = [{ id: 'b', nazwa: 'Bank', do_wydania: true, saldo_startowe: 100000 }, { id: 'c', nazwa: 'Drugi', do_wydania: true, saldo_startowe: 0 }, { id: 'a', nazwa: 'Allegro Pay', splata_z: 'b', do_wydania: false, saldo_startowe: 0 }];
const konta = new Map(lista.map(k => [k.id, k])), kategorie = new Map([['kat', { id: 'kat', grupa: 'zachcianki' }]]);
function baza() {
  const t = { TRANSAKCJE: new Map(), PLANOWANE: new Map(), PLANOWANE_WYJATKI: new Map() };
  const b = {
    zapisz(zmiany) { for (const z of zmiany) { const id = z.id || crypto.randomUUID(); t[z.tabela].set(id, { ...t[z.tabela].get(id), id, ...z.pola }); } },
    kup(id, kwota, data, pola) { b.zapisz(zeSplatami([{ tabela: 'TRANSAKCJE', id, pola: { typ: 'wydatek', status: 'zapisana', kwota, data, konto_id: 'a', kategoria_id: 'kat', nazwa: id, ...pola } }], konta)); },
    wez: n => [...t[n].values()], t,
    otwarte: () => wystapienia(b.wez('PLANOWANE'), b.wez('PLANOWANE_WYJATKI'), b.wez('TRANSAKCJE'), '9999-12-31').filter(w => w.otwarte),
    saldo: id => saldo(konta.get(id), b.wez('TRANSAKCJE')),
    oplac({ wpisy, inne }) { b.zapisz([...wpisy.map(({ id, ...pola }) => ({ tabela: 'TRANSAKCJE', id, pola })), ...inne]); },
    plan: () => b.otwarte().map(w => [w.kiedy, w.zostalo, w.p.konto_id]),
    dane: () => ({ transakcje: b.wez('TRANSAKCJE'), planowane: b.wez('PLANOWANE'), konta, otwarte: b.otwarte() }),
    budzet: m => budzet(m, { ...b.dane(), kategorie, osoby: new Map(), podzial: { potrzeby: 50, zachcianki: 30, majatek: 20 }, dochod: 100, dzis: m + '-28' }),
  };
  return b;
}
const przelew = (kwota, data, z = 'b') => ({ z, na: 'a', kwota, data, nazwa: 'Spłata' });

test('zakup liczy się raz, a „bezpiecznie” spada o spłatę, a nie dwa razy', () => {
  const b = baza();
  b.kup('buty', 20000, '2026-01-10');
  assert.deepEqual(b.plan(), [['2026-02-09', 20000, 'b']]);
  assert.equal(bezpiecznie(100000, b.otwarte(), konta, '2026-01-20').kwota, 80000);
  assert.equal(b.budzet('2026-01').wydatki, 20000);
  b.oplac(splata(przelew(20000, '2026-02-09'), b.otwarte()));
  assert.deepEqual([b.plan(), b.saldo('a'), b.saldo('b')], [[], 0, 80000]);
  assert.deepEqual([b.budzet('2026-02').wydatki, b.budzet('2026-02').filary.potrzeby.wydane], [0, 0]);
});

test('jedna wpłata: najpierw równa kwota, potem najstarsze, nadwyżka zostaje na koncie', () => {
  const b = baza();
  b.kup('x', 10000, '2026-01-01'); b.kup('y', 5000, '2026-01-02'); b.kup('z', 7000, '2026-01-20');
  b.oplac(splata(przelew(5000, '2026-01-10'), b.otwarte()));
  assert.deepEqual(b.plan().map(p => p[1]), [10000, 7000]);
  b.oplac(splata(przelew(12000, '2026-01-15'), b.otwarte()));
  assert.deepEqual([b.plan().map(p => p[1]), b.saldo('a')], [[7000], -5000], 'zakup z 20 stycznia nie był jeszcze zrobiony');
  b.oplac(splata(przelew(6990, '2026-02-15'), b.otwarte()));
  assert.deepEqual(b.plan(), [], 'grosze z zaokrąglenia nie robią zaległości');
});

test('kilka zakupów zamienionych na raty z kosztem i innym kontem', () => {
  const b = baza();
  b.kup('x', 10000, '2026-01-05'); b.kup('y', 20000, '2026-01-20'); b.kup('z', 1000, '2026-01-20');
  const wybrane = b.otwarte().filter(w => w.zostalo >= 10000), dane = { terminy: wybrane, transakcje: b.wez('TRANSAKCJE'), raty: 3, termin: '2026-03-10', konto_id: 'c', dzis: '2026-02-01' };
  assert.throws(() => rozloz({ ...dane, razem: 29999 }), /mniej/);
  b.zapisz(rozloz({ ...dane, razem: 31000 }));
  const raty = b.plan().filter(p => p[2] === 'c');
  assert.deepEqual(raty.map(p => p[0]), ['2026-03-10', '2026-04-10', '2026-05-10']);
  assert.equal(raty.reduce((s, p) => s + p[1], 0), 31000);
  assert.equal(b.saldo('a'), -32000, 'dług z kosztem równa się planowi');
  assert.equal(b.budzet('2026-02').wydatki, 1000);
  b.zapisz([...poStatusie([b.t.TRANSAKCJE.get('z')], 'anulowana', b.dane()).inne]);
  assert.equal(b.plan().length, 3);
  assert.match(poStatusie([b.t.TRANSAKCJE.get('x')], 'anulowana', b.dane()).uwaga, /Sprawdź/);
});

test('edycja zakupu poprawia spłatę', () => {
  const b = baza(), edytuj = zmiana => { const t = b.t.TRANSAKCJE.get('x'), e = poEdycji(t, { typ: t.typ, kwota: t.kwota, data: t.data, konto_id: t.konto_id, nazwa: t.nazwa, ...zmiana }, b.dane()); b.zapisz([{ tabela: 'TRANSAKCJE', id: 'x', pola: e.pola }, ...e.inne]); return e.uwaga; };
  b.kup('x', 10000, '2026-01-05');
  edytuj({ kwota: 8000 });
  assert.deepEqual(b.plan(), [['2026-02-04', 8000, 'b']]);
  b.oplac(splata(przelew(3000, '2026-01-10'), b.otwarte()));
  edytuj({ kwota: 7000 });
  assert.deepEqual([b.plan()[0][1], b.saldo('a')], [4000, -4000]);
  edytuj({ konto_id: 'c' });
  assert.deepEqual(b.plan(), []);
  edytuj({ konto_id: 'a' });
  assert.equal(b.plan()[0][1], 7000);
});

test('import: spłata zamyka terminy i nie jest wydatkiem, a bez zakupów niczego nie zgaduje', () => {
  const b = baza(), wiersz = (kwota, data, nazwa, opis = nazwa) => ({ odcisk: nazwa + kwota + data, data, kwota, nazwa, opis, sklep: true });
  const dane = () => ({ transakcje: b.wez('TRANSAKCJE'), konta: lista, osoby: [], kategorie, otwarte: b.otwarte(), kto: 'osoba-1' });
  const wyciag = { wiersze: [wiersz(-15000, '2026-02-04', 'AllegroPay Miasto', 'PŁATNOŚĆ KARTĄ AllegroPay MIASTO'), wiersz(-7000, '2026-02-20', 'Allegro'), wiersz(-15000, '2026-01-02', 'AllegroPay Miasto')] };
  b.kup('x', 10000, '2026-01-05'); b.kup('y', 5000, '2026-01-06'); b.kup('z', 7000, '2026-01-22');
  const { pozycje } = dopasuj(wyciag, lista[0], dane());
  assert.equal(pozycje[0].co, 'konto:a');
  assert.match(pozycje[1].co, /^plan:/);
  assert.equal(pozycje[2].co, '', 'spłata sprzed zakupów');
  b.zapisz(doZapisu(pozycje.slice(0, 2), 'b', b.otwarte()));
  assert.deepEqual([b.plan(), b.saldo('a'), b.saldo('b')], [[], 0, 78000]);
  assert.equal(dopasuj(wyciag, lista[0], dane()).juz, 2, 'drugi import niczego nie powtarza');
});

test('pierwsza rata: 10. dnia, co najmniej 30 dni po zakupie', () => {
  assert.equal(pierwszaRata('2026-05-20', '2026-05-20'), '2026-07-10');
  assert.equal(pierwszaRata('2026-11-10', '2026-11-10'), '2026-12-10');
  assert.equal(pierwszaRata('2026-11-01', '2026-12-26'), '2027-01-10');
});
