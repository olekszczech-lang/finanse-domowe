import test from 'node:test';
import assert from 'node:assert/strict';
import { podpowiedziNazw, wczesniejszeKategorie, czytajTagi, uzywaneTagi, rozbierz, podpowiedz, czeste, bezDrugiejStrony, poKolei, resztaPlatnosci, pozaWyciagiem, korektaSalda } from '../js/transakcje.js';
import { saldo, filar } from '../js/pieniadze.js';

const konta = [{ id: 'a', nazwa: 'Bank Zielony' }, { id: 'b', nazwa: 'Karta Krypto' }, { id: 'c', nazwa: 'Portfel Ewa' }];
const osoby = [{ id: 'm', nazwa: 'Mama', rola: 'rozliczenia' }, { id: 'e', nazwa: 'Ewa', rola: 'domownik' }];
const r = t => rozbierz(t, konta, osoby);

test('rozbieranie szybkiego wpisu', () => {
  const kwoty = { 'biedronka 84,20': '84,20', '84.2 zł biedronka': '84.2', 'czynsz 1 234,56': '1 234,56', 'pizza 2 45zł': '45', 'mp3': '', 'kod 1,234': '', 'biedronka': '' };
  for (const [t, k] of Object.entries(kwoty)) assert.equal(r(t).kwota, k, t);
  assert.deepEqual(r('biedronka 84,20 krypto'), { kwota: '84,20', rodzaj: 'wydatek', nazwa: 'Biedronka', konto_id: 'b', osoba_id: null });
  assert.deepEqual(r('apteka dla mamy 30'), { kwota: '30', rodzaj: 'wydatek', nazwa: 'Apteka dla mamy', konto_id: null, osoba_id: 'm' });
  assert.deepEqual(r('wypłata +5000'), { kwota: '5000', rodzaj: 'przychod', nazwa: 'Wypłata', konto_id: null, osoba_id: null });
  assert.equal(r('prezent Ewa 50').konto_id, null);
  assert.equal(r('zabawki dla dzieci 50').osoba_id, null);
});

const kategorie = new Map([
  { id: 'kat-spozywcze', nazwa: 'Spożywcze', grupa: 'potrzeby' }, { id: 'kat-zdrowie', nazwa: 'Zdrowie', grupa: 'potrzeby' },
  { id: 'kat-zdrowie-apteka-i-suplementy', nazwa: 'Apteka', rodzic_id: 'kat-zdrowie', ukryta: true },
  { id: 'kat-dom-i-wyposazenie', nazwa: 'Dom', grupa: 'zachcianki' }, { id: 'rower', nazwa: 'Rower i części', grupa: 'zachcianki' },
  { id: 'kat-wynagrodzenie', nazwa: 'Wynagrodzenie', grupa: 'przychod' },
].map(k => [k.id, k]));
const w = (nazwa, o) => ({ typ: 'wydatek', status: 'zapisana', data: '2026-01-02', kwota: 1, konto_id: 'a', nazwa, ...o });

test('podpowiedź kategorii', () => {
  const p = (n, rodzaj = 'wydatek', t = []) => podpowiedz(n, rodzaj, t, kategorie);
  assert.equal(p('Żabka'), 'kat-spozywcze');
  assert.equal(p('apteka'), 'kat-zdrowie', 'ukryta podkategoria ustępuje głównej');
  assert.equal(p('obiad'), null, 'krótkie "obi" nie łapie obiadu');
  assert.equal(p('rower dziecka'), 'rower');
  assert.equal(p('wypłata'), null);
  assert.equal(p('wypłata', 'przychod'), 'kat-wynagrodzenie');
  const historia = [w('ŻABKA', { kategoria_id: 'rower', data: '2026-01-05' }), w('żabka', { kategoria_id: 'kat-zdrowie' }), w('żabka', { kategoria_id: 'kat-zdrowie', data: '2026-01-09', status: 'anulowana' })];
  assert.equal(p('żabka', 'wydatek', historia), 'rower', 'wygrywa ostatni wybór');
});

test('częste zakupy, kolejność i przelewy na liście', () => {
  const t = [w('Lidl', { data: '2026-01-01' }), w('lidl', { data: '2026-01-03', konto_id: 'b' }), w('Stare', { data: '2025-01-01' }), w('Prąd', { planowana_id: 'x' })];
  const c = czeste(t, '2025-12-01');
  assert.deepEqual([c[0].nazwa, c[0].konto_id, c.length], ['lidl', 'b', 5]);
  assert.ok(!c.some(x => ['Stare', 'Prąd'].includes(x.nazwa)));
  assert.deepEqual([w('1', { dodano: 'a' }), w('2', { dodano: 'b' }), w('3', { data: '2026-02-01' })].sort(poKolei).map(x => x.nazwa), ['3', '2', '1']);
  const wyplyw = { typ: 'przelew-wyplyw', id_pary: 'p' }, wplyw = { typ: 'przelew-wplyw', id_pary: 'p' };
  assert.deepEqual(bezDrugiejStrony([wplyw, wyplyw]), [wyplyw]);
  assert.deepEqual(bezDrugiejStrony([wplyw]), [wplyw]);
  assert.equal(bezDrugiejStrony([{ typ: 'przelew-wyplyw' }, { typ: 'przelew-wplyw' }]).length, 2, 'dwa przelewy bez pary to dwa wpisy');
});

test('tagi', () => {
  assert.equal(czytajTagi(' Wakacje, #praca,, wakacje , nad  morzem'), 'wakacje,praca,nad morzem');
  assert.equal(czytajTagi(' , #'), null);
  assert.deepEqual(uzywaneTagi([w('1', { tagi: 'a,b' }), w('2', { tagi: 'b' }), w('3', { tagi: 'c', status: 'anulowana' })]), ['b', 'a']);
});

test('zmiana konta i daty obejmuje pozostałe żywe części płatności i ich drugie strony', () => {
  const w = (id, x) => ({ id, typ: 'wydatek', status: 'zapisana', konto_id: 'a', platnosc_id: 'p', kwota: 100, ...x });
  const l = [w('1'), w('2', { id_pary: 'z' }), w('3', { id_pary: 'z', konto_id: 'dziecko', platnosc_id: undefined }), w('4', { status: 'anulowana' }), w('5', { platnosc_id: 'q' }), w('6', { platnosc_id: undefined })];
  const reszta = i => resztaPlatnosci(l[i], { konto_id: 'b', data: '2026-01-02' }, l).map(([t, p]) => [t.id, p]);
  assert.deepEqual(reszta(0), [['2', { konto_id: 'b', data: '2026-01-02' }], ['3', { data: '2026-01-02' }]]);
  assert.deepEqual([reszta(3), reszta(5)], [[], []]);
});

test('paragon poza wyciągiem: tylko gdy wyciąg z tego konta sięga za jego dzień', () => {
  const bank = (data, konto_id = 'a') => ({ id: data, data, konto_id, odcisk: 'x' }), t = { platnosc_id: 'paragon:1', konto_id: 'a', data: '2026-01-10' };
  const l = [bank('2026-01-08'), bank('2026-01-14')];
  assert.equal(pozaWyciagiem(t, l), true);
  assert.equal(pozaWyciagiem(t, [l[0], bank('2026-01-12')]), false);
  assert.equal(pozaWyciagiem(t, [l[0], bank('2026-01-14', 'b')]), false);
  for (const x of [{ odcisk: 'y' }, { platnosc_id: 'podzial:1' }, { status: 'anulowana' }]) assert.equal(pozaWyciagiem({ ...t, ...x }, l), false);
});

test('podpowiedzi nazw z przeszłych wpisów i ich kategorie', () => {
  const t = [w('Żabka'), w('ŻABKA', { data: '2026-01-05', konto_id: 'b', kategoria_id: 'rower' }), w('żabka', { data: '2026-01-03', kategoria_id: 'kat-spozywcze' }), w('Zoo'), w('Mała żaba'), w('Zupa', { status: 'anulowana' }), w('Zwrot', { typ: 'przychod' })];
  const n = f => podpowiedziNazw(f, ['wydatek'], t).map(x => x.nazwa);
  assert.deepEqual(n('z'), ['ŻABKA', 'Zoo', 'Mała żaba'], 'początek nazwy i najczęstsze wygrywają');
  assert.deepEqual(n('żab'), ['ŻABKA', 'Mała żaba']);
  assert.equal(podpowiedziNazw('zab', ['wydatek'], t)[0].konto_id, 'b', 'konto z ostatniego razu');
  assert.deepEqual([n(' '), n('abka')], [[], []]);
  assert.deepEqual(wczesniejszeKategorie('Żabka', 'wydatek', t, kategorie), ['rower', 'kat-spozywcze']);
  assert.deepEqual(wczesniejszeKategorie('Żabka', 'przychod', t, kategorie), []);
});

test('korekta salda: wpis wyrównuje saldo w obie strony i jest poza budżetem', () => {
  const k = { id: 'a', saldo_startowe: 5000, data_salda: '2026-01-01' };
  for (const cel of [3000, 8000, -100]) {
    const t = { ...korektaSalda('a', cel - saldo(k, []), '2026-01-05'), status: 'zapisana' };
    assert.deepEqual([saldo(k, [t]), t.kwota > 0, filar(t, new Map()), saldo(k, [{ ...t, status: 'anulowana' }])], [cel, true, null, 5000]);
  }
});
