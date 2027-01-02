import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt, rozliczenie, doOddania, czyLiczySie } from '../pieniadze.js';
import { ZWROT, pokrycie, postep, rozliczoneWczesniej, wybraneW, calyZakup, zmianaKwoty } from '../pozyczki.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { osobyRozliczen, kontoDomyslne, kategorieDla, opcjeKategorii, dodajWpisy } from './wpisy.js';
import { naRaz, ekran as planowane, otwarte, wszystkieTerminy, dataTxt, wierszSerii } from './planowane.js';
import { kartaDlugu } from './dlug.js';
import { edytuj } from './dodaj.js';
import { kartyOdroczonych, dodajOdroczone, akcjeOdroczonych } from './odroczone.js';
import { kartyKredytow, formularzKredytu, akcjeKredytow } from './kredyty.js';

const RODZAJE = { 'pozyczka-udzielona': 'Pożyczasz komuś', 'splata-otrzymana': 'Ktoś oddaje Tobie', 'pozyczka-otrzymana': 'Ktoś pożycza Tobie', 'splata-oddana': 'Oddajesz komuś' };
let s = null; // otwarty formularz; id: poprawiany zwrot, wybrane: id zakupów, reczna: kwota wpisana ręcznie

// shortcut: tylko złotówki; inne waluty dojdą razem z kursami.
const wZlotowkach = t => (znajdz('KONTA', t.konto_id)?.waluta || 'PLN') === 'PLN';

// Dzieci oddają za zakupy, które zapisało Kieszonkowe. Nowy taki zakup dodaje się tam, bo obniża też saldo dziecka.
const dzieci = () => wiersze('OSOBY').filter(o => o.rola === 'dziecko');
const kontoDziecka = k => dzieci().some(o => o.id === k.wlasciciel_id);
/** Bieżące rozliczenia. Rata z planu spłaca dług długoterminowy, więc nie zamyka bieżących wpisów z tą samą osobą. */
const wpisyOsob = () => wiersze('TRANSAKCJE').filter(t => wZlotowkach(t) && !(t.typ === 'splata-oddana' && t.planowana_id));
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
let otwarta = null, zakup = null, historia = false; // rozwinięte: `${osoba}|${typ pożyczki}` albo id serii, id zakupu, czy widać rozliczone
let zaznaczone = null; // Set id wpisów, gdy wybierasz rozliczone wcześniej
let zakladka = null, strona = ''; // null: ta, w której coś jest; strona: '' | 'oddaje' | 'oddajesz'

/** Karty rat od osób: jedna na serię z Planowanych. Raty kredytu pokazuje jego karta. */
function kartyRat() {
  const grupy = new Map();
  for (const p of wiersze('PLANOWANE')) if (p.typ === 'splata-oddana' && p.osoba_id && !p.kredyt_id && p.status !== 'anulowana' && wZlotowkach(p)) grupy.set(p.seria_id || p.id, [...(grupy.get(p.seria_id || p.id) || []), p]);
  return [...grupy].map(([id, serie]) => {
    // Bez liczby rat nie ma całości, więc liczy się tylko to, co już zalega.
    const bezKonca = serie.some(p => p.powtarzanie && !p.liczba_rat && !p.koniec), terminy = wszystkieTerminy(serie, bezKonca ? dzien() : undefined), w = postep(terminy, dzien());
    const p = serie.at(-1), o = znajdz('OSOBY', p.osoba_id), raty = naRaz(otwarte(dzien(400), serie)), nastepna = raty[0] && { ...raty[0], zostalo: raty.reduce((x, y) => x + y.zostalo, 0) }, idy = new Set(serie.map(x => x.id));
    const opis = [o?.nazwa, w.zalega && 'zaległe ' + kwotaTxt(w.zalega), nastepna && `rata ${kwotaTxt(nastepna.zostalo)}, ${dataTxt(nastepna.kiedy)}`, bezKonca ? 'nie wiadomo, ile zostało' : w.zostalo && 'ostatnia ' + dataTxt(terminy.filter(x => x.otwarte).at(-1).kiedy)].filter(Boolean).join(', ');
    const wplaty = () => wiersze('TRANSAKCJE').filter(t => idy.has(t.planowana_id) && czyLiczySie(t)).sort((a, b) => b.data.localeCompare(a.data));
    const tresc = () => `<div><span class="etykieta">Wpłaty</span>${wplaty().slice(0, 12).map(t => `<button type="button" class="rzad" data-akcja="edytuj" data-id="${esc(t.id)}"><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}</small></span><strong>${kwotaTxt(t.kwota)}</strong></button>`).join('') || '<p class="cichy">Nie ma jeszcze zapisanych wpłat.</p>'}</div>
      <div><span class="etykieta">Zmień albo usuń ratę</span>${serie.filter(x => otwarte(dzien(400), [x]).length).map(wierszSerii).join('')}</div>
      <div class="obok">${przycisk('Wpisz, ile zostało', { akcja: 'kredytZSerii', id }, 'glowny')}</div>`;
    return { strona: 'oddajesz', zostalo: w.zostalo, gotowe: !w.zostalo && !nastepna, html: kartaDlugu({ akcja: 'otworz', id, on: otwarta === id, znak: 'kalendarz', nazwa: p.nazwa, opis, strona: 'oddajesz', zostalo: w.zostalo, razem: bezKonca ? 0 : w.razem, tresc }) };
  });
}
/** Karty bieżących rozliczeń z osobą. */
function kartyOsoby(o) {
  const wpisy = wpisyOsob(), r = rozliczenie(o.id, wpisy);
  return Object.keys(ZWROT).filter(typ => wpisy.some(t => t.osoba_id === o.id && t.typ === typ && czyLiczySie(t))).map(typ => {
    const klucz = o.id + '|' + typ, on = otwarta === klucz, mnie = typ === 'pozyczka-udzielona', zostalo = mnie ? r.oddaje : r.oddajesz;
    const p = pokrycie(o.id, typ, wpisy), otwarte = p.pozyczki.filter(x => x.zostalo);
    const opis = otwarte.length ? 'Wpisy do rozliczenia: ' + otwarte.length : 'Wszystko rozliczone';
    return { strona: mnie ? 'oddaje' : 'oddajesz', zostalo, gotowe: !otwarte.length, html: kartaDlugu({ akcja: 'otworz', id: klucz, on, nazwa: o.nazwa, opis, strona: mnie ? 'oddaje' : 'oddajesz', zostalo, razem: otwarte.reduce((x, y) => x + y.t.kwota, 0), tresc: () => rozwinieta(o, typ, p, otwarte) }) };
  });
}
function rozwinieta(o, typ, { pozyczki, zwroty }, otwarte) {
  const zamkniete = pozyczki.filter(p => !p.zostalo).reverse(), suma = zaznaczone && otwarte.filter(p => zaznaczone.has(p.t.id)).reduce((x, p) => x + p.zostalo, 0);
  if (zaznaczone && otwarte.length) return `<b>Co jest już rozliczone?</b><small>Zaznaczone znikną z długu, ale na konto nic nie wpłynie ani z niego nie zejdzie. Jeśli pieniądze przeszły przez konto, wybierz „Zapisz zwrot”.</small>
    <div role="group" aria-label="Rozliczone wcześniej">${otwarte.map(p => doZaznaczenia(p, zaznaczone.has(p.t.id), 'rozliczony')).join('')}</div>
    <div class="obok">${przycisk(`Oznacz jako rozliczone${suma ? ': ' + kwotaTxt(suma) : ''}`, { akcja: 'rozlicz', id: o.id, typ }, 'glowny')}${przycisk('Zaznacz wszystkie', { akcja: 'rozliczoneWszystkie', id: o.id, typ })}${przycisk('Zamknij', { akcja: 'rozliczoneZamknij' })}</div>`;
  const wRatach = typ === 'pozyczka-otrzymana' && otwarte.length && wiersze('PLANOWANE').some(p => p.typ === 'splata-oddana' && p.osoba_id === o.id && p.status !== 'anulowana');
  return `${wRatach ? '<small>Raty z zakładki Długoterminowo nie zamykają tych wpisów. Jeśli któryś spłacasz w ratach, zaznacz go jako rozliczony wcześniej.</small>' : ''}${otwarte.length ? `<div class="obok">${przycisk('Zapisz zwrot', { akcja: 'zwrot', id: o.id, typ }, 'glowny')}${przycisk('Zaznacz rozliczone wcześniej', { akcja: 'rozliczoneWybor' })}</div>` : ''}
    <div>${otwarte.map(p => pozyczka(p, o, typ)).join('') || '<p class="cichy">Nie ma pojedynczych wpisów do rozliczenia.</p>'}</div>
    ${zamkniete.length || zwroty.length ? przycisk(historia ? 'Ukryj historię' : 'Pokaż zwroty i rozliczone', { akcja: 'historia' }) : ''}
    ${historia && zwroty.length ? `<div><span class="etykieta">Zwroty</span>${[...zwroty].reverse().map(zwrot).join('')}</div>` : ''}
    ${historia && zamkniete.length ? `<div><span class="etykieta">Rozliczone</span>${zamkniete.map(p => pozyczka(p, o, typ)).join('')}</div>` : ''}`;
}
const doZaznaczenia = ({ t, zostalo }, on, akcja) => `<button type="button" class="rzad wpis" aria-pressed="${on}" data-akcja="${akcja}" data-id="${esc(t.id)}"><span class="znak">${ikona(on ? 'ptaszek' : 'dlon')}</span><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}</small></span><strong>${kwotaTxt(zostalo)}</strong></button>`;
const gdzie = t => [dataTxt(t.data), znajdz('KONTA', t.konto_id)?.nazwa].filter(Boolean).join(', ');

function pozyczka({ t, zostalo, zwroty }, o, typ) {
  const on = zakup === t.id, calosc = calyZakup(t, mapa('TRANSAKCJE')), wczesniej = t.kwota - doOddania(t), oddane = t.kwota - wczesniej - zostalo;
  const uwagi = [calosc > t.kwota && `do zwrotu ${kwotaTxt(t.kwota)} z ${kwotaTxt(calosc)}`, oddane > 0 && zostalo > 0 && `oddane ${kwotaTxt(oddane)}`, wczesniej > 0 && `rozliczone wcześniej ${kwotaTxt(wczesniej)}`].filter(Boolean).join(', ');
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="zakup" data-id="${esc(t.id)}"><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}${uwagi ? '<br>' + esc(uwagi) : ''}</small></span><strong>${kwotaTxt(zostalo || t.kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${zwroty.length ? `<small>Zwroty: ${esc(zwroty.map(z => `${kwotaTxt(z.kwota)} (${dataTxt(z.t.data)})`).join(', '))}</small>` : ''}
    ${typ === 'pozyczka-udzielona' ? `<form data-akcja="kwota" data-id="${esc(t.id)}" novalidate autocomplete="off"><label for="z-ile">Ile z ${kwotaTxt(calosc)} ma wrócić</label><div class="obok"><input id="z-ile" name="z_ile" inputmode="decimal" value="${naTekst(t.kwota)}"><button class="ciemny">Zmień kwotę</button></div><small>Reszta stanie się Twoim wydatkiem i wejdzie do budżetu. Wpisz 0, jeśli nic nie ma wracać.</small></form>` : ''}
    <div class="obok">${zostalo ? przycisk('Zwrot tylko za to', { akcja: 'zwrot', id: o.id, typ, zakup: t.id }) : ''}${wczesniej ? przycisk('Cofnij rozliczenie', { akcja: 'nierozliczone', id: t.id }) : ''}${przycisk('Otwórz wpis', { akcja: 'edytuj', id: t.id })}</div></div>` : ''}</div>`;
}
const zwrot = ({ t, za, wolne }) => `<div class="pozycja"><div class="rzad"><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}<br>${za.length ? 'Za: ' + esc(za.map(x => `${x.t.nazwa} ${kwotaTxt(x.kwota)}`).join(', ')) : 'Nieprzypisany'}${za.length && wolne ? `, nadpłata ${kwotaTxt(wolne)}` : ''}</small></span><strong>${kwotaTxt(t.kwota)}</strong></div>
    <div class="obok">${przycisk('Wybierz, za co', { akcja: 'przypisz', id: t.id })}${przycisk('Otwórz wpis', { akcja: 'edytuj', id: t.id })}</div></div>`;

// ---------- formularz pożyczki i zwrotu ----------

const typPozyczki = typ => Object.keys(ZWROT).find(p => ZWROT[p] === typ);
/** Zakupy, które może pokryć ten zwrot. Przy poprawianiu starego zwrotu liczymy tak, jakby go nie było. */
function doWyboru() {
  const typ = typPozyczki(s.typ);
  return typ && s.osoba_id ? pokrycie(s.osoba_id, typ, wpisyOsob().filter(t => t.id !== s.id)).pozyczki.filter(p => p.zostalo) : [];
}
function policzKwote() {
  if (s.reczna || s.id) return;
  const suma = doWyboru().filter(p => s.wybrane.has(p.t.id)).reduce((x, p) => x + p.zostalo, 0);
  s.kwota = suma ? naTekst(suma) : '';
  const pole = document.getElementById('z-kwota');
  if (pole) pole.value = s.kwota; // inaczej wróciłby tekst sprzed zmiany
}
function wyborZakupow() {
  const lista = doWyboru();
  if (!lista.length) return s.id ? '<p class="cichy">Nie ma wpisów do przypisania.</p>' : '';
  return `<div role="group" aria-label="Za co jest ten zwrot"><span class="etykieta">Za co jest ten zwrot</span>${lista.map(p => doZaznaczenia(p, s.wybrane.has(p.t.id), 'zaznacz')).join('')}</div>
    <small>Gdy kwota zwrotu jest mniejsza niż zaznaczone wpisy, zamyka je od najstarszego. Nadwyżka przechodzi na pozostałe.</small>`;
}

const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
const formularz = () => s.id ? `<form id="pozyczka" class="karta waska" data-akcja="zapiszPrzypisanie"><h2>Za co jest ten zwrot</h2><p>${esc(znajdz('TRANSAKCJE', s.id).nazwa)}, ${kwotaTxt(znajdz('TRANSAKCJE', s.id).kwota)}</p>${wyborZakupow()}<div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'zamknij' })}</div></form>` : `<form id="pozyczka" class="karta waska" data-akcja="zapisz" novalidate autocomplete="off"><h2>Pożyczka albo zwrot</h2>
    <label for="z-typ">Co się dzieje</label><select id="z-typ" name="z_typ" data-zmiana="odKogo">${opcje(Object.entries(RODZAJE), s.typ)}</select>
    <label for="z-osoba">Kto</label><select id="z-osoba" name="z_osoba_id" data-zmiana="odKogo">${opcje([...[...osobyRozliczen(), ...(s.typ === 'splata-otrzymana' ? dzieci() : [])].map(o => [o.id, o.nazwa]), ...(kto.admin ? [['', 'Nowa osoba…']] : [])], s.osoba_id)}</select>
    ${s.osoba_id ? '' : `<label for="z-nowa">Imię lub nazwa</label><input id="z-nowa" name="z_nowa" maxlength="40" value="${esc(s.nowa)}">`}
    ${wyborZakupow()}
    <div class="dwa"><div><label for="z-kwota">Kwota</label><input id="z-kwota" name="z_kwota" inputmode="decimal" placeholder="0,00" value="${esc(s.kwota)}"></div>
    <div><label for="z-data">Kiedy</label><input id="z-data" name="z_data" type="date" max="${dzien()}" value="${esc(s.data)}"></div></div>
    <label for="z-konto">${s.typ === 'splata-otrzymana' ? 'Na jakie konto wpłynęło' : 'Konto'}</label><select id="z-konto" name="z_konto_id">${opcje(kontaAktywne().filter(k => (k.waluta || 'PLN') === 'PLN' && !kontoDziecka(k)).map(k => [k.id, k.nazwa]), s.konto_id)}</select>
    ${s.typ === 'pozyczka-udzielona' ? `<label for="z-kategoria">Kategoria</label><select id="z-kategoria" name="z_kategoria_id"><option value="">Wybierz</option>${opcjeKategorii(kategorieDla('wydatek'), s.kategoria_id)}</select>` : ''}
    <small>To bieżące rozliczenia, poza budżetem 50/30/20. Pożyczkę spłacaną miesiącami dodaj w zakładce Długoterminowo.</small>
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'zamknij' })}</div></form>`;
document.addEventListener('input', z => { if (s && z.target.closest('#pozyczka') && z.target.name) { s[z.target.name.slice(2)] = z.target.value; if (z.target.name === 'z_kwota') s.reczna = z.target.value !== ''; } });
addEventListener('hashchange', () => { s = null; if (location.hash !== '#dodaj' && location.hash !== '#pozyczki') { otwarta = zakup = zaznaczone = zakladka = null; historia = false; strona = ''; } });
const nowy = () => ({ id: null, wybrane: new Set(), reczna: false, typ: 'pozyczka-udzielona', osoba_id: osobyRozliczen()[0]?.id || '', nowa: '', kwota: '', kategoria_id: '', data: dzien(), konto_id: kontaAktywne().find(k => k.id === kontoDomyslne() && (k.waluta || 'PLN') === 'PLN' && !kontoDziecka(k))?.id || kontaAktywne().find(k => (k.waluta || 'PLN') === 'PLN' && !kontoDziecka(k))?.id });

const rozlicza = () => doWyboru().map(p => p.t.id).filter(id => s.wybrane.has(id)).join(',') || null;

const krotkie = () => [...osobyRozliczen(), ...dzieci()].flatMap(o => kartyOsoby(o));
/** Dla majątku: ile oddają Tobie i ile oddajesz. Bez Allegro Pay, bo ten dług to ujemne saldo jego konta. */
export function bilansPozyczek() {
  const w = { oddaje: 0, oddajesz: 0 };
  for (const k of [...krotkie(), ...kartyKredytow(), ...kartyRat()]) w[k.strona] += k.zostalo;
  return w;
}

export const ekran = {
  tytul: 'Pożyczki',
  render() {
    const biezaceKarty = krotkie(), dlugie = [...kartyKredytow(), ...kartyRat(), ...kartyOdroczonych()];
    const czynne = l => l.filter(k => !k.gotowe), dluga = zakladka ? zakladka === 'dlugo' : !czynne(biezaceKarty).length && dlugie.length > 0;
    const lista = (dluga ? dlugie : biezaceKarty).filter(k => !strona || k.strona === strona), biezace = czynne(lista), gotowe = lista.filter(k => k.gotowe);
    const suma = co => biezace.filter(k => k.strona === co).reduce((x, k) => x + k.zostalo, 0), saldo = suma('oddaje') - suma('oddajesz');
    return `${wybor([['krotko', 'Bieżące'], ['dlugo', 'Długoterminowo']], dluga ? 'dlugo' : 'krotko', { akcja: 'zakladka' }, 'Rodzaj pożyczek')}
    <div class="duza"><span class="etykieta">${saldo > 0 ? 'Do odzyskania' : saldo < 0 ? 'Do oddania' : 'Bilans'}</span><strong>${kwotaTxt(Math.abs(saldo))}</strong>${suma('oddaje') && suma('oddajesz') ? `<small>Oddają Ci ${kwotaTxt(suma('oddaje'))}, oddajesz ${kwotaTxt(suma('oddajesz'))}.</small>` : ''}</div>
    ${wybor([['', 'Wszystko'], ['oddaje', 'Oddają Tobie'], ['oddajesz', 'Oddajesz']], strona, { akcja: 'strona' }, 'Kto oddaje')}
    ${s ? formularz() : ''}<div class="obok">${dluga ? formularzKredytu() + dodajOdroczone() : s ? '' : przycisk('Dodaj pożyczkę albo zwrot', { akcja: 'nowa' }, 'glowny')}</div>
    <div class="siatka">${biezace.map(k => k.html).join('') || `<section class="karta"><p class="pusto">${dluga ? 'Nie ma tu długów. Dodaj kredyt, pożyczkę od osoby albo Allegro Pay.' : 'Nie ma otwartych pożyczek.'}</p></section>`}</div>
    ${gotowe.length ? `<h2>Rozliczone</h2><div class="siatka">${gotowe.map(k => k.html).join('')}</div>` : ''}`;
  },
  akcje: {
    ...planowane.akcje, // zmiana raty
    ...akcjeOdroczonych,
    ...akcjeKredytow,
    zakladka(el) { zakladka = el.dataset.wartosc; s = null; },
    strona(el) { strona = el.dataset.wartosc; },
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; zakup = zaznaczone = null; historia = false; },
    rozliczoneWybor() { zaznaczone = new Set(); },
    rozliczoneZamknij() { zaznaczone = null; },
    rozliczony(el) { if (!zaznaczone.delete(el.dataset.id)) zaznaczone.add(el.dataset.id); },
    rozliczoneWszystkie(el) { zaznaczone = new Set(pokrycie(el.dataset.id, el.dataset.typ, wpisyOsob()).pozyczki.map(p => p.t.id)); },
    async rozlicz(el) {
      const zmiany = rozliczoneWczesniej(pokrycie(el.dataset.id, el.dataset.typ, wpisyOsob()).pozyczki.filter(p => zaznaczone.has(p.t.id)));
      if (!zmiany.length) throw new Error('Zaznacz wpisy, które są już rozliczone.');
      const { cofnij } = await zapisz(zmiany);
      zaznaczone = null;
      komunikat('Oznaczono jako rozliczone: ' + zmiany.length, cofnij);
    },
    async nierozliczone(el) {
      const { cofnij } = await zapisz([{ tabela: 'TRANSAKCJE', id: el.dataset.id, pola: { kwota_rozliczona: null } }]);
      komunikat('Wpis znów czeka na rozliczenie', cofnij);
    },
    zakup(el) { zakup = zakup === el.dataset.id ? null : el.dataset.id; },
    historia() { historia = !historia; },
    edytuj(el) { edytuj(el.dataset.id); },
    odKogo() {
      if (s.typ !== 'splata-otrzymana' && dzieci().some(o => o.id === s.osoba_id)) s.osoba_id = osobyRozliczen()[0]?.id || '';
      s.wybrane = new Set(doWyboru().map(p => p.t.id)); policzKwote();
    },
    zaznacz(el) { if (!s.wybrane.delete(el.dataset.id)) s.wybrane.add(el.dataset.id); policzKwote(); },
    async kwota(f) {
      const t = znajdz('TRANSAKCJE', f.dataset.id), kwota = grosze(f.z_ile.value);
      if (kwota === null || kwota < 0) throw new Error('Wpisz kwotę, na przykład 25,50, albo 0.');
      if (kwota === t.kwota) return;
      const { cofnij } = await zapisz(zmianaKwoty(t, kwota, mapa('TRANSAKCJE')));
      f.reset();
      komunikat(kwota ? `${t.nazwa}: do zwrotu ${kwotaTxt(kwota)}` : `${t.nazwa}: to teraz Twój wydatek`, cofnij);
    },
    przypisz(el) { s = { ...nowy(), ...znajdz('TRANSAKCJE', el.dataset.id), id: el.dataset.id, wybrane: new Set(wybraneW(znajdz('TRANSAKCJE', el.dataset.id))) }; scrollTo(0, 0); },
    async zapiszPrzypisanie() {
      const { cofnij } = await zapisz([{ tabela: 'TRANSAKCJE', id: s.id, pola: { rozlicza: rozlicza() } }]);
      s = null;
      komunikat('Zapisano, za co jest ten zwrot', cofnij);
    },
    nowa() { s = nowy(); },
    zamknij() { s = null; },
    zwrot(el) {
      s = { ...nowy(), typ: ZWROT[el.dataset.typ], osoba_id: el.dataset.id };
      s.wybrane = new Set(el.dataset.zakup ? [el.dataset.zakup] : doWyboru().map(p => p.t.id));
      policzKwote();
      scrollTo(0, 0);
    },
    async zapisz() {
      const kwota = grosze(s.kwota), nowa = s.nowa.trim(), osoba_id = s.osoba_id || crypto.randomUUID();
      if (!s.osoba_id && !nowa) throw new Error('Podaj, kto pożycza albo oddaje.');
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!s.data || s.data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
      if (!s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      if (s.typ === 'pozyczka-udzielona' && !s.kategoria_id) throw new Error('Wybierz kategorię.');
      const imie = s.osoba_id ? znajdz('OSOBY', s.osoba_id).nazwa : nowa;
      await dodajWpisy([{ typ: s.typ, kwota, data: s.data, konto_id: s.konto_id, osoba_id, ...(s.typ === 'pozyczka-udzielona' ? { kategoria_id: s.kategoria_id } : {}), nazwa: (s.typ.startsWith('pozyczka') ? 'Pożyczka: ' : 'Zwrot: ') + imie, ...(rozlicza() ? { rozlicza: rozlicza() } : {}) }],
        s.osoba_id ? [] : [{ tabela: 'OSOBY', id: osoba_id, pola: { nazwa: nowa, rola: 'rozliczenia' } }]);
      s = null;
    },
  },
};
