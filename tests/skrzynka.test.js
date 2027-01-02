import test from 'node:test';
import assert from 'node:assert/strict';
import { wczytajMost, doZatwierdzenia, pasujacePlatnosci, podobnePlatnosci, doKwotyBanku, wiekszeSplaty, zeSplaty, rozpisz, rozpiszNaKonta, kosztyAuta, serieZPanelu, stanGarazu, przyjmijZmiane, zostawJeden, staleZakupy } from '../js/skrzynka.js';
import { wczytajWyciag, dopasuj, doZapisu } from '../js/wyciagi.js';
import { wystapienia } from '../js/planowane.js';
import { podpowiedz, tagZNazwy } from '../js/transakcje.js';
import { ruch, rozliczenie } from '../js/pieniadze.js';
import { serwer } from './arkusz-na-niby.js';

const plik = zmiany => JSON.stringify({ format: 'finanse-domowe-most', wersja: 1, panel: 'https://claude.ai/artifact/x', czas: '2026-02-01T10:00:00Z', mama: [], paragony: [
  { id: 'p1', data: '2026-01-19', sklep: 'Lidl', kwota: 1000, czesci: [{ co: 'dom', kat: 'dairy', kwota: 499, opis: 'Mleko' }, { co: 'dom', kat: 'veg', kwota: 90, opis: 'Banany' }, { co: 'mama', kat: 'other', kwota: 400, opis: 'Herbata' }] },
], ...zmiany });
const kategorie = new Map([['kat-spozywcze', { id: 'kat-spozywcze', nazwa: 'Spożywcze', grupa: 'potrzeby' }], ['raty', { id: 'raty', nazwa: 'Raty', grupa: 'potrzeby' }]]);
const osoby = [{ id: 'o-mama', nazwa: 'Mama', rola: 'rozliczenia' }];
const dane = (transakcje = [], otwarte = []) => ({ transakcje, kategorie, osoby, pominiete: new Set(), otwarte });
const zapisane = (zmiany, bylo = []) => {
  const m = new Map(bylo.map(t => [t.id, t]));
  zmiany.filter(z => z.tabela === 'TRANSAKCJE').forEach((z, i) => { const id = z.id || 'n' + m.size + i; m.set(id, { ...m.get(id), id, ...z.pola }); });
  return [...m.values()];
};
const suma = l => l.reduce((s, t) => s + ruch(t), 0);
const wyciag = () => wczytajWyciag('2026-01-31,01-01-2026,x,JAN,PLN,"1,00","2,00",1,\n21-01-2026,19-01-2026,DOP. MC 111111******1111 PŁATNOŚĆ KARTĄ 10.00 PLN LIDL 22 WARSZAWA,,,"-10,00","90,00",1,');
const konta = [{ id: 'e', nazwa: 'Erste' }];
const importuj = t => dopasuj(wyciag(), konta[0], { transakcje: t, konta, osoby, kategorie, otwarte: [], kto: 'osoba-1' });

test('plik z panelu: obcy format i zła kwota nie przechodzą, obcy link znika', () => {
  assert.throws(() => wczytajMost('{}'), /nieznany format/);
  assert.throws(() => wczytajMost(plik({ paragony: [{ id: 'a', data: '2026-01-01', kwota: 1.5, czesci: [] }] })), /nieprawidłowy paragon/);
  assert.equal(wczytajMost(plik({ panel: 'javascript:alert(1)' })).panel, null);
  const zdjecia = pliki => wczytajMost(plik({ paragony: [{ id: 'a', data: '2026-01-01', kwota: 100, pliki, czesci: [] }] })).paragony[0].pliki;
  assert.deepEqual([zdjecia(['x1']), zdjecia('x1'), zdjecia([{}])], [['x1'], undefined, undefined]);
});

test('paragon: kategorie razem, część dla mamy to pożyczka, suma zawsze równa kwocie', () => {
  const [p] = doZatwierdzenia(wczytajMost(plik()), dane());
  assert.deepEqual(p.czesci.map(c => [c.co, c.kwota, c.opis]), [['kat-spozywcze', 600, 'Mleko, Banany'], ['osoba:o-mama', 400, 'Herbata']]);
  const t = zapisane(rozpisz(p, { konto_id: 'e', data: p.data }, []));
  assert.equal(suma(t), -1000);
  assert.equal(rozliczenie('o-mama', t).oddaje, 400);
  assert.equal(doZatwierdzenia(wczytajMost(plik()), dane(t)).length, 0, 'zatwierdzony znika');
  assert.equal(doZatwierdzenia(wczytajMost(plik()), dane(t.map(x => ({ ...x, status: 'anulowana' })))).length, 1, 'anulowany wraca');
});

test('najpierw paragon, potem wyciąg: bank zna sumę i nic się nie dubluje', () => {
  const [p] = doZatwierdzenia(wczytajMost(plik()), dane());
  const t = zapisane(rozpisz(p, { konto_id: 'e', data: p.data }, [])), i = importuj(t);
  assert.match(i.pozycje[0].co, /^wpis:/);
  const po = zapisane(doZapisu(i.pozycje, 'e', []), t);
  assert.deepEqual([po.length, suma(po), new Set(po.map(x => x.odcisk)).size], [2, -1000, 1]);
  assert.equal(importuj(po).juz, 1);
});

test('najpierw wyciąg, potem paragon: dzieli wpis z banku', () => {
  const t = zapisane(doZapisu(importuj([]).pozycje, 'e', [])), [p] = doZatwierdzenia(wczytajMost(plik()), dane(t));
  const [wpis] = pasujacePlatnosci(p, t, '2026-02-01');
  const po = zapisane(rozpisz(p, { wpis }, []), t);
  assert.deepEqual([po.length, suma(po)], [2, -1000]);
  assert.equal(importuj(po).juz, 1);
  assert.throws(() => rozpisz({ ...p, czesci: p.czesci.slice(1) }, { wpis }, []), /Suma/);
});

test('konto z paragonu: najpierw płatność z tego konta, choć inna ma podobniejszą nazwę', () => {
  const m = JSON.parse(plik());
  m.paragony[0].konto = 'r';
  const [p] = doZatwierdzenia(wczytajMost(JSON.stringify(m)), dane()), t = (id, konto_id, nazwa) => ({ id, konto_id, nazwa, typ: 'wydatek', kwota: 1000, data: '2026-01-19', status: 'zapisana' });
  assert.equal(p.konto_id, 'r');
  assert.deepEqual(pasujacePlatnosci(p, [t('a', 'e', 'Lidl'), t('b', 'r', 'Zakupy')], '2026-02-01').map(x => x.id), ['b', 'a']);
});

test('produkt dziecka: para wpisów, a bank i ponowny import widzą tylko kwotę paragonu', () => {
  const m = JSON.parse(plik()), d = { ...dane(), osoby: [...osoby, { id: 'dz', nazwa: 'Dziecko', rola: 'dziecko' }] };
  Object.assign(m.paragony[0].czesci[2], { co: 'dziecko', kat: 'dz' });
  const dzieci = new Map([['dz', { konto_dziecka_id: 'kd', kategoria_id: 'kk' }]]);
  const [p] = doZatwierdzenia(wczytajMost(JSON.stringify(m)), d);
  assert.equal(p.czesci[1].co, 'osoba:dz');
  const bank = zapisane(doZapisu(importuj([]).pozycje, 'e', []));
  for (const t of [zapisane(rozpisz(p, { konto_id: 'e', data: p.data }, [], dzieci)), zapisane(rozpisz(p, { wpis: bank[0] }, [], dzieci), bank)]) {
    assert.equal(suma(t.filter(x => x.konto_id === 'e')), -1000);
    assert.equal(suma(t.filter(x => x.konto_id === 'kd')), -400);
    assert.equal(rozliczenie('dz', t).oddaje, 400);
    const para = t.filter(x => x.id_pary);
    assert.deepEqual([para.length, new Set(para.map(x => x.id_pary)).size, para.filter(x => x.platnosc_id).length], [2, 1, 1]);
    const po = zapisane(doZapisu(importuj(t).pozycje, 'e', []), t);
    assert.equal(suma(po.filter(x => x.konto_id === 'e')), -1000);
  }
});

test('płatność połączona w panelu jest pierwsza, a inne paragony jej nie dostają', () => {
  const par = (id, r) => ({ id, data: '2026-01-19', sklep: 'Lidl', kwota: 1000, czesci: [{ co: 'dom', kat: 'dairy', kwota: 1000, opis: '' }], ...r });
  const t = (id, data, r) => ({ id, typ: 'wydatek', status: 'zapisana', kwota: 1000, konto_id: 'e', data, nazwa: 'Lidl', ...r });
  const dwa = [t('blizej', '2026-01-19'), t('wybrana', '2026-01-25', { konto_id: 'r', nazwa: 'Karta' })];
  const wynik = (paragony, tr) => Object.fromEntries(doZatwierdzenia(wczytajMost(plik({ paragony })), dane(tr)).map(p => [p.klucz, pasujacePlatnosci(p, tr, '2026-02-01').map(x => x.id)]));
  assert.deepEqual(wynik([par('a', { transakcja: 'wybrana', konto: 'r' }), par('b')], dwa), { 'paragon:a': ['wybrana', 'blizej'], 'paragon:b': ['blizej'] });
  assert.deepEqual(wynik([par('a', { transakcja: 'blizej' }), par('b')], dwa), { 'paragon:a': ['blizej'], 'paragon:b': [] });
  // Zajęta, anulowana albo z inną kwotą: jak bez połączenia.
  for (const r of [{ platnosc_id: 'paragon:x' }, { status: 'anulowana' }, { kwota: 999 }]) assert.deepEqual(wynik([par('a', { transakcja: 'wybrana' })], [dwa[0], { ...dwa[1], ...r }]), { 'paragon:a': ['blizej'] });
});

test('mama: raty z planu minus VAT i zakupy, jeden przelew zamyka obie raty', () => {
  const seria = (id, nazwa, typ, kwota, r) => ({ id, nazwa, typ, kwota, termin: '2026-01-15', powtarzanie: 'miesiac', konto_id: 'e', ...r });
  const plan = [seria('a', 'Rata AUTO', 'wydatek', 80000, { kategoria_id: 'raty' }), seria('b', 'Rata remont', 'splata-oddana', 50000, { osoba_id: 'o-mama' })];
  const otwarte = t => wystapienia(plan, [], t, '2026-02-28').filter(w => w.otwarte);
  const most = wczytajMost(plik({ paragony: [], mama: [{ miesiac: '2026-02', stan: 'wyslane', raty: [{ nazwa: 'Auto', kwota: 80000, ile: 2 }, { nazwa: 'Remont', kwota: 50000, ile: 2 }], vat: 3000, zakupy: 400 }] }));
  const [r] = doZatwierdzenia(most, dane([], otwarte([])));
  assert.deepEqual([r.kwota, r.brak], [-(260000 - 3400), []]);
  const t = zapisane(rozpisz(r, { konto_id: 'e', data: '2026-02-05' }, otwarte([])));
  assert.equal(suma(t), r.kwota);
  assert.equal(otwarte(t).length, 0);
  // Najpierw bank: wiersz z wyciągu zostaje wypływem.
  const bank = { id: 'x', typ: 'wydatek', kwota: 256600, konto_id: 'e', data: '2026-02-05', nazwa: 'Mama', odcisk: 'o', status: 'zapisana' };
  const po = zapisane(rozpisz(r, { wpis: pasujacePlatnosci(r, [bank], '2026-02-10')[0] }, otwarte([])), [bank]);
  assert.deepEqual([suma(po), otwarte(po).length, ruch(po.find(x => x.id === 'x')) < 0], [r.kwota, 0, true]);
  assert.deepEqual(doZatwierdzenia(most, dane([], []))[0].brak, ['Auto', 'Auto', 'Remont', 'Remont'], 'raty już zapłacone');
});

test('mama: raty zapłacone wcześniej w Planowanych nie zabierają następnych miesięcy', () => {
  const plan = [{ id: 'a', nazwa: 'Rata auto', typ: 'wydatek', kwota: 80000, termin: '2026-01-15', powtarzanie: 'miesiac', konto_id: 'e', kategoria_id: 'raty' }], otwarte = t => wystapienia(plan, [], t, '2026-04-30').filter(w => w.otwarte);
  const most = wczytajMost(plik({ paragony: [], mama: [{ miesiac: '2026-02', stan: 'wyslane', raty: [{ nazwa: 'Auto', kwota: 80000, ile: 2 }], vat: 3000, zakupy: 0 }] }));
  const zaplata = termin => ({ id: termin, nazwa: 'Rata auto', typ: 'wydatek', kwota: 80000, konto_id: 'g', kategoria_id: 'raty', data: '2026-03-02', status: 'zapisana', planowana_id: 'a', planowany_termin: termin });
  const wynik = t => doZatwierdzenia(most, dane(t, otwarte(t)))[0];
  const obie = [zaplata('2026-01-15'), zaplata('2026-02-15')], r = wynik(obie);
  assert.deepEqual([r.kwota, r.konto_id, r.czesci.map(c => c.co), r.brak.length], [3000, 'g', ['raty'], 2], 'zostaje sam VAT');
  const po = zapisane(rozpisz(r, { konto_id: 'g', data: '2026-03-02' }, otwarte(obie)), obie);
  assert.equal(suma(po), -157000);
  assert.deepEqual(otwarte(po).map(w => w.termin), ['2026-03-15', '2026-04-15'], 'następne raty dalej czekają');
  assert.deepEqual(wynik([zaplata('2026-01-15')]).czesci.map(c => c.co), ['plan:a:2026-02-15', 'raty'], 'jedna zapłacona, druga w rozliczeniu');
});

test('mama: zwrot VAT ma termin raty ze swojego miesiąca i znika po rozliczeniu', () => {
  const plan = [{ id: 'a', nazwa: 'Rata auto', typ: 'wydatek', kwota: 80000, termin: '2026-01-15', powtarzanie: 'miesiac', konto_id: 'e' }], otwarte = wystapienia(plan, [], [], '2026-02-28').filter(w => w.otwarte);
  const m = (miesiac, stan, vat) => ({ miesiac, stan, raty: [{ nazwa: 'Auto', kwota: 80000, ile: 1 }], vat, zakupy: 0 });
  const zwroty = (vat, d) => doZatwierdzenia(wczytajMost(plik({ paragony: [], mama: [m('2025-12', 'rozliczone', 500), m('2026-02', 'otwarte', vat), m('2026-03', 'otwarte', 700)] })), d).filter(p => p.vat).map(p => [p.miesiac, p.vat, p.termin]);
  assert.deepEqual(zwroty(3000, dane([], otwarte)), [['2026-02', 3000, '2026-02-15'], ['2026-03', 700, '2026-03-28']]);
  assert.equal(zwroty(3500, dane([], otwarte))[0][1], 3500, 'zmiana w panelu zmienia kwotę');
  assert.deepEqual(zwroty(3000, dane([{ id: 't', status: 'zapisana', platnosc_id: 'mama:2026-02' }], otwarte)).map(z => z[0]), ['2026-03'], 'zatwierdzone już nie czeka');
});

test('ręczne wpisy z panelu: typ, tagi, budżet i nowa osoba trafiają do transakcji', () => {
  const w = (id, typ, r) => ({ id, typ, data: '2026-02-03', nazwa: 'Wpis ' + id, kwota: 1000, konto: 'e', ...r });
  const most = r => wczytajMost(plik({ paragony: [], mama: [], wpisy: r }));
  const d = dane([], []), kat = [...d.kategorie.keys()][0];
  const p = doZatwierdzenia(most([w('a', 'wydatek', { kategoria_id: kat, filar: 'majatek', tagi: 'x,y', notatka: 'n' }), w('b', 'pozyczka-otrzymana', { osoba: 'Sąsiad' }), w('c', 'splata-oddana', { osoba: 'sasiad ' }), w('d', 'pozyczka-udzielona', { osoba: 'MAMA', kategoria_id: kat })]), d);
  const zmiany = p.flatMap(x => rozpisz(x, { konto_id: x.konto_id, data: x.data }, [])), t = Object.fromEntries(zmiany.filter(z => z.tabela === 'TRANSAKCJE').map(z => [z.pola.platnosc_id, z.pola]));
  assert.deepEqual([t['wpis:a'].typ, t['wpis:a'].kategoria_id, t['wpis:a'].filar, t['wpis:a'].tagi, t['wpis:a'].opis], ['wydatek', kat, 'majatek', 'x,y', 'n']);
  assert.deepEqual([t['wpis:b'].typ, t['wpis:c'].typ, t['wpis:d'].typ, t['wpis:d'].osoba_id, t['wpis:d'].kategoria_id], ['pozyczka-otrzymana', 'splata-oddana', 'pozyczka-udzielona', 'o-mama', kat]);
  const osoby = zmiany.filter(z => z.tabela === 'OSOBY');
  assert.deepEqual([osoby.length, new Set([...osoby.map(z => z.id), t['wpis:b'].osoba_id, t['wpis:c'].osoba_id]).size], [2, 1], 'jedna nowa osoba');
  assert.deepEqual(doZatwierdzenia(most([w('a', 'wydatek')]), dane(Object.values(t), [])), [], 'zatwierdzony wpis znika');
  assert.throws(() => most([w('a', 'przelew-wyplyw')]), /nieprawidłowy wpis/);
  assert.throws(() => most([w('a', 'wydatek', { kwota: -1 })]), /nieprawidłowy wpis/);
});

test('planowane z panelu: seria z powtarzaniem czeka, aż trafi do planu', () => {
  const g = { id: 'r1', nazwa: 'Siłownia', typ: 'wydatek', kwota: 9900, termin: '2026-03-01', powtarzanie: 'miesiac', co_ile: 2, koniec: '2026-12-31', subskrypcja: true, kategoria_id: 'raty', konto: 'e', filar: 'obcy', tagi: 'x' };
  const most = r => wczytajMost(plik({ serie: [{ ...g, ...r }] })), czeka = (planowane = [], pominiete = new Set()) => serieZPanelu(most(), { planowane, kategorie, pominiete });
  const [p] = czeka();
  assert.deepEqual([p.konto_id, p.pola.co_ile, p.pola.koniec, p.pola.liczba_rat, p.pola.subskrypcja, p.pola.filar, p.pola.kategoria_id], ['e', 2, '2026-12-31', null, true, undefined, 'raty']);
  assert.deepEqual(wystapienia([{ id: 's', ...p.pola }], [], [], '2026-06-30').map(w => w.termin), ['2026-03-01', '2026-05-01']);
  assert.deepEqual([czeka([{ ...p.pola, status: 'anulowana' }]).length, czeka([], new Set([p.klucz])).length, serieZPanelu(wczytajMost(plik()), { planowane: [], kategorie, pominiete: new Set() }).length], [0, 0, 0]);
  for (const zle of [{ powtarzanie: 'dzien' }, { co_ile: 0 }, { kwota: 0 }, { typ: 'przelew-wyplyw' }, { koniec: 'kiedyś' }]) assert.throws(() => most(zle), /planowaną/);
});

test('koszty auta: zatwierdzenie, zmiana po obu stronach i rachunek zamykający plan', () => {
  const g = { id: 'a1:olej:2026-01-10', nazwa: 'Olej, Auto', kwota: 25000, termin: '2027-01-10' }, most = r => wczytajMost(plik({ paragony: [], mama: [], plan: [{ ...g, ...r }] }));
  const seria = r => ({ id: 's', typ: 'wydatek', nazwa: g.nazwa, kwota: g.kwota, termin: g.termin, konto_id: 'e', status: 'aktywna', garaz_id: g.id, garaz_stan: stanGarazu(g), ...r });
  const koszty = (m, planowane, wyjatki = [], t = [], pominiete = new Set()) => kosztyAuta(m, { planowane, terminy: wystapienia(planowane, wyjatki, t, '9999-12-31'), pominiete });
  assert.equal(koszty(most(), []).length, 1);
  assert.equal(koszty(most(), [], [], [], new Set(['garaz:' + g.id])).length, 0, 'pominięty');
  assert.equal(koszty(most(), [seria()]).length, 0);
  assert.equal(koszty(most(), [seria({ status: 'anulowana' })]).length, 0, 'usunięty z planu nie wraca');
  assert.equal(koszty(most(), [seria({ kwota: 30000 })]).length, 0, 'zmianę z aplikacji pobiera Garaż');
  assert.equal(koszty(most({ kwota: 30000 }), [seria({ kwota: 30000 })]).length, 0, 'Garaż już ją ma');
  assert.equal(koszty(most({ termin: '2027-02-01', szacunek: true }), [seria()]).length, 0, 'data z przebiegu to nie zmiana');
  // Zmiana w Garażu na terminie, który w aplikacji jest przełożony.
  const przelozony = [{ planowana_id: 's', termin: g.termin, przelozono_na: '2027-01-20' }], [z] = koszty(most({ kwota: 40000, termin: '2027-02-02' }), [seria()], przelozony);
  const [p, w] = przyjmijZmiane(z);
  const po = wystapienia([{ ...seria(), ...p.pola }], [{ ...przelozony[0], ...w.pola }], [], '9999-12-31');
  assert.deepEqual([po[0].kwota, po[0].kiedy], [40000, '2027-02-02']);
  assert.equal(koszty(most({ kwota: 40000, termin: '2027-02-02' }), [{ ...seria(), ...p.pola }], [w.pola]).length, 0);
  // Rachunek niższy niż plan zamyka cały koszt; wpis z poprzedniej wymiany nie rusza planu.
  const otwarte = wystapienia([seria()], [], [], '9999-12-31'), rachunek = data => wczytajMost(plik({ paragony: [{ id: 'r', data, sklep: 'Warsztat', kwota: 20000, czesci: [{ co: 'auto', kat: '', kwota: 20000, opis: 'Olej', plan: 'a1:olej' }] }] }));
  const [r] = doZatwierdzenia(rachunek('2026-12-20'), dane([], otwarte)), zmiany = rozpisz(r, { konto_id: 'e', data: r.data }, otwarte);
  assert.equal(wystapienia([seria()], zmiany.filter(x => x.tabela === 'PLANOWANE_WYJATKI').map(x => x.pola), zapisane(zmiany), '9999-12-31')[0].otwarte, false);
  assert.ok(!doZatwierdzenia(rachunek('2026-01-10'), dane([], otwarte))[0].czesci[0].co.startsWith('plan:'));
  assert.throws(() => most({ id: 'a b' }), /koszt auta/);
});

test('koszty auta: zakup i montaż tej samej części to jeden termin', () => {
  const g = { id: 'a1:filtr:2026-01-28', nazwa: 'Filtr, Auto', kwota: 3000, termin: '2027-01-28' }, most = wczytajMost(plik({ paragony: [], plan: [g] }));
  const stary = { id: 's', typ: 'wydatek', nazwa: g.nazwa, kwota: 3000, termin: '2027-01-23', konto_id: 'e', status: 'aktywna', garaz_id: 'a1:filtr:2026-01-23', garaz_stan: '3000|2027-01-23', horyzont: 'krotko' };
  const koszty = (planowane, t = [], m = most) => kosztyAuta(m, { planowane, terminy: wystapienia(planowane, [], t, '9999-12-31'), pominiete: new Set() });
  const [z] = koszty([stary]), po = { ...stary, ...przyjmijZmiane(z)[0].pola };
  assert.deepEqual([po.id, po.garaz_id, po.termin, po.horyzont, koszty([po]).length], ['s', g.id, g.termin, 'krotko', 0]);
  const nowy = { ...stary, id: 'n', garaz_id: g.id, termin: g.termin, garaz_stan: stanGarazu(g) }, [d] = koszty([stary, nowy]);
  assert.deepEqual([d.podwojny.p.id, d.w.p.id, koszty([{ ...stary, status: 'anulowana' }, nowy]).length], ['s', 'n', 0]);
  assert.deepEqual(zostawJeden({ ...d, w: { p: { id: 'n' } } }).map(z => [z.id, z.pola]), [['s', { status: 'anulowana' }], ['n', { horyzont: 'krotko' }]]);
  assert.equal(koszty([stary], [{ id: 't', typ: 'wydatek', status: 'zapisana', kwota: 3000, planowana_id: 's', planowany_termin: stary.termin }])[0].w, undefined, 'zapłacony termin zostaje, następny jest nowy');
  assert.equal(koszty([{ ...stary, garaz_id: 'a1:olej:2026-01-23' }])[0].w, undefined, 'inna czynność');
  const oc = id => ({ ...g, id: 'a1:oc:' + id });
  assert.equal(koszty([{ ...stary, garaz_id: 'a1:oc:dok1' }], [], wczytajMost(plik({ paragony: [], plan: [oc('dok2')] })))[0].w, undefined, 'nowa polisa to osobny koszt');
});

test('serwer oddaje właścicielowi najnowszy plik z panelu, a starsze wyrzuca', () => {
  const s = serwer(), p = (dzien, tekst) => ({ getDateCreated: () => new Date(dzien), getBlob: () => ({ getDataAsString: () => tekst }), setTrashed() { this.kosz = true; } });
  assert.equal(s.wywolaj(s.tokeny.wlasciciel, 'most').tresc, null);
  s.dysk.push(p('2026-01-01', 'stary'), p('2026-01-02', 'nowy'));
  assert.equal(s.wywolaj(s.tokeny.partner, 'most').ok, false);
  assert.equal(s.wywolaj(s.tokeny.wlasciciel, 'most').tresc, 'nowy');
  assert.deepEqual(s.dysk.map(f => !!f.kosz), [true, false]);
});

test('jeden paragon kartą i gotówką: każde konto ma swoją część, a import karty nic nie dubluje', () => {
  const m = JSON.parse(plik());
  m.paragony[0].kwota = 1400;
  m.paragony[0].czesci.push({ co: 'mama', kat: 'other', kwota: 400, opis: 'Kawa' });
  const [p] = doZatwierdzenia(wczytajMost(JSON.stringify(m)), dane()), stan = (t, k) => suma(t.filter(x => x.konto_id === k));
  const gotowka = { kwota: -400, konto_id: 'g', data: p.data };
  // Paragon przed wyciągiem i po nim, gdy część z karty jest już zapisana.
  const nowe = zapisane(rozpiszNaKonta(p, [{ kwota: -1000, konto_id: 'e', data: p.data }, gotowka], []).flat());
  const bank = zapisane(doZapisu(importuj([]).pozycje, 'e', []));
  const zBanku = zapisane(rozpiszNaKonta(p, [{ kwota: -1000, wpis: bank[0] }, gotowka], []).flat(), bank);
  for (const t of [nowe, zBanku]) {
    const i = importuj(t), po = zapisane(doZapisu(i.pozycje, 'e', []), t);
    assert.ok(i.pozycje.every(x => x.co.startsWith('wpis:')));
    assert.deepEqual([stan(po, 'e'), stan(po, 'g'), new Set(po.map(x => x.platnosc_id)).size], [-1000, -400, 1]);
    assert.equal(rozliczenie('o-mama', po).oddaje, 800);
    assert.equal(doZatwierdzenia(wczytajMost(JSON.stringify(m)), dane(po)).length, 0);
  }
  assert.throws(() => rozpiszNaKonta(p, [{ kwota: -1000, konto_id: 'e' }], []), /Suma/);
});

test('koszt z planu z dwóch kont zamyka termin raz, a rabat nie zmienia kwot na kontach', () => {
  const plan = [{ id: 'a', nazwa: 'Przegląd', typ: 'wydatek', kwota: 1500, termin: '2026-01-19', konto_id: 'e', kategoria_id: 'raty' }];
  const p = { klucz: 'paragon:x', nazwa: 'Stacja', czesci: [{ co: 'plan:a:2026-01-19', znak: -1, kwota: 1500, opis: '' }, { co: 'kat-spozywcze', znak: 1, kwota: 100, opis: 'Rabat' }] };
  const otwarte = wystapienia(plan, [], [], '2026-02-28').filter(w => w.otwarte), z = rozpiszNaKonta(p, [{ kwota: -900, konto_id: 'e', data: '2026-01-19' }, { kwota: -500, konto_id: 'g', data: '2026-01-19' }], otwarte).flat(), t = zapisane(z);
  assert.deepEqual(['e', 'g'].map(k => suma(t.filter(x => x.konto_id === k))), [-900, -500]);
  const wyjatki = z.filter(x => x.tabela === 'PLANOWANE_WYJATKI');
  assert.ok(wyjatki.length <= 1);
  assert.equal(wystapienia(plan, wyjatki.map(x => ({ id: x.id, ...x.pola })), t, '2026-02-28').filter(w => w.otwarte).length, 0);
});

test('Allegro Pay: faktura łączy się z późniejszą spłatą, a jedna spłata z kilkoma zakupami', () => {
  const faktura = (id, data, kwota) => ({ id, data, sklep: 'Części Testowe', kwota, czesci: [{ co: 'dom', kat: 'dairy', kwota, opis: 'Olej' }] });
  const wpis = pola => ({ id: 's', typ: 'wydatek', status: 'zapisana', konto_id: 'e', data: '2026-01-30', kwota: 1000, nazwa: 'AllegroPay', opis: '', odcisk: 'o1', import_id: 'i1', kategoria_id: 'raty', ...pola });
  const pozycje = (t, ...l) => doZatwierdzenia(wczytajMost(plik({ paragony: l })), dane(t));
  const [p] = pozycje([], faktura('a', '2026-01-10', 1000)), pasuje = pola => pasujacePlatnosci(p, [wpis(pola)], '2026-02-01').length;
  assert.deepEqual([pasuje(), pasuje({ nazwa: 'Inny sklep' }), pasuje({ data: '2026-01-05' }), pasuje({ data: '2026-03-10' }), pasuje({ kwota: 1001 })], [1, 0, 0, 0, 0]);
  const po = zapisane(rozpisz(p, { wpis: wpis() }, []), [wpis()]);
  assert.deepEqual(po.map(t => [t.kategoria_id, t.data, t.kwota]), [['kat-spozywcze', '2026-01-30', 1000]], 'wpis z banku dostaje kategorię z faktury');

  const duza = wpis({ kwota: 2500 }), [x] = pozycje([duza], faktura('a', '2026-01-10', 1000));
  assert.deepEqual(wiekszeSplaty(x, [duza, wpis({ id: 'bez', kwota: 2500, odcisk: '' })]).map(t => t.id), ['s']);
  const jeden = zapisane(zeSplaty(x, duza, []), [duza]), [y] = pozycje(jeden, faktura('a', '2026-01-10', 1000), faktura('b', '2026-01-12', 1500));
  assert.deepEqual([jeden.length, suma(jeden), jeden[0].kategoria_id, y.klucz], [2, -2500, 'raty', 'paragon:b']);
  const [reszta] = pasujacePlatnosci(y, jeden, '2026-02-01'), dwa = zapisane(rozpisz(y, { wpis: reszta }, []), jeden);
  assert.deepEqual([dwa.length, suma(dwa), new Set(dwa.map(t => t.odcisk)).size, pozycje(dwa, faktura('a', '2026-01-10', 1000), faktura('b', '2026-01-12', 1500)).length], [2, -2500, 1, 0]);
});

test('Allegro Pay: najpierw faktura, potem wyciąg ze spłatą, więc import pyta zamiast dodać drugi raz', () => {
  const t = [{ id: 'f', typ: 'wydatek', status: 'zapisana', konto_id: 'e', data: '2026-01-02', kwota: 1000, nazwa: 'Części Testowe', platnosc_id: 'paragon:a', kategoria_id: 'kat-spozywcze' }];
  const w = wczytajWyciag('2026-01-31,01-01-2026,x,JAN,PLN,"1,00","2,00",1,\n21-01-2026,19-01-2026,DOP. MC 111111******1111 PŁATNOŚĆ KARTĄ 10.00 PLN AllegroPay POZNAN,,,"-10,00","90,00",1,');
  const { pozycje: [p] } = dopasuj(w, konta[0], { transakcje: t, konta, osoby, kategorie, otwarte: [], kto: 'osoba-1' });
  assert.deepEqual([p.co, p.podobny?.id], ['pytaj', 'f']);
  const po = zapisane(doZapisu([{ ...p, co: 'zamien:f' }], 'e', [], new Map(t.map(x => [x.id, x]))), t);
  assert.deepEqual(po.map(x => [x.data, x.kwota, x.kategoria_id, !!x.odcisk]), [[p.data, 1000, 'kat-spozywcze', true]]);
});

const ZWROT = 'wlasna-kategoria';
test('kaucja z paragonu: zapłacona w kosztach, oddana we wpływach, a nauka sklepu jej nie widzi', () => {
  const kat = new Map([...kategorie, ['kat-spozywcze-kaucje', { id: 'kat-spozywcze-kaucje', rodzic_id: 'kat-spozywcze' }], ['d', { id: 'd', grupa: 'przychod' }], ['stara', { id: 'stara', rodzic_id: 'd', nazwa: 'Zwrot za zakupy/pożyczki' }], [ZWROT, { id: ZWROT, grupa: 'przychod', nazwa: 'Zwrot za zakupy' }]]);
  const czesci = [{ co: 'dom', kat: 'drink', kwota: 1000, opis: 'Woda' }, { co: 'dom', kat: 'kaucja', kwota: 150, opis: 'Kaucja' }, { co: 'dom', kat: 'kaucja', kwota: 300, opis: 'Zwrot kaucji', zwrot: true }];
  const [p] = doZatwierdzenia(wczytajMost(plik({ paragony: [{ id: 'k', data: '2026-01-19', sklep: 'Lidl', kwota: 850, czesci }] })), { ...dane(), kategorie: kat });
  const t = zapisane(rozpisz(p, { konto_id: 'e', data: p.data }, []));
  assert.deepEqual(t.map(x => [x.typ, x.kategoria_id, x.kwota, x.tagi]), [['wydatek', 'kat-spozywcze', 1000, undefined], ['przychod', ZWROT, 300, 'kaucja'], ['wydatek', 'kat-spozywcze-kaucje', 150, 'kaucja']]);
  assert.equal(suma(t), -850);
  assert.equal(podpowiedz('Lidl', 'wydatek', t.filter(x => x.kwota === 150), kat), 'kat-spozywcze');
  assert.deepEqual(['wydatek', 'przychod'].map(r => podpowiedz('Kaucja za butelki', r, [], kat)), ['kat-spozywcze-kaucje', ZWROT]);
  assert.equal(podpowiedz('Kaucja butelki', 'przychod', [{ typ: 'przychod', status: 'zapisana', kategoria_id: 'd', nazwa: 'Kaucja butelki', data: '2026-01-01' }], kat), ZWROT, 'dawny wybór nie wygrywa');
  kat.delete(ZWROT);
  assert.equal(podpowiedz('Butelkomat', 'przychod', [], kat), 'stara', 'bez dokładnej nazwy');
  assert.deepEqual(['Kaucja', 'Butelkomat Lidl', 'Lidl', ''].map(tagZNazwy), ['kaucja', 'kaucja', null, null]);
});

test('kaucja: płatność z banku o trochę innej kwocie to propozycja, a zostaje kwota z banku', () => {
  const [p] = doZatwierdzenia(wczytajMost(plik()), dane());
  const bank = pola => ({ id: 'b', typ: 'wydatek', status: 'zapisana', konto_id: 'e', data: '2026-01-20', kwota: 1050, nazwa: 'Lidl', opis: '', odcisk: 'o1', ...pola }), ile = (pola, x = p) => podobnePlatnosci(x, [bank(pola)]).length;
  assert.equal(pasujacePlatnosci(p, [bank()], '2026-02-01').length, 0, 'sama się nie łączy');
  assert.deepEqual([ile(), ile({ konto_id: 'r' }), ile({ kwota: 950 })], [1, 1, 1]);
  assert.deepEqual([ile({ kwota: 1000 }), ile({ kwota: 1200 }), ile({ data: '2026-01-21' }), ile({ nazwa: 'Biedronka' }), ile({ odcisk: '' }), ile({ platnosc_id: 'paragon:x' }), ile({ typ: 'przychod' })], [0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual([ile({ nazwa: 'Inna' }, { ...p, wybrane: new Map([['b', p.klucz]]) }), ile({}, { ...p, wybrane: new Map([['b', 'paragon:inny']]) })], [1, 0], 'wybór z panelu');
  const zKaucja = new Map([...kategorie, ['kat-spozywcze-kaucje', { id: 'kat-spozywcze-kaucje', rodzic_id: 'kat-spozywcze' }], ['d', { id: 'd', grupa: 'przychod' }], ['stara', { id: 'stara', rodzic_id: 'd', nazwa: 'Zwrot za zakupy/pożyczki' }], [ZWROT, { id: ZWROT, grupa: 'przychod', nazwa: 'Zwrot za zakupy' }]]);
  const po = zapisane(rozpisz({ ...p, czesci: doKwotyBanku(p.czesci, 1050, zKaucja) }, { wpis: bank() }, []), [bank()]);
  assert.deepEqual([suma(po), rozliczenie('o-mama', po).oddaje], [-1050, 400], 'dług mamy bez zmian');
  assert.deepEqual(po.map(t => [t.kategoria_id, t.kwota, t.tagi]), [['kat-spozywcze', 600, undefined], [null, 400, undefined], ['kat-spozywcze-kaucje', 50, 'kaucja']]);
  assert.deepEqual(doKwotyBanku(p.czesci, 950, zKaucja).at(-1), { co: ZWROT, znak: 1, kwota: 50, opis: 'Kaucja, różnica z bankiem', pola: { tagi: 'kaucja' } });
  assert.deepEqual(doKwotyBanku(p.czesci, 1033, zKaucja).map(c => c.kwota), [633, 400], 'inna różnica to nie kaucja');
  assert.deepEqual(doKwotyBanku(p.czesci, 1050, kategorie).map(c => c.kwota), [650, 400], 'bez podkategorii');
  assert.deepEqual(doKwotyBanku([{ co: 'x', znak: -1, kwota: 50, opis: '' }, { co: 'osoba:o', znak: -1, kwota: 950, opis: '' }], 900, new Map()).map(c => c.kwota), [50, 850], 'mała własna część nie znika');
});

test('mama: rata podzielona na dwa konta nadal pasuje do kwoty z panelu', () => {
  const seria = (id, kwota, konto_id) => ({ id, nazwa: 'Rata Auto', typ: 'wydatek', kwota, termin: '2026-01-15', powtarzanie: 'miesiac', konto_id, seria_id: 'a' });
  const otwarte = wystapienia([seria('a', 50000, 'e'), seria('b', 30000, 'x')], [], [], '2026-02-28');
  const most = wczytajMost(plik({ paragony: [], mama: [{ miesiac: '2026-02', stan: 'wyslane', raty: [{ nazwa: 'Auto', kwota: 80000, ile: 2 }], vat: 0, zakupy: 0 }] }));
  const [r] = doZatwierdzenia(most, dane([], otwarte));
  assert.deepEqual([r.kwota, r.brak, r.czesci.length], [-160000, [], 4]);
});

test('koszt stałych zakupów trafia do kategorii i jej nadrzędnej', () => {
  const slodycze = 'kat-jedzenie-na-miescie-i-przekaski-slodycze-i-przekaski', kat = new Map([[slodycze, { id: slodycze, rodzic_id: 'jedzenie' }]]);
  const m = wczytajMost(plik({ stale: [{ nazwa: 'Kawa', kat: 'dry', kwota: 5000 }, { nazwa: 'Mleko', kat: 'dairy', kwota: 2000 }, { nazwa: 'Chipsy', kat: 'sweet', kwota: 900 }, { nazwa: 'Zła', kat: 'dry', kwota: -1 }] }));
  assert.deepEqual(staleZakupy(m, 'kat-spozywcze', kat), { kwota: 7000, nazwy: ['Kawa', 'Mleko'] });
  assert.equal(staleZakupy(m, 'jedzenie', kat).kwota, 900);
  assert.equal(staleZakupy(wczytajMost(plik({})), 'kat-spozywcze', kat).kwota, 0, 'starszy panel');
});
