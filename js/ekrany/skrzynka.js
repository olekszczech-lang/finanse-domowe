// Do zatwierdzenia: paragony i rozliczenie z mamą z panelu. Ten sam formularz dzieli dowolną płatność na części.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt, kierunek } from '../pieniadze.js';
import { staleZakupy, wczytajMost, doZatwierdzenia, pasujacePlatnosci, podobnePlatnosci, doKwotyBanku, wiekszeSplaty, zeSplaty, rozpisz, rozpiszNaKonta, sumaCzesci, kosztyAuta, serieZPanelu, stanGarazu, przyjmijZmiane, zostawJeden } from '../skrzynka.js';
import { uprosc, poKolei } from '../transakcje.js';
import { polaczenie, wywolaj } from '../api.js';
import * as db from '../db.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kontoDomyslne, osobyRozliczen, dlaKogo, kategorieDla, podkategorie, kafle, uwagaWyciagu } from './wpisy.js';
import { kontoDziecka, kategoria as kategoriaKieszonkowego } from './kieszonkowe.js';
import { zeSplatami, splataZakupu } from '../odroczone.js';
import { nowaSeriaDoZapisu, odstepTxt } from '../serie.js';
import { czyWplyw } from '../planowane.js';
import { otwarteDlaParagonow, wszystkieTerminy, dataTxt, ustawZwrotyVat } from './planowane.js';
import { nazwaMiesiaca } from './transakcje.js';

const INSTRUKCJA = 'https://github.com/olekszczech-lang/finanse-domowe/blob/main/apps-script/WDROZENIE.md#6-paragony-i-mama-z-panelu';
let most = null, blad = '', s = null, nr = 0; // s: otwarta pozycja { klucz, nazwa, data, kwota, czesci, cel, wpis }
const autaWPlanie = () => wszystkieTerminy(wiersze('PLANOWANE').filter(p => p.garaz_id));
/** Koszty auta także z odległym terminem, bo olej zmienia się nieraz pół roku wcześniej. */
const otwarte = () => { const w = otwarteDlaParagonow(); return [...w, ...autaWPlanie().filter(a => a.otwarte && !w.some(x => x.klucz === a.klucz))]; };
const dzieci = () => wiersze('OSOBY').filter(o => o.rola === 'dziecko'), osoby = () => [...osobyRozliczen(), ...dzieci()];
function kontaDzieci(czesci) {
  for (const o of dzieci()) if (!kontoDziecka(o) && czesci.some(c => c.co === 'osoba:' + o.id)) throw new Error(`Najpierw załóż konto w Kieszonkowem: ${o.nazwa}.`);
  return new Map(dzieci().filter(kontoDziecka).map(o => [o.id, { konto_dziecka_id: kontoDziecka(o).id, kategoria_id: kategoriaKieszonkowego() }]));
}
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');

/** Ostatnia kopia z panelu od razu, świeża po odpowiedzi serwera. */
export async function pobierzMost() {
  if (!kto.admin) return;
  try {
    const zapisany = await db.meta('most');
    if (!most && zapisany) most = wczytajMost(zapisany);
    if (!polaczenie()) return;
    const { tresc } = await wywolaj('most');
    if (tresc) { most = wczytajMost(tresc); await db.zapiszMeta('most', tresc); }
    blad = '';
  } catch (e) { blad = e.message === 'Nieznana akcja.' ? 'stary-serwer' : e.message; }
}

// Po powrocie z panelu dokumenty pojawiają się same.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  const stan = () => blad + most?.czas, przed = stan();
  await pobierzMost();
  if (stan() !== przed) dispatchEvent(new Event('odrysuj'));
});

/** Zdjęcia paragonu leżą na Dysku właściciela, a numer pliku nie zmienia się po przeniesieniu do folderu. */
export function zdjeciaParagonu(klucz) {
  const pliki = (most && most.paragony.find(p => 'paragon:' + p.id === klucz)?.pliki) || [];
  return pliki.length ? `<div class="obok">${pliki.map((id, i) => `<a class="link" href="https://drive.google.com/file/d/${encodeURIComponent(id)}/view" target="_blank" rel="noopener">Zobacz paragon${pliki.length > 1 ? ' ' + (i + 1) : ''}</a>`).join('')}</div>` : '';
}
/** Adres panelu z aparatem, gdy panel choć raz przysłał dane. */
export const adresPanelu = () => most?.panel;
/** Ile miesięcznie kosztują stałe zakupy w kategorii, według paragonów w panelu. */
export const staleWKategorii = id => staleZakupy(most, id, mapa('KATEGORIE'));
/** Kupno i sprzedaż monet, które panel odczytał ze screenów OKX. */
export const screenyGieldy = () => most?.dowody || [];
const pominiete = () => new Set(wiersze('SKRZYNKA').filter(w => w.status === 'pominieta').map(w => w.id));
export const doDecyzji = (bez = pominiete()) => doZatwierdzenia(most, { transakcje: wiersze('TRANSAKCJE'), kategorie: mapa('KATEGORIE'), osoby: wiersze('OSOBY'), pominiete: bez, otwarte: otwarte() });
/** Zwrot VAT z niezatwierdzonych rozliczeń z mamą, w kształcie terminu z planu. Kwota jest zawsze z panelu, więc nic się tu nie zapisuje. */
ustawZwrotyVat(() => doDecyzji().filter(p => p.vat).map(p => ({ klucz: p.klucz, miesiac: p.miesiac, wToku: p.wToku, kiedy: p.termin, zostalo: p.vat, p: { typ: 'przychod', konto_id: p.konto_id } })));
const auta = (bez = pominiete()) => kosztyAuta(most, { planowane: wiersze('PLANOWANE'), terminy: autaWPlanie(), pominiete: bez });
const serie = (bez = pominiete()) => serieZPanelu(most, { planowane: wiersze('PLANOWANE'), kategorie: mapa('KATEGORIE'), pominiete: bez });
/** Pominięte, które nadal są w danych z panelu. */
function listaPominietych() {
  const p = pominiete(), nic = new Set();
  return p.size ? [...auta(nic), ...serie(nic), ...doDecyzji(nic)].filter(x => p.has(x.klucz)) : [];
}
export function kartaSkrzynki() {
  const n = doDecyzji().filter(p => p.rodzaj !== 'mama').length + auta().length + serie().length;
  return n ? `<section class="karta lista"><a class="rzad" href="#skrzynka"><span class="znak">${ikona('paragon')}</span><span class="opis"><b>Z panelu do zatwierdzenia: ${n}</b></span>${ikona('prawo', 20)}</a></section>` : '';
}

/** Dzieli zapisany wpis, np. jeden przelew z pensją i zwrotem za zakupy. */
export function podziel(id) {
  const t = znajdz('TRANSAKCJE', id), znak = kierunek(t.typ);
  otworz({ klucz: 'podzial:' + id, nazwa: t.nazwa, data: t.data, kwota: znak * t.kwota, czesci: [{ co: t.osoba_id ? 'osoba:' + t.osoba_id : t.kategoria_id || '', znak, kwota: t.kwota, opis: '' }] }, t);
  location.hash = '#skrzynka';
}
function otworz(p, wpis) {
  const wpisy = wiersze('TRANSAKCJE'), podobna = podobnePlatnosci(p, wpisy)[0];
  const pasujaca = wpis || (podobna && p.wybrane?.get(podobna.id) && podobna) || pasujacePlatnosci(p, wpisy, dzien())[0] || podobna;
  const poprzednia = [...wpisy].sort(poKolei).find(t => uprosc(t.nazwa) === uprosc(p.nazwa) && kontaAktywne().some(k => k.id === t.konto_id));
  const czynne = kontaAktywne().some(k => k.id === p.konto_id) && p.konto_id;
  s = { ...p, wpis, data: p.data || dzien(), cel: pasujaca ? 'wpis:' + pasujaca.id : 'konto:' + (czynne || poprzednia?.konto_id || kontoDomyslne() || ''),
    czesci: p.czesci.map(c => ({ ...c, nr: ++nr, kwota: naTekst(c.kwota) })) };
  s.wybor = s.czesci.find(c => !c.co)?.nr;
}

const czesci = () => s.czesci.map(c => ({ ...c, kwota: grosze(c.kwota) ?? 0 }));
const zostalo = () => s.kwota - sumaCzesci(czesci());
const stanSumy = () => s.klucz.startsWith('mama:') ? `${sumaCzesci(czesci()) > 0 ? 'Mama oddaje' : 'Przelew do mamy'}: ${kwotaTxt(Math.abs(sumaCzesci(czesci())))}` : zostalo() ? `Do rozpisania: ${kwotaTxt(Math.abs(zostalo()))}${zostalo() * s.kwota < 0 ? ' za dużo' : ''}` : 'Suma się zgadza';
document.addEventListener('input', z => {
  if (s && z.target.name?.startsWith('au_')) s[{ au_kwota: 'kwota', au_termin: 'termin', au_konto: 'konto_id' }[z.target.name]] = z.target.value;
  if (!s || !z.target.closest('#rozpis')) return;
  const c = s.czesci.find(x => z.target.name === 'sk_kwota_' + x.nr);
  if (c) { c.kwota = z.target.value; document.getElementById('sk-suma').textContent = stanSumy(); }
  if (z.target.name === 'sk_data') s.data = z.target.value;
  // Od razu przy pisaniu, bo przerysowanie po wyjściu z pola gubiłoby dotknięcie „Zatwierdź”.
  if (z.target.name === 'sk_druga') { s.druga.kwota = z.target.value; dobierz(); dispatchEvent(new Event('odrysuj')); }
});
addEventListener('hashchange', () => { if (location.hash !== '#skrzynka') s = null; });

/** Kafelki jak przy dodawaniu wpisu. Kategoria z podkategoriami zostaje otwarta, żeby dało się ją doprecyzować. */
function kafelki(lista, co) {
  const k = znajdz('KATEGORIE', co), glowna = k?.rodzic_id || co, pod = lista.some(x => x.id === glowna) ? podkategorie(glowna) : [];
  return `${kafle(lista, glowna, 'co')}
    ${pod.length ? wybor(pod.map(p => [p.id, p.nazwa]), co, { akcja: 'co' }, 'Podkategoria') : ''}`;
}
const zlotowki = () => kontaAktywne().filter(k => (k.waluta || 'PLN') === 'PLN');
const opcja = (w, n, wybrana) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`;
function przeznaczenie({ co, znak }) {
  const minus = znak < 0, plany = otwarte().filter(w => kierunek(w.p.typ) === znak), grupa = (n, html) => `<span class="etykieta">${n}</span>${html}`;
  return `<div class="na-co">${minus ? '' : grupa('Przychód', kafelki(kategorieDla('przychod'), co))}
    ${minus ? kafelki(kategorieDla('wydatek'), co) : ''}
    ${osoby().length ? grupa('Rozliczenia', wybor(osoby().map(o => ['osoba:' + o.id, minus ? dlaKogo(o) : 'Oddaje: ' + o.nazwa]), co, { akcja: 'co' }, 'Rozliczenia')) : ''}
    ${plany.length ? `<details><summary>Zaplanowane: ${plany.length}</summary>${wybor(plany.map(w => ['plan:' + w.klucz, `${w.p.nazwa}, ${dataTxt(w.kiedy)}`]), co, { akcja: 'co' }, 'Zaplanowane')}</details>` : ''}
    ${minus ? '' : grupa('Zwrot za zakup', kafelki(kategorieDla('wydatek'), co))}</div>`;
}
const TYP_OSOBY = { 'pozyczka-udzielona': 'Pożyczył', 'splata-otrzymana': 'Oddaje', 'pozyczka-otrzymana': 'Winien jestem', 'splata-oddana': 'Oddaję' };
/** Przycisk z ikoną i nazwą tego, na co idzie część. */
function naCo(c) {
  const k = znajdz('KATEGORIE', c.co), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k, [rodzaj] = c.co.split(':');
  const osoba = rodzaj === 'osoba' && znajdz('OSOBY', c.co.slice(6)), plan = rodzaj === 'plan' && otwarte().find(w => 'plan:' + w.klucz === c.co);
  const nazwa = k?.nazwa || (c.pola?.typ && rodzaj === 'osoba' && `${TYP_OSOBY[c.pola.typ]}: ${osoba?.nazwa || c.nowaOsoba}`) || (osoba && (c.znak < 0 ? dlaKogo(osoba) : 'Oddaje: ' + osoba.nazwa)) || plan?.p?.nazwa || 'Wybierz kategorię';
  return `<button type="button" class="co-wybor" aria-expanded="${s.wybor === c.nr}" data-akcja="wybierz" data-id="${c.nr}"><i class="${k ? 'k-' + esc(glowna?.grupa) : 'uwaga'}">${ikona(k ? glowna?.ikona : osoba || c.nowaOsoba ? 'dlon' : plan ? 'kalendarz' : 'metka', 22)}</i>
    <span>${esc(nazwa)}${k?.rodzic_id ? `<small>${esc(glowna?.nazwa)}</small>` : ''}</span>${ikona('dol', 18)}</button>`;
}

/** Pełna nazwa płatności z planu, bo na telefonie lista ją ucina. */
function opisCzesci({ co, opis }) {
  const w = co.startsWith('plan:') && otwarte().find(x => 'plan:' + x.klucz === co), tekst = w ? `${w.p.nazwa}, termin ${dataTxt(w.termin)}` : opis;
  return `<small>${esc(tekst)}</small>`;
}

/** Kwoty ze znakiem: pierwsza płatność i druga, gdy paragon zapłacono z dwóch kont. */
function naPlatnosci() {
  const druga = s.druga ? Math.sign(s.kwota) * (grosze(s.druga.kwota) || 0) : 0;
  return [s.kwota - druga, druga];
}
/** Po zmianie kwot wybiera zapisane już płatności, które do nich pasują, a gdy przestają pasować, wraca do nowego wpisu z konta. */
function dobierz() {
  const [pierwsza, druga] = naPlatnosci();
  for (const [o, kwota, poza] of [[s, pierwsza], ...(s.druga ? [[s.druga, druga, s]] : [])]) {
    const l = wpisyNa(kwota, poza?.cel);
    if (l.some(t => 'wpis:' + t.id === o.cel)) continue;
    o.nowy = o.cel.startsWith('konto:') ? o.cel : o.nowy || 'konto:' + znajdz('TRANSAKCJE', o.cel.slice(5)).konto_id;
    o.cel = l[0] ? 'wpis:' + l[0].id : o.nowy;
  }
}
const wpisyNa = (kwota, poza) => kwota ? pasujacePlatnosci({ ...s, kwota }, wiersze('TRANSAKCJE'), dzien()).filter(t => 'wpis:' + t.id !== poza) : [];
function splatyRazem(cel) {
  const l = wiekszeSplaty(s, wiersze('TRANSAKCJE'));
  return l.length ? `<optgroup label="Część spłaty Allegro Pay">${l.map(t => opcja('splata:' + t.id, `${kwotaTxt(t.kwota)}, ${dataTxt(t.data)}, ${znajdz('KONTA', t.konto_id)?.nazwa || ''}`, cel)).join('')}</optgroup>` : '';
}
const podobne = () => s.druga || s.wpis ? [] : podobnePlatnosci(s, wiersze('TRANSAKCJE'));
function wyborPlatnosci(nazwa, etykieta, cel, pasujace) {
  return `<label for="${nazwa}">${etykieta}</label><select id="${nazwa}" name="${nazwa}" data-zmiana="${nazwa === 'sk-cel' ? 'cel' : 'celDrugiej'}">
      ${pasujace.length ? `<optgroup label="Już zapisana">${pasujace.map(t => opcja('wpis:' + t.id, `${t.nazwa}, ${dataTxt(t.data)}, ${znajdz('KONTA', t.konto_id)?.nazwa || ''}`, cel)).join('')}</optgroup>` : ''}
      ${nazwa === 'sk-cel' && podobne().length ? `<optgroup label="Ten sam sklep, inna kwota">${podobne().map(t => opcja('wpis:' + t.id, `${kwotaTxt(t.kwota)}, ${t.nazwa}, ${dataTxt(t.data)}, ${znajdz('KONTA', t.konto_id)?.nazwa || ''}`, cel)).join('')}</optgroup>` : ''}
      ${nazwa === 'sk-cel' && !s.druga ? splatyRazem(cel) : ''}<optgroup label="Nowy wpis z konta">${zlotowki().map(k => opcja('konto:' + k.id, k.nazwa, cel)).join('')}</optgroup></select>`;
}

function formularz() {
  const [pierwsza, druga] = naPlatnosci(), nowy = [s.cel, s.druga?.cel].some(c => c?.startsWith('konto:')), inna = podobne().find(t => 'wpis:' + t.id === s.cel);
  return `<form id="rozpis" class="szczegoly" data-akcja="zatwierdz" novalidate autocomplete="off">${zdjeciaParagonu(s.wpis?.platnosc_id || s.klucz)}
    ${s.brak?.length ? `<p class="uwaga">Bez rat, które są już zapłacone albo których nie ma w Planowanych: ${esc(s.brak.join(', '))}. Zapisze się tylko to, co widać niżej. Jeśli całe rozliczenie jest już zapisane, wybierz „Pomiń”.</p>` : ''}
    ${s.czesci.map(c => `<div class="czesc">${naCo(c)}
      ${opisCzesci(c)}<span aria-hidden="true">${c.znak > 0 ? '+' : '−'}</span><input name="sk_kwota_${c.nr}" inputmode="decimal" aria-label="Kwota" value="${esc(c.kwota)}">
      <button type="button" class="kwadrat" data-akcja="usunCzesc" data-id="${c.nr}" aria-label="Usuń część"${s.czesci.length > 1 ? '' : ' disabled'}>${ikona('krzyzyk', 20)}</button>${s.wybor === c.nr ? przeznaczenie(c) : ''}</div>`).join('')}
    <div class="obok">${przycisk('Dodaj część', { akcja: 'dodajCzesc' })}</div>
    ${s.wpis ? '' : `${wyborPlatnosci('sk-cel', s.druga ? `Pierwsza płatność: ${kwotaTxt(Math.abs(pierwsza))}` : 'Płatność', s.cel, wpisyNa(pierwsza, s.druga?.cel))}
      ${s.druga ? `<label for="sk-druga">Kwota drugiej płatności</label><input id="sk-druga" name="sk_druga" inputmode="decimal" value="${esc(s.druga.kwota)}">
        ${wyborPlatnosci('sk-cel2', 'Druga płatność', s.druga.cel, wpisyNa(druga, s.cel))}` : ''}
      ${s.klucz.startsWith('mama:') || s.cel.startsWith('splata:') ? '' : `<div class="obok">${przycisk(s.druga ? 'Zapłacone z jednego konta' : 'Zapłacone z dwóch kont', { akcja: 'dwaKonta' })}</div>`}
      ${nowy ? `<label for="sk-data">Data</label><input id="sk-data" name="sk_data" type="date" max="${dzien()}" value="${esc(s.data)}">${[s.cel, s.druga?.cel].filter(c => c?.startsWith('konto:')).map(c => uwagaWyciagu({ platnosc_id: s.klucz, konto_id: c.slice(6), data: s.data })).join('')}` : ''}`}
    ${inna ? `<p class="uwaga">W banku jest ${kwotaTxt(inna.kwota)}, a na paragonie ${kwotaTxt(-s.kwota)}. Jeśli to ten sam zakup, zostanie kwota z banku, a różnica trafi do: ${esc(znajdz('KATEGORIE', doKwotyBanku(czesci(), inna.kwota, mapa('KATEGORIE'))[s.czesci.length]?.co)?.nazwa || 'największa część')}. Jeśli nie, wybierz inną płatność.</p>` : ''}
    <p id="sk-suma" role="status" class="cichy">${stanSumy()}</p>
    <div class="obok"><button class="glowny">${s.wpis ? 'Podziel' : 'Zatwierdź'}</button>${s.wpis ? przycisk('Zamknij', { akcja: 'zamknij' }) : przycisk('Pomiń', { akcja: 'pomin' })}</div></form>`;
}

function pozycja(p) {
  const on = s?.klucz === p.klucz, mama = p.rodzaj === 'mama';
  const opis = mama ? 'za ' + nazwaMiesiaca(p.miesiac) + (p.wToku ? ', jeszcze w toku' : '') : dataTxt(p.data) + (pasujacePlatnosci(p, wiersze('TRANSAKCJE'), dzien()).length ? ', płatność już zapisana' : podobnePlatnosci(p, wiersze('TRANSAKCJE')).length ? ', podobna płatność do sprawdzenia' : p.konto_id && znajdz('KONTA', p.konto_id) ? ', ' + znajdz('KONTA', p.konto_id).nazwa : '');
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(p.klucz)}"><span class="znak${mama ? ' uwaga' : ''}">${ikona(mama ? 'dlon' : p.rodzaj === 'wpis' ? 'portfel' : 'paragon')}</span>
    <span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(opis)}</small></span><strong>${p.rodzaj !== 'paragon' && p.kwota > 0 ? '+' : ''}${kwotaTxt(Math.abs(p.kwota))}</strong>${ikona('dol', 20)}</button>${on ? formularz() : ''}</div>`;
}

/** Koszt auta: nowy do planu albo zmieniony w Garażu. */
function pozycjaAuta(p) {
  const on = s?.klucz === p.klucz;
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworzAuto" data-id="${esc(p.klucz)}"><span class="znak">${ikona('auto')}</span>
    <span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(p.podwojny ? `Dwa razy w Planowanych: ${dataTxt(p.podwojny.kiedy)} i ${dataTxt(p.w.kiedy)}` : p.w ? `W planie ${kwotaTxt(p.w.kwota)}, ${dataTxt(p.w.kiedy)}. W Garażu ${dataTxt(p.termin)}` : (p.garaz.szacunek ? 'Około: ' : 'Termin: ') + dataTxt(p.termin))}</small></span><strong>${kwotaTxt(p.kwota)}</strong>${ikona('dol', 20)}</button>
    ${on ? `<form class="szczegoly" data-akcja="zatwierdzAuto" novalidate autocomplete="off">
      ${p.w ? '' : `<div class="dwa"><div><label for="au-kwota">Kwota</label><input id="au-kwota" name="au_kwota" inputmode="decimal" value="${esc(s.kwota)}"></div>
      <div><label for="au-termin">Termin</label><input id="au-termin" name="au_termin" type="date" value="${esc(s.termin)}"></div></div>
      ${wyborKonta()}`}
      <div class="obok"><button class="glowny">${p.podwojny ? 'Zostaw jeden: ' + dataTxt(p.w.kiedy) : p.w ? 'Przyjmij z Garażu' : 'Dodaj do Planowanych'}</button>${p.podwojny ? '' : p.w ? przycisk('Zostaw moje', { akcja: 'zostawAuto' }) : przycisk('Pomiń', { akcja: 'pomin' })}</div></form>` : ''}</div>`;
}
const wyborKonta = () => `<label for="au-konto">Konto</label><select id="au-konto" name="au_konto">${zlotowki().map(k => opcja(k.id, k.nazwa, s.konto_id)).join('')}</select>`;
/** Planowana płatność dodana ręcznie w panelu. */
function pozycjaSerii(p) {
  const on = s?.klucz === p.klucz, { pola } = p, opis = [odstepTxt(pola), 'od ' + dataTxt(pola.termin), pola.liczba_rat && 'razy: ' + pola.liczba_rat, pola.koniec && 'do ' + dataTxt(pola.koniec), znajdz('KATEGORIE', pola.kategoria_id)?.nazwa].filter(Boolean).join(', ');
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworzSerie" data-id="${esc(p.klucz)}"><span class="znak">${ikona('kalendarz')}</span>
    <span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(opis)}</small></span><strong>${czyWplyw(pola.typ) ? '+' : ''}${kwotaTxt(pola.kwota)}</strong>${ikona('dol', 20)}</button>
    ${on ? `<form class="szczegoly" data-akcja="zatwierdzSerie" novalidate>${wyborKonta()}<div class="obok"><button class="glowny">Dodaj do Planowanych</button>${przycisk('Pomiń', { akcja: 'pomin' })}</div></form>` : ''}</div>`;
}
const doPlanu = (p, { kwota, termin, konto_id }) => {
  const zmiana = nowaSeriaDoZapisu({ nazwa: p.nazwa, typ: 'wydatek', kwota, termin, konto_id, kategoria_id: znajdz('KATEGORIE', 'kat-auto-i-transport') ? 'kat-auto-i-transport' : null, osoba_id: null, powtarzanie: null, co_ile: null, liczba_rat: null, garaz_id: p.garaz.id, garaz_stan: stanGarazu(p.garaz) });
  // Po cofnięciu koszt znów czeka na zatwierdzenie.
  return { ...zmiana, gdyCofniete: { ...zmiana.gdyCofniete, garaz_id: null } };
};
const otwartyKoszt = () => { const p = auta().find(x => x.klucz === s?.klucz); if (!p) throw new Error('Ten koszt jest już załatwiony.'); return p; };

/** Paragony, które mają już swoją płatność i komplet kategorii, oraz ręczne wpisy z kontem: można je zatwierdzić bez zaglądania. */
function pewne() {
  const zajete = new Set(), wynik = [];
  for (const p of doDecyzji()) {
    if (p.rodzaj === 'mama' || p.czesci.some(c => !c.co)) continue;
    const wpis = pasujacePlatnosci(p, wiersze('TRANSAKCJE'), dzien()).find(t => !zajete.has(t.id) && (!p.konto_id || t.konto_id === p.konto_id));
    // Sama kwota to za mało, żeby bez pytania uznać spłatę Allegro Pay za ten zakup. Wybór z panelu wystarcza.
    if (wpis && p.data && splataZakupu(wpis, p.data) && !p.wybrane.get(wpis.id)) continue;
    if (wpis) zajete.add(wpis.id);
    if (wpis || (p.rodzaj === 'wpis' && p.data <= dzien() && kontaAktywne().some(k => k.id === p.konto_id))) wynik.push([p, wpis]);
  }
  return wynik;
}

const lista = (tytul, l) => l.length ? `<section class="karta lista"><div class="naglowek"><h2>${tytul}</h2></div>${l.map(pozycja).join('')}</section>` : '';
function stanPanelu() {
  if (!kto.admin) return '<p>Paragony z panelu zatwierdza właściciel aplikacji.</p>';
  if (!polaczenie()) return '<p>Najpierw połącz aplikację z Arkuszem w <a href="#ustawienia">Ustawieniach</a>.</p>';
  const link = `<a href="${INSTRUKCJA}" target="_blank" rel="noopener">Instrukcja</a>`;
  return blad === 'stary-serwer' ? `<p class="uwaga">Serwer w Arkuszu działa w starej wersji. W Apps Script wybierz Wdróż → Zarządzaj wdrożeniami → Edytuj → Nowa wersja → Wdróż. Samo wklejenie kodu nie wystarczy. ${link}</p>`
    : blad ? `<p class="uwaga">${esc(blad)}</p>`
    : !most ? `<p class="uwaga">Serwer działa, ale panel nic jeszcze nie wysłał. Otwórz panel „Rozliczenia z mamą” w Claude i u góry kliknij „Wyślij do aplikacji Finanse”. Potem wróć tutaj, dokumenty pojawią się same.</p>`
    : `<p class="cichy">Dane z panelu: ${esc(new Date(most.czas).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</p>`;
}

export const ekran = {
  tytul: 'Paragony',
  render() {
    if (s?.wpis) return `<section class="karta waska"><h2>Podziel wpis: ${esc(s.nazwa)}, ${kwotaTxt(Math.abs(s.kwota))}</h2>${formularz()}</section>`;
    const p = doDecyzji(), a = auta(), z = serie(), nowe = a.filter(x => !x.w).length, ilePewnych = pewne().length, pomin = listaPominietych();
    return `<section class="karta">${stanPanelu()}<div class="obok">${adresPanelu() ? `<a class="glowny" href="${esc(adresPanelu())}" target="_blank" rel="noopener">${ikona('aparat')} Zrób zdjęcie w panelu</a>` : ''}${kto.admin && polaczenie() ? przycisk('Odśwież', { akcja: 'odswiez' }) : ''}
      ${ilePewnych ? przycisk('Zatwierdź gotowe: ' + ilePewnych, { akcja: 'pewne' }) : ''}</div>
      ${pomin.length ? `<details><summary>Pominięte: ${pomin.length}</summary>${pomin.map(x => `<div class="rzad"><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc([x.miesiac ? nazwaMiesiaca(x.miesiac) : dataTxt(x.termin || x.data || x.pola.termin), kwotaTxt(Math.abs(x.kwota ?? x.pola.kwota))].join(', '))}</small></span>${przycisk('Przywróć', { akcja: 'przywroc', id: x.klucz })}</div>`).join('')}</details>` : ''}</section>
    ${a.length ? `<section class="karta lista"><div class="naglowek"><h2>Koszty auta z Garażu</h2>${nowe > 1 ? przycisk('Dodaj wszystkie: ' + nowe, { akcja: 'wszystkieAuta' }) : ''}</div>${a.map(pozycjaAuta).join('')}</section>` : ''}
    ${z.length ? `<section class="karta lista"><div class="naglowek"><h2>Planowane z panelu</h2></div>${z.map(pozycjaSerii).join('')}</section>` : ''}
    ${lista('Mama', p.filter(x => x.rodzaj === 'mama'))}${lista('Dodane ręcznie w panelu', p.filter(x => x.rodzaj === 'wpis'))}${lista('Paragony i faktury', p.filter(x => x.rodzaj === 'paragon'))}
    ${most && !p.length && !a.length && !z.length ? '<section class="karta"><p class="pusto">Wszystko zatwierdzone.</p></section>' : ''}`;
  },
  akcje: {
    odswiez: pobierzMost,
    otworz(el) { if (s?.klucz === el.dataset.id) s = null; else otworz(doDecyzji().find(p => p.klucz === el.dataset.id)); },
    otworzAuto(el) {
      const p = auta().find(x => x.klucz === el.dataset.id);
      s = s?.klucz === el.dataset.id || !p ? null : { klucz: p.klucz, nazwa: p.nazwa, kwota: naTekst(p.kwota), termin: p.termin, konto_id: kontoDomyslne() };
    },
    otworzSerie(el) {
      const p = serie().find(x => x.klucz === el.dataset.id);
      s = s?.klucz === el.dataset.id || !p ? null : { klucz: p.klucz, nazwa: p.nazwa, konto_id: zlotowki().some(k => k.id === p.konto_id) ? p.konto_id : kontoDomyslne() };
    },
    async zatwierdzSerie() {
      const p = serie().find(x => x.klucz === s?.klucz);
      if (!p) throw new Error('Ta płatność jest już załatwiona.');
      if (!s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      // Po cofnięciu płatność znów czeka na zatwierdzenie.
      const zmiana = nowaSeriaDoZapisu({ ...p.pola, konto_id: s.konto_id }), { cofnij } = await zapisz([{ ...zmiana, gdyCofniete: { ...zmiana.gdyCofniete, panel_id: null } }]);
      s = null;
      komunikat('Dodano do Planowanych: ' + p.nazwa, cofnij);
    },
    async zatwierdzAuto() {
      const p = otwartyKoszt(), kwota = grosze(s.kwota);
      if (!p.w && !(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!p.w && !s.termin) throw new Error('Wybierz termin.');
      if (!p.w && !s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      const { cofnij } = await zapisz(p.podwojny ? zostawJeden(p) : p.w ? przyjmijZmiane(p) : [doPlanu(p, { ...s, kwota })]);
      s = null;
      komunikat((p.podwojny ? 'Został jeden termin: ' : p.w ? 'Zmieniono w planie: ' : 'Dodano do Planowanych: ') + p.nazwa, cofnij);
    },
    async zostawAuto() {
      const p = otwartyKoszt(), { cofnij } = await zapisz([{ tabela: 'PLANOWANE', id: p.w.p.id, pola: { garaz_id: p.garaz.id, garaz_stan: stanGarazu(p.garaz) } }]);
      s = null;
      komunikat('Bez zmian w planie: ' + p.nazwa, cofnij);
    },
    async wszystkieAuta() {
      const konto_id = kontoDomyslne();
      if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      const l = auta().filter(p => !p.w), { cofnij } = await zapisz(l.map(p => doPlanu(p, { ...p, konto_id })));
      s = null;
      komunikat('Dodano do Planowanych: ' + l.length, cofnij);
    },
    zamknij() { s = null; location.hash = '#transakcje'; },
    wybierz(el) { const id = Number(el.dataset.id); s.wybor = s.wybor === id ? null : id; },
    co(el) {
      const c = s.czesci.find(x => x.nr === s.wybor), co = el.dataset.wartosc, k = znajdz('KATEGORIE', co);
      c.co = c.co === co ? k?.rodzic_id || '' : co;
      // Nowy wybór ustala typ i budżet od nowa; tagi zostają.
      if (c.pola) { c.pola = c.pola.tagi ? { tagi: c.pola.tagi } : null; c.nowaOsoba = null; }
      if (c.co && (k?.rodzic_id || !podkategorie(co).length)) s.wybor = null;
    },
    cel(el) { s.cel = el.value; },
    celDrugiej(el) { s.druga.cel = el.value; },
    dwaKonta() {
      const inne = zlotowki().filter(k => 'konto:' + k.id !== s.cel), drugie = inne.find(k => /portfel|gotowk/.test(uprosc(k.nazwa))) || inne[0];
      if (!drugie) throw new Error('Najpierw dodaj drugie konto w zakładce Konta.');
      s.druga = s.druga ? null : { kwota: '', cel: 'konto:' + drugie.id };
      dobierz();
    },
    dodajCzesc() {
      const reszta = zostalo(), znak = Math.sign(s.kwota) || -1;
      s.wybor = ++nr;
      s.czesci.push({ nr, co: '', znak, kwota: reszta * znak > 0 ? naTekst(Math.abs(reszta)) : '', opis: '' });
    },
    usunCzesc(el) { s.czesci = s.czesci.filter(c => c.nr !== Number(el.dataset.id)); },
    async zatwierdz() {
      const lista = czesci(), rodzaj = s.cel.slice(0, s.cel.indexOf(':')), id = s.cel.slice(rodzaj.length + 1);
      if (lista.some(c => !(c.kwota > 0))) throw new Error('Każda część musi mieć kwotę większą od zera.');
      if (!s.klucz.startsWith('mama:') && zostalo()) throw new Error(stanSumy());
      if (s.wpis && lista.length < 2) throw new Error('Dodaj drugą część.');
      const wpis = s.wpis || (rodzaj === 'wpis' ? znajdz('TRANSAKCJE', id) : null);
      const [kwota, kwotaDrugiej] = naPlatnosci(), znakP = Math.sign(s.kwota);
      if (s.druga && !(kwota * znakP > 0 && kwotaDrugiej * znakP > 0)) throw new Error('Kwota drugiej płatności musi być większa od zera i mniejsza niż cały paragon.');
      if (s.druga?.cel === s.cel) throw new Error('Wybierz dwie różne płatności albo dwa różne konta.');
      const zDrugiej = s.druga?.cel.startsWith('wpis:') ? znajdz('TRANSAKCJE', s.druga.cel.slice(5)) : null;
      if (!wpis && !id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      if ((!wpis || (s.druga && !zDrugiej)) && (!s.data || s.data > dzien())) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
      if (rodzaj === 'splata') {
        const splata = wiekszeSplaty(s, wiersze('TRANSAKCJE')).find(t => t.id === id);
        if (!splata) throw new Error('Ta spłata się zmieniła. Wybierz płatność jeszcze raz.');
        const { cofnij } = await zapisz(zeSplaty({ ...s, czesci: lista }, splata, otwarte(), kontaDzieci(lista)).map(z => ({ ...z, id: z.id || crypto.randomUUID() })));
        komunikat('Zatwierdzono: ' + s.nazwa + `. Ze spłaty zostało ${kwotaTxt(splata.kwota + s.kwota)}.`, cofnij);
        s = null;
        return;
      }
      const inna = podobne().find(t => t.id === wpis?.id), cele = [{ wpis, konto_id: id, data: s.data }, ...(s.druga ? [{ wpis: zDrugiej, konto_id: s.druga.cel.slice(6), data: s.data }] : [])];
      const platnosci = s.druga ? rozpiszNaKonta({ ...s, czesci: lista }, cele.map((c, i) => ({ ...c, kwota: i ? kwotaDrugiej : kwota })), otwarte(), kontaDzieci(lista)) : [rozpisz({ ...s, czesci: inna ? doKwotyBanku(lista, inna.kwota, mapa('KATEGORIE')) : lista }, cele[0], otwarte(), kontaDzieci(lista))];
      const { cofnij } = await zapisz(platnosci.flatMap((l, i) => {
        const zmiany = l.map(z => ({ ...z, id: z.id || crypto.randomUUID() }));
        return cele[i].wpis ? zmiany : zeSplatami(zmiany, mapa('KONTA'));
      }));
      komunikat(s.wpis ? 'Podzielono: ' + s.nazwa : 'Zatwierdzono: ' + s.nazwa, cofnij);
      const powrot = s.wpis;
      s = null;
      if (powrot) location.hash = '#transakcje';
    },
    async pomin() {
      const { cofnij } = await zapisz([{ tabela: 'SKRZYNKA', id: s.klucz, pola: { status: 'pominieta' }, gdyCofniete: { status: null } }]);
      komunikat('Pominięto: ' + s.nazwa, cofnij);
      s = null;
    },
    async przywroc(el) { await zapisz([{ tabela: 'SKRZYNKA', id: el.dataset.id, pola: { status: null } }]); },
    async pewne() {
      const l = pewne(), { cofnij } = await zapisz(l.flatMap(([p, wpis]) => {
        const zmiany = rozpisz(p, { wpis, konto_id: p.konto_id, data: p.data }, otwarte(), kontaDzieci(p.czesci)).map(z => ({ ...z, id: z.id || crypto.randomUUID() }));
        return wpis ? zmiany : zeSplatami(zmiany, mapa('KONTA'));
      }));
      komunikat('Zatwierdzone pozycje: ' + l.length, cofnij);
    },
  },
};
