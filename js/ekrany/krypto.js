// Rynek krypto, portfel, alerty i dziennik do PIT-38. Ceny i saldo OKX pobiera serwer (Krypto.gs), tu nie ma żadnych kluczy.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { RODZAJE, liczba, portfel, zysk, podatek, zKarty, dziennikCsv, braki, rozdzielWplate } from '../krypto.js';
import { HORYZONTY } from '../okx.js';
import { polaczenie, wywolaj } from '../api.js';
import * as db from '../db.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { nazwaDnia } from './wpisy.js';
import { analizaHtml, pobierzAnalize } from './wskazniki.js';
import { krotkoHtml, pobierzSwiece, akcjeKrotko } from './krotko.js';
import { strategie } from './strategie.js';
import { dowody, ileBezDowodu } from './dowody.js';
import { INSTRUKCJA, kontaGield, kontoOkx, okxHtml, akcjeOkx, pobierzSamo, wczytajStan } from './okx.js';

let termin = 'dlugi';
const ZAKLADKI = [['rynek', 'Rynek'], ['analiza', 'Analiza'], ['okx', 'OKX'], ['portfel', 'Portfel'], ['strategie', 'Strategie'], ['alerty', 'Alerty'], ['pit', 'PIT-38'], ['dowody', 'Dowody']];
const OKRESY = [[1, '1 dzień'], [7, '7 dni'], [30, '30 dni'], [365, 'Rok']];
const WALUTY = ['PLN', 'EUR', 'USD'].map(w => [w, w]);

let rynek = null, blad = '', trwa = false, proba = 0;
let zakladka = 'rynek', otwarta = null, dni = 7, znalezione = null, ileOperacji = 20;
let f = null; // otwarty formularz operacji: { rodzaj, waluta, moneta, za, konto, zKonta }
let udzialy = false, wplata = null; // otwarty formularz udziałów; wplata: [{ id, kwota }]
let kalk = { moneta: '', waluta: 'USD', wynik: null }, kursEuro = null; // kalkulator; wynik: { ilosc, koszt, cena } z ceną w groszach
let alert = { moneta: '', rodzaj: 'powyzej' };
const wykresy = new Map(); // `id:dni` → [[czas, cena]] albo tekst błędu

const odrysuj = () => dispatchEvent(new Event('odrysuj'));
const operacje = () => wiersze('KRYPTO_OPERACJE');
const wazneOperacje = () => operacje().filter(o => o.status !== 'anulowana');
const monety = () => wiersze('KRYPTO_MONETY').sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
const notowanie = id => rynek?.monety.find(m => m.id === id) || rynek?.top.find(m => m.id === id);
const symbol = id => id ? znajdz('KRYPTO_MONETY', id)?.symbol || notowanie(id)?.symbol || id : '';
const moje = k => k.wlasciciel_id === kto.osoba_id || k.wlasciciel_id === 'wspolne';

const usd = c => c == null ? 'brak ceny' : new Intl.NumberFormat('pl-PL', c >= 1 ? { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', useGrouping: 'always' } : { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumSignificantDigits: 4 }).format(c);
const duzo = c => c == null ? 'brak danych' : new Intl.NumberFormat('pl-PL', { notation: 'compact', maximumFractionDigits: 1 }).format(c) + ' $';
const ilosc = (x, s) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 8 }).format(x) + (s && ' ' + s);
const procent = z => z == null ? 'brak danych' : (z > 0 ? '+' : z < 0 ? '−' : '') + Math.abs(z).toLocaleString('pl-PL', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%';
const klasa = z => z > 0 ? 'k-majatek' : z < 0 ? 'uwaga' : 'cichy';
const zeZnakiem = g => (g > 0 ? '+' : '') + kwotaTxt(g);

// ---------- pobieranie ----------

function przyjmijBlad(e) { return /^Nieznana akcja|krypto_ is not defined/.test(e.message) ? 'stary-serwer' : e.message; }

/** Najpierw ostatnia zapamiętana kopia, potem świeże ceny. */
export async function odswiez() {
  if (trwa) return;
  trwa = true;
  proba = Date.now();
  try {
    if (!rynek && (rynek = await db.meta('krypto') || null)) odrysuj();
    if (!polaczenie()) return;
    const idy = new Set(monety().filter(m => m.obserwowana).map(m => m.id));
    for (const o of wazneOperacje()) for (const id of [o.moneta_id, o.moneta_za_id]) if (id) idy.add(id);
    for (const a of wiersze('KRYPTO_ALERTY')) if (a.status === 'aktywny') idy.add(a.moneta_id);
    const { czas, usdpln, zmiana, btc, top, monety: lista, alerty, trend } = await wywolaj('krypto', { co: 'rynek', monety: [...idy] });
    rynek = { czas, usdpln, zmiana, btc, top, monety: lista, alerty, trend };
    await db.zapiszMeta('krypto', rynek);
    blad = '';
    await pobierzSamo(monetaZOkx);
  } catch (e) { blad = przyjmijBlad(e); } finally { trwa = false; odrysuj(); }
}

/** Moneta o symbolu z OKX: najpierw zapisane, potem pierwsza setka rynku. */
function monetaZOkx(s) {
  const m = monety().find(m => m.symbol === s) || rynek?.top.find(m => m.symbol === s);
  if (!m) throw new Error(`nieznana moneta ${s}, dodaj ją do obserwowanych`);
  return m;
}
const cenaZl = s => { const m = monety().find(m => m.symbol === s) || rynek?.top.find(m => m.symbol === s), c = m && notowanie(m.id)?.cena; return c == null ? null : c * rynek.usdpln; };

async function pobierzWykres(id) {
  const klucz = id + ':' + dni;
  if (Array.isArray(wykresy.get(klucz))) return;
  wykresy.delete(klucz);
  try { wykresy.set(klucz, (await wywolaj('krypto', { co: 'wykres', moneta: id, dni })).punkty); } catch (e) { wykresy.set(klucz, e.message); }
  odrysuj();
}

/** Map(moneta_id → ostatnia cena w zł) */
export function cenyMonet() {
  const ceny = new Map();
  if (rynek) for (const m of [...rynek.top, ...rynek.monety]) if (m.cena != null) ceny.set(m.id, m.cena * rynek.usdpln);
  return ceny;
}
export const portfelKrypto = () => portfel(operacje(), cenyMonet());

// ---------- wykresy ----------

function linia(ceny, szer, wys) {
  const min = Math.min(...ceny), max = Math.max(...ceny), y = c => max === min ? wys / 2 : 2 + (max - c) / (max - min) * (wys - 4);
  return ceny.map((c, i) => (i / (ceny.length - 1) * szer).toFixed(1) + ',' + y(c).toFixed(1)).join(' ');
}
const iskra = m => m.linia?.length > 1 ? `<svg class="iskra ${klasa(m.z7)}" aria-hidden="true" viewBox="0 0 64 24" width="64" height="24"><polyline points="${linia(m.linia, 64, 24)}"/></svg>` : '';
const chwila = t => new Date(t).toLocaleString('pl-PL', dni > 30 ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

function wykres(m) {
  const p = wykresy.get(m.id + ':' + dni);
  if (!Array.isArray(p)) return `<p class="${p ? 'uwaga' : 'cichy'} kr-czeka" role="status">${esc(p || 'Wczytuję wykres…')}</p>`;
  if (p.length < 2) return '<p class="cichy kr-czeka">Brak notowań z tego okresu.</p>';
  const ceny = p.map(x => x[1]), min = Math.min(...ceny), max = Math.max(...ceny), z = (ceny.at(-1) / ceny[0] - 1) * 100;
  const opis = `${OKRESY.find(o => o[0] === dni)[1]}: ${procent(z)}, od ${usd(min)} do ${usd(max)}`;
  return `<div class="kr-wykres" data-klucz="${esc(m.id + ':' + dni)}"><p class="cichy" data-opis="${esc(opis)}">${esc(opis)}</p>
    <svg role="img" aria-label="Wykres ceny ${esc(m.nazwa)}. ${esc(opis)}" viewBox="0 0 300 100" preserveAspectRatio="none"><polyline class="${klasa(z)}" vector-effect="non-scaling-stroke" points="${linia(ceny, 300, 100)}"/><line hidden y1="0" y2="100" vector-effect="non-scaling-stroke"/></svg>
    <div class="naglowek"><small>${chwila(p[0][0])}</small><small>${chwila(p.at(-1)[0])}</small></div></div>`;
}
// Palec albo mysz nad wykresem: cena i data w miejscu wskazania.
document.addEventListener('pointermove', z => {
  const w = z.target.closest?.('.kr-wykres svg')?.parentElement, p = w && wykresy.get(w.dataset.klucz);
  if (!p) return;
  const svg = w.querySelector('svg'), r = svg.getBoundingClientRect(), i = Math.round(Math.min(1, Math.max(0, (z.clientX - r.left) / r.width)) * (p.length - 1)), l = svg.querySelector('line');
  for (const x of ['x1', 'x2']) l.setAttribute(x, i / (p.length - 1) * 300);
  l.removeAttribute('hidden');
  w.querySelector('p').textContent = `${chwila(p[i][0])}: ${usd(p[i][1])}`;
});
document.addEventListener('pointerout', z => {
  const w = z.target.closest?.('.kr-wykres svg')?.parentElement;
  if (!w || w.querySelector('svg').contains(z.relatedTarget)) return;
  w.querySelector('line').setAttribute('hidden', '');
  const p = w.querySelector('p');
  p.textContent = p.dataset.opis;
});

// ---------- rynek ----------

function szczegoly(m) {
  const pary = [['Cena w złotych', kwotaTxt(Math.round(m.cena * rynek.usdpln * 100))], ['Zakres 24 godzin', `${usd(m.min24)} do ${usd(m.max24)}`], ['1 godzina', procent(m.z1)], ['30 dni', procent(m.z30)],
    ['Od rekordu ceny', procent(m.szczyt)], ['Kapitalizacja', `${duzo(m.kapital)}, miejsce ${m.miejsce ?? 'nieznane'}`], ['Obrót 24 godzin', duzo(m.obrot)]];
  return `<div class="szczegoly">${wybor(OKRESY.map(([d, n]) => [String(d), n]), String(dni), { akcja: 'okres', id: m.id }, 'Okres wykresu')}${wykres(m)}
    <dl class="kr-dane">${pary.map(([n, w]) => `<div><dt>${n}</dt><dd>${esc(w)}</dd></div>`).join('')}</dl>
    <div class="obok">${przycisk('Ustaw alert', { akcja: 'doAlertu', id: m.id })}${przycisk(znajdz('KRYPTO_MONETY', m.id)?.obserwowana ? 'Przestań obserwować' : 'Obserwuj', { akcja: 'obserwuj', id: m.id })}</div></div>`;
}

function rzadMonety(m, lista) {
  const on = otwarta === lista + m.id, n = m.nietypowe;
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-lista="${lista}" data-wartosc="${lista}" data-id="${esc(m.id)}">
    <span class="opis"><b>${esc(m.symbol)}</b><small>${esc(m.nazwa)}</small>${n ? `<small class="uwaga">Nietypowy ruch: ${procent(n.zmiana)} ${n.godzin === 1 ? 'w godzinę' : 'w dobę'}</small>` : ''}</span>${iskra(m)}
    <span class="kr-cena"><strong>${usd(m.cena)}</strong><small class="${klasa(m.z24)}">${procent(m.z24)}</small></span></button>${on ? szczegoly(m) : ''}</div>`;
}

function rynekHtml() {
  const obserwowane = monety().filter(m => m.obserwowana), rosnaco = (rynek?.top || []).filter(m => m.z24 != null).sort((a, b) => a.z24 - b.z24);
  const ruchy = [...rosnaco.slice(-5).reverse().filter(m => m.z24 > 0), ...rosnaco.slice(0, 5).filter(m => m.z24 < 0).reverse()];
  return `${rynek ? `<section class="karta"><dl class="kr-dane"><div><dt>Cały rynek, 24 godziny</dt><dd class="${klasa(rynek.zmiana)}">${procent(rynek.zmiana)}</dd></div><div><dt>Udział BTC w rynku</dt><dd>${rynek.btc.toLocaleString('pl-PL', { maximumFractionDigits: 1 })}%</dd></div><div><dt>Dolar</dt><dd>${kwotaTxt(Math.round(rynek.usdpln * 100))}</dd></div></dl></section>` : ''}
  <div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Obserwowane</h2><small>cena i zmiana 24 h</small></div>
    ${obserwowane.map(m => { const n = notowanie(m.id); return n ? rzadMonety(n, 'o') : `<div class="rzad"><span class="opis"><b>${esc(m.symbol)}</b><small>${esc(m.nazwa)}, ${rynek ? 'bez notowań' : 'czeka na ceny'}</small></span>${przycisk('Usuń', { akcja: 'obserwuj', id: m.id })}</div>`; }).join('') || '<p class="pusto">Dodaj monety, które chcesz śledzić.</p>'}
    <form class="szczegoly" data-akcja="szukaj" autocomplete="off"><label for="kr-szukaj">Dodaj monetę</label><div class="obok"><input id="kr-szukaj" name="kr_szukaj" maxlength="60" placeholder="np. bitcoin albo SOL"><button class="ciemny">Szukaj</button></div></form>
    ${znalezione ? znalezione.map(m => `<div class="rzad"><span class="opis"><b>${esc(m.symbol)}</b><small>${esc(m.nazwa)}${m.miejsce ? ', miejsce ' + m.miejsce : ', poza rankingiem'}</small></span>${przycisk('Dodaj', { akcja: 'dodajMonete', id: m.id })}</div>`).join('') || '<p class="pusto">Nic nie znaleziono.</p>' : ''}</section>
  ${ruchy.length ? `<section class="karta lista"><div class="naglowek"><h2>Największe ruchy</h2><small>pierwsza setka, 24 h</small></div>${ruchy.map(m => rzadMonety(m, 't')).join('')}</section>` : ''}</div>`;
}

// ---------- portfel ----------

const opcje = (lista, wybrana, pusta) => (pusta ? `<option value="">${pusta}</option>` : '') + lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');

function formularz() {
  const lista = monety().map(m => [m.id, `${m.symbol}, ${m.nazwa}`]), r = f.rodzaj, zPieniedzmi = ['kupno', 'sprzedaz', 'platnosc'].includes(r);
  const pole = (nazwa, etykieta, podpowiedz = '') => `<label for="kr-${nazwa}">${etykieta}</label><input id="kr-${nazwa}" name="kr_${nazwa}" inputmode="decimal" placeholder="${podpowiedz}">`;
  const konta = (pole, etykieta) => `<label for="kr-${pole}">${etykieta}</label><select id="kr-${pole}" name="kr_${pole}" data-zmiana="pole" data-pole="${pole}">${opcje(kontaGield().map(k => [k.id, k.nazwa]), f[pole], 'Wybierz')}</select>`;
  const moneta = (pole, etykieta) => `<label for="kr-${pole}">${etykieta}</label><select id="kr-${pole}" name="kr_${pole}" data-zmiana="pole" data-pole="${pole}">${opcje(lista, f[pole], 'Wybierz')}</select>`;
  return `<section class="karta waska"><h2>Nowa operacja</h2><form data-akcja="zapiszOperacje" novalidate autocomplete="off">
    ${wybor(Object.entries(RODZAJE).filter(([w]) => !['koszty', 'pay', 'zpay', 'termin'].includes(w)), r, { akcja: 'rodzaj' }, 'Rodzaj operacji')}
    ${moneta('moneta', { zamiana: 'Dostajesz', sprzedaz: 'Sprzedajesz', platnosc: 'Płacisz monetą' }[r] || 'Moneta')}${r === 'przeniesienie' ? pole('ilosc_za', 'Ilość wysłana, razem z opłatą sieciową') : ''}${pole('ilosc', r === 'przeniesienie' ? 'Ilość, która dotarła' : 'Ilość, bez prowizji', 'np. 0,0125')}
    ${lista.length ? '' : '<small>Najpierw dodaj monetę w zakładce Rynek.</small>'}
    ${r === 'zamiana' ? moneta('za', 'Oddajesz') + pole('ilosc_za', 'Ilość oddana, razem z prowizją') : ''}
    ${zPieniedzmi ? `${pole('kwota', { kupno: 'Zapłacona kwota, bez prowizji', sprzedaz: 'Kwota ze sprzedaży, przed prowizją', platnosc: 'Kwota zakupu' }[r])}${pole('prowizja', 'Prowizja', 'puste: bez prowizji')}<span class="etykieta">Waluta</span>${wybor(WALUTY, f.waluta, { akcja: 'waluta' }, 'Waluta')}${f.waluta === 'PLN' ? '' : '<small>Przeliczę po średnim kursie NBP z poprzedniego dnia roboczego.</small>'}` : ''}
    ${r === 'przeniesienie' ? konta('zKonta', 'Z konta') + konta('konto', 'Na konto') : konta('konto', 'Konto')}
    <label for="kr-data">Data</label><input id="kr-data" name="kr_data" type="date" max="${dzien()}" value="${dzien()}">
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Anuluj', { akcja: 'zamknij' })}</div></form></section>`;
}

function wierszOperacji(o) {
  const zamiana = o.rodzaj === 'zamiana', kwota = o.kwota == null ? '' : kwotaTxt(o.kwota);
  const opis = o.rodzaj === 'koszty' ? 'Koszty do odliczenia z PIT-38 za ' + (o.data.slice(0, 4) - 1) : zamiana ? `${ilosc(o.ilosc_za, symbol(o.moneta_za_id))} → ${ilosc(o.ilosc, symbol(o.moneta_id))}` : o.moneta_id ? ilosc(o.ilosc, symbol(o.moneta_id)) : 'OKX Pay';
  return `<div class="rzad${o.status === 'anulowana' ? ' anulowany' : ''}"><span class="opis"><b>${esc(opis)}</b><small>${RODZAJE[o.rodzaj]}${o.rodzaj === 'termin' ? ` na ${(HORYZONTY[o.horyzont] || 'bez terminu').toLowerCase()}` : ''}, ${esc(nazwaDnia(o.data))}, ${esc((o.konto_za_id ? [o.konto_za_id, o.konto_id] : [o.konto_id]).map(id => znajdz('KONTA', id)?.nazwa || 'inne konto').join(' → '))}</small></span><strong>${kwota}</strong>
    <button type="button" class="kwadrat" data-akcja="anuluj" data-id="${esc(o.id)}" aria-label="${o.status === 'anulowana' ? 'Przywróć' : 'Anuluj'}: ${esc(opis)}">${ikona(o.status === 'anulowana' ? 'wczytaj' : 'krzyzyk', 20)}</button></div>`;
}

const celUdzialu = id => znajdz('KRYPTO_MONETY', id)?.cel_udzial || 0;
const saCele = () => monety().some(m => m.cel_udzial);
function odCelu(m) {
  if (!saCele() || m.wartosc === null) return '';
  const cel = celUdzialu(m.id), roznica = Math.round(m.udzial * 100 - cel);
  return `, cel ${cel}%${Math.abs(roznica) < 1 ? '' : roznica > 0 ? `, za dużo o ${roznica} pkt` : `, brakuje ${-roznica} pkt`}`;
}
/** Wartości i cele monet, które wchodzą do podziału. null, gdy którejś brakuje ceny. */
function doPodzialu(p) {
  const wartosci = new Map(p.monety.map(m => [m.id, m.wartosc]));
  const lista = [...new Set([...p.monety.filter(m => m.ilosc).map(m => m.id), ...monety().filter(m => m.cel_udzial).map(m => m.id)])].map(id => ({ id, wartosc: wartosci.has(id) ? wartosci.get(id) : 0, cel: celUdzialu(id) }));
  return lista.some(m => m.wartosc === null) ? null : lista;
}
function kartaUdzialow() {
  if (!monety().length) return '';
  if (udzialy) return `<section class="karta"><h2>Docelowy podział portfela</h2><form data-akcja="zapiszUdzialy" novalidate autocomplete="off">${monety().map(m => `<label for="kr-u-${esc(m.id)}">${esc(m.symbol)}, ile procent</label><input id="kr-u-${esc(m.id)}" name="kr_u_${esc(m.id)}" data-moneta="${esc(m.id)}" inputmode="decimal" placeholder="0" value="${m.cel_udzial ? String(m.cel_udzial).replace('.', ',') : ''}">`).join('')}
    <small>Razem musi być 100. Puste pola to brak celu. Monetę, której tu nie ma, dodaj w zakładce Rynek.</small><div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'udzialy' })}</div></form></section>`;
  if (!saCele()) return `<section class="karta"><h2>Docelowy podział portfela</h2><p class="cichy">Ustal, ile procent ma zajmować każda moneta. Zobaczysz, co dokupić z następnej wpłaty, bez sprzedawania.</p><div class="obok">${przycisk('Ustaw podział', { akcja: 'udzialy' })}</div></section>`;
  return `<section class="karta"><h2>Docelowy podział portfela</h2><form data-akcja="wplata" novalidate autocomplete="off"><label for="kr-wplata">Ile chcesz teraz wpłacić, w złotych</label><div class="obok"><input id="kr-wplata" name="kr_wplata" inputmode="decimal"><button class="ciemny">Policz, co dokupić</button></div></form>
    ${wplata ? `<div>${wplata.map(w => `<div class="rzad"><span class="opis"><b>${esc(symbol(w.id))}</b></span><strong>${kwotaTxt(w.kwota)}</strong></div>`).join('')}</div>` : ''}
    <small>To wyliczenie z Twoich celów, a nie porada, co kupić. Niczego nie kupuje ani nie zapisuje.</small><div class="obok">${przycisk('Zmień podział', { akcja: 'udzialy' })}</div></section>`;
}

/** Ile złotych kosztuje dziś jednostka waluty z kalkulatora; null, gdy jeszcze nie wiadomo. */
const kursKalk = () => kalk.waluta === 'PLN' ? 1 : kalk.waluta === 'EUR' ? kursEuro : rynek?.usdpln ?? null;
const wWalucie = (gr, kurs) => kalk.waluta === 'USD' ? usd(gr / 100 / kurs) : new Intl.NumberFormat('pl-PL', { style: 'currency', currency: kalk.waluta, useGrouping: 'always', ...(gr / 100 / kurs >= 1 ? {} : { maximumSignificantDigits: 4 }) }).format(gr / 100 / kurs);

function kartaKalkulatora(p) {
  const trzymane = p.monety.filter(m => m.ilosc), lista = [...new Set([...trzymane.map(m => m.id), ...monety().map(m => m.id)])];
  if (!lista.length) return '';
  const id = lista.includes(kalk.moneta) ? kalk.moneta : lista[0], m = trzymane.find(x => x.id === id), kurs = kursKalk(), cena = cenyMonet().get(id), w = kalk.wynik;
  const pole = (nazwa, etykieta, wartosc, podpowiedz = '') => `<label for="kr-${nazwa}-${esc(id)}">${etykieta}</label><input id="kr-${nazwa}-${esc(id)}" name="kr_${nazwa}_${esc(id)}" data-pole="${nazwa}" inputmode="decimal" placeholder="${podpowiedz}" value="${wartosc}">`;
  const wiersz = (nazwa, opis, kwota, kl = '') => `<div class="rzad"><span class="opis"><b>${nazwa}</b>${opis ? `<small>${opis}</small>` : ''}</span><strong${kl ? ` class="${kl}"` : ''}>${kwota}</strong></div>`;
  let wynik = '';
  if (w && kurs) {
    const z = zysk(w.ilosc, w.koszt, w.cena);
    wynik = `<div role="status">${wiersz(z.wynik < 0 ? 'Strata' : 'Zysk', `Przy cenie ${wWalucie(w.cena, kurs)}${z.procent === null ? '' : ', ' + procent(z.procent)}`, zeZnakiem(z.wynik), klasa(z.wynik))}
      ${wiersz('Wartość monet', `Zapłacono ${kwotaTxt(w.koszt)}`, kwotaTxt(z.wartosc))}
      ${z.wynik > 0 ? wiersz('Zysk po podatku 19%', 'Bez innych kosztów do odliczenia', zeZnakiem(z.poPodatku)) : ''}
      ${w.koszt ? wiersz('Wychodzisz na zero', 'Cena jednej monety', wWalucie(z.zero, kurs)) : ''}</div>
      ${cena == null ? '' : `<span class="etykieta">Gdy dzisiejsza cena zmieni się o</span><div>${[-50, -25, 25, 50, 100].map(o => { const c = cena * 100 * (1 + o / 100), s = zysk(w.ilosc, w.koszt, c); return wiersz((o > 0 ? '+' : '−') + Math.abs(o) + '%', wWalucie(c, kurs), zeZnakiem(s.wynik), klasa(s.wynik)); }).join('')}</div>`}`;
  }
  return `<section class="karta"><h2>Kalkulator zysku</h2><form data-akcja="policzZysk" novalidate autocomplete="off">
    <label for="kr-kmoneta">Moneta</label><select id="kr-kmoneta" name="kr_kmoneta" data-zmiana="kalkMoneta">${opcje(lista.map(x => [x, symbol(x)]), id)}</select>
    ${pole('kilosc', 'Ile masz monet', m ? ilosc(m.ilosc, '') : '', 'np. 0,0125')}${pole('kkoszt', 'Ile za nie zapłacono razem, w złotych', m ? ilosc(m.koszt / 100, '') : '')}
    ${m?.brakuje ? '<small class="uwaga">W Portfelu brakuje wcześniejszych zakupów tej monety, więc popraw kwotę.</small>' : ''}
    <span class="etykieta">Waluta ceny</span>${wybor(WALUTY, kalk.waluta, { akcja: 'kalkWaluta' }, 'Waluta ceny')}
    ${pole('kcena', 'Cena jednej monety, którą chcesz sprawdzić', '', cena == null || !kurs ? '' : 'teraz ' + wWalucie(cena * 100, kurs))}
    <button class="ciemny">Policz</button></form>${wynik}
    <small>Ilość i koszt biorę z Portfela, ale możesz je tu zmienić bez zapisywania. Złote liczę po dzisiejszym kursie, bez prowizji za sprzedaż.</small></section>`;
}

function portfelHtml() {
  if (f) return formularz();
  const p = portfelKrypto(), lista = operacje().filter(o => o.rodzaj).sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : (b.dodano || '') < (a.dodano || '') ? -1 : 1), trzymane = p.monety.filter(m => m.ilosc || m.brakuje);
  return `${trzymane.length ? `<div class="duza"><h1>Wartość portfela</h1><strong>${kwotaTxt(p.wartosc)}</strong><small>Wynik <span class="${klasa(p.wynik)}">${zeZnakiem(p.wynik)}${p.koszt ? ` (${procent(p.wynik / p.koszt * 100)})` : ''}</span>, zrealizowany <span class="${klasa(p.zrealizowany)}">${zeZnakiem(p.zrealizowany)}</span>, po prowizjach.${p.bezCeny ? ` Bez ceny, poza sumą: ${p.bezCeny}.` : ''}</small></div>` : ''}
  <div class="obok">${przycisk('Dodaj operację', { akcja: 'nowa' }, 'glowny')}</div>
  <div class="siatka">${trzymane.length ? `<section class="karta lista"><div class="naglowek"><h2>Monety</h2></div>${trzymane.map(m => `<div class="kr-moneta"><div class="rzad"><span class="opis"><b>${esc(symbol(m.id))}</b><small>${ilosc(m.ilosc, esc(symbol(m.id)))}, średnio ${kwotaTxt(Math.round(m.srednia * 100))}</small></span>
      <span class="kr-cena"><strong>${m.wartosc === null ? 'brak ceny' : kwotaTxt(m.wartosc)}</strong>${m.wynik === null ? '' : `<small class="${klasa(m.wynik)}">${zeZnakiem(m.wynik)}</small>`}</span></div>
      <progress class="k-majatek" max="1" value="${m.udzial}" aria-hidden="true"></progress><small>${Math.round(m.udzial * 100)}% portfela${odCelu(m)}</small>
      ${m.brakuje ? `<small class="uwaga">Wydano więcej, niż jest w zakupach: brakuje ${ilosc(m.brakuje, esc(symbol(m.id)))}. Dopisz wcześniejszy zakup.</small>` : ''}</div>`).join('')}</section>` : ''}
    ${kartaKalkulatora(p)}${kartaUdzialow()}
    <section class="karta lista"><div class="naglowek"><h2>Operacje</h2></div>${lista.slice(0, ileOperacji).map(wierszOperacji).join('') || '<p class="pusto">Dodaj pierwszy zakup, a policzę średnią cenę i wynik.</p>'}
      ${lista.length > ileOperacji ? `<div class="szczegoly">${przycisk('Pokaż starsze', { akcja: 'starsze' })}</div>` : ''}</section></div>`;
}

// ---------- alerty i PIT ----------

const obserwowane = () => monety().filter(m => m.obserwowana);
const analizaZakladka = () => wybor([['dlugi', 'Cały rynek'], ['krotki', 'Krótki termin']], termin, { akcja: 'termin' }, 'Zakres analizy') + (termin === 'krotki' ? krotkoHtml(obserwowane(), INSTRUKCJA) : analizaHtml(rynek, obserwowane(), INSTRUKCJA));

function stanAlertow() {
  const a = rynek?.alerty;
  const dawno = a?.ostatnio && Date.now() - Date.parse(a.ostatnio) > 3600000;
  return !a ? `<p class="uwaga">Alerty jeszcze nie działają. Włącz je raz w skrypcie Google. <a href="${INSTRUKCJA}" target="_blank" rel="noopener">Instrukcja</a></p>`
    : `<p class="${a.blad || dawno ? 'uwaga' : 'cichy'}">${a.blad ? 'Ostatnie sprawdzenie nie powiodło się: ' + esc(a.blad) + ' ' : ''}${a.ostatnio ? 'Rynek sprawdzony: ' + esc(new Date(a.ostatnio).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) + '.' : ''}</p>`;
}

function alertyHtml() {
  const lista = wiersze('KRYPTO_ALERTY').filter(a => a.status !== 'anulowana' && !a.strategia_id), wybrana = notowanie(alert.moneta);
  return `<div class="siatka"><section class="karta"><h2>Alerty na Telegramie</h2>${stanAlertow()}
      ${kto.admin ? przelacznik('Nietypowe ruchy obserwowanych monet', ustawienie('krypto_nietypowe', true), { akcja: 'nietypowe' }) : ''}
      <small>Nietypowy to ruch dużo większy niż zwykłe wahania danej monety z ostatnich dni. O jednej monecie piszę najwyżej raz na dobę w każdą stronę.</small></section>
    <section class="karta"><h2>Nowy próg ceny</h2><form data-akcja="dodajAlert" novalidate autocomplete="off"><label for="kr-amoneta">Moneta</label><select id="kr-amoneta" name="kr_amoneta" data-zmiana="alertMoneta">${opcje(monety().map(m => [m.id, `${m.symbol}, ${m.nazwa}`]), alert.moneta, 'Wybierz')}</select>
      ${wybrana ? `<small>Teraz ${usd(wybrana.cena)}</small>` : ''}${wybor([['powyzej', 'Wzrośnie do'], ['ponizej', 'Spadnie do']], alert.rodzaj, { akcja: 'alertRodzaj' }, 'Kierunek')}
      <label for="kr-prog">Cena w dolarach</label><div class="obok"><input id="kr-prog" name="kr_prog" inputmode="decimal"><button class="glowny">Dodaj alert</button></div></form></section>
    <section class="karta lista"><div class="naglowek"><h2>Progi</h2></div>${lista.map(x => `<div class="rzad"><span class="opis"><b>${esc(symbol(x.moneta_id))} ${x.rodzaj === 'powyzej' ? 'wzrośnie do' : 'spadnie do'} ${usd(x.prog)}</b><small>${x.status === 'aktywny' ? 'Czeka' : 'Wysłany ' + esc(nazwaDnia(String(x.wyslano).slice(0, 10)).toLowerCase())}</small></span>
      ${x.status === 'aktywny' ? '' : przycisk('Włącz ponownie', { akcja: 'wznow', id: x.id })}<button type="button" class="kwadrat" data-akcja="usunAlert" data-id="${esc(x.id)}" aria-label="Usuń alert ${esc(symbol(x.moneta_id))}">${ikona('krzyzyk', 20)}</button></div>`).join('') || '<p class="pusto">Nie ma jeszcze żadnych progów.</p>'}</section></div>`;
}

const kartaKonta = k => /bybit|okx/i.test(k.nazwa);
const kontaKart = () => ustawienie('krypto_karty', null) ?? wiersze('KONTA').filter(kartaKonta).map(k => k.id);
/** Wpisy z Portfela razem z zakupami kartą. Zakupy zostają w transakcjach, tu są tylko czytane. */
function doPit() {
  // shortcut: tylko konta w złotych, bo zakup w innej walucie wymaga kursu NBP z jego dnia; dodać, gdy pojawi się takie konto karty.
  const wybrane = new Set(kontaKart()), konta = new Set(wiersze('KONTA').filter(k => moje(k) && wybrane.has(k.id) && (k.waluta || 'PLN') === 'PLN').map(k => k.id));
  const { platnosci, bezPary } = zKarty(wiersze('TRANSAKCJE'), konta, new Map(wiersze('KATEGORIE').map(k => [k.id, k])), operacje()), kartaWRoku = new Map();
  for (const p of platnosci) kartaWRoku.set(Number(p.data.slice(0, 4)), (kartaWRoku.get(Number(p.data.slice(0, 4))) || 0) + p.kwota);
  const dokumentowane = wazneOperacje().filter(o => o.rodzaj === 'kupno' || o.rodzaj === 'sprzedaz' || o.rodzaj === 'platnosc' && (!konta.has(o.konto_id) || bezPary.includes(o)));
  return { lista: [...operacje(), ...platnosci], bezPary, kartaWRoku, platnosci, operacje: dokumentowane };
}

/** Co uzupełnić, zanim przepiszesz liczby do zeznania. */
function kontrolaPit(lata, bezPary, kartaWRoku) {
  const konta = kontaGield(), nazwa = id => esc(znajdz('KONTA', id)?.nazwa || 'inne konto'), uzyte = new Set(wazneOperacje().flatMap(o => [o.konto_id, o.konto_za_id]));
  const uwagi = [...braki(operacje()).map(b => b.co === 'zakup' ? `<b>${esc(symbol(b.moneta_id))}</b>: wydano o ${ilosc(b.ilosc, '')} więcej, niż jest w zakupach. Dopisz wcześniejszy zakup, bo bez niego przepadnie koszt.`
    : b.co === 'konto' ? `<b>${nazwa(b.konto_id)}</b>: wyszło stąd o ${ilosc(b.ilosc, esc(symbol(b.moneta_id)))} więcej, niż przyszło. Dopisz zakupy z tej giełdy.`
    : `<b>${esc(RODZAJE[b.operacja.rodzaj])} ${esc(symbol(b.operacja.moneta_id))}</b>, ${esc(nazwaDnia(b.operacja.data))}: brakuje kwoty albo kursu. Anuluj ten wpis i dodaj go od nowa.`),
  ...lata.filter(x => !x.rozliczony && x.dochod && kartaWRoku.get(x.rok) > 0).map(x => `<b>${x.rok}</b>: przychód jest większy od kosztów, a część to zakupy kartą. Sprawdź, czy w Portfelu jest kupno monet, którymi płaci karta (np. USDG). Bez niego podatek wychodzi za wysoki.`),
  ...(bezPary.length ? [`Ręczne wpisy „Płatność kartą”, których nie ma wśród zakupów z tego konta: ${bezPary.length}. Jeśli to te same zakupy z inną kwotą, anuluj je w Portfelu, żeby nie liczyły się dwa razy.`] : []),
  ...konta.filter(k => kartaKonta(k) && !k.nadrzedne_id && !uzyte.has(k.id)).map(k => `<b>${esc(k.nazwa)}</b>: nie ma tu żadnej operacji. Jeśli były tam zakupy monet, dopisz je.`)];
  return `<section class="karta"><h2>Kontrola przed PIT-38</h2>${uwagi.length ? uwagi.map(u => `<p class="uwaga">${u}</p>`).join('') : '<p class="k-majatek">Nie widzę braków w zapisanych operacjach.</p>'}
    <p class="cichy">Koszty wykazuje się w PIT-38 za rok, w którym je poniesiono, także gdy nic nie sprzedano. Aplikacja nie wie o operacjach, których tu nie ma, więc porównaj liczbę wpisów z historią giełdy.</p></section>`;
}

function kartyPit() {
  const wybrane = kontaKart(), konta = wiersze('KONTA').filter(k => moje(k) && (k.waluta || 'PLN') === 'PLN' && (!k.ukryte || wybrane.includes(k.id)));
  return `<section class="karta"><h2>Zakupy kartą krypto</h2><p class="cichy">Zakupy z włączonych kont wchodzą tu same jako zapłata monetami, bez dodawania czegokolwiek w Portfelu. Włącz tylko konta, z których karta płaci monetami, a nie zwykłymi pieniędzmi.</p>
    ${konta.map(k => przelacznik(k.nazwa, wybrane.includes(k.id), { akcja: 'kartaPit', id: k.id })).join('')}</section>`;
}

function wczesniejszePit() {
  const rok = Number(dzien().slice(0, 4)), bilanse = wazneOperacje().filter(o => o.rodzaj === 'koszty').sort((a, b) => a.data < b.data ? 1 : -1);
  return `<section class="karta"><h2>Wcześniejsze lata</h2><form data-akcja="zapiszBilans" novalidate autocomplete="off">
    <label for="kr-rok">Ostatni złożony PIT-38, za rok</label><select id="kr-rok" name="kr_rok">${opcje(Array.from({ length: 7 }, (_, i) => [String(rok - 1 - i), String(rok - 1 - i)]), String(rok - 1))}</select>
    <label for="kr-bilans">Koszty, które przechodzą na następny rok</label><div class="obok"><input id="kr-bilans" name="kr_bilans" inputmode="decimal" placeholder="0,00"><button class="ciemny">Zapisz bilans</button></div>
    <small>Część o walutach wirtualnych: w zeznaniu za 2025 to pozycja 40, za 2024 pozycja 38. Wpisz 0, jeśli nic nie przeszło.</small></form>
    ${bilanse.map(wierszOperacji).join('')}
    <p class="cichy">Bilans zamyka tamten rok i wcześniejsze. Możesz potem dopisać stare zakupy, żeby zgadzały się monety i średnia cena, a koszty nie policzą się drugi raz.</p>
    <div class="obok">${przycisk('Dodaj wcześniejszą operację', { akcja: 'nowa' })}</div></section>`;
}

function pitHtml() {
  const { lista, bezPary, kartaWRoku } = doPit(), lata = podatek(lista).reverse();
  return `<div class="siatka">${kontrolaPit(lata, bezPary, kartaWRoku)}${wczesniejszePit()}${kartyPit()}${lata.map(x => `<section class="karta lista"><div class="naglowek"><h2>${x.rok}</h2><b>${x.rozliczony ? 'Rozliczony' : x.dochod ? 'Podatek ' + kwotaTxt(x.podatek) : 'Bez podatku'}</b></div>
    ${[['Przychód', 'Sprzedaż i płatności monetami' + (kartaWRoku.get(x.rok) ? ', w tym kartą ' + kwotaTxt(kartaWRoku.get(x.rok)) : ''), x.przychod], ['Koszty', 'Zakupy za pieniądze i prowizje', x.koszty], ['Koszty z poprzednich lat', '', x.zPoprzednich], x.dochod ? ['Dochód', '', x.dochod] : ['Przechodzi na kolejny rok', x.rozliczony ? 'Z wpisów. Dalej liczy się Twój bilans z PIT-38.' : '', x.nadwyzka]].map(([n, o, k]) => `<div class="rzad"><span class="opis"><b>${n}</b>${o ? `<small>${o}</small>` : ''}</span><strong>${kwotaTxt(k)}</strong></div>`).join('')}</section>`).join('') || '<section class="karta"><p class="pusto">Podsumowanie pojawi się po dodaniu operacji w Portfelu albo zakupu kartą.</p></section>'}
    <section class="karta"><h2>Jak to liczę</h2><p class="cichy">Podatek 19% płaci się od sprzedaży za pieniądze i od zapłaty monetami. Zamiana jednej monety na drugą nie jest opodatkowana i nie tworzy kosztu. Zakupy odlicza się w roku, w którym je zrobiono, nawet bez sprzedaży.</p>
      <p class="cichy">To pomoc w zebraniu danych, a nie porada podatkowa. To, czy stablecoin z karty jest dla urzędu walutą wirtualną, i cashback potwierdź u doradcy.</p>
      <p class="cichy"><a href="https://www.podatki.gov.pl/podatki-osobiste/pit/informacje-podstawowe/co-jest-opodatkowane/zbycie-kryptowalut/" target="_blank" rel="noopener">Zasady na podatki.gov.pl</a></p>
      ${lata.length ? `<div class="obok">${przycisk('Pobierz dziennik', { akcja: 'csv' })}</div>` : ''}</section></div>`;
}

// ---------- ekran ----------

function stan() {
  if (!polaczenie()) return '<p class="cichy">Ceny pobiera serwer. Najpierw połącz aplikację z Arkuszem w <a href="#ustawienia">Ustawieniach</a>.</p>';
  const link = `<a href="${INSTRUKCJA}" target="_blank" rel="noopener">Instrukcja</a>`;
  const kiedy = rynek ? 'Ceny z ' + esc(new Date(rynek.czas).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })) : '';
  return `${blad ? `<p class="uwaga">${blad === 'stary-serwer' ? 'Serwer w Arkuszu nie ma jeszcze modułu krypto. ' + link : esc(blad) + (blad.includes('instrukcji') ? ' ' + link : '')}</p>` : ''}
    <div class="naglowek kr-stan"><small role="status">${trwa ? 'Pobieram ceny…' : kiedy}${rynek ? '. Dane: <a href="https://www.coingecko.com" target="_blank" rel="noopener">CoinGecko</a>' : ''}</small>${przycisk('Odśwież', { akcja: 'odswiez' })}</div>`;
}

/** Karta na Start, gdy portfel nie jest pusty. */
export function kartaKrypto() {
  const p = portfelKrypto(), bez = ileBezDowodu(doPit());
  return !p.wartosc ? '' : `<section class="karta lista"><a class="rzad" href="#krypto"><span class="znak">${ikona('wzrost')}</span><span class="opis"><b>Krypto</b><small>Wynik ${zeZnakiem(p.wynik)}${bez ? `, bez dowodu: ${bez}` : ''}</small></span><strong>${kwotaTxt(p.wartosc)}</strong>${ikona('prawo', 20)}</a></section>`;
}
/** Zapamiętane ceny dla Start; świeże pobiera dopiero ekran Krypto. */
export async function wczytajCeny() { rynek ||= await db.meta('krypto') || null; await wczytajStan(); }

const dodajMonety = lista => zapisz(lista.map(({ id, ...pola }) => ({ tabela: 'KRYPTO_MONETY', id, pola, gdyCofniete: { obserwowana: false } })));
const zWaluty = (g, kurs) => Math.round(g * kurs);

const zbiorDowodow = dowody({ pit: doPit, symbol });
const planyZakupow = strategie({ rynek: () => rynek, notowanie, symbol, usd, monety, stanAlertow, instrukcja: INSTRUKCJA });

export const ekran = {
  tytul: 'Krypto',
  render() {
    if (Date.now() - proba > 300000) setTimeout(odswiez); // po narysowaniu, nie w trakcie
    return `${wybor(ZAKLADKI, zakladka, { akcja: 'zakladka' }, 'Część modułu')}${['pit', 'dowody'].includes(zakladka) ? '' : stan()}${{ rynek: rynekHtml, analiza: analizaZakladka, okx: () => okxHtml(cenaZl), portfel: portfelHtml, strategie: planyZakupow.html, alerty: alertyHtml, pit: pitHtml, dowody: zbiorDowodow.html }[zakladka]()}`;
  },
  akcje: {
    odswiez() { if (zakladka === 'analiza') termin === 'krotki' ? pobierzSwiece(obserwowane()) : pobierzAnalize(obserwowane().map(m => m.id)); return odswiez(); },
    termin(el) { termin = el.dataset.wartosc; },
    ...akcjeKrotko,
    zakladka(el) { zakladka = el.dataset.wartosc; f = null; },
    otworz(el) {
      const klucz = el.dataset.lista + el.dataset.id;
      otwarta = otwarta === klucz ? null : klucz;
      if (otwarta) pobierzWykres(el.dataset.id);
    },
    okres(el) { dni = Number(el.dataset.wartosc); pobierzWykres(el.dataset.id); },
    async szukaj(form) {
      try { znalezione = (await wywolaj('krypto', { co: 'szukaj', tekst: form.kr_szukaj.value })).monety; } catch (e) { blad = przyjmijBlad(e); throw blad === 'stary-serwer' ? new Error('Najpierw dodaj moduł krypto na serwerze.') : e; }
    },
    async dodajMonete(el) {
      const { miejsce, ...m } = znalezione.find(x => x.id === el.dataset.id);
      komunikat('Obserwujesz: ' + m.nazwa, (await dodajMonety([{ ...m, obserwowana: true }])).cofnij);
      znalezione = null;
      document.getElementById('kr-szukaj').value = '';
      odswiez();
    },
    async obserwuj(el) {
      const jest = znajdz('KRYPTO_MONETY', el.dataset.id), m = jest || notowanie(el.dataset.id), obserwowana = !jest?.obserwowana;
      const { cofnij } = await dodajMonety([{ id: m.id, symbol: m.symbol, nazwa: m.nazwa, obserwowana }]);
      komunikat((obserwowana ? 'Obserwujesz: ' : 'Nie obserwujesz: ') + m.nazwa, cofnij);
      if (obserwowana) odswiez();
    },
    async doAlertu(el) {
      const m = notowanie(el.dataset.id);
      if (!znajdz('KRYPTO_MONETY', m.id)) await dodajMonety([{ id: m.id, symbol: m.symbol, nazwa: m.nazwa, obserwowana: true }]);
      alert.moneta = m.id;
      zakladka = 'alerty';
    },

    udzialy() { udzialy = !udzialy; wplata = null; },
    async zapiszUdzialy(form) {
      const cele = [...form.querySelectorAll('[data-moneta]')].map(i => [i.dataset.moneta, i.value.trim() ? liczba(i.value) ?? (Number(i.value.replace(',', '.')) === 0 ? 0 : NaN) : 0]);
      if (cele.some(([, c]) => Number.isNaN(c))) throw new Error('Wpisz procenty jako liczby, na przykład 60.');
      const suma = Math.round(cele.reduce((s, [, c]) => s + c, 0) * 100) / 100;
      if (suma && suma !== 100) throw new Error(`Razem jest ${String(suma).replace('.', ',')}%, a powinno być 100%.`);
      const zmiany = cele.filter(([id, c]) => c !== celUdzialu(id)).map(([id, c]) => ({ tabela: 'KRYPTO_MONETY', id, pola: { cel_udzial: c || null } }));
      if (zmiany.length) komunikat(suma ? 'Zapisano docelowy podział' : 'Usunięto docelowy podział', (await zapisz(zmiany)).cofnij);
      form.reset();
      udzialy = false;
      wplata = null;
    },
    wplata(form) {
      const kwota = grosze(form.kr_wplata.value), lista = doPodzialu(portfelKrypto());
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!lista) throw new Error('Brakuje ceny jednej z monet. Najpierw odśwież ceny.');
      wplata = rozdzielWplate(lista, kwota);
    },
    kalkMoneta(el) { kalk.moneta = el.value; kalk.wynik = null; },
    async kalkWaluta(el) {
      if (el.dataset.wartosc === 'EUR') kursEuro ??= (await wywolaj('krypto', { co: 'kurs', waluta: 'EUR', data: dzien() })).kurs;
      kalk.waluta = el.dataset.wartosc;
      kalk.wynik = null;
    },
    policzZysk(form) {
      const pole = n => form.querySelector(`[data-pole="${n}"]`).value, ile = liczba(pole('kilosc')), koszt = grosze(pole('kkoszt') || '0'), cena = liczba(pole('kcena')), kurs = kursKalk();
      if (!ile) throw new Error('Wpisz ilość monet większą od zera.');
      if (koszt === null || koszt < 0) throw new Error('Popraw kwotę, którą zapłacono, na przykład 1250,50.');
      if (!cena) throw new Error('Wpisz cenę większą od zera.');
      if (!kurs) throw new Error('Nie znam jeszcze kursu dolara. Najpierw odśwież ceny.');
      kalk.wynik = { ilosc: ile, koszt, cena: cena * kurs * 100 };
    },
    nowa() { zakladka = 'portfel'; f = { rodzaj: 'kupno', waluta: 'PLN', moneta: '', za: '', konto: kontoOkx(), zKonta: '' }; },
    zamknij() { f = null; },
    rodzaj(el) { f.rodzaj = el.dataset.wartosc; },
    waluta(el) { f.waluta = el.dataset.wartosc; },
    pole(el) { f[el.dataset.pole] = el.value; },
    starsze() { ileOperacji += 50; },
    async zapiszOperacje(form) {
      const { rodzaj, waluta } = f, data = form.kr_data.value, wartosc = n => form.elements['kr_' + n]?.value ?? '', pola = { rodzaj, data, konto_id: f.konto };
      const ile = (n, opis) => { const x = liczba(wartosc(n)); if (!x) throw new Error('Wpisz ' + opis + ' większą od zera.'); return x; };
      if (!f.moneta) throw new Error('Wybierz monetę.');
      Object.assign(pola, { moneta_id: f.moneta, ilosc: ile('ilosc', 'ilość') });
      if (rodzaj === 'zamiana') {
        if (!f.za || f.za === f.moneta) throw new Error('Wybierz dwie różne monety.');
        Object.assign(pola, { moneta_za_id: f.za, ilosc_za: ile('ilosc_za', 'ilość oddaną') });
      }
      if (rodzaj === 'przeniesienie') {
        if (!f.zKonta || !f.konto || f.zKonta === f.konto) throw new Error('Wybierz dwa różne konta.');
        Object.assign(pola, { konto_za_id: f.zKonta, ilosc_za: ile('ilosc_za', 'ilość wysłaną') });
        if (pola.ilosc > pola.ilosc_za) throw new Error('Nie mogło dotrzeć więcej monet, niż wysłano.');
      }
      if (!f.konto) throw new Error('Wybierz konto. Dzięki niemu wpis widzi tylko osoba, która widzi to konto.');
      if (!data || data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
      if (['kupno', 'sprzedaz', 'platnosc'].includes(rodzaj)) {
        const kwota = grosze(wartosc('kwota')), prowizja = wartosc('prowizja').trim() ? grosze(wartosc('prowizja')) : 0;
        if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
        if (!(prowizja >= 0)) throw new Error('Popraw prowizję albo zostaw puste pole.');
        const kurs = waluta === 'PLN' ? 1 : (await wywolaj('krypto', { co: 'kurs', waluta, data })).kurs;
        Object.assign(pola, { kwota: zWaluty(kwota, kurs), kwota_prowizji: zWaluty(prowizja, kurs) }, kurs === 1 ? {} : { waluta, kurs });
      }
      const { cofnij } = await zapisz([{ tabela: 'KRYPTO_OPERACJE', pola: { ...pola, status: 'zapisana', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } }]);
      form.reset();
      f = null;
      komunikat('Zapisano: ' + RODZAJE[rodzaj], cofnij);
      odswiez();
    },
    async zapiszBilans(form) {
      const kwota = grosze(form.kr_bilans.value), rok = Number(form.kr_rok.value), data = `${rok + 1}-01-01`;
      if (kwota === null || kwota < 0) throw new Error('Wpisz kwotę z zeznania, na przykład 1250,50. Wpisz 0, jeśli nic nie przeszło.');
      const konto_id = kontoOkx() || kontaGield()[0]?.id, jest = wazneOperacje().find(o => o.rodzaj === 'koszty' && o.data === data);
      if (!konto_id) throw new Error('Najpierw dodaj konto giełdy na ekranie Konta.');
      const { cofnij } = await zapisz([jest ? { tabela: 'KRYPTO_OPERACJE', id: jest.id, pola: { kwota } }
        : { tabela: 'KRYPTO_OPERACJE', pola: { rodzaj: 'koszty', data, kwota, konto_id, status: 'zapisana', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } }]);
      document.getElementById('kr-bilans').value = ''; // zapis narysował formularz od nowa
      komunikat(`Zapisano bilans z PIT-38 za ${rok}`, cofnij);
    },
    async kartaPit(el) {
      const k = kontaKart(), { id } = el.dataset;
      await zapiszUstawienie('krypto_karty', k.includes(id) ? k.filter(x => x !== id) : [...k, id]);
    },
    async anuluj(el) {
      const status = znajdz('KRYPTO_OPERACJE', el.dataset.id).status === 'anulowana' ? 'zapisana' : 'anulowana';
      komunikat(status === 'anulowana' ? 'Anulowano operację' : 'Przywrócono operację', (await zapisz([{ tabela: 'KRYPTO_OPERACJE', id: el.dataset.id, pola: { status } }])).cofnij);
    },
    ...akcjeOkx(monetaZOkx),
    ...planyZakupow.akcje,
    ...zbiorDowodow.akcje,

    async nietypowe() { await zapiszUstawienie('krypto_nietypowe', !ustawienie('krypto_nietypowe', true)); },
    alertMoneta(el) { alert.moneta = el.value; },
    alertRodzaj(el) { alert.rodzaj = el.dataset.wartosc; },
    async dodajAlert(form) {
      const prog = liczba(form.kr_prog.value), cena = notowanie(alert.moneta)?.cena;
      if (!alert.moneta) throw new Error('Wybierz monetę.');
      if (!prog) throw new Error('Wpisz cenę większą od zera.');
      if (cena != null && (alert.rodzaj === 'powyzej' ? cena >= prog : cena <= prog)) throw new Error(`Cena już jest ${alert.rodzaj === 'powyzej' ? 'powyżej' : 'poniżej'} tego progu: ${usd(cena)}.`);
      const { cofnij } = await zapisz([{ tabela: 'KRYPTO_ALERTY', pola: { moneta_id: alert.moneta, rodzaj: alert.rodzaj, prog, status: 'aktywny' }, gdyCofniete: { status: 'anulowana' } }]);
      document.getElementById('kr-prog').value = ''; // zapis narysował formularz od nowa
      komunikat('Dodano alert: ' + symbol(alert.moneta), cofnij);
    },
    async wznow(el) { await zapisz([{ tabela: 'KRYPTO_ALERTY', id: el.dataset.id, pola: { status: 'aktywny' } }]); },
    async usunAlert(el) { komunikat('Usunięto alert', (await zapisz([{ tabela: 'KRYPTO_ALERTY', id: el.dataset.id, pola: { status: 'anulowana' } }])).cofnij); },

    csv() {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([dziennikCsv(doPit().lista, symbol)], { type: 'text/csv' }));
      a.download = `krypto-pit38-${dzien()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    },
  },
};
