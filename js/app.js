// Start, nawigacja i przekazywanie zdarzeń do ekranów.
import { wczytaj, gdyZmiana } from './dane.js';
import * as sync from './sync.js';
import { polaczenie } from './api.js';
import { komunikat, dzien } from './util.js';
import { kwotaTxt } from './pieniadze.js';
import { ikona } from './ikony.js';
import { ekran as start } from './ekrany/start.js';
import { ekran as konta, odswiezKursy } from './ekrany/konta.js';
import { ekran as kategorie, zalozKaucje } from './ekrany/kategorie.js';
import { ekran as ustawienia } from './ekrany/ustawienia.js';
import { ekran as transakcje } from './ekrany/transakcje.js';
import { ekran as dodaj } from './ekrany/dodaj.js';
import { ekran as planowane, ileZaleglych, pieniadzePodReka } from './ekrany/planowane.js';
import { ekran as pozyczki } from './ekrany/pozyczki.js';
import { uruchom } from './ekrany/szybkie.js';
import { ekran as importuj, pobierzWyciagi } from './ekrany/import.js';
import { ekran as budzet } from './ekrany/budzet.js';
import { ekran as analiza } from './ekrany/analiza.js';
import { ekran as majatek, zapiszMigawke } from './ekrany/majatek.js';
import { ekran as skrzynka, pobierzMost } from './ekrany/skrzynka.js';
import { ekran as kieszonkowe } from './ekrany/kieszonkowe.js';
import { ekran as cele } from './ekrany/cele.js';
import { ekran as oszczednosci } from './ekrany/oszczednosci.js';
import { ekran as instrukcje, pytajnik } from './ekrany/instrukcje.js';
import { ekran as krypto, wczytajCeny } from './ekrany/krypto.js';
import { ekran as zgloszenia, przyciskZgloszenia } from './ekrany/zgloszenia.js';

/*
 * Ekran: { tytul, render(): html, akcje: { nazwa(element) } }.
 * <button data-akcja="x">, <form data-akcja="x"> i <input data-zmiana="x"> wywołują akcje.x(element).
 * Po akcji ekran rysuje się od nowa. Błąd rzucony w akcji pokazuje się w dymku.
 */
const TRASY = {
  start, planowane, transakcje, dodaj, pozyczki, oszczednosci, cele, konta, kategorie, ustawienia, budzet, skrzynka, krypto, kieszonkowe, instrukcje, zgloszenia, analiza, majatek, import: importuj,
  wiecej: { tytul: 'Więcej', render: () => `<section class="karta lista">${MENU.slice(3).map(([id, n, i, opis]) => `<a class="rzad" href="#${id}"><span class="znak">${ikona(i)}</span><span class="opis"><b>${n}</b><small>${opis}</small></span>${ikona('prawo', 20)}</a>`).join('')}</section>` },
};
const MENU = [
  ['start', 'Start', 'dom'],
  ['planowane', 'Planowane', 'kalendarz'],
  ['transakcje', 'Transakcje', 'lista'],
  ['budzet', 'Budżet i cele', 'budzet', 'Limity, oszczędności i cele'],
  ['analiza', 'Analiza i majątek', 'slupki', 'Wykresy przepływów i planu, majątek netto'],
  ['skrzynka', 'Paragony', 'paragon', 'Paragony i rozliczenie z mamą do zatwierdzenia'],
  ['krypto', 'Krypto', 'wzrost', 'Rynek, portfel, alerty i PIT-38'],
  ['kieszonkowe', 'Kieszonkowe', 'dzieci', 'Cotygodniowa wypłata, salda i cele dzieci'],
  ['import', 'Import', 'wczytaj', 'Wyciągi z Erste, Revoluta i karty OKX'],
  ['konta', 'Konta i kategorie', 'portfel', 'Salda, nowe konto, grupy i podkategorie'],
  ['pozyczki', 'Pożyczki', 'dlon', 'Kto komu ile oddaje'],
  ['zgloszenia', 'Zgłoszenia', 'dymek', 'Problemy i pomysły dotyczące aplikacji'],
  ['ustawienia', 'Ustawienia i instrukcje', 'suwaki', 'Podział, Arkusz, kopia danych, pomoc'],
];
// Ekrany pod wspólną pozycją menu; pierwszy w wierszu jest w MENU.
const ZAKLADKI = [
  [['budzet', 'Budżet'], ['oszczednosci', 'Oszczędności'], ['cele', 'Cele']],
  [['analiza', 'Analiza'], ['majatek', 'Majątek']],
  [['konta', 'Konta'], ['kategorie', 'Kategorie']],
  [['ustawienia', 'Ustawienia'], ['instrukcje', 'Instrukcje']],
];
const zakladki = t => ZAKLADKI.find(z => z.some(([id]) => id === t));
const wMenu = t => zakladki(t)?.[0][0] || t;
const podWiecej = MENU.slice(3).map(m => m[0]);

const widok = document.getElementById('widok');
const trasa = () => { const t = location.hash.slice(1); return Object.hasOwn(TRASY, t) ? t : 'start'; };
const klucz = el => el.name || (el.dataset.akcja && [el.dataset.akcja, el.dataset.id, el.dataset.wartosc, el.dataset.pole, el.dataset.filar, el.dataset.o].join('|'));

function rysuj() {
  const t = trasa(), e = TRASY[t];
  // Niezapisany tekst i fokus przeżywają przerysowanie, np. gdy w tle przyszły zmiany z Arkusza.
  const wpisane = new Map([...widok.querySelectorAll('input[name]:not([type=file])')].filter(i => i.value !== i.defaultValue).map(i => [i.name, i.value]));
  const f = widok.contains(document.activeElement) ? klucz(document.activeElement) : null;
  const przewiniete = [...widok.querySelectorAll('.pasek[id]')].map(p => [p.id, p.scrollLeft, p.scrollTop]);
  const zaznaczenie = f && document.activeElement.selectionStart != null ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const razem = zakladki(t), tytul = razem ? MENU.find(m => m[0] === wMenu(t))[1] : e.tytul;
  const naglowek = e.bezNaglowka ? '' : `<div class="tytul">${podWiecej.includes(wMenu(t)) ? `<a class="kwadrat tylko-telefon" href="#wiecej" aria-label="Wróć do Więcej">${ikona('wstecz', 24)}</a>` : ''}<h1>${tytul}</h1>${pytajnik(t)}${t === 'zgloszenia' ? '' : przyciskZgloszenia}</div>${razem ? `<nav class="wybor" aria-label="${tytul}">${razem.map(([id, n]) => `<a href="#${id}"${id === t ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>` : ''}`;
  widok.innerHTML = naglowek + e.render();
  for (const i of widok.querySelectorAll('input[name]')) if (wpisane.has(i.name)) i.value = wpisane.get(i.name);
  for (const [id, x, y] of przewiniete) document.getElementById(id)?.scrollTo(x, y);
  if (f) {
    const el = [...widok.querySelectorAll('input,textarea,select,button')].find(x => klucz(x) === f);
    el?.focus({ preventScroll: true });
    if (zaznaczenie && el) el.setSelectionRange(...zaznaczenie);
  }
  document.title = e.tytul + ' – Finanse';
}

function nawigacja() {
  const t = trasa();
  const link = ([id, n, i], tu = id === wMenu(t)) => `<a href="#${id}"${tu ? ' aria-current="page"' : ''}>${ikona(i)}<span>${n}</span></a>`;
  document.getElementById('boczne').innerHTML = '<b class="marka">Finanse<span id="suma"></span></b>' + MENU.map(m => link(m)).join('') + '<p id="stan" role="status"></p>';
  document.getElementById('dolne').innerHTML = MENU.slice(0, 2).map(m => link(m)).join('')
    + `<a class="dodaj" href="#dodaj" aria-label="Dodaj transakcję">${ikona('plus', 28)}</a>` + link(MENU[2]) + link(['wiecej', 'Więcej', 'wiecej'], podWiecej.includes(wMenu(t)) || t === 'wiecej');
  stanSynchronizacji();
  plakietka();
}

/** Liczba zaległych przy „Planowane” w menu i suma pieniędzy przy „Finanse”. */
function plakietka() {
  const { konta, razem } = pieniadzePodReka();
  document.getElementById('suma').textContent = konta.length ? kwotaTxt(razem) : '';
  const ile = ileZaleglych();
  for (const a of document.querySelectorAll('nav [href="#planowane"]')) {
    a.querySelector('.plakietka')?.remove();
    if (ile) a.insertAdjacentHTML('beforeend', `<b class="plakietka" aria-label="zaległe: ${ile}">${ile}</b>`);
  }
}

function stanSynchronizacji() {
  const { blad, czeka, odrzucone, trwa } = sync.stan;
  const zle = polaczenie() && (blad || odrzucone);
  document.getElementById('stan').textContent = !polaczenie() ? 'Tylko na tym urządzeniu' : odrzucone ? 'Arkusz odrzucił zmiany' : blad ? 'Bez połączenia z Arkuszem' : trwa ? 'Synchronizuję…' : czeka ? 'Czeka na wysłanie: ' + czeka : 'Zapisane w Arkuszu';
  document.body.classList.toggle('problem', !!zle);
  if (trasa() === 'ustawienia') rysuj();
}

let zrobione = '';
/** Raz dziennie, po udanej synchronizacji: brakująca podkategoria „Kaucje”, kursy walut, a po nich punkt na wykresie majątku. */
async function razDziennie() {
  if (!sync.stan.ostatnio || sync.stan.trwa || zrobione === dzien()) return;
  zrobione = dzien();
  await zalozKaucje();
  await odswiezKursy();
  await zapiszMigawke();
}

async function wykonaj(nazwa, el) {
  const akcja = TRASY[trasa()].akcje?.[nazwa];
  if (!akcja || el.ariaBusy === 'true') return;
  el.ariaBusy = 'true'; // drugie dotknięcie nie zapisze tego samego dwa razy
  try { await akcja(el); } catch (e) { komunikat(e.message); } finally { el.ariaBusy = null; }
  rysuj();
}
widok.addEventListener('click', z => { const el = z.target.closest('button[data-akcja]'); if (el) wykonaj(el.dataset.akcja, el); });
widok.addEventListener('submit', z => { z.preventDefault(); wykonaj(z.target.dataset.akcja, z.target); });
widok.addEventListener('change', z => { if (z.target.dataset.zmiana) wykonaj(z.target.dataset.zmiana, z.target); });

addEventListener('hashchange', () => { nawigacja(); widok.innerHTML = ''; rysuj(); scrollTo(0, 0); });

addEventListener('odrysuj', rysuj); // ekran prosi o to, gdy skończy pobierać coś w tle

if ('serviceWorker' in navigator) {
  const byla = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (byla) komunikat('Jest nowa wersja aplikacji.', () => location.reload(), 'Odśwież'); });
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
navigator.storage?.persist?.();

try {
  await wczytaj();
  await wczytajCeny();
  nawigacja();
  rysuj();
  uruchom();
  gdyZmiana(() => { rysuj(); plakietka(); });
  sync.gdyStan(stanSynchronizacji);
  sync.gdyStan(() => razDziennie().catch(e => console.warn(e)));
  await sync.start();
  rysuj();
  await Promise.all([pobierzMost(), pobierzWyciagi()]);
  rysuj();
} catch (e) {
  widok.textContent = 'Nie udało się otworzyć danych na tym urządzeniu: ' + e.message;
}
