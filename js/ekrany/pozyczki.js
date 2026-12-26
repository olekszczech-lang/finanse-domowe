import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt, rozliczenie, czyLiczySie } from '../pieniadze.js';
import { wystapienia } from '../planowane.js';
import { ZWROT, pokrycie, wybraneW, calyZakup, zmianaKwoty } from '../pozyczki.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { osobyRozliczen, kontoDomyslne, dodajWpisy } from './wpisy.js';
import { dataTxt } from './planowane.js';
import { edytuj } from './dodaj.js';
import { kartyOdroczonych, dodajOdroczone, akcjeOdroczonych } from './odroczone.js';
import { kartaKredytow, formularzKredytu, akcjeKredytow } from './kredyty.js';

const RODZAJE = { 'pozyczka-udzielona': 'Pożyczasz komuś', 'splata-otrzymana': 'Ktoś oddaje Tobie', 'pozyczka-otrzymana': 'Ktoś pożycza Tobie', 'splata-oddana': 'Oddajesz komuś' };
let s = null; // otwarty formularz; id: poprawiany zwrot, wybrane: id zakupów, reczna: kwota wpisana ręcznie

// shortcut: tylko złotówki; inne waluty dojdą razem z kursami.
const wZlotowkach = t => (znajdz('KONTA', t.konto_id)?.waluta || 'PLN') === 'PLN';

/** Zaplanowane spłaty: ile zostało, gdy znamy liczbę rat, i ile z tego zalega. */
function zPlanu(osoba_id) {
  const plan = wiersze('PLANOWANE').filter(p => p.osoba_id === osoba_id && p.typ === 'splata-oddana' && p.status !== 'anulowana' && wZlotowkach(p));
  const suma = l => l.reduce((x, w) => x + w.zostalo, 0), policz = (l, doDnia) => wystapienia(l, wiersze('PLANOWANE_WYJATKI'), wiersze('TRANSAKCJE'), doDnia).filter(w => w.otwarte);
  const skonczone = p => !p.powtarzanie || p.liczba_rat || p.koniec;
  const razem = policz(plan.filter(skonczone), '9999-12-31'), stale = plan.filter(p => !skonczone(p));
  return { zostalo: suma(razem), zalega: suma(policz(plan, dzien(-1))), ostatnia: stale.length ? null : razem.at(-1)?.kiedy, stale };
}

// Dzieci oddają za zakupy, które zapisało Kieszonkowe. Nowy taki zakup dodaje się tam, bo obniża też saldo dziecka.
const dzieci = () => wiersze('OSOBY').filter(o => o.rola === 'dziecko');
const kontoDziecka = k => dzieci().some(o => o.id === k.wlasciciel_id);
const wpisyOsob = () => wiersze('TRANSAKCJE').filter(wZlotowkach);
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
let otwarta = null, zakup = null, historia = false; // rozwinięte: `${osoba}|${typ pożyczki}`, id zakupu, czy widać rozliczone

function osoba(o) {
  const wpisy = wpisyOsob(), r = rozliczenie(o.id, wpisy), plan = zPlanu(o.id), oddajesz = Math.max(r.oddajesz, plan.zostalo);
  const opis = [plan.zalega && 'zaległe ' + kwotaTxt(plan.zalega), plan.ostatnia && 'ostatnia rata ' + dataTxt(plan.ostatnia), ...plan.stale.map(p => `${p.nazwa}: ${kwotaTxt(p.kwota)}, bez podanej liczby rat`)].filter(Boolean).join(', ');
  const ma = typ => wpisy.some(t => t.osoba_id === o.id && t.typ === typ && czyLiczySie(t)), winien = oddajesz || plan.stale.length || plan.zalega;
  return {
    oddaje: r.oddaje && wiersz(o, 'pozyczka-udzielona', r.oddaje, ''), oddajesz: winien && wiersz(o, 'pozyczka-otrzymana', oddajesz, opis),
    rozliczone: [!r.oddaje && ma('pozyczka-udzielona') && wiersz(o, 'pozyczka-udzielona', 0, 'Wszystko oddane Tobie'), !winien && ma('pozyczka-otrzymana') && wiersz(o, 'pozyczka-otrzymana', 0, 'Wszystko oddane przez Ciebie')],
  };
}
function wiersz(o, typ, kwota, opis) {
  const klucz = o.id + '|' + typ, on = otwarta === klucz, { pozyczki, zwroty } = pokrycie(o.id, typ, wpisyOsob());
  const otwarte = pozyczki.filter(p => p.zostalo), zamkniete = pozyczki.filter(p => !p.zostalo).reverse();
  opis ||= otwarte.length ? 'Wpisy do rozliczenia: ' + otwarte.length : '';
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(klucz)}"><span class="opis"><b>${esc(o.nazwa)}</b>${opis ? `<small>${esc(opis)}</small>` : ''}</span><strong>${kwota ? kwotaTxt(kwota) : ''}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${otwarte.length ? `<div class="obok">${przycisk('Zapisz zwrot', { akcja: 'zwrot', id: o.id, typ }, 'glowny')}</div>` : ''}
    <div>${otwarte.map(p => pozyczka(p, o, typ)).join('') || '<p class="cichy">Nie ma pojedynczych wpisów do rozliczenia.</p>'}</div>
    ${zamkniete.length || zwroty.length ? przycisk(historia ? 'Ukryj historię' : 'Pokaż zwroty i rozliczone', { akcja: 'historia' }) : ''}
    ${historia && zwroty.length ? `<div><span class="etykieta">Zwroty</span>${[...zwroty].reverse().map(zwrot).join('')}</div>` : ''}
    ${historia && zamkniete.length ? `<div><span class="etykieta">Rozliczone</span>${zamkniete.map(p => pozyczka(p, o, typ)).join('')}</div>` : ''}</div>` : ''}</div>`;
}
const gdzie = t => [dataTxt(t.data), znajdz('KONTA', t.konto_id)?.nazwa].filter(Boolean).join(', ');

function pozyczka({ t, zostalo, zwroty }, o, typ) {
  const on = zakup === t.id, calosc = calyZakup(t, mapa('TRANSAKCJE')), oddane = t.kwota - zostalo;
  const uwagi = [calosc > t.kwota && `do zwrotu ${kwotaTxt(t.kwota)} z ${kwotaTxt(calosc)}`, oddane > 0 && zostalo > 0 && `oddane ${kwotaTxt(oddane)}`].filter(Boolean).join(', ');
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="zakup" data-id="${esc(t.id)}"><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}${uwagi ? '<br>' + esc(uwagi) : ''}</small></span><strong>${kwotaTxt(zostalo || t.kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${zwroty.length ? `<small>Zwroty: ${esc(zwroty.map(z => `${kwotaTxt(z.kwota)} (${dataTxt(z.t.data)})`).join(', '))}</small>` : ''}
    ${typ === 'pozyczka-udzielona' ? `<form data-akcja="kwota" data-id="${esc(t.id)}" novalidate autocomplete="off"><label for="z-ile">Ile z ${kwotaTxt(calosc)} ma wrócić</label><div class="obok"><input id="z-ile" name="z_ile" inputmode="decimal" value="${naTekst(t.kwota)}"><button class="ciemny">Zmień kwotę</button></div><small>Reszta stanie się Twoim wydatkiem i wejdzie do budżetu. Wpisz 0, jeśli nic nie ma wracać.</small></form>` : ''}
    <div class="obok">${zostalo ? przycisk('Zwrot tylko za to', { akcja: 'zwrot', id: o.id, typ, zakup: t.id }) : ''}${przycisk('Otwórz wpis', { akcja: 'edytuj', id: t.id })}</div></div>` : ''}</div>`;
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
  return `<div role="group" aria-label="Za co jest ten zwrot"><span class="etykieta">Za co jest ten zwrot</span>${lista.map(({ t, zostalo }) => `<button type="button" class="rzad wpis" aria-pressed="${s.wybrane.has(t.id)}" data-akcja="zaznacz" data-id="${esc(t.id)}"><span class="znak">${ikona(s.wybrane.has(t.id) ? 'ptaszek' : 'dlon')}</span><span class="opis"><b>${esc(t.nazwa)}</b><small>${esc(gdzie(t))}</small></span><strong>${kwotaTxt(zostalo)}</strong></button>`).join('')}</div>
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
    <small>Pożyczki i zwroty są poza budżetem 50/30/20. Raty z terminami dodasz w <a href="#planowane">Planowanych</a>.</small>
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'zamknij' })}</div></form>`;
document.addEventListener('input', z => { if (s && z.target.closest('#pozyczka') && z.target.name) { s[z.target.name.slice(2)] = z.target.value; if (z.target.name === 'z_kwota') s.reczna = z.target.value !== ''; } });
addEventListener('hashchange', () => { s = null; if (location.hash !== '#dodaj' && location.hash !== '#pozyczki') { otwarta = zakup = null; historia = false; } });
const nowy = () => ({ id: null, wybrane: new Set(), reczna: false, typ: 'pozyczka-udzielona', osoba_id: osobyRozliczen()[0]?.id || '', nowa: '', kwota: '', data: dzien(), konto_id: kontaAktywne().find(k => k.id === kontoDomyslne() && (k.waluta || 'PLN') === 'PLN' && !kontoDziecka(k))?.id || kontaAktywne().find(k => (k.waluta || 'PLN') === 'PLN' && !kontoDziecka(k))?.id });

const rozlicza = () => doWyboru().map(p => p.t.id).filter(id => s.wybrane.has(id)).join(',') || null;

export const ekran = {
  tytul: 'Pożyczki',
  render() {
    const osoby = [...osobyRozliczen(), ...dzieci()].map(osoba), rozliczone = osoby.flatMap(o => o.rozliczone).filter(Boolean), lista = (tytul, w, pusto) => `<section class="karta lista"><div class="naglowek"><h2>${tytul}</h2></div>${w.filter(Boolean).join('') || `<p class="pusto">${pusto}</p>`}</section>`;
    return `${s ? formularz() : ''}<div class="obok">${s ? '' : przycisk('Dodaj pożyczkę albo zwrot', { akcja: 'nowa' }, 'glowny')}${formularzKredytu()}${dodajOdroczone()}</div>
    <div class="siatka">${kartyOdroczonych()}${kartaKredytow()}${lista('Inni oddają Tobie', osoby.map(o => o.oddaje), 'Nikt nie jest Ci nic winien.')}${lista('Ty oddajesz', osoby.map(o => o.oddajesz), 'Nie masz pożyczek do oddania.')}${rozliczone.length ? lista('Rozliczone', rozliczone) : ''}</div>`;
  },
  akcje: {
    ...akcjeOdroczonych,
    ...akcjeKredytow,
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; zakup = null; historia = false; },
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
      const imie = s.osoba_id ? znajdz('OSOBY', s.osoba_id).nazwa : nowa;
      await dodajWpisy([{ typ: s.typ, kwota, data: s.data, konto_id: s.konto_id, osoba_id, nazwa: (s.typ.startsWith('pozyczka') ? 'Pożyczka: ' : 'Zwrot: ') + imie, ...(rozlicza() ? { rozlicza: rozlicza() } : {}) }],
        s.osoba_id ? [] : [{ tabela: 'OSOBY', id: osoba_id, pola: { nazwa: nowa, rola: 'rozliczenia' } }]);
      s = null;
    },
  },
};
