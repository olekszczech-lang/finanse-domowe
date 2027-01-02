import test from 'node:test';
import assert from 'node:assert/strict';
import { rozpoznaj, rdzen } from '../js/glos.js';

const konta = [{ id: 'bank', nazwa: 'Bank Zielony' }, { id: 'oszcz', nazwa: 'Bank Zielony Oszczędności', oszczednosci: true }, { id: 'adam', nazwa: 'Portfel Adaśko' }, { id: 'olek', nazwa: 'Portfel Jurek' }, { id: 'ewa', nazwa: 'Portfel Ewelina' },
  { id: 'rev', nazwa: 'Revolut' }, { id: 'okx', nazwa: 'OKX' }, { id: 'pay', nazwa: 'OKX Pay', nadrzedne_id: 'okx', do_wydania: true }, { id: 'dziecko', nazwa: 'Ola gotówka' }];
const osoby = [{ id: 'm', nazwa: 'Mama', rola: 'rozliczenia' }, { id: 'd', nazwa: 'Marek', rola: 'rozliczenia' }, { id: 'e', nazwa: 'Ewelina', rola: 'domownik' }, { id: 'o', nazwa: 'Ola', rola: 'dziecko' }];
const kategorie = new Map([['kat-spozywcze', 'Spożywcze', 'potrzeby'], ['kat-auto-i-transport', 'Auto i transport', 'potrzeby'], ['kat-jedzenie', 'Jedzenie na mieście i przekąski', 'zachcianki'], ['kat-wynagrodzenie', 'Wynagrodzenie', 'przychod'], ['kat-zdrowie', 'Zdrowie', 'potrzeby']]
  .map(([id, nazwa, grupa]) => [id, { id, nazwa, grupa }]).concat([['kat-miasto', { id: 'kat-miasto', nazwa: 'Jedzenie na mieście', rodzic_id: 'kat-jedzenie' }], ['kat-zdrowie-apteka-i-suplementy', { id: 'kat-zdrowie-apteka-i-suplementy', nazwa: 'Apteka i suplementy', rodzic_id: 'kat-zdrowie' }]]));
const transakcje = [{ id: 't', nazwa: 'Żabka', typ: 'wydatek', kategoria_id: 'kat-spozywcze', data: '2026-12-01' }];
const r = t => rozpoznaj(t, { konta, osoby, transakcje, kategorie, dzis: '2027-01-02' }); // sobota
/** Sprawdza tylko podane pola. */
function jest(tekst, pola) {
  const w = r(tekst);
  assert.deepEqual(Object.fromEntries(Object.keys(pola).map(k => [k, w[k]])), pola, tekst + ' → ' + JSON.stringify(w));
}

test('przelew między kontami, także w odmianie i bez słowa przelew', () => {
  const p = { rodzaj: 'przelew', konto_id: 'olek', na_id: 'ewa', kwota: '500', nazwa: '', uwagi: [] };
  for (const t of ['przelew z konta portfel Jurek na portfel Ewelina 500 zł', 'Przelej 500 złotych z portfela Jurka na portfel Eweliny', 'pięćset złotych z portfela Jurek na konto portfel Ewelina', 'przelew własny z Jurka na Ewelinę pięćset']) jest(t, p);
  jest('przelew z Revoluta do okej x 200', { konto_id: 'rev', na_id: 'pay', kwota: '200' });
  jest('przelew na portfel Ewelina 500', { rodzaj: 'przelew', konto_id: null, na_id: 'ewa' });
  jest('przelew z Revoluta na Revolut 10 zł', { konto_id: 'rev', na_id: null, uwagi: ['Oba konta przelewu są takie same.'] });
});

test('wydatek: nazwa, kwota, kategoria i konto w dowolnej kolejności', () => {
  const z = { rodzaj: 'wydatek', tryb: 'domyslny', nazwa: 'Żabka', kwota: '13,27', kategoria_id: 'kat-spozywcze', uwagi: [] };
  for (const t of ['wydatek żabka 13,27 kategoria spożywcze', 'Wydatek Żabka 13:27 kategoria spożywcza', 'żabka 13 zł 27 gr kategoria spożywcze', 'wydałem w żabce trzynaście dwadzieścia siedem kategoria spożywcze', 'kategoria spożywcze żabka 13 złotych i 27 groszy', 'wydatek Żabka 13 27 kategoria spożywcze']) jest(t, z);
  jest('apteka 45 zł z karty Revolut wczoraj', { nazwa: 'Apteka', konto_id: 'rev', kwota: '45', data: '2027-01-01' });
  jest('zapłaciłem kartą za obiad 32,50 kategoria jedzenie na mieście', { nazwa: 'Obiad', konto_id: null, kwota: '32,50', kategoria_id: 'kat-miasto' });
  jest('prezent dla Eweliny 50', { nazwa: 'Prezent dla Eweliny', konto_id: null, osoba_id: null, tryb: 'domyslny' });
  jest('paliwo 200 zł z Banku Zielonego', { konto_id: 'bank', nazwa: 'Paliwo' });
  jest('Pięć Smaków 40 zł', { nazwa: 'Pięć Smaków', kwota: '40' });
});

test('kwoty', () => {
  const kwoty = { 'meble 1200 zł': '1200', 'meble 1 200 zł': '1200', 'meble 1.200,50 zł': '1200,50', 'meble tysiąc dwieście złotych': '1200', 'meble dwa tysiące trzysta pięćdziesiąt złotych': '2350', 'meble 2 tysiące 300 złotych': '2300', 'meble 1,5 tys. zł': '1500', 'guma dwa złote pięćdziesiąt': '2,50', 'guma 99 groszy': '0,99', 'guma 5 zł 5 gr': '5,05', 'guma 13 i 2': '', guma: '', 'guma 0 zł': '', 'mp3 30': '30', 'pizza 2 za 45 zł': '45', 'sto dwadzieścia pięć zł buty': '125', 'kawa dwanaście pięć': '12,05' };
  for (const [t, kwota] of Object.entries(kwoty)) jest(t, { kwota });
  jest('hotel 20 euro', { kwota: '20', waluta: 'EUR' });
  assert.match(r('guma 13 i 2').uwagi[0], /kilka liczb: 13 i 2/);
});

test('daty', () => {
  const daty = { 'kawa 12 zł': null, 'kawa 12 zł przedwczoraj': '2026-12-31', 'kawa 12 zł w piątek': '2027-01-01', 'kawa 12 zł w sobotę': '2027-01-02', 'kawa 12 zł 28 grudnia': '2026-12-28', 'kawa 28 grudnia 2025 roku 12 zł': '2025-12-28', 'kawa 12 zł 31 lutego': null };
  for (const [t, data] of Object.entries(daty)) jest(t, { data, kwota: '12' });
  jest('czynsz 900 zł 10 stycznia', { data: '2027-01-10', tryb: 'nadchodzace', nazwa: 'Czynsz' });
});

test('przychód rozpoznany po słowie, kategorii albo nazwie', () => {
  jest('przychód premia 1000 zł na konto Revolut', { rodzaj: 'przychod', konto_id: 'rev', nazwa: 'Premia' });
  jest('wypłata 5000', { rodzaj: 'przychod', nazwa: 'Wypłata' });
  jest('dostałem od mamy 100 zł', { rodzaj: 'przychod', osoba_id: null });
});

test('pożyczki i zwroty', () => {
  jest('pożyczyłem Markowi 100 zł', { tryb: 'pozyczyl', rodzaj: 'wydatek', osoba_id: 'd', nazwa: '' });
  jest('pożyczyłem od Marka 100 zł', { tryb: 'winien', rodzaj: 'przychod', osoba_id: 'd' });
  jest('Marek oddał 100 zł na Revolut', { tryb: 'pozyczyl', rodzaj: 'przychod', osoba_id: 'd', konto_id: 'rev' });
  jest('oddałem Markowi 100 zł', { tryb: 'winien', rodzaj: 'wydatek', osoba_id: 'd' });
  jest('apteka dla mamy 30 zł', { tryb: 'pozyczyl', rodzaj: 'wydatek', osoba_id: 'm', nazwa: 'Apteka dla mamy' });
  jest('pożyczyłem Zenkowi 100 zł', { tryb: 'pozyczyl', osoba_id: null });
});

test('czego nie rozumie, o tym mówi, zamiast zgadywać', () => {
  assert.match(r('żabka 10 zł kategoria kosmonautyka').uwagi[0], /kosmonautyka/);
  assert.match(r('premia 10 zł wydatek kategoria wynagrodzenie').uwagi[0], /nie pasuje/);
  assert.deepEqual(r('').uwagi, []);
  const dwa = rozpoznaj('przelew z Revoluta na Krypto 5 zł', { konta: [...konta, { id: 'x', nazwa: 'Krypto A' }, { id: 'y', nazwa: 'Krypto B' }], osoby, transakcje, kategorie, dzis: '2027-01-02' });
  assert.equal(dwa.na_id, null);
  assert.match(dwa.uwagi[0], /Krypto A, Krypto B/);
});

test('rdzeń łączy odmiany', () => {
  for (const [a, b] of [['Olek', 'Olka'], ['Darek', 'Darkowi'], ['Zosia', 'Zosi'], ['Żabka', 'Żabce'], ['Revolut', 'Revolucie'], ['karta', 'kartę'], ['Mama', 'mamy']]) assert.equal(rdzen(a), rdzen(b), a);
  assert.notEqual(rdzen('Pay'), rdzen('Pan'));
});
