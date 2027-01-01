// Import wyciągu: wybór pliku, podgląd z propozycjami i zapis.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt, saldo, rozliczenie, czyLiczySie } from '../pieniadze.js';
import { uprosc, wczesniejszeKategorie } from '../transakcje.js';
import { liniePdf } from '../pdf.js';
import { wczytajWyciag, dopasuj, doZapisu, poprawKonto } from '../wyciagi.js';
import { wywolaj, polaczenie } from '../api.js';
import { esc, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kafle, kategorieDla, podkategorie, klasaKonta, osobyRozliczen, osobaZImienia } from './wpisy.js';
import { otwarteDlaImportu as otwarte, dataTxt } from './planowane.js';

const opcja = (w, n, wybrana) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`;
let s = null; // { wyciag, plik: id pliku z Dysku, konto_id, pozycje, juz, historia, historiaDo }
let otwarta = null; // rozwinięta operacja { id: odcisk, nr: numer części albo null, rodzaj }
let dysk = [], bladDysku = ''; // wyciągi leżące w folderze na Dysku Google
let ostatniNr = 0;
const zamknij = () => { s = otwarta = null; };

const pasujaceKonta = () => kontaAktywne().filter(k => (k.waluta || 'PLN') === s.wyciag.waluta);
function dopasujDoKonta(konto_id) {
  s = { ...s, konto_id, pozycje: [], pomylki: [], juz: 0, historia: 0 };
  otwarta = null;
  if (konto_id) Object.assign(s, dopasuj(s.wyciag, znajdz('KONTA', konto_id), { transakcje: wiersze('TRANSAKCJE'), konta: wiersze('KONTA'), osoby: wiersze('OSOBY'), kategorie: mapa('KATEGORIE'), otwarte: otwarte(), kto: kto.osoba_id }));
  // Karta i grupa zależą od pierwszej propozycji, żeby operacja nie uciekała po wyborze.
  for (const p of s.pozycje) Object.assign(p, { start: p.co, karta: p.co === 'pytaj' ? 'pytaj' : /^(wpis|para|plan):/.test(p.co) ? 'apki' : p.co === 'konto:' || !p.co || brak(p) ? 'sprawdz' : 'rozpoznane' });
}

/** Jednakowe operacje z tą samą propozycją to jeden wiersz, żeby nie klikać 14 razy tego samego sklepu. */
function grupy() {
  const m = new Map();
  for (const p of s.pozycje) {
    const k = [uprosc(p.nazwa), p.znak, p.zwrot, p.start, p.podobny?.id, p.osobno && p.odcisk].join('|');
    m.set(k, [...(m.get(k) || []), p]);
  }
  return [...m.values()];
}
const otwartaGrupa = () => grupy().find(g => g[0].odcisk === otwarta?.id);
/** To, co teraz wybierasz: wszystkie operacje z wiersza albo jedna część podzielonej. */
const wybierane = () => { const g = otwartaGrupa(); return otwarta.nr ? g[0].czesci.filter(c => c.nr === otwarta.nr) : g; };

const RODZAJE = {
  '-1': { kategoria: 'Wydatek', osoba: 'Pożyczam komuś', winien: 'Oddaję dług', konto: 'Przelew własny', pomin: 'Pomiń' },
  1: { kategoria: 'Przychód', osoba: 'Ktoś mi oddaje', winien: 'Pożyczam od kogoś', zwrot: 'Zwrot za zakup', konto: 'Przelew własny', pomin: 'Pomiń' },
};
const BARWY = { kategoria: 'turkusowy', osoba: 'zielony', winien: 'czerwony', zwrot: 'rozowy', konto: 'niebieski', pomin: 'brazowy', start: 'fioletowy' };
const glowna = id => { const k = znajdz('KATEGORIE', id); return k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k; };
function rodzaj({ co }, { znak, zwrot }) {
  const [r, id] = co.split(/:(.*)/s);
  if (id !== undefined) return ['osoba', 'winien', 'konto'].includes(r) ? r : 'start';
  return co === 'pomin' ? 'pomin' : co === 'pytaj' ? 'start' : znak > 0 && (co ? glowna(co)?.grupa !== 'przychod' : zwrot) ? 'zwrot' : 'kategoria';
}
/** Czego jeszcze brakuje, żeby zapisać. */
function brak(p) {
  if (p.czesci) return p.czesci.some(c => !(c.kwota > 0)) ? 'popraw kwoty części, razem nie mogą przekroczyć całej operacji' : p.czesci.map(c => brak({ co: c.co, kategoria_id: c.kategoria_id, znak: p.znak })).find(Boolean) || '';
  return p.co === 'pytaj' ? 'wybierz, czy to ten sam zakup' : /^(osoba|winien):$/.test(p.co) ? 'wybierz osobę' : p.co.startsWith('osoba:') && p.znak < 0 && !p.kategoria_id ? 'wybierz kategorię pożyczki' : '';
}

const czesci = (w, przed = ', ') => w?.length > 1 ? przed + 'części: ' + w.length : '';
const tenSam = t => `Ten sam zakup: ${t.nazwa}${czesci(t.wpisy)}, ${dataTxt(t.data)}, ${kwotaTxt(Math.abs(t.suma), s.wyciag.waluta)}, ${znajdz('KONTA', t.konto_id)?.nazwa}`;
/** Ikona i nazwa wyboru: [ikona, klasa, nazwa, dopisek]. */
function wybrane(c, p) {
  const [r, id] = c.co.split(/:(.*)/s), t = znajdz('TRANSAKCJE', id), k = znajdz('KATEGORIE', c.co), minus = p.znak < 0;
  if (r === 'wpis') return ['ptaszek', 'k-majatek', `Już dodane: ${t.nazwa}`, dataTxt(t.data) + czesci(p.wpisy)];
  if (r === 'zamien') return ['ptaszek', 'k-majatek', tenSam(p.podobny)];
  if (r === 'para') return ['przelew', 'k-majatek', `Przelew, druga strona: ${znajdz('KONTA', t.konto_id)?.nazwa}`];
  if (r === 'plan') return ['kalendarz', 'k-majatek', 'Zaplanowane: ' + znajdz('PLANOWANE', id.slice(0, id.lastIndexOf(':')))?.nazwa];
  if (r === 'konto') { const konto = znajdz('KONTA', id); return ['przelew', 'cichy', `${konto?.splata_z && minus ? 'Spłata: ' : 'Przelew: '}${konto?.nazwa || 'inne moje konto'}`]; }
  if (r === 'osoba' || r === 'winien') return ['dlon', 'uwaga', `${RODZAJE[p.znak][r]}: ${znajdz('OSOBY', id)?.nazwa || 'wybierz osobę'}`, r === 'osoba' && minus ? znajdz('KATEGORIE', c.kategoria_id)?.nazwa || 'Wybierz kategorię' : ''];
  if (c.co === 'pomin') return ['krzyzyk', 'cichy', 'Pomiń, nie zapisuj'];
  if (c.co === 'pytaj') return ['metka', 'uwaga', 'Ten sam zakup czy nowy?'];
  return k ? [glowna(c.co)?.ikona, 'k-' + glowna(c.co)?.grupa, k.nazwa, k.rodzic_id ? glowna(c.co).nazwa : ''] : ['metka', 'uwaga', rodzaj(c, p) === 'zwrot' ? 'Zwrot bez kategorii' : 'Bez kategorii'];
}
function guzik(c, p, id, nr = '') {
  const [i, klasa, nazwa, dopisek] = wybrane(c, p), tu = otwarta?.id === id && (otwarta.nr || '') === nr;
  return `<button type="button" class="co-wybor" aria-expanded="${tu}" data-akcja="otworz" data-id="${esc(id)}" data-wartosc="${nr}" aria-label="${esc(`${p.nazwa}: ${nazwa}. Zmień`)}"><i class="${esc(klasa)}">${ikona(i, 22)}</i><span>${esc(nazwa)}${dopisek ? `<small>${esc(dopisek)}</small>` : ''}</span>${ikona('dol', 18)}</button>`;
}

function kategorie(jaki, wybrana, nazwa) {
  const lista = kategorieDla(jaki), g = lista.find(x => x.id === glowna(wybrana)?.id), pod = g ? podkategorie(g.id) : [];
  const byly = wczesniejszeKategorie(nazwa, jaki, wiersze('TRANSAKCJE'), mapa('KATEGORIE')).slice(0, 6), klasa = x => 'kol k-' + esc(glowna(x).grupa);
  return `${byly.length ? `<span class="etykieta">Wcześniej przy tej nazwie</span>${wybor(byly.map(x => [x, znajdz('KATEGORIE', x).nazwa, klasa(x)]), wybrana, { akcja: 'kategoria', pole: 'byla' }, 'Wcześniej przy tej nazwie')}` : ''}
    ${kafle(lista, g?.id, 'kategoria')}
    ${pod.length ? `<div class="i-pod"><span class="etykieta">Podkategoria</span>${wybor(pod.map(x => [x.id, x.nazwa, klasa(x.id)]), wybrana, { akcja: 'kategoria', pole: 'pod' }, 'Podkategoria')}</div>` : ''}`;
}
function osoby(c, r, znak) {
  const id = c.co.split(/:(.*)/s)[1], dlug = id && rozliczenie(id, wiersze('TRANSAKCJE')), ile = dlug && (r === 'osoba' ? dlug.oddaje : dlug.oddajesz);
  const splata = (r === 'osoba') === (znak > 0);
  return `<span class="etykieta">Kto</span>${wybor(osobyRozliczen().map(o => [o.id, o.nazwa]), id, { akcja: 'osoba' }, 'Kto')}
    ${kto.admin ? `<div class="obok"><input name="i_osoba" aria-label="Nowa osoba" placeholder="Nowa osoba" maxlength="40">${przycisk('Dodaj osobę', { akcja: 'nowaOsoba' })}</div>` : ''}
    ${id && splata ? `<p class="cichy">${ile ? `Teraz do oddania: ${kwotaTxt(ile)}. Wpłata sama zamknie pożyczkę na tę samą kwotę, a gdy takiej nie ma, najstarszą.` : 'W aplikacji nie ma jeszcze zapisanego długu. Jeśli pożyczka jest w tym samym wyciągu, oznacz ją tak samo.'}</p>` : ''}`;
}
/** Rozwinięty wybór: typ, a pod nim kategoria, osoba albo konto. */
function panel(c, p, g) {
  const r = otwarta.rodzaj || rodzaj(c, p), czesc = !!otwarta.nr, minus = p.znak < 0;
  const typy = Object.entries(RODZAJE[p.znak]).filter(([x]) => !czesc || !['konto', 'pomin'].includes(x));
  const [propozycja] = [p.start].filter(x => !czesc && !p.podobny && /^(wpis|para|plan):/.test(x));
  const innaWaluta = k => (k.waluta || 'PLN') !== s.wyciag.waluta;
  return `<div class="na-co">
    ${p.podobny && !czesc ? wybor([['zamien:' + p.podobny.id, tenSam(p.podobny)], [p.propozycja, 'Nowa płatność']], c.co === 'pytaj' ? null : c.co.startsWith('zamien:') ? c.co : p.propozycja, { akcja: 'ustaw' }, 'Ten sam zakup czy nowy') : ''}
    ${/^(pytaj$|zamien:)/.test(c.co) ? '' : `<span class="etykieta">Typ</span>${wybor([...(propozycja ? [['start', wybrane({ co: propozycja }, p)[2]]] : []), ...typy].map(([x, n]) => [x, n, 'kol kol-' + BARWY[x]]), r, { akcja: 'rodzaj' }, 'Typ transakcji')}
    ${r === 'kategoria' ? kategorie(minus ? 'wydatek' : 'przychod', c.co, p.nazwa) : r === 'zwrot' ? kategorie('wydatek', c.co, p.nazwa) : ''}
    ${r === 'osoba' || r === 'winien' ? osoby(c, r, p.znak) : ''}
    ${r === 'osoba' && minus ? `<span class="etykieta">Kategoria pożyczki, poza budżetem</span>${kategorie('wydatek', c.kategoria_id, p.nazwa)}` : ''}
    ${r === 'konto' ? `<span class="etykieta">${minus ? 'Na konto' : 'Z konta'}</span>${wybor([...kontaAktywne().filter(k => k.id !== s.konto_id && !innaWaluta(k)).map(k => ['konto:' + k.id, (k.splata_z && minus ? 'Spłata: ' : '') + k.nazwa, klasaKonta(k)]), ['konto:', 'Inne moje konto']], c.co, { akcja: 'ustaw' }, 'Konto')}` : ''}`}
    <div class="obok">${przycisk(nastepna() ? 'Dalej' : 'Gotowe', { akcja: 'dalej' }, 'glowny')}
      ${!czesc && g.length > 1 ? przycisk('Każdą osobno', { akcja: 'osobno' }) : ''}
      ${!czesc && g.length === 1 && ['kategoria', 'osoba', 'winien', 'zwrot'].includes(r) ? przycisk('Podziel na części', { akcja: 'podziel' }) : ''}</div></div>`;
}
function podzielona(p) {
  return p.czesci.map((c, i) => `<div class="czesc">${guzik(c, p, p.odcisk, c.nr)}
      <small>${i ? '' : 'Reszta kwoty'}</small><span aria-hidden="true">${p.znak > 0 ? '+' : '−'}</span>${i ? `<input name="i_kwota_${c.nr}" data-id="${esc(p.odcisk)}" data-wartosc="${c.nr}" inputmode="decimal" aria-label="Kwota części" placeholder="0,00" value="${c.kwota ? naTekst(c.kwota) : ''}">
      <button type="button" class="kwadrat" data-akcja="usunCzesc" data-id="${esc(p.odcisk)}" data-wartosc="${c.nr}" aria-label="Usuń część">${ikona('krzyzyk', 20)}</button>` : `<b data-reszta="${esc(p.odcisk)}">${naTekst(c.kwota)}</b><span></span>`}
      ${otwarta?.id === p.odcisk && otwarta.nr === c.nr ? panel(c, p, [p]) : ''}</div>`).join('')
    + `<div class="obok">${przycisk('Dodaj część', { akcja: 'dodajCzesc', id: p.odcisk })}${przycisk('Bez podziału', { akcja: 'bezPodzialu', id: p.odcisk })}</div>`;
}

// Bez rysowania od nowa, bo zniknąłby przycisk dotknięty zaraz po wpisaniu kwoty.
document.addEventListener('input', z => {
  if (!z.target.name?.startsWith('i_kwota_')) return;
  const p = pozycjaZ(z.target);
  p.czesci.find(c => c.nr === Number(z.target.dataset.wartosc)).kwota = Math.max(0, grosze(z.target.value) || 0);
  przelicz(p);
  [...document.querySelectorAll('[data-reszta]')].find(x => x.dataset.reszta === p.odcisk).textContent = naTekst(p.czesci[0].kwota);
});

function operacja(g) {
  const [p] = g, dni = g.map(x => x.data).sort(), kiedy = dni[0] === dni.at(-1) ? dataTxt(dni[0]) : dataTxt(dni[0]) + ' – ' + dataTxt(dni.at(-1));
  return `<div class="operacja"><span class="opis"><b>${esc(p.nazwa)}</b><small>${g.length > 1 ? 'Razy ' + g.length + ', ' : ''}${kiedy}${uprosc(p.opis) === uprosc(p.nazwa) || g.length > 1 ? '' : ', ' + esc(p.opis.slice(0, 90))}</small></span>
    <strong${p.znak > 0 ? ' class="k-majatek"' : ''}>${p.znak > 0 ? '+' : '−'}${kwotaTxt(g.reduce((x, y) => x + y.kwota, 0), s.wyciag.waluta)}</strong>
    <div class="i-wybor">${p.czesci ? podzielona(p) : guzik(p, p, p.odcisk) + (otwarta?.id === p.odcisk ? panel(p, p, g) : '')}</div></div>`;
}
const karta = (tytul, opis, lista) => lista.length ? `<section class="karta lista"><div class="naglowek"><h2>${tytul}</h2></div><p class="cichy">${opis}</p>${lista.map(operacja).join('')}</section>` : '';
const KARTY = ['pytaj', 'sprawdz', 'apki', 'rozpoznane'];
const poKartach = () => { const g = grupy(); return KARTY.flatMap(k => g.filter(([p]) => p.karta === k)); };
const doWyboru = ([p]) => !!brak(p) || (!p.czesci && ['', 'konto:'].includes(p.co) && !p.gotowe);
/** Następna nierozpoznana operacja po otwartej, a gdy dalej nie ma, pierwsza z góry. */
function nastepna() {
  const g = poKartach(), tu = g.findIndex(([p]) => p.odcisk === otwarta?.id);
  return [...g.slice(tu + 1), ...g.slice(0, Math.max(tu, 0))].find(doWyboru);
}
function idzDalej() {
  const g = otwartaGrupa(), p = g[0], czesc = p.czesci?.find(c => c.nr !== otwarta.nr && brak({ ...c, znak: p.znak }));
  for (const x of g) x.gotowe = true; // „Dalej” bez wyboru zostawia operację bez kategorii
  const n = czesc ? null : nastepna();
  otwarta = czesc ? { id: p.odcisk, nr: czesc.nr } : n ? { id: n[0].odcisk, nr: n[0].czesci?.[0].nr || null } : null;
  pokazOtwarta();
}
/** Po przerysowaniu, bo otwarty wiersz mógł uciec nad ekran. */
const pokazOtwarta = (co = '.operacja:has([aria-expanded=true])') => setTimeout(() => document.querySelector(co)?.scrollIntoView({ block: 'nearest' }));
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
const pozycjaZ = el => s.pozycje.find(p => p.odcisk === el.dataset.id);
/** Pierwsza część bierze to, czego nie wpisano w pozostałych, więc suma zawsze jest równa kwocie z banku. */
const przelicz = p => { p.czesci[0].kwota = p.kwota - p.czesci.slice(1).reduce((x, c) => x + c.kwota, 0); };

const poprawki = () => s.pomylki.filter(m => m.tak);
const zmiany = terminy => [...doZapisu(s.pozycje, s.konto_id, terminy, mapa('TRANSAKCJE'), mapa('KATEGORIE')), ...poprawki().flatMap(m => poprawKonto(m, mapa('TRANSAKCJE'), mapa('KATEGORIE')))];
const nazwaKonta = id => znajdz('KONTA', id)?.nazwa;
const pomylka = ({ wpis, bank, tak }) => `<div class="operacja"><span class="opis"><b>${esc(wpis.nazwa)}</b><small>${esc(`W aplikacji: ${nazwaKonta(wpis.konto_id)}, ${dataTxt(wpis.data)}, ${kwotaTxt(Math.abs(wpis.suma), s.wyciag.waluta)}${czesci(wpis.wpisy)}. W banku: ${nazwaKonta(bank.konto_id)}, ${dataTxt(bank.data)}, ${bank.nazwa}`)}</small></span>
    <strong>${kwotaTxt(Math.abs(bank.suma), s.wyciag.waluta)}</strong>
    <div class="i-wybor">${wybor([['tak', 'Ten sam zakup, popraw konto na ' + nazwaKonta(bank.konto_id)], ['nie', 'To dwa różne zakupy']], tak === undefined ? null : tak ? 'tak' : 'nie', { akcja: 'pomylka', id: wpis.id }, 'Ten sam zakup czy dwa różne')}</div></div>`;

const nowe = () => s.pozycje.filter(p => !/^(pomin$|pytaj$|wpis:|zamien:)/.test(p.co));

/** Saldo konta po imporcie obok salda z wyciągu: najprostszy sprawdzian, czy niczego nie brakuje i nic się nie powtarza. */
function porownanie(zmiany) {
  const { saldo: zBanku, doDnia, waluta } = s.wyciag, konto = znajdz('KONTA', s.konto_id);
  if (zBanku === null || konto.data_salda > doDnia) return '';
  const zmienione = new Map(zmiany.filter(z => z.tabela === 'TRANSAKCJE' && !z.pola.typ).map(z => [z.id, z.pola]));
  const po = saldo(konto, [...wiersze('TRANSAKCJE').map(t => ({ ...t, ...zmienione.get(t.id) })), ...zmiany.filter(z => z.pola.typ).map(z => z.pola)].filter(t => t.data <= doDnia));
  return po === zBanku ? `<p>Po imporcie saldo na ${dataTxt(doDnia)} zgadza się z wyciągiem: <b>${kwotaTxt(po, waluta)}</b>.</p>`
    : `<p class="uwaga">Saldo na ${dataTxt(doDnia)} nie zgadza się z wyciągiem. W aplikacji po imporcie: ${kwotaTxt(po, waluta)}, w banku: ${kwotaTxt(zBanku, waluta)}. Szukaj wpisu dodanego dwa razy albo z inną kwotą.</p>`;
}

function podglad() {
  const { wyciag, konto_id, pozycje, pomylki, juz, historia, historiaDo } = s, konta = pasujaceKonta(), wszystkie = grupy(), n = nowe().length;
  const z = k => wszystkie.filter(([p]) => p.karta === k), zostalo = wszystkie.filter(doWyboru).length;
  const info = [juz && `Już zaimportowane wcześniej: ${juz}.`, historia && `Pominięte, bo do ${dataTxt(historiaDo)} masz historię z Cashew: ${historia}.`].filter(Boolean).join(' ');
  return `<section class="karta"><h2>${wyciag.bank}, wyciąg do ${dataTxt(wyciag.doDnia)}</h2>${wyciag.nierozliczone ? `<p class="cichy">Bank jeszcze nie rozliczył: ${wyciag.nierozliczone}. Te operacje wczytasz z następnym wyciągiem.</p>` : ''}
      <label for="i-konto">Konto w aplikacji</label><select id="i-konto" name="i_konto" data-zmiana="konto"><option value="">Wybierz konto</option>${konta.map(k => opcja(k.id, k.nazwa, konto_id)).join('')}</select>
      ${konto_id ? `<p>Nowe wpisy: <b>${n}</b>. ${info}${zostalo ? ` Do wyboru: <b>${zostalo}</b>.` : ''}</p>${porownanie(zmiany(otwarte()))}` : ''}
      <div class="obok">${konto_id && (pozycje.length || poprawki().length) ? przycisk(n ? 'Zapisz wpisy: ' + n : 'Zapisz', { akcja: 'zapisz' }, 'glowny') : konto_id && s.plik ? przycisk('Oznacz jako sprawdzony', { akcja: 'zapisz' }, 'glowny') : ''}${przycisk('Zamknij plik', { akcja: 'zamknij' })}</div></section>
    ${karta('Możliwe duplikaty', 'Masz już podobny zakup z innego konta albo z trochę inną kwotą. „Ten sam zakup” przeniesie go na to konto i wpisze kwotę z banku.', z('pytaj'))}
    ${pomylki.length ? `<section class="karta lista"><div class="naglowek"><h2>Być może złe konto</h2></div><p class="cichy">Te zakupy masz na jednym koncie z paragonu albo wpisane ręcznie, a bank pokazał je na innym. Po poprawce zostaje jeden wpis, z kategoriami, podziałem i paragonem. Możesz to też pominąć.</p>${pomylki.map(pomylka).join('')}</section>` : ''}
    ${karta('Do sprawdzenia', 'Tych operacji nie rozpoznaję. Dotknij wiersza i wybierz typ oraz kategorię, a po wyborze otworzy się następna. Wybór zapamiętam na następny raz. Bez wyboru też się zapiszą i znajdziesz je w Transakcjach.', z('sprawdz'))}
    ${karta('Połączone z tym, co już masz', 'Te operacje nie powstaną drugi raz albo zamkną zaplanowaną płatność.', z('apki'))}
    ${karta('Rozpoznane', 'Popraw tylko to, co się nie zgadza.', z('rozpoznane'))}`;
}

async function wczytaj(bajty, plik) {
  let tekst;
  if (new TextDecoder().decode(bajty.slice(0, 5)) === '%PDF-') tekst = (await liniePdf(new Uint8Array(bajty))).join('\n');
  else try { tekst = new TextDecoder('utf-8', { fatal: true }).decode(bajty); } catch { tekst = new TextDecoder('windows-1250').decode(bajty); }
  s = { wyciag: wczytajWyciag(tekst), plik };
  const konta = pasujaceKonta().filter(k => uprosc(k.nazwa).includes(uprosc(s.wyciag.bank)));
  // Wyciąg karty OKX dotyczy subkonta Pay, a wyciąg banku konta do wydania, nie jego subkonta z oszczędnościami.
  dopasujDoKonta((konta.find(k => k.nadrzedne_id && !k.oszczednosci && !znajdz('KONTA', k.nadrzedne_id)?.do_wydania) || konta.find(k => !k.nadrzedne_id && !k.oszczednosci) || konta[0])?.id || '');
}
/** Lista wyciągów z Dysku właściciela albo, z `id`, treść jednego w base64. */
async function wyciagi(id) {
  try { return await wywolaj('wyciagi', id ? { id } : {}); } catch (e) {
    throw /Nieznana akcja/.test(e.message) ? new Error('Serwer nie zna jeszcze Dysku. Wklej nowy Kod.gs i wdróż nową wersję, kroki są w instrukcji wdrożenia, część 10.') : e;
  }
}
/** Zapisane i pominięte nie czekają, nawet gdy skrypt nie zdążył ich jeszcze odłożyć do folderu banku. */
const czekaja = () => dysk.filter(f => !znajdz('WYCIAGI', f.id)?.status);
export async function pobierzWyciagi() {
  if (!kto.admin || !polaczenie()) return;
  try { dysk = (await wyciagi()).pliki; bladDysku = ''; } catch (e) { bladDysku = e.message; }
}
// Plik wrzucony do folderu pojawia się sam po powrocie do aplikacji.
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) return;
  const stan = () => bladDysku + dysk.map(f => f.id), przed = stan();
  await pobierzWyciagi();
  if (stan() !== przed) dispatchEvent(new Event('odrysuj'));
});
export function kartaWyciagow() {
  const n = czekaja().length;
  return n ? `<section class="karta lista"><a class="rzad" href="#import"><span class="znak">${ikona('wczytaj')}</span><span class="opis"><b>Wyciągi do sprawdzenia: ${n}</b></span>${ikona('prawo', 20)}</a></section>` : '';
}
function zDysku() {
  if (!kto.admin || !polaczenie()) return '';
  const lista = czekaja();
  return `<section class="karta lista waska"><div class="naglowek"><h2>Czekają na Dysku</h2>${przycisk('Odśwież', { akcja: 'odswiez' })}</div>
    ${bladDysku ? `<p class="uwaga">${esc(bladDysku)}</p>` : ''}
    ${lista.map(f => `<div class="plik-z-dysku"><button type="button" class="rzad" data-akcja="otworzZDysku" data-id="${esc(f.id)}"><span class="opis"><b>${esc(f.nazwa)}</b><small>${new Date(f.czas).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}</small></span>${ikona('prawo', 20)}</button><button type="button" class="kwadrat" data-akcja="pominPlik" data-id="${esc(f.id)}" aria-label="${esc('Pomiń plik ' + f.nazwa)}">${ikona('krzyzyk', 20)}</button></div>`).join('')}
    ${lista.length || bladDysku ? '' : '<p class="pusto">Nic nie czeka. Wrzuć wyciąg do folderu „Paragony i wyciągi”, a pojawi się tutaj sam.</p>'}</section>`;
}

export const ekran = {
  tytul: 'Import wyciągu',
  render: () => `${s ? podglad() : `${zDysku()}<section class="karta waska"><h2>Wybierz wyciąg</h2>
    <p>Erste: lista operacji w CSV. Revolut: wyciąg z konta albo skonsolidowany w CSV, po polsku. Karta OKX: miesięczny wyciąg w PDF.</p>
    <label class="link">Wybierz plik<input type="file" data-zmiana="plik" class="tylko-czytnik"></label>
    <p class="cichy">Najpierw zobaczysz podgląd. Okresy mogą się nakładać, bo zapisane operacje nie dodadzą się drugi raz. Plik nie trafia do Arkusza, tylko zapisane wpisy.</p></section>`}`,
  akcje: {
    async plik(el) {
      const plik = el.files[0];
      if (!plik) return;
      const bajty = await plik.arrayBuffer();
      el.value = '';
      await wczytaj(bajty);
    },
    odswiez: pobierzWyciagi,
    async pominPlik(el) {
      const { cofnij } = await zapisz([{ tabela: 'WYCIAGI', id: el.dataset.id, pola: { status: 'pominieta' }, gdyCofniete: { status: null } }]);
      komunikat('Pominięto. Plik zostaje w folderze.', cofnij);
    },
    async otworzZDysku(el) { await wczytaj(Uint8Array.from(atob((await wyciagi(el.dataset.id)).tresc), z => z.charCodeAt(0)).buffer, el.dataset.id); },
    konto(el) { dopasujDoKonta(el.value); },
    otworz(el) {
      const nr = Number(el.dataset.wartosc) || null, tu = otwarta?.id === el.dataset.id && otwarta.nr === nr;
      otwarta = tu ? null : { id: el.dataset.id, nr };
      pokazOtwarta();
    },
    rodzaj(el) {
      const r = el.dataset.wartosc, [p] = otwartaGrupa();
      for (const c of wybierane()) {
        if (rodzaj(c, p) === r) continue;
        const kategoria = znajdz('KATEGORIE', c.co) && glowna(c.co).grupa !== 'przychod' ? c.co : c.kategoria_id || null; // zostaje przy zmianie wydatku na pożyczkę i z powrotem
        c.co = r === 'start' ? p.start : r === 'pomin' ? 'pomin' : ['osoba', 'winien', 'konto'].includes(r) ? r + ':' : r === 'kategoria' && p.znak < 0 || r === 'zwrot' ? kategoria || '' : '';
        c.kategoria_id = kategoria;
      }
      otwarta.rodzaj = r;
    },
    kategoria(el) {
      const id = el.dataset.wartosc, cele = wybierane(), pozyczka = cele[0].co.startsWith('osoba:'), pole = pozyczka ? 'kategoria_id' : 'co';
      // Ta sama kategoria główna nie kasuje podkategorii, a drugie dotknięcie podkategorii wraca do głównej.
      const nowa = el.dataset.pole === 'pod' && cele[0][pole] === id ? znajdz('KATEGORIE', id).rodzic_id : !el.dataset.pole && glowna(cele[0][pole])?.id === id ? cele[0][pole] : id;
      for (const c of cele) c[pole] = nowa;
      if ((el.dataset.pole || !podkategorie(id).length) && !(pozyczka && brak({ ...cele[0], znak: -1 }))) idzDalej();
      else pokazOtwarta('.i-pod'); // podkategorie są pod kafelkami, na telefonie poza ekranem
    },
    ustaw(el) {
      for (const c of wybierane()) c.co = el.dataset.wartosc;
      otwarta.rodzaj = null;
      if (/^(konto|zamien):/.test(el.dataset.wartosc)) idzDalej();
    },
    osoba(el) { for (const c of wybierane()) c.co = c.co.split(':')[0] + ':' + el.dataset.wartosc; },
    pomylka(el) { s.pomylki.find(m => m.wpis.id === el.dataset.id).tak = el.dataset.wartosc === 'tak'; },
    async nowaOsoba() {
      const pole = document.getElementsByName('i_osoba')[0], { osoba_id, imie, inne } = osobaZImienia(pole.value);
      if (inne.length) { await zapisz(inne); komunikat(`Dodano osobę: ${imie}`); }
      for (const c of wybierane()) c.co = c.co.split(':')[0] + ':' + osoba_id;
      document.getElementsByName('i_osoba')[0].value = '';
    },
    dalej: idzDalej,
    osobno() { for (const p of otwartaGrupa()) p.osobno = true; },
    podziel() {
      const [p] = otwartaGrupa(), czesc = { co: p.co, kategoria_id: p.kategoria_id, nr: ++ostatniNr, kwota: p.kwota };
      p.czesci = [czesc, { co: '', nr: ++ostatniNr, kwota: 0 }];
      otwarta = { id: p.odcisk, nr: ostatniNr };
    },
    dodajCzesc(el) { pozycjaZ(el).czesci.push({ co: '', nr: ++ostatniNr, kwota: 0 }); otwarta = { id: el.dataset.id, nr: ostatniNr }; },
    usunCzesc(el) {
      const p = pozycjaZ(el);
      p.czesci = p.czesci.filter(c => c.nr !== Number(el.dataset.wartosc));
      if (p.czesci.length < 2) return ekran.akcje.bezPodzialu(el);
      przelicz(p);
      otwarta = null;
    },
    bezPodzialu(el) {
      const p = pozycjaZ(el);
      Object.assign(p, { co: p.czesci[0].co, kategoria_id: p.czesci[0].kategoria_id, czesci: undefined });
      otwarta = { id: p.odcisk, nr: null };
    },
    zamknij,
    async zapisz() {
      // Synchronizacja mogła w międzyczasie przynieść te same wpisy z drugiego urządzenia.
      const sa = new Set(wiersze('TRANSAKCJE').filter(t => t.konto_id === s.konto_id || czyLiczySie(t)).map(t => t.odcisk)), terminy = otwarte();
      const aktualny = ({ id }, zBanku) => { const t = znajdz('TRANSAKCJE', id); return t && t.status !== 'anulowana' && !!t.odcisk === zBanku; };
      if (poprawki().some(m => !aktualny(m.wpis, false) || !aktualny(m.bank, true)) || s.pozycje.some(p => sa.has(p.odcisk) || (p.co.startsWith('plan:') && !terminy.some(w => 'plan:' + w.klucz === p.co)))) {
        const wybory = new Map(s.pozycje.map(p => [p.odcisk, p]));
        dopasujDoKonta(s.konto_id);
        for (const p of s.pozycje) { const b = wybory.get(p.odcisk); if (b?.start === p.start) Object.assign(p, { co: b.co, kategoria_id: b.kategoria_id, czesci: b.czesci, osobno: b.osobno, gotowe: b.gotowe }); }
        throw new Error('Dane zmieniły się w międzyczasie. Podgląd jest odświeżony, sprawdź go jeszcze raz.');
      }
      const zla = poKartach().find(([p]) => brak(p));
      if (zla) {
        const [p] = zla;
        otwarta = { id: p.odcisk, nr: p.czesci?.find(c => brak({ ...c, znak: p.znak }))?.nr || p.czesci?.[0].nr || null };
        pokazOtwarta();
        throw new Error(`${p.nazwa}: ${brak(p)}.`);
      }
      const { wyciag: { bank, odDnia, doDnia, wiersze: operacje }, plik, konto_id } = s, dni = operacje.map(x => x.zaksiegowano || x.data).sort();
      // Według tego wiersza Skany.gs odkłada plik do folderu miesiąca i banku.
      const odlozenie = plik ? [{ tabela: 'WYCIAGI', id: plik, pola: { status: 'zapisany', bank, od: odDnia || dni[0] || doDnia, do: doDnia, konto_id }, gdyCofniete: { status: null } }] : [];
      const n = nowe().length, bylo = s.pozycje.length, znane = s.juz + s.pozycje.filter(p => /^(wpis|zamien):/.test(p.co)).length, konta = poprawki().length, { cofnij } = await zapisz([...zmiany(terminy), ...odlozenie]);
      zamknij();
      komunikat(n ? `Zaimportowane wpisy: ${n}${znane ? `. Już były w aplikacji: ${znane}` : ''}` : konta ? 'Poprawione konta: ' + konta : bylo ? 'Zapisano połączenia' : 'Wyciąg sprawdzony', cofnij);
    },
  },
};
