// Kredyty w Pożyczkach: ile kapitału i odsetek zostało, następna rata, nadpłaty. Raty są zwykłą serią w Planowanych.
import { wiersze, znajdz, zapisz } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { RODZAJE_KREDYTU, procent, odsetki, rataRowna, kapital, reszta } from '../kredyty.js';
import { postep } from '../pozyczki.js';
import { czyWplyw } from '../planowane.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { kategorieDla, opcjeKategorii, osobyRozliczen, dodajWpisy } from './wpisy.js';
import { otwarte, naRaz, wszystkieTerminy, dataTxt, wierszSerii } from './planowane.js';
import { kontaSplaty } from './odroczone.js';
import { kartaDlugu } from './dlug.js';

const ZNAKI = { hipoteczny: 'dom', leasing: 'auto', ratalny: 'koszyk' };

let otwarty = null, s = null, n = null; // rozwinięty kredyt, formularz kredytu, nadpłata: { kwota, konto_id, wynik }
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
const opcje = (lista, wybrana) => lista.map(([w, t]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(t)}</option>`).join('');
const aktywne = () => wiersze('KREDYTY').filter(k => k.status !== 'anulowana');
const serie = id => wiersze('PLANOWANE').filter(p => p.kredyt_id === id && p.status !== 'anulowana');
const dni400 = () => dzien(400);
const ileRat = r => `${r} ${r === 1 ? 'rata' : r % 10 > 1 && r % 10 < 5 && (r % 100 < 12 || r % 100 > 14) ? 'raty' : 'rat'}`;

const suma = (lista, ile) => lista.reduce((s, w) => s + ile(w), 0);
function stan(k) {
  const zostalo = kapital(k, wiersze('PLANOWANE'), wiersze('TRANSAKCJE')), terminy = naRaz(otwarte(dni400(), serie(k.id))), stale = terminy.filter(w => w.p.powtarzanie), nastepna = terminy.length ? { ...(stale[0] || terminy[0]), zostalo: suma(terminy, w => w.zostalo) } : undefined, rata = suma(stale.length ? stale : terminy, w => w.p.kwota);
  return { zostalo, nastepna, rata, reszta: rata && nastepna.p.powtarzanie === 'miesiac' && (nastepna.p.co_ile || 1) === 1 ? reszta(zostalo, k.oprocentowanie, rata) : undefined };
}
function koniec(data, raty) {
  const [r, m] = data.split('-').map(Number);
  return new Date(Date.UTC(r, m - 1 + raty - 1, 1)).toLocaleDateString('pl-PL', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

function karta(k) {
  const on = otwarty === k.id, w = stan(k), { nastepna: t } = w, o = odsetki(w.zostalo, k.oprocentowanie);
  const osoba = znajdz('OSOBY', serie(k.id).find(p => p.osoba_id)?.osoba_id)?.nazwa, zalega = otwarte(dzien(-1), serie(k.id)).reduce((x, y) => x + y.zostalo, 0);
  const opis = !w.zostalo ? 'Spłacone' + (t ? ', zakończ raty w Planowanych' : '') : t ? `${zalega ? `Zaległe ${kwotaTxt(zalega)}, rata` : 'Rata'} ${kwotaTxt(t.zostalo)}, ${dataTxt(t.kiedy)}` : 'Brak rat w Planowanych';
  const dane = [['Oprocentowanie', String(k.oprocentowanie).replace('.', ',') + '%'], ...(t && w.zostalo && o ? [['Najbliższa rata', `kapitał ${kwotaTxt(Math.max(0, w.rata - o))}, odsetki ${kwotaTxt(Math.min(o, w.rata))}`]] : []),
    ...(w.reszta && w.reszta.raty ? [['Zostało', `${ileRat(w.reszta.raty)}, do: ${koniec(t.kiedy, w.reszta.raty)}`], ...(w.reszta.odsetki ? [['Odsetki do końca', kwotaTxt(w.reszta.odsetki)]] : [])] : [])];
  const raty = serie(k.id).filter(p => otwarte(dni400(), [p]).length);
  const tresc = () => `<dl class="kr-dane">${dane.map(([a, b]) => `<div><dt>${a}</dt><dd>${esc(b)}</dd></div>`).join('')}</dl>
    ${w.reszta === null && w.zostalo ? '<p class="uwaga">Rata nie pokrywa odsetek. Sprawdź oprocentowanie, kapitał i kwotę raty.</p>' : ''}
    ${o ? '<small>To wyliczenie. Bank liczy odsetki co do dnia, więc co jakiś czas przepisz z niego kapitał i oprocentowanie przyciskiem „Zmień”.</small>' : ''}
    ${n ? nadplata(k, w) : ''}
    ${raty.length ? `<div><span class="etykieta">Zmień albo usuń ratę</span>${raty.map(wierszSerii).join('')}</div>` : ''}
    <div class="obok">${n || !w.zostalo ? '' : przycisk('Nadpłata', { akcja: 'kredytNadplata', id: k.id }, 'glowny')}${przycisk('Zmień', { akcja: 'kredytZmien', id: k.id })}</div>`;
  return { strona: 'oddajesz', zostalo: w.zostalo, gotowe: !w.zostalo, html: kartaDlugu({ akcja: 'kredytOtworz', id: k.id, on, znak: ZNAKI[k.rodzaj], nazwa: k.nazwa, opis: `${osoba ? 'Pożyczka, ' + osoba : RODZAJE_KREDYTU[k.rodzaj] || RODZAJE_KREDYTU.inny}. ${opis}`, strona: 'oddajesz', zostalo: w.zostalo, razem: Math.max(k.kwota_poczatkowa || 0, k.kwota), tresc }) };
}
function nadplata(k, w) {
  const po = n.wynik && w.reszta && reszta(w.zostalo - n.wynik, k.oprocentowanie, w.rata);
  return `<form id="nadplata" data-akcja="kredytPolicz" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa"><div><label for="n-kwota">Kwota nadpłaty</label><input id="n-kwota" name="n_kwota" inputmode="decimal" value="${esc(n.kwota)}"></div>
    <div><label for="n-konto">Z konta</label><select id="n-konto" name="n_konto_id">${opcje(kontaSplaty(), n.konto_id)}</select></div></div>
    ${n.wynik ? `<p>${po ? `Przy tej samej racie skończysz o ${ileRat(w.reszta.raty - po.raty)} wcześniej i oddasz o <b>${kwotaTxt(w.reszta.odsetki - po.odsetki)}</b> odsetek mniej.` : 'Kapitał spadnie do ' + kwotaTxt(w.zostalo - n.wynik) + '.'}</p>` : ''}
    <div class="obok"><button class="ciemny">Policz, co da</button>${przycisk('Zapisz jako wpłaconą dziś', { akcja: 'kredytWplac', id: k.id }, 'glowny')}${przycisk('Zamknij', { akcja: 'kredytBezNadplaty' })}</div>
    <small>W budżecie to Majątek, bo zmniejsza dług. Prowizję banku dodaj osobno.</small></form>`;
}

const idSerii = p => p.seria_id || p.id;
/** Wszystkie części jednej raty: zmiana kwoty dzieli ją na kilka serii. */
const czesci = id => id ? wiersze('PLANOWANE').filter(p => idSerii(p) === id && !p.kredyt_id && p.status !== 'anulowana') : [];
const doPowiazania = () => {
  const m = new Map(otwarte(dni400()).filter(w => !czyWplyw(w.p.typ) && !w.p.konto_do_id && !w.p.konto_dziecka_id && !w.p.kredyt_id && (w.p.powtarzanie || w.p.osoba_id)).map(w => [idSerii(w.p), w.p]));
  return [...m].map(([id, p]) => [id, `${p.nazwa}, ${kwotaTxt(p.kwota)}`]);
};
/** Podpowiada nazwę i sumę rat, które zostały. Nie rusza tego, co jest już wpisane. */
function podpowiedz() {
  const raty = [...czesci(s.seria), ...czesci(s.druga)], bezKonca = raty.some(p => p.powtarzanie && !p.liczba_rat && !p.koniec);
  const zostalo = bezKonca ? 0 : postep(wszystkieTerminy(raty), dzien()).zostalo, nowe = { nazwa: raty[0]?.nazwa || '', kwota: zostalo ? naTekst(zostalo) : '' };
  for (const [pole, tekst] of Object.entries(nowe)) {
    if (s[pole] !== s.podpowiedz[pole]) continue;
    s[pole] = s.podpowiedz[pole] = tekst;
    const el = document.getElementById('c-' + pole);
    if (el) el.value = tekst; // inaczej wróciłby tekst sprzed zmiany
  }
}
function formularz() {
  const mamRaty = s.id && serie(s.id).length, nowa = !mamRaty && !s.seria, raty = doPowiazania(), inne = raty.filter(([id]) => id !== s.seria);
  return `<form id="kredyt" class="karta waska" data-akcja="kredytZapisz" novalidate autocomplete="off"><h2>${s.id ? 'Zmień pożyczkę' : 'Pożyczka długoterminowa'}</h2>
    <div class="dwa"><div><label for="c-rodzaj">Rodzaj</label><select id="c-rodzaj" name="c_rodzaj">${opcje(Object.entries(RODZAJE_KREDYTU), s.rodzaj)}</select></div>
    <div><label for="c-nazwa">Nazwa</label><input id="c-nazwa" name="c_nazwa" maxlength="60" placeholder="np. Mieszkanie" value="${esc(s.nazwa)}"></div>
    <div><label for="c-kwota">Ile zostało do spłaty</label><input id="c-kwota" name="c_kwota" inputmode="decimal" placeholder="0,00" value="${esc(s.kwota)}"></div>
    <div><label for="c-poczatek">Ile było na początku</label><input id="c-poczatek" name="c_poczatek" inputmode="decimal" placeholder="niekonieczna" value="${esc(s.poczatek)}"></div>
    <div><label for="c-data">Stan na dzień</label><input id="c-data" name="c_data" type="date" max="${dzien()}" value="${esc(s.data)}"></div>
    <div><label for="c-procent">Oprocentowanie roczne, %</label><input id="c-procent" name="c_procent" inputmode="decimal" placeholder="0 dla rat 0%" value="${esc(s.procent)}"></div></div>
    <small>Podaj stan po ostatniej wpłacie. Przy kredycie w banku wpisz sam kapitał i obecne oprocentowanie. Gdy nie ma odsetek albo ich nie znasz, wpisz całą kwotę do oddania i 0%.</small>
    ${mamRaty ? '<small>Kwotę raty i terminy zmienisz w <a href="#planowane">Planowanych</a>.</small>' : `<label for="c-seria">Rata</label><select id="c-seria" name="c_seria" data-zmiana="kredytOdswiez">${opcje([['', 'Dodaj nową do Planowanych'], ...raty], s.seria)}</select>
      ${nowa ? `<div class="dwa"><div><label for="c-osoba">Komu oddajesz</label><select id="c-osoba" name="c_osoba_id" data-zmiana="kredytOdswiez">${opcje([['', 'Bank albo firma'], ...osobyRozliczen().map(o => [o.id, o.nazwa])], s.osoba_id)}</select></div><div><label for="c-raty">Ile rat zostało</label><input id="c-raty" name="c_raty" inputmode="numeric" value="${esc(s.raty)}"></div>
      <div><label for="c-rata">Kwota raty</label><input id="c-rata" name="c_rata" inputmode="decimal" placeholder="puste: policz równą" value="${esc(s.rata)}"></div>
      <div><label for="c-termin">Następna rata</label><input id="c-termin" name="c_termin" type="date" value="${esc(s.termin)}"></div>
      <div><label for="c-konto">Konto</label><select id="c-konto" name="c_konto_id">${opcje(kontaSplaty(), s.konto_id)}</select></div>
      ${s.osoba_id ? '' : `<div><label for="c-kategoria">Kategoria</label><select id="c-kategoria" name="c_kategoria_id"><option value="">Bez kategorii</option>${opcjeKategorii(kategorieDla('wydatek'), s.kategoria_id)}</select></div>`}</div>` : ''}`}
    ${!nowa && inne.length ? `<label for="c-druga">Dołącz jeszcze jedną ratę</label><select id="c-druga" name="c_druga" data-zmiana="kredytOdswiez">${opcje([['', 'Nie'], ...inne], s.druga)}</select>` : ''}
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'kredytZamknij' })}${s.id ? przycisk('Usuń pożyczkę', { akcja: 'kredytUsun' }) : ''}</div></form>`;
}
export const formularzKredytu = () => s ? formularz() : przycisk('Dodaj kredyt albo pożyczkę', { akcja: 'kredytNowy' });
export const kartyKredytow = () => aktywne().map(karta);

document.addEventListener('input', z => {
  if (s && z.target.closest('#kredyt') && z.target.name) s[z.target.name.slice(2)] = z.target.value;
  if (n && z.target.closest('#nadplata') && z.target.name) n[z.target.name.slice(2)] = z.target.value;
});
addEventListener('hashchange', () => { s = n = null; });

const kwotaNadplaty = k => {
  const kwota = grosze(n.kwota), { zostalo } = stan(k);
  if (!(kwota > 0)) throw new Error('Wpisz kwotę nadpłaty.');
  if (kwota > zostalo) throw new Error('Do spłaty zostało tylko ' + kwotaTxt(zostalo) + '.');
  return kwota;
};
export const akcjeKredytow = {
  kredytOtworz(el) { otwarty = otwarty === el.dataset.id ? null : el.dataset.id; n = null; },
  kredytNowy() { s = { id: null, rodzaj: 'hipoteczny', nazwa: '', kwota: '', poczatek: '', data: dzien(), procent: '', seria: '', druga: '', podpowiedz: { nazwa: '', kwota: '' }, osoba_id: '', raty: '', rata: '', termin: dzien(30), konto_id: kontaSplaty()[0]?.[0] || '', kategoria_id: '' }; },
  kredytZmien(el) {
    const k = znajdz('KREDYTY', el.dataset.id);
    akcjeKredytow.kredytNowy();
    Object.assign(s, { id: k.id, rodzaj: k.rodzaj, nazwa: k.nazwa, kwota: naTekst(stan(k).zostalo), poczatek: naTekst(Math.max(k.kwota_poczatkowa || 0, k.kwota)), procent: String(k.oprocentowanie).replace('.', ',') });
    scrollTo(0, 0);
  },
  kredytZSerii(el) {
    akcjeKredytow.kredytNowy();
    Object.assign(s, { seria: el.dataset.id, rodzaj: 'inny' });
    podpowiedz();
    scrollTo(0, 0);
  },
  kredytZamknij() { s = null; },
  kredytOdswiez() { if (s.druga === s.seria) s.druga = ''; if (!s.id) podpowiedz(); },
  kredytNadplata(el) { n = { kwota: '', konto_id: serie(el.dataset.id)[0]?.konto_id || kontaSplaty()[0]?.[0], wynik: 0 }; },
  kredytBezNadplaty() { n = null; },
  kredytPolicz(f) { n.wynik = kwotaNadplaty(znajdz('KREDYTY', f.dataset.id)); },
  async kredytWplac(el) {
    const k = znajdz('KREDYTY', el.dataset.id), kwota = kwotaNadplaty(k);
    if (!n.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
    await dodajWpisy([{ typ: 'wydatek', filar: 'majatek', kwota, data: dzien(), konto_id: n.konto_id, kategoria_id: serie(k.id)[0]?.kategoria_id || null, nazwa: 'Nadpłata: ' + k.nazwa, kredyt_id: k.id }]);
    n = null;
  },
  async kredytZapisz() {
    const nazwa = s.nazwa.trim(), kwota = grosze(s.kwota), poczatek = s.poczatek.trim() ? grosze(s.poczatek) || 0 : null, opr = procent(s.procent || '0'), id = s.id || crypto.randomUUID(), zmiany = [];
    if (!nazwa) throw new Error('Podaj nazwę pożyczki.');
    if (!(kwota > 0)) throw new Error('Wpisz, ile zostało do spłaty.');
    if (poczatek !== null && !(poczatek >= kwota)) throw new Error('Kwota na początku nie może być mniejsza niż to, co zostało.');
    if (opr === null) throw new Error('Wpisz oprocentowanie na przykład tak: 7,25.');
    if (!s.data || s.data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę stanu.');
    const mamRaty = s.id && serie(s.id).length, dolaczane = [...(mamRaty ? [] : czesci(s.seria)), ...(mamRaty || s.seria ? czesci(s.druga) : [])];
    let konto_id = [...serie(id), ...dolaczane][0]?.konto_id;
    for (const p of dolaczane) zmiany.push({ tabela: 'PLANOWANE', id: p.id, pola: { kredyt_id: id }, gdyCofniete: { kredyt_id: null } });
    if (!konto_id) {
      const raty = /^\d{1,3}$/.test(s.raty.trim()) ? Number(s.raty) : 0, rata = s.rata.trim() ? grosze(s.rata) : raty && rataRowna(kwota, opr, raty);
      if (!raty) throw new Error('Wpisz, ile rat zostało, od 1 do 999.');
      if (!(rata > odsetki(kwota, opr))) throw new Error('Rata musi być większa niż miesięczne odsetki: ' + kwotaTxt(odsetki(kwota, opr)) + '.');
      if (!s.termin) throw new Error('Wybierz termin następnej raty.');
      if (!s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      konto_id = s.konto_id;
      zmiany.push({ tabela: 'PLANOWANE', pola: { nazwa: 'Rata: ' + nazwa, typ: s.osoba_id ? 'splata-oddana' : 'wydatek', kwota: rata, konto_id, kategoria_id: !s.osoba_id && s.kategoria_id || null, osoba_id: s.osoba_id || null, termin: s.termin, powtarzanie: 'miesiac', co_ile: 1, liczba_rat: raty, kredyt_id: id, status: 'aktywna' }, gdyCofniete: { status: 'anulowana' } });
    }
    zmiany.unshift({ tabela: 'KREDYTY', id, pola: { nazwa, rodzaj: s.rodzaj, kwota, kwota_poczatkowa: poczatek, data_stanu: s.data, stan_czas: s.data === dzien() ? new Date().toISOString() : null, oprocentowanie: opr, konto_id, status: 'aktywny' }, gdyCofniete: { status: 'anulowana' } });
    const { cofnij } = await zapisz(zmiany);
    s = null; otwarty = id;
    komunikat('Zapisano: ' + nazwa, cofnij);
  },
  async kredytUsun() {
    const k = znajdz('KREDYTY', s.id), { cofnij } = await zapisz([{ tabela: 'KREDYTY', id: k.id, pola: { status: 'anulowana' } }, ...serie(k.id).map(p => ({ tabela: 'PLANOWANE', id: p.id, pola: { kredyt_id: null } }))]);
    s = null;
    komunikat(`Usunięto: ${k.nazwa}. Raty zostają w Planowanych.`, cofnij);
  },
};
