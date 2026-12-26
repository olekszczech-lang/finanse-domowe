// Zaległe i nadchodzące płatności. Wiersz płatności z akcjami pokazuje też Start.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, mapa, kontaAktywne, doWydania, kursy, kto } from '../dane.js';
import { grosze, kwotaTxt, kieszonkowe, przelew, wZlotych } from '../pieniadze.js';
import { wystapienia, doWyplaty, bezpiecznie, czyWplyw, dodajDni, ileDni } from '../planowane.js';
import { fundusz, odlozoneW, czySubskrypcja, rocznie } from '../odkladanie.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { kontoDomyslne, osobyRozliczen, kategorieDla, opcjeKategorii, dodajWpisy } from './wpisy.js';

const WIDAC_DNI = 62;
const wszystkie = (doDnia, lista = wiersze('PLANOWANE')) => wystapienia(lista, wiersze('PLANOWANE_WYJATKI'), wiersze('TRANSAKCJE'), doDnia);
/** Niezapłacone terminy do dnia `doDnia`, także zaległe. */
export const otwarte = (doDnia = dzien(WIDAC_DNI), lista) => wszystkie(doDnia, lista).filter(w => w.otwarte);
/** Dla paragonów. Kieszonkowe odpada: tygodniowa kwota myliłaby się z zakupami, a wypłata musi zasilić też konto dziecka. Spłata Allegro Pay nie ma paragonu. */
export const otwarteDlaParagonow = () => otwarte().filter(w => !w.p.konto_dziecka_id && !w.p.konto_do_id);
/** Dla importu także spłaty zakupów odroczonych, i to wszystkie, bo raty można spłacić przed czasem. */
export const otwarteDlaImportu = () => [...otwarteDlaParagonow(), ...splatyOdroczone()];
/** Wszystkie terminy podanych serii, także zapłacone. */
export const wszystkieTerminy = (lista, doDnia = '9999-12-31') => wszystkie(doDnia, lista);
export const splatyOdroczone = konto_id => otwarte('9999-12-31', wiersze('PLANOWANE').filter(p => konto_id ? p.konto_do_id === konto_id : p.konto_do_id));
const zalega = w => w.kiedy < dzien() && !czyWplyw(w.p.typ);
const waluta = p => znajdz('KONTA', p.konto_id)?.waluta || 'PLN';

export const ileZaleglych = () => otwarte().filter(zalega).length;
const policzFundusz = od => fundusz(otwarte(dzien(750)), { od, koniec: doWyplaty(otwarte(), dzien()).koniec, dzis: dzien(), konta: mapa('KONTA') });
/** „Najpierw odłóż”: { cel, odlozone, zostalo } w tym miesiącu. */
// shortcut: liczy się miesiąc kalendarzowy; okres od wypłaty do wypłaty, gdy przed wypłatą zacznie to przeszkadzać.
export function doOdlozenia() {
  const cel = ustawienie('odkladanie', 0) || 0, odlozone = odlozoneW(dzien().slice(0, 7), wiersze('TRANSAKCJE'), { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() });
  return { cel, odlozone, zostalo: Math.max(0, cel - odlozone) };
}
/** Liczby na Start: { kwota, dziennie, odjete, wyplata, koniec, naRzadkie, naOdlozenie }. Dwie ostatnie są już odjęte od kwoty. */
export function stanWydatkow() {
  const od = ustawienie('fundusz_od', null), naRzadkie = od ? policzFundusz(od).odlozone : 0, naOdlozenie = doOdlozenia().zostalo;
  return { ...bezpiecznie(doWydania() - naRzadkie - naOdlozenie, otwarte(), mapa('KONTA'), dzien()), naRzadkie, naOdlozenie };
}

export const dataTxt = d => new Date(d + 'T12:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', ...(Math.abs(ileDni(dzien(), d)) < 180 ? {} : { year: 'numeric' }) });
const dni = n => n === 1 ? '1 dzień' : n + ' dni';
function kiedyTxt(d) {
  const n = ileDni(dzien(), d);
  return n === 0 ? 'Dziś' : n === 1 ? 'Jutro' : `${dataTxt(d)}, ${n < 0 ? dni(-n) + ' po terminie' : 'za ' + dni(n)}`;
}
/** Suma po walutach, bo każdą płaci się osobno: „120,00 zł + 10,00 €”. */
function sumaTxt(lista) {
  const s = new Map([['PLN', 0]]);
  for (const w of lista) s.set(waluta(w.p), (s.get(waluta(w.p)) || 0) + w.zostalo);
  return [...s].filter(([k, v]) => v || (k === 'PLN' && s.size === 1)).map(([k, v]) => kwotaTxt(v, k)).join(' + ');
}

// ---------- jedna płatność ----------

let otwarta = null, tryb = null; // klucz rozwiniętej płatności; tryb: null | 'czesc' | 'przeloz'

export function platnosc(w) {
  const { p } = w, on = otwarta === w.klucz, wplyw = czyWplyw(p.typ), k = znajdz('KATEGORIE', p.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k;
  const uwagi = [w.zaplacono && `zostało z ${kwotaTxt(w.kwota, waluta(p))}`, p.liczba_rat && `rata ${w.numer} z ${p.liczba_rat}`].filter(Boolean).join(', ');
  const szczegoly = [w.kiedy !== w.termin && 'Pierwotny termin: ' + dataTxt(w.termin), znajdz('KONTA', p.konto_id)?.nazwa, p.osoba_id ? (wplyw ? 'Oddaje: ' : 'Oddajesz: ') + (znajdz('OSOBY', p.osoba_id)?.nazwa || '') : p.konto_do_id ? 'Spłata: ' + (znajdz('KONTA', p.konto_do_id)?.nazwa || '') + ', nie liczy się drugi raz jako wydatek' : k?.nazwa].filter(Boolean).join(', ');
  const dane = { id: w.klucz };
  return `<div class="pozycja platnosc${w.kiedy < dzien() ? ' zalegle' : ''}"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(w.klucz)}">
    <span class="znak ${p.osoba_id ? 'uwaga' : p.konto_do_id ? 'cichy' : 'k-' + esc(glowna?.grupa)}">${ikona(p.osoba_id ? 'dlon' : p.konto_do_id ? 'przelew' : glowna?.ikona || 'kalendarz')}</span>
    <span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(kiedyTxt(w.kiedy))}${uwagi ? '<br>' + esc(uwagi) : ''}</small></span>
    <strong${wplyw ? ' class="k-majatek"' : ''}>${wplyw ? '+' : ''}${kwotaTxt(w.zostalo, waluta(p))}</strong></button>
  ${on ? `<div class="szczegoly"><small>${esc(szczegoly)}</small>
    <div class="obok">${przycisk(wplyw ? 'Wpłynęło' : 'Zapłacone', { akcja: 'zaplacone', ...dane }, 'glowny')}${przycisk('Część lub inna kwota', { akcja: 'tryb', wartosc: 'czesc', ...dane })}${przycisk('Przełóż', { akcja: 'tryb', wartosc: 'przeloz', ...dane })}${przycisk('Pomiń', { akcja: 'pomin', ...dane })}</div>
    ${tryb === 'czesc' ? `<form data-akcja="czesc" data-id="${esc(w.klucz)}" novalidate autocomplete="off"><div class="dwa">
      <div><label for="p-ile">Kwota</label><input id="p-ile" name="p_ile" inputmode="decimal" placeholder="np. ${(w.zostalo / 100).toFixed(2).replace('.', ',')}"></div>
      <div><label for="p-dnia">Kiedy</label><input id="p-dnia" name="p_dnia" type="date" max="${dzien()}" value="${dzien()}"></div></div>
      <label for="p-konto">Konto</label><select id="p-konto" name="p_konto">${opcjeKont(kontoPlatnosci(p))}</select>
      <div class="obok"><button class="glowny">To część, reszta zostaje</button>${przycisk('To całość', { akcja: 'calosc', ...dane })}</div></form>` : ''}
    ${tryb === 'przeloz' ? `<form data-akcja="przeloz" data-id="${esc(w.klucz)}" novalidate><label for="p-na">Nowy termin</label><div class="obok"><input id="p-na" name="p_na" type="date" min="${dzien()}" value="${dodajDni(w.kiedy > dzien() ? w.kiedy : dzien(), 7)}"><button class="glowny">Przełóż</button></div><small>Pierwotny termin zostanie zapisany.</small></form>` : ''}
  </div>` : ''}</div>`;
}

const kontoPlatnosci = p => kontaAktywne().some(k => k.id === p.konto_id) ? p.konto_id : kontoDomyslne();
const opcjeKont = wybrane => kontaAktywne().map(k => `<option value="${esc(k.id)}"${k.id === wybrane ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('');

function znajdzOtwarta(el) {
  const w = otwarte().find(x => x.klucz === el.dataset.id);
  if (!w) throw new Error('Ta płatność jest już załatwiona.');
  return w;
}
/** Zmiana jednego terminu. Stałe id: ten sam termin z dwóch telefonów to jeden wiersz. konto_id decyduje, kto go widzi. */
const wyjatek = (w, pola) => ({ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: w.p.id, termin: w.termin, konto_id: w.p.konto_id, ...pola }, gdyCofniete: Object.fromEntries(Object.keys(pola).map(k => [k, null])) });

// shortcut: druga osoba nie widzi wpłaty z konta, którego nie widzi, więc wspólna płatność zostaje u niej zaległa; rozwiązać, gdy zacznie to przeszkadzać.
async function wplac(w, dane, calosc) {
  const { wpisy, wyjatki } = wplata(w, dane, calosc);
  await dodajWpisy(wpisy, wyjatki);
  otwarta = tryb = null;
}
/** Wpisy i zapamiętana kwota terminu, gotowe dla dodajWpisy(). Kieszonkowe zasila też konto dziecka. */
export function wplata(w, { kwota = w.zostalo, data = dzien(), konto_id = kontoPlatnosci(w.p) } = {}, calosc = false) {
  const { p } = w;
  if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
  if (!data || data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
  if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
  if ((znajdz('KONTA', konto_id).waluta || 'PLN') !== waluta(p)) throw new Error('To konto ma inną walutę niż płatność.');
  // Zapamiętana kwota terminu: późniejsza zmiana ceny nie zrobi zaległości z tego, co już zapłacone.
  const wpis = { typ: p.typ, kwota, data, konto_id, kategoria_id: p.kategoria_id ?? null, osoba_id: p.osoba_id ?? null, nazwa: p.nazwa, planowana_id: p.id, planowany_termin: w.termin };
  // Cel i wyjątek w budżecie ma tylko wydatek.
  for (const k of p.typ === 'wydatek' ? ['filar', 'cel_id', 'tagi', 'opis'] : ['tagi', 'opis']) if (p[k]) wpis[k] = p[k];
  if (p.konto_do_id) {
    const [z, na] = przelew({ z: konto_id, na: p.konto_do_id, kwota, data, nazwa: p.nazwa });
    return { wpisy: [{ ...z, planowana_id: p.id, planowany_termin: w.termin }, na], wyjatki: [wyjatek(w, { kwota: calosc ? w.zaplacono + kwota : w.kwota })] };
  }
  return { wpisy: p.konto_dziecka_id ? kieszonkowe(wpis, p.konto_dziecka_id) : [wpis], wyjatki: [wyjatek(w, { kwota: calosc ? w.zaplacono + kwota : w.kwota })] };
}
const zFormularza = f => ({ kwota: grosze(f.p_ile.value), data: f.p_dnia.value, konto_id: f.p_konto.value });

export const akcjePlatnosci = {
  otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; tryb = null; },
  tryb(el) { tryb = tryb === el.dataset.wartosc ? null : el.dataset.wartosc; },
  async zaplacone(el) { const w = znajdzOtwarta(el); await wplac(w); },
  async czesc(f) { await wplac(znajdzOtwarta(f), zFormularza(f), false); },
  async calosc(el) { await wplac(znajdzOtwarta(el), zFormularza(el.form), true); },
  async przeloz(f) {
    const w = znajdzOtwarta(f), na = f.p_na.value;
    if (!na || na < dzien()) throw new Error('Wybierz dzisiejszą albo późniejszą datę.');
    const { cofnij } = await zapisz([wyjatek(w, { przelozono_na: na })]);
    otwarta = tryb = null;
    komunikat(`${w.p.nazwa}: przełożone na ${dataTxt(na)}`, cofnij);
  },
  async pomin(el) {
    const w = znajdzOtwarta(el), { cofnij } = await zapisz([wyjatek(w, { status: 'pominieta' })]);
    otwarta = tryb = null;
    komunikat(`${w.p.nazwa}: pominięto termin ${dataTxt(w.termin)}`, cofnij);
  },
};

/** Zaległe na Start. */
export function kartaZaleglych(ile = Infinity) {
  const lista = otwarte().filter(zalega);
  return `<section class="karta lista"><div class="naglowek"><h2>Zaległe</h2>${lista.length ? `<strong class="uwaga">${sumaTxt(lista)}</strong>` : ''}</div>
    ${lista.slice(0, ile).map(platnosc).join('') || '<p class="pusto">Nic nie zalega.</p>'}
    ${ile < Infinity ? `<a class="link" href="#planowane">${lista.length > ile ? `Wszystkie zaległe (${lista.length}) i planowane` : 'Planowane płatności'}</a>` : ''}</section>`;
}

function kartaFunduszu() {
  const od = ustawienie('fundusz_od', null), f = policzFundusz(od || dzien()), ILE = 6;
  if (!od && !f.lista.length) return '';
  return `<section class="karta lista"><div class="naglowek"><h2>Fundusz na rzadkie wydatki</h2>${od ? `<strong>${kwotaTxt(f.odlozone)}</strong>` : ''}</div>
    <p class="cichy">${od ? `Tyle powinno już czekać na koncie, więc Start nie pokazuje tego jako wolnych pieniędzy. Co miesiąc dochodzi ${kwotaTxt(f.miesiecznie)}.` : `Odkładaj ${kwotaTxt(f.miesiecznie)} miesięcznie, a roczne i jednorazowe płatności Cię nie zaskoczą. Aplikacja odejmie to od kwoty do wydania, bez przelewów.`}</p>
    ${f.lista.slice(0, ILE).map(({ w, miesiecznie, odlozone }) => `<div class="rzad"><span class="opis"><b>${esc(w.p.nazwa)}</b><small>${esc(dataTxt(w.kiedy))}, ${kwotaTxt(miesiecznie)} miesięcznie</small></span><strong>${od ? `${kwotaTxt(odlozone)} <small>z ${kwotaTxt(w.zostalo)}</small>` : kwotaTxt(w.zostalo)}</strong></div>`).join('') || '<p class="pusto">W planie nie ma teraz rzadkich wydatków.</p>'}
    ${f.lista.length > ILE ? `<small>I jeszcze ${f.lista.length - ILE}.</small>` : ''}
    ${kto.admin ? `<div class="obok">${przycisk(od ? 'Wyłącz fundusz' : 'Włącz fundusz', { akcja: 'fundusz' }, od ? 'ciemny' : 'glowny')}</div>` : ''}</section>`;
}

/** serie: wiersze PLANOWANE, w których jest jeszcze coś do zapłaty. */
function kartaSubskrypcji(serie) {
  const lista = serie.filter(p => czySubskrypcja(p) && !p.koniec).map(p => [p, rocznie(p)]), zl = ([p, r]) => wZlotych(r, waluta(p), kursy());
  if (!lista.length) return '';
  const rok = lista.reduce((s, x) => s + (zl(x) ?? 0), 0), bez = lista.filter(x => zl(x) === null).length;
  return `<section class="karta lista"><div class="naglowek"><h2>Subskrypcje</h2><strong>${kwotaTxt(Math.round(rok / 12))} <small>miesięcznie</small></strong></div><p class="cichy">Rocznie ${kwotaTxt(rok)}.${bez ? ` Bez kursu, poza sumą: ${bez}.` : ''}</p>
    ${lista.sort((a, b) => (zl(b) ?? 0) - (zl(a) ?? 0)).map(([p, r]) => `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(p.id)}"><span class="opis"><b>${esc(p.nazwa)}</b><small>${esc(POWTARZANIE[powtarzanie(p)] || 'Powtarzane')} ${kwotaTxt(p.kwota, waluta(p))}</small></span><strong>${kwotaTxt(r, waluta(p))} <small>rocznie</small></strong>${ikona('prawo', 20)}</button>`).join('')}</section>`;
}

// ---------- dodawanie i edycja ----------

export const POWTARZANIE = { '': 'Jednorazowo', 'tydzien:1': 'Co tydzień', 'tydzien:2': 'Co 2 tygodnie', 'miesiac:1': 'Co miesiąc', 'miesiac:2': 'Co 2 miesiące', 'miesiac:3': 'Co kwartał', 'miesiac:6': 'Co pół roku', 'rok:1': 'Co rok' };
const powtarzanie = p => p.powtarzanie ? p.powtarzanie + ':' + (p.co_ile || 1) : '';
let s = null; // otwarty formularz: { id, rodzaj, nazwa, kwota, termin, powtarzanie, razy, konto_id, kategoria_id, osoba_id, konto_dziecka_id, konto_do_id, kredyt_id… }
/** Pola serii, których formularz nie pokazuje. Muszą przejść do nowej serii, gdy zmienia się kwota albo termin. */
const POWIAZANIA = ['seria_id', 'konto_dziecka_id', 'konto_do_id', 'data_zakupu', 'splata_id', 'kredyt_id', 'subskrypcja', 'filar', 'cel_id', 'tagi', 'opis', 'garaz_id', 'garaz_stan'];
const powiazania = p => Object.fromEntries(POWIAZANIA.filter(k => p[k] != null).map(k => [k, p[k]]));

/** Pierwszy termin od dziś, po którym nic jeszcze nie zapłacono ani nie przełożono. */
function odKiedyZmieniac(p) {
  const lista = wszystkie(dzien(800), [p]).sort((a, b) => a.numer - b.numer);
  const ostatniRuszony = lista.findLastIndex(w => w.ruszone);
  return { ruszona: ostatniRuszony >= 0, nastepny: lista.find((w, i) => i > ostatniRuszony && w.termin >= dzien()) };
}
function doFormularza(p) {
  const { ruszona, nastepny } = odKiedyZmieniac(p);
  return { id: p.id, ruszona, nastepny, rodzaj: czyWplyw(p.typ) ? 'przychod' : 'wydatek', nazwa: p.nazwa, kwota: (p.kwota / 100).toFixed(2).replace('.', ','),
    termin: ruszona && nastepny ? nastepny.termin : p.termin, powtarzanie: powtarzanie(p), razy: p.liczba_rat ? String(p.liczba_rat - (ruszona && nastepny ? nastepny.numer - 1 : 0)) : '',
    konto_id: p.konto_id, kategoria_id: p.kategoria_id || '', osoba_id: p.osoba_id || '', ...powiazania(p) };
}
/** Seria do zmiany albo usunięcia. Ekran musi mieć `formularzPlanowanej()` i akcje z `ekran.akcje`. */
export const wierszSerii = p => `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(p.id)}"><span class="opis"><b>${esc(p.nazwa)}</b><small>${esc((POWTARZANIE[powtarzanie(p)] || 'Powtarzane') + (p.powtarzanie ? '' : ', ' + dataTxt(p.termin)) + (p.liczba_rat ? ', rat: ' + p.liczba_rat : '') + (czySubskrypcja(p) ? ', subskrypcja' : '') + (p.koniec ? ', zakończone' : ''))}</small></span><strong>${czyWplyw(p.typ) ? '+' : ''}${kwotaTxt(p.kwota, waluta(p))}</strong>${ikona('prawo', 20)}</button>`;
const nowaSeria = () => ({ id: null, rodzaj: 'wydatek', nazwa: '', kwota: '', termin: dzien(), powtarzanie: 'miesiac:1', razy: '', konto_id: kontoDomyslne(), kategoria_id: '', osoba_id: '' });
/** Otwiera formularz z wypełnionymi polami. Ekran musi mieć `formularzPlanowanej()` i akcje z `ekran.akcje`. */
export function nowaPlanowana(pola) { s = { ...nowaSeria(), ...pola }; scrollTo(0, 0); }
export const formularzPlanowanej = () => s ? formularz() : '';

const subskrypcjaF = () => czySubskrypcja({ ...s, typ: s.rodzaj });
const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
function formularz() {
  const p = s.id && znajdz('PLANOWANE', s.id), zamrozone = s.ruszona && !s.nastepny, dziecko = s.konto_dziecka_id, splaca = s.konto_do_id, osoby = dziecko || splaca || s.kredyt_id ? [] : osobyRozliczen(), wydatek = s.rodzaj === 'wydatek';
  const uwaga = !s.ruszona ? 'Terminy z przeszłości pojawią się jako zaległe.' : zamrozone ? '' : `Kwota i terminy zmienią się od ${dataTxt(s.nastepny.termin)}. Wcześniejsze zostaną bez zmian.`;
  return `<form id="planowana" class="karta waska" data-akcja="zapiszPlanowana" novalidate autocomplete="off"><h2>${dziecko ? 'Kieszonkowe' : p ? 'Zmień planowaną' : 'Nowa planowana'}</h2>
    ${p || dziecko ? '' : wybor([['wydatek', 'Do zapłaty'], ['przychod', 'Wpływ']], s.rodzaj, { akcja: 'rodzajPlanowanej' }, 'Rodzaj')}
    <label for="f-nazwa">Nazwa</label><input id="f-nazwa" name="f_nazwa" maxlength="120" placeholder="${wydatek ? 'np. Czynsz' : 'np. Wypłata'}" value="${esc(s.nazwa)}">
    ${zamrozone ? '' : `<div class="dwa"><div><label for="f-kwota">Kwota</label><input id="f-kwota" name="f_kwota" inputmode="decimal" placeholder="0,00" value="${esc(s.kwota)}"></div>
    <div><label for="f-termin">${s.ruszona ? 'Następny termin' : 'Termin'}</label><input id="f-termin" name="f_termin" type="date" value="${esc(s.termin)}"></div>
    <div><label for="f-powtarzanie">Powtarzanie</label><select id="f-powtarzanie" name="f_powtarzanie" data-zmiana="odswiez">${opcje(Object.entries(POWTARZANIE), s.powtarzanie)}</select></div>
    ${s.powtarzanie && !dziecko ? `<div><label for="f-razy">Ile rat${s.ruszona ? ' zostało' : ''}</label><input id="f-razy" name="f_razy" inputmode="numeric" placeholder="bez końca" value="${esc(s.razy)}"></div>` : ''}</div>`}
    <div class="dwa"><div><label for="f-konto">Konto</label><select id="f-konto" name="f_konto_id">${opcje([...kontaAktywne(), ...wiersze('KONTA').filter(k => k.ukryte && k.id === s.konto_id)].filter(k => k.id !== dziecko && !(splaca && k.splata_z)).map(k => [k.id, k.nazwa]), s.konto_id)}</select></div>
    ${osoby.length ? `<div><label for="f-osoba">Pożyczka</label><select id="f-osoba" name="f_osoba_id" data-zmiana="odswiez">${opcje([['', 'To nie pożyczka'], ...osoby.map(o => [o.id, (wydatek ? 'Oddajesz: ' : 'Oddaje: ') + o.nazwa])], s.osoba_id)}</select></div>` : ''}
    ${s.osoba_id || splaca ? '' : `<div><label for="f-kategoria">Kategoria</label><select id="f-kategoria" name="f_kategoria_id"><option value="">Bez kategorii</option>${opcjeKategorii(kategorieDla(s.rodzaj), s.kategoria_id)}</select></div>`}</div>
    ${wydatek && s.powtarzanie && !dziecko && !splaca && !s.osoba_id && !s.kredyt_id ? przelacznik('To subskrypcja', subskrypcjaF(), { akcja: 'subskrypcja' }) : ''}
    ${uwaga ? `<small>${esc(uwaga)}</small>` : ''}
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'zamknijPlanowana' })}</div>
    ${p ? `<div class="obok">${p.powtarzanie && s.nastepny ? przycisk('Zakończ powtarzanie', { akcja: 'zakoncz' }) : ''}${przycisk('Usuń z planu', { akcja: 'usun' })}</div>` : ''}</form>`;
}
// Pisanie nie przerysowuje ekranu, a wybory przeżywają przerysowanie po synchronizacji.
document.addEventListener('input', z => { if (s && z.target.closest('#planowana') && z.target.name) s[z.target.name.slice(2)] = z.target.value; });
addEventListener('hashchange', () => { s = otwarta = tryb = null; });

function zFormularzaPlanowanej() {
  const nazwa = s.nazwa.trim(), { osoba_id } = s, wydatek = s.rodzaj === 'wydatek';
  if (!nazwa) throw new Error('Podaj nazwę, na przykład: Czynsz.');
  if (!s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
  if (s.konto_dziecka_id && (znajdz('KONTA', s.konto_id).waluta || 'PLN') !== (znajdz('KONTA', s.konto_dziecka_id)?.waluta || 'PLN')) throw new Error('To konto ma inną walutę niż konto dziecka.');
  const opis = { ...powiazania(s), nazwa, typ: s.konto_do_id ? 'przelew-wyplyw' : osoba_id ? (wydatek ? 'splata-oddana' : 'splata-otrzymana') : s.rodzaj, konto_id: s.konto_id, kategoria_id: osoba_id ? null : s.kategoria_id || null, osoba_id: osoba_id || null };
  if (s.ruszona && !s.nastepny) return { opis };
  return { opis, plan: harmonogram(s) };
}
export const nowaSeriaDoZapisu = pola => ({ tabela: 'PLANOWANE', pola: { ...pola, status: 'aktywna' }, gdyCofniete: { status: 'anulowana' } });
/** Teksty z formularza → pola serii. Błąd, gdy coś jest wpisane źle. */
export function harmonogram(f) {
  const kwota = grosze(f.kwota), [co, ile] = f.powtarzanie.split(':'), razy = f.powtarzanie && f.razy.trim();
  if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
  if (!/^\d{4}-\d\d-\d\d$/.test(f.termin) || f.termin < '2000') throw new Error('Wybierz termin.');
  if (razy && !(/^\d{1,3}$/.test(razy) && Number(razy) > 0)) throw new Error('Liczba rat to liczba od 1 do 999. Puste pole oznacza bez końca.');
  return { kwota, termin: f.termin, powtarzanie: co || null, co_ile: ile ? Number(ile) : null, liczba_rat: razy ? Number(razy) : null };
}

export const ekran = {
  tytul: 'Planowane',
  render() {
    const lista = otwarte(), { wyplata, koniec } = doWyplaty(lista, dzien());
    const wydatki = lista.filter(w => !czyWplyw(w.p.typ) && !zalega(w)), teraz = wydatki.filter(w => w.kiedy <= koniec), pozniej = wydatki.filter(w => w.kiedy > koniec), wplywy = lista.filter(w => czyWplyw(w.p.typ));
    const sekcja = (tytul, w) => w.length ? `<section class="karta lista"><div class="naglowek"><h2>${esc(tytul)}</h2><strong>${sumaTxt(w)}</strong></div>${w.map(platnosc).join('')}</section>` : '';
    // Serie, w których jest jeszcze coś otwartego.
    const daleko = new Map();
    for (const w of wszystkie(dzien(800))) if (w.otwarte && !daleko.has(w.p.id)) daleko.set(w.p.id, w);
    const serie = [...daleko.values()].sort((a, b) => a.p.nazwa.localeCompare(b.p.nazwa, 'pl'));
    if (!serie.length && !s) return `<section class="karta"><p class="pusto">Dodaj rachunki, raty i wypłatę. Aplikacja przypilnuje terminów i odejmie je od kwoty do wydania.</p></section>${przycisk('Dodaj planowaną', { akcja: 'nowa' }, 'glowny')}`;
    return `${s ? formularz() : przycisk('Dodaj planowaną', { akcja: 'nowa' }, 'glowny')}
    <div class="siatka">${kartaZaleglych()}${sekcja(wyplata ? 'Do wypłaty ' + dataTxt(wyplata) : 'Najbliższe 30 dni', teraz)}${sekcja('Później', pozniej)}${sekcja('Wpływy', wplywy)}${kartaFunduszu()}${kartaSubskrypcji(serie.map(w => w.p))}
    <section class="karta lista"><div class="naglowek"><h2>Cały plan</h2></div>${serie.map(w => wierszSerii(w.p)).join('')}</section></div>`;
  },
  akcje: {
    ...akcjePlatnosci,
    odswiez() {},
    subskrypcja() { s.subskrypcja = !subskrypcjaF(); },
    async fundusz() {
      const od = ustawienie('fundusz_od', null), { cofnij } = await zapiszUstawienie('fundusz_od', od ? null : dzien());
      komunikat(od ? 'Fundusz wyłączony' : 'Fundusz włączony, kwota na Starcie jest teraz mniejsza', cofnij);
    },
    nowa() { s = nowaSeria(); },
    zmien(el) { s = doFormularza(znajdz('PLANOWANE', el.dataset.id)); scrollTo(0, 0); },
    zamknijPlanowana() { s = null; },
    rodzajPlanowanej(el) { s.rodzaj = el.dataset.wartosc; s.kategoria_id = ''; },
    async zapiszPlanowana() {
      const { opis, plan } = zFormularzaPlanowanej(), p = s.id && znajdz('PLANOWANE', s.id), zmiany = [];
      if (!p) zmiany.push(nowaSeriaDoZapisu({ ...opis, ...plan }));
      else {
        const bylo = zFormularzaBylo(p), inny = plan && Object.keys(plan).some(k => (plan[k] ?? null) !== (bylo[k] ?? null));
        if (inny && s.ruszona) {
          if (s.termin < dzien()) throw new Error('Następny termin nie może być w przeszłości.');
          // Zapłacone i zaległe zostają w starej serii, a zmiana zaczyna nową.
          zmiany.push({ tabela: 'PLANOWANE', id: p.id, pola: { koniec: dodajDni(s.nastepny.termin, -1) } }, nowaSeriaDoZapisu({ ...opis, ...plan, seria_id: p.seria_id || p.id }));
        } else {
          zmiany.push({ tabela: 'PLANOWANE', id: p.id, pola: { ...opis, ...(s.ruszona ? {} : plan) } });
          if (opis.konto_id !== p.konto_id) for (const w of wiersze('PLANOWANE_WYJATKI')) if (w.planowana_id === p.id) zmiany.push({ tabela: 'PLANOWANE_WYJATKI', id: w.id, pola: { konto_id: opis.konto_id } });
        }
      }
      const { cofnij } = await zapisz(zmiany);
      s = null;
      komunikat('Zapisano: ' + opis.nazwa, cofnij);
    },
    async zakoncz() {
      const p = znajdz('PLANOWANE', s.id), { cofnij } = await zapisz([{ tabela: 'PLANOWANE', id: p.id, pola: { koniec: dodajDni(s.nastepny.termin, -1) } }]);
      s = null;
      komunikat(`${p.nazwa}: bez kolejnych terminów. Zaległe zostają.`, cofnij);
    },
    async usun() {
      const p = znajdz('PLANOWANE', s.id), { cofnij } = await zapisz([{ tabela: 'PLANOWANE', id: p.id, pola: { status: 'anulowana' } }]);
      s = null;
      komunikat(`Usunięto z planu: ${p.nazwa}. Zapłacone wpisy zostają.`, cofnij);
    },
  },
};
/** Plan sprzed edycji w tej samej postaci, w jakiej pokazał go formularz. */
function zFormularzaBylo(p) {
  const f = doFormularza(p);
  return { kwota: p.kwota, termin: f.termin, powtarzanie: p.powtarzanie, co_ile: p.powtarzanie ? p.co_ile || 1 : null, liczba_rat: f.razy ? Number(f.razy) : null };
}
