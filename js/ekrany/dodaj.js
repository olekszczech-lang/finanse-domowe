// Formularz wpisu i planowanej płatności: dodawanie z klawiaturą kwoty i edycja.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { FILARY, filar, grosze, kwotaTxt, przelew, kierunek, czyLiczySie } from '../pieniadze.js';
import { podpowiedz, podpowiedziNazw, wczesniejszeKategorie, czeste, poKolei, uprosc, czytajTagi, uzywaneTagi, tagZNazwy, resztaPlatnosci } from '../transakcje.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { dodajDni, czyWplyw } from '../planowane.js';
import { splata, poEdycji } from '../odroczone.js';
import { czySubskrypcja } from '../odkladanie.js';
import { miary, doPol, harmonogram, stanSerii, planSerii, zmianySerii, nowaSeriaDoZapisu } from '../serie.js';
import { splatyOdroczone, otwarteDlaParagonow, wplata, zwrotyVat, dataTxt } from './planowane.js';
import { pytajnik } from './instrukcje.js';
import { adresPanelu, podziel, zdjeciaParagonu } from './skrzynka.js';
import { rozpoznaj } from '../glos.js';
import { sluchaj, zapiszGlosowke } from './glos.js';
import { kontoDomyslne, osobyRozliczen, osobaZImienia, dlaKogo, kafle, klasaKonta, kategorieDla, podkategorie, dodajWpisy, mimoPowtorki, ustawStatus, druga, czescTxt, uwagaWyciagu } from './wpisy.js';

// Pożyczył i Winien razem z kierunkiem pieniędzy dają cztery typy z pieniadze.js.
const POZYCZKI = { pozyczyl: { wydatek: 'pozyczka-udzielona', przychod: 'splata-otrzymana' }, winien: { wydatek: 'splata-oddana', przychod: 'pozyczka-otrzymana' } };
const KIERUNKI = { pozyczyl: [['wydatek', 'Pożyczam'], ['przychod', 'Oddaje mi']], winien: [['przychod', 'Pożyczam od kogoś'], ['wydatek', 'Oddaję']] };
const TRYBY = { domyslny: 'Domyślny', nadchodzace: 'Nadchodzące', subskrypcja: 'Subskrypcja', powtarzalne: 'Powtarzalne', pozyczyl: 'Pożyczył', winien: 'Winien' };
const BARWY = { domyslny: 'turkusowy', nadchodzace: 'pomaranczowy', subskrypcja: 'fioletowy', powtarzalne: 'niebieski', pozyczyl: 'zielony', winien: 'czerwony' };
const PLANOWANE = ['nadchodzace', 'subskrypcja', 'powtarzalne'];
const NOWA = 'nowa'; // zamiast osoba_id, gdy wpisujesz nową osobę

const pusty = () => ({ rodzaj: 'wydatek', tryb: 'domyslny', nowa: '', powtarzanie: 'miesiac', co_ile: '1', konczy: '', razy: '', koniec: '', cel_id: null, tagi: '', opis: '', wiecej: false, kwota: '', kwota_na: '', nazwa: '', fraza: '', data: '', kategoria_id: null, reczna: false, nastepny_miesiac: false, konto_id: null, na_id: null, osoba_id: null, filar: null, w: null, calosc: false }); // w: termin z planu, który ten wpis zamyka
let s = pusty(), edytowany = null, skad = '#start';
let seria = null; // seria z planu { p, jak, w, nastepny, tryb, kwota }; `p` bez id to nowa z powiązaniem, np. kieszonkowe
let glos = null; // wpis powiedziany: { id, tekst, w: co rozpoznano, zapisana: czy jest już w GLOSOWKI }
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');

export function edytuj(id) {
  let t = znajdz('TRANSAKCJE', id), d = null;
  if (t.id_pary) {
    d = druga(t);
    if (!d) throw new Error('Ten wpis może zmienić tylko osoba, która widzi oba konta.');
    if (kierunek(t.typ) > 0 || d.typ === 'pozyczka-udzielona') [t, d] = [d, t];
  }
  edytowany = { t, d };
  s = { ...pusty(), rodzaj: d ? 'przelew' : kierunek(t.typ) < 0 ? 'wydatek' : 'przychod', kwota: naTekst(t.kwota), kwota_na: d ? naTekst(d.kwota) : '',
    nazwa: t.nazwa || '', data: t.data, kategoria_id: t.kategoria_id || null, reczna: !!(t.kategoria_id || t.korekta), konto_id: t.konto_id, na_id: d?.konto_id, osoba_id: t.osoba_id || null, filar: t.filar || null,
    tryb: d ? 'domyslny' : Object.keys(POZYCZKI).find(k => Object.values(POZYCZKI[k]).includes(t.typ)) || 'domyslny', cel_id: t.cel_id || null, tagi: (t.tagi || '').replaceAll(',', ', '), opis: t.opis || '', nastepny_miesiac: !!t.nastepny_miesiac };
  location.hash = '#dodaj';
}

const danePlanu = () => ({ wyjatki: wiersze('PLANOWANE_WYJATKI'), transakcje: wiersze('TRANSAKCJE'), dzis: dzien() });
/** Otwiera planowaną płatność z każdego ekranu. */
export function edytujSerie(id) {
  const p = znajdz('PLANOWANE', id), stan = stanSerii(p, danePlanu()), pola = doPol(planSerii(p, stan)), tryb = !p.powtarzanie ? 'nadchodzace' : czySubskrypcja(p) ? 'subskrypcja' : 'powtarzalne';
  seria = { p, ...stan, tryb, kwota: pola.kwota };
  s = { ...pusty(), ...pola, tryb, rodzaj: kierunek(p.typ) < 0 ? 'wydatek' : 'przychod', nazwa: p.nazwa || '', kategoria_id: p.kategoria_id || null, reczna: !!p.kategoria_id, konto_id: p.konto_id, osoba_id: p.osoba_id || null,
    filar: p.filar || null, cel_id: p.cel_id || null, tagi: (p.tagi || '').replaceAll(',', ', '), opis: p.opis || '' };
  location.hash = '#dodaj';
}
/** Nowa planowana płatność. pola: jak w formularzu, powiazania: np. { konto_dziecka_id }. */
export function nowaWPlanie(pola = {}, powiazania) {
  s = { ...pusty(), tryb: 'powtarzalne', ...pola, reczna: !!pola.kategoria_id };
  seria = powiazania ? { p: powiazania, jak: 'cala', tryb: s.tryb } : null;
  location.hash = '#dodaj';
}
/** Kieszonkowe, spłata Allegro Pay i rata kredytu: rodzaju ani osoby nie wolno zmienić. */
const powiazana = () => !!seria && ['konto_dziecka_id', 'konto_do_id', 'kredyt_id'].some(k => seria.p[k]);

// Powiedziany przelew bez konta źródłowego nie zgaduje go, bo łatwo to przeoczyć.
const zKonta = () => s.konto_id || (glos && s.rodzaj === 'przelew' ? null : kontoDomyslne());
const kategoria = () => s.reczna ? s.kategoria_id : podpowiedz(s.nazwa, s.rodzaj, wiersze('TRANSAKCJE'), mapa('KATEGORIE'));
const planuje = () => PLANOWANE.includes(s.tryb) && s.rodzaj !== 'przelew';
const pozycza = () => s.rodzaj !== 'przelew' && s.tryb in POZYCZKI;
/** Pożyczka z terminem: rata od osoby albo dla niej. */
const rataOsoby = () => planuje() && !!s.osoba_id;
const typ = () => s.w ? s.w.p.typ : pozycza() ? POZYCZKI[s.tryb][s.rodzaj] : planuje() && seria?.p.konto_do_id ? 'przelew-wyplyw' : rataOsoby() ? (s.rodzaj === 'wydatek' ? 'splata-oddana' : 'splata-otrzymana') : s.rodzaj;
const zKategoria = () => ['wydatek', 'przychod', 'pozyczka-udzielona'].includes(typ());
const kategoriaWymagana = () => typ() === 'pozyczka-udzielona';
const naNastepny = () => typ() === 'przychod' && s.nastepny_miesiac;
const zCelem = () => typ() === 'wydatek' || (s.rodzaj === 'przelew' && (!edytowany || edytowany.t.typ === 'przelew-wyplyw'));
const waluta = id => znajdz('KONTA', id)?.waluta || 'PLN';
const dwieWaluty = () => s.rodzaj === 'przelew' && s.na_id && waluta(s.na_id) !== waluta(zKonta());

const pasek = (id, html) => `<div class="pasek" id="${id}">${html}</div>`;
function konta(akcja, wybrane, opis) {
  const lista = kontaAktywne().filter(k => k.id !== seria?.p.konto_dziecka_id && !(seria?.p.konto_do_id && k.splata_z)), obecne = znajdz('KONTA', wybrane);
  if (obecne && !lista.includes(obecne)) lista.push(obecne);
  return pasek('d-' + akcja, wybor(lista.map(k => [k.id, k.nazwa, klasaKonta(k)]), wybrane, { akcja }, opis));
}

/** Czego brakuje w powiedzianym wpisie. Bez tego się nie zapisze. */
const brakuje = () => [!(grosze(s.kwota) > 0) && 'kwota', s.rodzaj === 'przelew' && !s.konto_id && 'konto, z którego idą pieniądze', s.rodzaj === 'przelew' && !s.na_id && 'konto, na które idą pieniądze',
  pozycza() && !(s.osoba_id === NOWA ? s.nowa.trim() : s.osoba_id) && 'osoba', s.rodzaj !== 'przelew' && zKategoria() && !kategoria() && (kategoriaWymagana() || !s.reczna) && 'kategoria'].filter(Boolean);
function glosHtml() {
  const brak = brakuje(), domyslne = s.rodzaj !== 'przelew' && !glos.w.konto_id && !s.kontoReczne && znajdz('KONTA', zKonta())?.nazwa;
  return `<p>„${esc(glos.tekst)}”</p>${glos.w.uwagi.map(u => `<p class="uwaga">${esc(u)}</p>`).join('')}
    ${brak.length ? `<p class="uwaga">Brakuje: ${esc(brak.join('; '))}.</p>` : '<p class="k-majatek">Jest wszystko, co potrzebne. Sprawdź i zapisz.</p>'}
    ${domyslne ? `<small>W zdaniu nie było konta. Wybrane: ${esc(domyslne)}.</small>` : ''}
    <div class="obok">${przycisk('Dopowiedz', { akcja: 'dopowiedz' })}${przycisk('Od nowa', { akcja: 'glos' })}</div>`;
}
const odswiezGlos = () => { const el = document.getElementById('d-glos'); if (el) el.innerHTML = glosHtml(); };
/** Wypełnia formularz zdaniem. Dopowiedzenie zmienia tylko to, co wniosło, więc ręczne poprawki zostają. */
async function zGlosu(tekst) {
  const { uwagi, waluta: obca, ...w } = rozpoznaj(tekst, { konta: kontaAktywne(), osoby: wiersze('OSOBY'), transakcje: wiersze('TRANSAKCJE'), kategorie: mapa('KATEGORIE'), dzis: dzien() });
  if (w.kwota) w.kwota = naTekst(grosze(w.kwota));
  w.data ||= '';
  document.getElementById('komunikat').hidden = true; // stare „Brakuje…” zasłaniałoby zdanie
  const bylo = glos, zmienione = Object.fromEntries(Object.entries(w).filter(([k, v]) => !bylo || bylo.w[k] !== v));
  if (!bylo) s = pusty();
  Object.assign(s, zmienione, zmienione.kategoria_id ? { reczna: true } : {});
  glos = { id: bylo?.id || crypto.randomUUID(), tekst, w: { ...w, uwagi }, zapisana: bylo?.zapisana };
  // Konto jak przy wyborze nazwy z listy: to z ostatniego razu.
  if (!s.konto_id && s.rodzaj !== 'przelew' && s.nazwa) s.konto_id = wiersze('TRANSAKCJE').filter(t => t.typ === typ() && czyLiczySie(t) && uprosc(t.nazwa) === uprosc(s.nazwa) && kontaAktywne().some(k => k.id === t.konto_id)).sort(poKolei)[0]?.konto_id || null;
  if (obca && obca !== waluta(zKonta())) {
    uwagi.push(`Kwota była w ${obca}, a konto ma walutę ${waluta(zKonta())}. Wpisz kwotę w walucie konta.`);
    s.kwota = glos.w.kwota = '';
  }
  for (const k of ['nazwa', 'kwota', 'data']) { const pole = document.querySelector(`#dodaj [name=d_${k}]`); if (pole && k in zmienione) pole.value = s[k] || (k === 'data' ? dzien() : ''); }
  dispatchEvent(new Event('odrysuj'));
  const brak = [...uwagi, ...brakuje().map(b => 'brakuje: ' + b)];
  if (brak.length) await zglosGlos('niepelne', brak.join(' | '));
}
const POLA_GLOSU = ['rodzaj', 'tryb', 'kwota', 'nazwa', 'data', 'konto_id', 'na_id', 'kategoria_id', 'osoba_id'];
const wybrane = zrodlo => Object.fromEntries(POLA_GLOSU.filter(k => zrodlo[k]).map(k => [k, zrodlo[k]]));
async function zglosGlos(powod, braki, zapisano) {
  const g = glos;
  g.zapisana = true;
  const konto_id = s.konto_id || kontoDomyslne();
  await zapiszGlosowke(g.id, { ...(konto_id ? { konto_id } : {}), tekst: g.tekst, powod, rozpoznano: JSON.stringify(wybrane(g.w)), ...(braki ? { brakuje: braki } : {}), ...(zapisano ? { zapisano: JSON.stringify(zapisano) } : {}) });
}
/** Po zapisie porównuje zdanie z tym, co naprawdę zapisano. Różnica to materiał do poprawy rozpoznawania. */
async function rozliczGlos() {
  const naprawde = wybrane({ ...s, kategoria_id: s.rodzaj === 'przelew' ? null : kategoria(), konto_id: zKonta(), data: s.data || dzien(), kwota: naTekst(grosze(s.kwota)) });
  const w = wybrane(glos.w), inne = POLA_GLOSU.filter(k => w[k] && w[k] !== naprawde[k] || k === 'nazwa' && !w[k] && naprawde[k]);
  if (inne.length || glos.zapisana) await zglosGlos(inne.length ? 'poprawione' : 'niepelne', inne.length && !glos.zapisana ? 'zmienione: ' + inne.join(', ') : '', naprawde);
  glos = null;
}
const porzucGlos = () => { if (glos) { zglosGlos('porzucone').catch(e => console.warn(e)); glos = null; } };

/** Nowy wpis może od razu zamknąć termin z planu, także zaległy. */
function zPlanu() {
  if (edytowany || seria || s.tryb !== 'domyslny' || s.rodzaj === 'przelew') return '';
  const wplyw = s.rodzaj === 'przychod', lista = [...otwarteDlaParagonow().filter(w => czyWplyw(w.p.typ) === wplyw), ...(wplyw ? zwrotyVat() : [])].sort((a, b) => a.kiedy.localeCompare(b.kiedy));
  if (!lista.length) return '';
  const opcja = w => `<option value="${esc(w.klucz)}"${w.klucz === s.w?.klucz ? ' selected' : ''}>${esc(`${w.miesiac ? 'Zwrot VAT od mamy' : w.p.nazwa}, ${dataTxt(w.kiedy)}, ${kwotaTxt(w.zostalo, waluta(w.p.konto_id))}`)}</option>`;
  const grupa = (napis, l) => l.length ? `<optgroup label="${napis}">${l.map(opcja).join('')}</optgroup>` : '';
  return `<select name="d_plan" aria-label="Z planowanych" data-zmiana="zPlanu"><option value="">${s.w ? 'Bez połączenia z planem' : 'Albo z planu'}</option>${grupa('Zaległe', lista.filter(w => w.kiedy < dzien()))}${grupa('Nadchodzące', lista.filter(w => w.kiedy >= dzien()))}</select>`;
}
const caloscTerminu = () => s.w ? przelacznik('Mniejsza kwota też zamyka ten termin', s.calosc, { akcja: 'calosc' }) : '';

/** Pod nazwą: przed pisaniem częste zakupy, potem nazwy z przeszłych wpisów. `fraza` to tylko to, co wpisano, więc wybór nie zmienia listy. */
const nowyWydatek = () => s.rodzaj === 'wydatek' && s.tryb === 'domyslny' && !edytowany;
const typyNazw = () => s.rodzaj === 'przelew' ? ['przelew-wyplyw'] : typ() === 'pozyczka-udzielona' ? ['wydatek', typ()] : [typ()];
const nazwy = () => s.fraza.trim() ? podpowiedziNazw(s.fraza, typyNazw(), wiersze('TRANSAKCJE')) : nowyWydatek() && !glos ? czeste(wiersze('TRANSAKCJE'), dzien(-90)) : [];
const paskiNazw = () => { const l = nazwy(); return l.length ? wybor(l.map(c => [c.nazwa, c.nazwa]), s.nazwa, { akcja: 'nazwa' }, s.fraza.trim() ? 'Nazwy z przeszłych wpisów' : 'Częste zakupy') : ''; };

const wczesniejsze = () => wczesniejszeKategorie(s.nazwa, s.rodzaj, wiersze('TRANSAKCJE'), mapa('KATEGORIE'));
const glownaKat = id => znajdz('KATEGORIE', znajdz('KATEGORIE', id)?.rodzic_id || id);
/** Kategorie rysują się osobno, bo zmieniają się podczas pisania nazwy. */
function kategorie() {
  const id = kategoria(), k = znajdz('KATEGORIE', id), glowna = k?.rodzic_id || id;
  const g = znajdz('KATEGORIE', glowna), pod = g ? podkategorie(glowna) : [], byly = wczesniejsze().slice(0, 6);
  return `<button type="button" class="d-wybrana${g ? ' k-' + esc(g.grupa) : ''}" data-akcja="wybierz"><i>${ikona(g?.ikona, 32)}</i><span><b>${esc(g?.nazwa || 'Wybierz kategorię')}</b><small>${g ? 'Dotknij, żeby zmienić kategorię' : kategoriaWymagana() ? 'Przy pożyczce trzeba ją wybrać' : 'Teraz wpis jest bez kategorii'}</small></span>${ikona('dol', 20)}</button>
    ${byly.length > 1 ? `<span class="etykieta">Wcześniej przy tej nazwie</span>${pasek('d-wczesniej', wybor(byly.map(x => [x, znajdz('KATEGORIE', x).nazwa, 'kol k-' + esc(glownaKat(x).grupa)]), id, { akcja: 'wczesniejsza' }, 'Wcześniej przy tej nazwie'))}` : ''}
    ${pod.length ? pasek('d-pod', wybor(pod.map(p => [p.id, p.nazwa, 'kol k-' + esc(g.grupa)]), id, { akcja: 'podkategoria', id: glowna }, 'Podkategoria')) : ''}`;
}
// Okno jest poza #widok, więc przerysowanie ekranu go nie zamyka.
const okno = document.getElementById('kategorie');
function wybierzKategorie() {
  const id = kategoria(), byly = wczesniejsze().map(x => glownaKat(x).id), miejsce = k => (byly.indexOf(k.id) + 1) || byly.length + 1;
  okno.innerHTML = `<div class="naglowek"><h2 id="kat-tytul">Wybierz kategorię</h2><button type="button" class="ciemny" data-zamknij>Zamknij</button></div>
    <div class="i-tresc">${kafle(kategorieDla(s.rodzaj).sort((a, b) => miejsce(a) - miejsce(b)), znajdz('KATEGORIE', id)?.rodzic_id || id, 'kategoria')}${id && !kategoriaWymagana() ? przycisk('Bez kategorii', { wartosc: '' }) : ''}</div>`;
  okno.showModal();
}
okno.addEventListener('click', z => {
  const el = z.target.closest('[data-wartosc]');
  if (el) {
    const nowa = el.dataset.wartosc || null, obecna = kategoria();
    // Ta sama kategoria główna nie kasuje wybranej podkategorii.
    s.kategoria_id = nowa && znajdz('KATEGORIE', obecna)?.rodzic_id === nowa ? obecna : nowa;
    s.reczna = true;
  } else if (z.target !== okno && !z.target.closest('[data-zamknij]')) return;
  okno.close();
  dispatchEvent(new Event('odrysuj'));
});
addEventListener('hashchange', () => okno.close());
function podsumowanie() {
  const z = znajdz('KONTA', zKonta())?.nazwa || 'brak konta';
  if (s.rodzaj === 'przelew') return `${z} → ${znajdz('KONTA', s.na_id)?.nazwa || 'wybierz konto'}`;
  if (s.w) return `Z planu: ${s.w.p.nazwa}, ${z}`;
  if (pozycza()) return `${tytulPozyczki(s.osoba_id === NOWA ? s.nowa.trim() || 'nowa osoba' : znajdz('OSOBY', s.osoba_id)?.nazwa || 'wybierz osobę')}, ${z}`;
  return [planuje() && 'Termin ' + dataTxt(s.data || dzien()), rataOsoby() ? tytulPozyczki(znajdz('OSOBY', s.osoba_id)?.nazwa || '') : typ() === 'przelew-wyplyw' ? 'Spłata: ' + (znajdz('KONTA', seria.p.konto_do_id)?.nazwa || '') : znajdz('KATEGORIE', kategoria())?.nazwa || 'Bez kategorii', z].filter(Boolean).join(', ');
}
const tytulPozyczki = imie => (typ().startsWith('pozyczka') ? 'Pożyczka: ' : 'Zwrot: ') + imie;

const OPISY = { 'pozyczka-udzielona': 'Pieniądze wychodzą z konta, a ta osoba ma je oddać. Także zakup za kogoś.', 'splata-otrzymana': 'Ta osoba oddaje Ci pieniądze.', 'pozyczka-otrzymana': 'Pieniądze wpływają na konto, a Ty masz je oddać.', 'splata-oddana': 'Oddajesz to, co pożyczyła Ci ta osoba.' };
/** Ostatnio używane osoby są pierwsze, bo przy przypadkowych pożyczkach lista szybko rośnie. */
function osoby() {
  const ostatnie = [...new Set(wiersze('TRANSAKCJE').filter(t => t.osoba_id).sort(poKolei).map(t => t.osoba_id))], miejsce = o => (ostatnie.indexOf(o.id) + 1) || Infinity;
  const lista = osobyRozliczen().sort((a, b) => miejsce(a) - miejsce(b) || 0), obecna = znajdz('OSOBY', edytowany?.t.osoba_id);
  if (obecna && !lista.includes(obecna)) lista.push(obecna);
  return `${pasek('d-osoby', wybor([...(kto.admin ? [[NOWA, '+ Nowa osoba']] : []), ...lista.map(o => [o.id, o.nazwa])], s.osoba_id, { akcja: 'osoba' }, 'Kto'))}
    ${s.osoba_id === NOWA ? `<input name="d_nowa" aria-label="Imię lub nazwa" placeholder="Imię lub nazwa" maxlength="40" value="${esc(s.nowa)}">` : ''}
    <small>${OPISY[typ()]} ${edytowany?.t.planowana_id ? '' : 'Nie wchodzi do budżetu 50/30/20.'}</small>`;
}
/** Id osoby i ewentualny nowy wiersz OSOBY. */
function wybranaOsoba() {
  if (s.osoba_id !== NOWA) {
    if (!s.osoba_id && edytowany?.t.typ !== typ()) throw new Error('Wybierz osobę albo dodaj nową.');
    return { osoba_id: s.osoba_id, imie: znajdz('OSOBY', s.osoba_id)?.nazwa || '', inne: [] };
  }
  return osobaZImienia(s.nowa);
}

const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
function powtarzanie() {
  const n = Number(s.co_ile) || 1, dziecko = seria?.p.konto_dziecka_id;
  return `<div class="dwa"><div><label for="d-co-ile">Powtarzaj co</label><div class="d-odstep"><input id="d-co-ile" name="d_co_ile" inputmode="numeric" maxlength="2" value="${esc(s.co_ile)}" data-zmiana="odswiez"><select name="d_powtarzanie" aria-label="Tygodnie, miesiące albo lata">${opcje(miary(n), s.powtarzanie)}</select></div></div>
  ${dziecko ? '' : `<div><label for="d-konczy">Koniec</label><select id="d-konczy" name="d_konczy" data-zmiana="odswiez">${opcje([['', 'Bez końca'], ['razy', 'Po liczbie razy'], ['dnia', 'Wybranego dnia']], s.konczy)}</select></div>
  ${s.konczy === 'razy' ? `<div><label for="d-razy">Ile razy${seria?.jak === 'dalej' ? ' jeszcze' : ''}</label><input id="d-razy" name="d_razy" inputmode="numeric" maxlength="3" placeholder="np. 12" value="${esc(s.razy)}"></div>` : ''}
  ${s.konczy === 'dnia' ? `<div><label for="d-koniec">Ostatni możliwy dzień</label><input id="d-koniec" name="d_koniec" type="date" value="${esc(s.koniec)}"></div>` : ''}`}</div>`;
}
function pozyczkaZTerminem() {
  const lista = osobyRozliczen(), obecna = znajdz('OSOBY', s.osoba_id);
  if (obecna && !lista.includes(obecna)) lista.push(obecna);
  return lista.length ? `<label for="d-osoba">Pożyczka</label><select id="d-osoba" name="d_osoba_id" data-zmiana="odswiez">${opcje([['', 'To nie pożyczka'], ...lista.map(o => [o.id, (s.rodzaj === 'wydatek' ? 'Oddajesz: ' : 'Oddaje: ') + o.nazwa])], s.osoba_id || '')}</select>` : '';
}
const uwagaPlanu = () => !seria?.p.id ? 'Trafi do Planowanych. Konto zmieni się dopiero, gdy oznaczysz płatność jako zapłaconą.'
  : { cala: 'Terminy z przeszłości pojawią się jako zaległe.', dalej: `Kwota, termin i powtarzanie zmienią się od ${dataTxt(seria.w?.termin || dzien())}. Wcześniejsze terminy zostaną bez zmian.`, termin: seria.w?.zaplacono ? 'Wpłacona już część zostaje.' : 'Zmieni się ten jeden termin.', opis: 'Nie ma już kolejnych terminów, więc zmienisz tylko opis i konto. Zaległe zapłacisz albo pominiesz w Planowanych.' }[seria.jak];

function wiecej() {
  const cele = wiersze('CELE').filter(c => c.status !== 'anulowana' || c.id === s.cel_id), obecne = (czytajTagi(s.tagi) || '').split(','), tagi = uzywaneTagi(wiersze('TRANSAKCJE'));
  return `<button type="button" class="link tylko-telefon" aria-expanded="${s.wiecej}" data-akcja="wiecej">${s.wiecej ? 'Mniej' : `Więcej: ${typ() === 'wydatek' ? 'budżet, cel, ' : zCelem() ? 'cel, ' : ''}tagi, notatka`}</button>
    <div class="d-kol d-wiecej${s.wiecej ? ' otwarte' : ''}">
    ${typ() === 'wydatek' ? `<span class="etykieta">Budżet, tylko dla tego wpisu</span>${wybor(Object.entries(FILARY), filar({ typ: 'wydatek', filar: s.filar, kategoria_id: kategoria() }, mapa('KATEGORIE')), { akcja: 'filar' }, 'Budżet')}` : ''}
    ${zCelem() && cele.length ? `<span class="etykieta">Cel</span>${pasek('d-cele', wybor([['', 'Bez celu'], ...cele.map(c => [c.id, c.nazwa])], s.cel_id || '', { akcja: 'cel' }, 'Cel'))}` : ''}
    <label for="d-tagi">Tagi, po przecinku</label><input id="d-tagi" name="d_tagi" maxlength="120" placeholder="np. wakacje, praca" value="${esc(s.tagi)}">
    ${tagi.length ? pasek('d-lista-tagow', `<div class="wybor" role="group" aria-label="Używane tagi">${tagi.map(n => `<button type="button" aria-pressed="${obecne.includes(n)}" data-akcja="tag" data-wartosc="${esc(n)}">#${esc(n)}</button>`).join('')}</div>`) : ''}
    <label for="d-opis">Notatka</label><input id="d-opis" name="d_opis" maxlength="500" value="${esc(s.opis)}"></div>`;
}
/** Pola niekonieczne. Pusty tylko wtedy, gdy przy edycji trzeba coś wyczyścić. */
const dodatki = t => Object.fromEntries(Object.entries({ cel_id: zCelem() ? s.cel_id : null, tagi: czytajTagi(s.tagi) || (t ? null : tagZNazwy(s.nazwa)), opis: s.opis.trim() || null }).filter(([k, v]) => v || t?.[k]));

const KLAWISZE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];
function klawisz(k) {
  const pole = document.getElementById('d-kwota');
  if (pole.disabled) return;
  // Przy edycji, kwocie z planu i powiedzianej pierwsza cyfra zaczyna kwotę od nowa.
  let v = k !== '⌫' && (edytowany || seria?.kwota || s.w || glos?.w.kwota) && s.kwota === (seria?.kwota ?? (s.w ? naTekst(s.w.zostalo) : edytowany ? naTekst(edytowany.t.kwota) : glos.w.kwota)) ? '' : s.kwota;
  if (k === '⌫') v = v.slice(0, -1);
  else if (k === ',') v = v.includes(',') ? v : (v || '0') + ',';
  else if (!/,\d\d$/.test(v) && v.length < 9) v = v === '0' ? k : v + k;
  pole.value = s.kwota = v;
  odswiezGlos();
}
// Klawisze i pisanie nie przerysowują ekranu: przy szybkim stukaniu ginęłyby dotknięcia, a na telefonie klawiatura.
document.addEventListener('click', z => { const k = z.target.closest('#dodaj [data-klawisz]'); if (k) klawisz(k.dataset.klawisz); });
document.addEventListener('input', z => {
  if (!z.target.closest('#dodaj')) return;
  s[z.target.name.slice(2)] = z.target.value;
  if (z.target.name === 'd_nazwa') { s.fraza = s.nazwa; document.getElementById('d-nazwy').innerHTML = paskiNazw(); }
  if (!['d_nazwa', 'd_nowa', 'd_data'].includes(z.target.name) || s.rodzaj === 'przelew') return;
  if (z.target.name === 'd_nazwa' && zKategoria()) document.getElementById('d-kategorie').innerHTML = kategorie();
  document.getElementById('d-razem').textContent = podsumowanie();
  odswiezGlos();
});
/** Skróty z ikony aplikacji (manifest): #nowy-wydatek, #nowy-przychod i #nowy-przelew otwierają czysty formularz, a #nowy-glos także nagrywanie. */
const SKROT = /^#nowy-(wydatek|przychod|przelew|glos)$/;
let nagraj = false; // otworzyć nagrywanie, gdy formularz już będzie na ekranie
function zeSkrotu() {
  const rodzaj = SKROT.exec(location.hash)?.[1];
  if (rodzaj) { s = { ...pusty(), ...(rodzaj === 'glos' ? {} : { rodzaj }) }; nagraj = rodzaj === 'glos'; location.replace('#dodaj'); }
}
addEventListener('hashchange', z => {
  if (location.hash === '#dodaj') {
    const stad = new URL(z.oldURL).hash;
    skad = !stad || SKROT.test(stad) ? '#start' : stad;
    document.getElementById('komunikat').hidden = true; // zasłaniałby przyciski formularza
    if (nagraj) { nagraj = false; setTimeout(() => sluchaj(zGlosu)); } // po innych hashchange, które zamykają okna
  }
  else { porzucGlos(); s = pusty(); edytowany = seria = null; zeSkrotu(); }
});
zeSkrotu();
const zamknij = () => location.replace(skad === '#dodaj' ? '#start' : skad);

/** Przy edycji zapisujemy tylko to, co się zmieniło. */
async function popraw(pary, inne = [], uwaga = '') {
  const zmiany = pary.map(([t, nowe]) => ({ tabela: 'TRANSAKCJE', id: t.id, pola: Object.fromEntries(Object.entries(nowe).filter(([k, v]) => (t[k] ?? null) !== (v ?? null))) }))
    .filter(z => Object.keys(z.pola).length).concat(inne);
  if (zmiany.length) komunikat('Zapisano zmiany' + (uwaga && '. ' + uwaga), (await zapisz(zmiany)).cofnij);
}

export const ekran = {
  tytul: 'Dodaj transakcję',
  bezNaglowka: true,
  render() {
    const wydatek = s.rodzaj === 'wydatek', przelewam = s.rodzaj === 'przelew', plan = planuje();
    const rodzaje = edytowany?.d || seria && (powiazana() || seria.jak !== 'cala') ? [] : pozycza() ? KIERUNKI[s.tryb] : [['wydatek', 'Wydatek'], ['przychod', 'Przychód'], ...(edytowany || seria ? [] : [['przelew', 'Przelew']])];
    const zmianaSerii = !!seria?.p.id, zamrozone = seria?.jak === 'opis' ? ' disabled' : '';
    const anulowany = edytowany && !czyLiczySie(edytowany.t);
    const data = `<input name="d_data" type="date" aria-label="${plan ? 'Termin' : 'Data'}"${plan ? '' : ` max="${dzien()}"`} value="${esc(s.data || dzien())}"${zamrozone}>`, wybierzZPlanu = zPlanu();
    return `<form id="dodaj" data-akcja="zapisz" novalidate autocomplete="off">
    <div class="d-gora"><button type="button" class="kwadrat" aria-label="Zamknij" data-akcja="zamknij">${ikona('krzyzyk', 26)}</button><h1 class="${(edytowany && !pozycza()) || seria ? '' : 'tylko-czytnik'}">${seria?.p.konto_dziecka_id ? 'Kieszonkowe' : zmianaSerii || edytowany ? 'Edycja' : 'Dodaj transakcję'}</h1>
      ${rodzaje.length ? wybor(rodzaje, s.rodzaj, { akcja: 'rodzaj' }, 'Rodzaj') : ''}</div>
    <div class="d-srodek"><div class="d-kol">
      ${glos ? `<div id="d-glos" class="karta">${glosHtml()}</div>` : ''}
      <div class="d-pola"><input name="d_nazwa" aria-label="Nazwa" placeholder="Wpisz nazwę" maxlength="120" value="${esc(s.nazwa)}">${wybierzZPlanu ? '' : data}</div>
      ${pasek('d-nazwy', paskiNazw())}
      ${wybierzZPlanu ? `<div class="d-pola">${data}${wybierzZPlanu}</div>${caloscTerminu()}` : ''}
      <div class="d-kwota">${pytajnik('dodaj')}<input id="d-kwota" name="d_kwota" inputmode="none" aria-label="Kwota" placeholder="0" maxlength="14" value="${esc(s.kwota)}"${zamrozone}><span>${esc(waluta(zKonta()) === 'PLN' ? 'zł' : waluta(zKonta()))}</span>${adresPanelu() && nowyWydatek() ? `<a class="kwadrat" href="${esc(adresPanelu())}" target="_blank" rel="noopener" aria-label="Zdjęcie paragonu w panelu">${ikona('aparat', 26)}</a>` : ''}${edytowany || seria ? '' : `<button type="button" class="kwadrat d-mow" aria-label="Dodaj głosem" data-akcja="glos">${ikona('mikrofon', 26)}</button>`}</div>
      ${!przelewam && zKategoria() ? `<div id="d-kategorie">${kategorie()}</div>` : ''}
    </div><div class="d-kol">
      ${przelewam || powiazana() || ['termin', 'opis'].includes(seria?.jak) ? '' : pasek('d-tryb', wybor(Object.entries(TRYBY).filter(([t]) => seria ? PLANOWANE.includes(t) : !edytowany || !PLANOWANE.includes(t)).map(([t, n]) => [t, n, 'kol kol-' + BARWY[t]]), s.tryb, { akcja: 'tryb' }, 'Rodzaj wpisu'))}
      ${pozycza() ? osoby() : ''}
      ${typ() === 'przychod' && !plan ? przelacznik('Licz do budżetu na następny miesiąc', s.nastepny_miesiac, { akcja: 'nastepny' }) : ''}
      ${plan && s.tryb !== 'nadchodzace' && !zamrozone ? powtarzanie() : ''}
      ${plan && !powiazana() ? pozyczkaZTerminem() : ''}
      ${plan ? `<small>${esc(uwagaPlanu())}</small>` : ''}
      ${przelewam ? '<span class="etykieta">Z konta</span>' : ''}${konta('konto', zKonta(), przelewam ? 'Z konta' : 'Konto')}
      ${zmianaSerii ? `<div class="obok">${seria.p.powtarzanie && seria.nastepny ? przycisk('Zakończ powtarzanie', { akcja: 'zakoncz' }) : ''}${przycisk('Usuń z planu', { akcja: 'usun' })}</div>` : ''}
      ${wydatek && !plan && !edytowany && typ() !== 'splata-oddana' && znajdz('KONTA', zKonta())?.splata_z ? `<small>Spłata trafi do Planowanych na ${dataTxt(new Date(Date.parse(s.data || dzien()) + 30 * 864e5).toISOString().slice(0, 10))}. Raty, inny termin i konto spłaty ustawisz w Pożyczkach.</small>` : ''}
      ${przelewam ? `<span class="etykieta">Na konto</span>${konta('na', s.na_id, 'Na konto')}${edytowany?.t.typ === 'wydatek' ? '<small>To kieszonkowe: w budżecie liczy się raz, jako Twój wydatek.</small>' : edytowany?.t.typ === 'pozyczka-udzielona' ? '<small>To zakup dziecka z pieniędzy rodzica: obniża saldo dziecka i czeka na oddanie, a do budżetu nie wchodzi.</small>' : `<small>Przelew między swoimi kontami, także zasilenie karty krypto, nie jest wydatkiem. Do Majątku w budżecie wchodzą tylko oszczędności na koncie długoterminowym.</small>${przelacznik('To oszczędności, licz jako odłożone', s.filar === 'majatek', { akcja: 'odkladam' })}`}` : ''}
      ${dwieWaluty() ? `<label for="d-na">Ile dotarło (${esc(waluta(s.na_id))})</label><input id="d-na" name="d_kwota_na" inputmode="decimal" value="${esc(s.kwota_na)}">` : ''}
      ${edytowany && !edytowany.d ? uwagaWyciagu(edytowany.t) : ''}
      ${edytowany && !edytowany.d && !edytowany.t.splata_id && czescTxt(edytowany.t) ? `<small>To ${esc(czescTxt(edytowany.t))}, jednej płatności. Zmiana konta albo daty obejmie wszystkie jej części.</small>` : ''}
      ${edytowany && !edytowany.d ? zdjeciaParagonu(edytowany.t.platnosc_id) : ''}
      ${wiecej()}
      ${edytowany ? przycisk(anulowany ? 'Przywróć wpis' : 'Anuluj wpis', { akcja: 'status' }) : ''}
      ${edytowany && !anulowany && !edytowany.d && !edytowany.t.planowana_id && waluta(edytowany.t.konto_id) === 'PLN' ? przycisk('Podziel na części', { akcja: 'podziel' }) : ''}
      <a class="link" href="#zgloszenia">Zgłoś problem albo pomysł</a>
    </div></div>
    <div class="d-dol"><div class="klawisze">${KLAWISZE.map(k => `<button type="button" data-klawisz="${k}"${k === '⌫' ? ' aria-label="Usuń cyfrę"' : k === ',' ? ' aria-label="Przecinek"' : ''}>${k}</button>`).join('')}</div>
      <button class="glowny d-zapisz"><span>${edytowany || zmianaSerii ? 'Zapisz zmiany' : plan ? 'Dodaj do planu' : 'Zapisz'}</span><small id="d-razem">${esc(podsumowanie())}</small></button></div></form>`;
  },
  akcje: {
    zamknij,
    glos() { porzucGlos(); sluchaj(zGlosu); },
    dopowiedz() { sluchaj(zGlosu, glos.tekst); },
    rodzaj(el) { s.rodzaj = el.dataset.wartosc; s.kategoria_id = null; s.reczna = false; s.filar = s.cel_id = s.w = null; },
    tryb(el) {
      const kierunek = s.rodzaj, byla = pozycza();
      if (byla !== (el.dataset.wartosc in POZYCZKI)) s.osoba_id = null;
      s.tryb = el.dataset.wartosc; s.w = null;
      if (pozycza()) s.rodzaj = KIERUNKI[s.tryb][0][0];
      else if (byla) s.rodzaj = 'wydatek';
      if (s.rodzaj !== kierunek) { s.kategoria_id = null; s.reczna = false; }
      if (typ() !== 'wydatek') s.filar = s.cel_id = null;
    },
    odswiez() {},
    calosc() { s.calosc = !s.calosc; },
    zPlanu(el) {
      // VAT zapisuje się razem z ratami, przy zatwierdzeniu rozliczenia.
      if (el.value.startsWith('mama:')) { location.hash = '#skrzynka'; return; }
      s.w = otwarteDlaParagonow().find(w => w.klucz === el.value) || null;
      s.calosc = false;
      if (!s.w) return;
      const { p, zostalo } = s.w, f = el.form;
      Object.assign(s, { nazwa: p.nazwa || '', fraza: '', kwota: naTekst(zostalo), kategoria_id: p.kategoria_id || null, reczna: true, konto_id: kontaAktywne().some(k => k.id === p.konto_id) ? p.konto_id : null,
        filar: p.filar || null, cel_id: p.cel_id || null, tagi: (p.tagi || '').replaceAll(',', ', '), opis: p.opis || '' });
      for (const k of ['nazwa', 'kwota', 'tagi', 'opis']) f['d_' + k].value = s[k];
    },
    async zakoncz() {
      const { p, nastepny } = seria, { cofnij } = await zapisz([{ tabela: 'PLANOWANE', id: p.id, pola: { koniec: dodajDni(nastepny.termin, -1) } }]);
      komunikat(`${p.nazwa}: bez kolejnych terminów. Zaległe zostają.`, cofnij);
      zamknij();
    },
    async usun() {
      const { p } = seria, { cofnij } = await zapisz([{ tabela: 'PLANOWANE', id: p.id, pola: { status: 'anulowana' } }]);
      komunikat(`Usunięto z planu: ${p.nazwa}. Zapłacone wpisy zostają.`, cofnij);
      zamknij();
    },
    nastepny() { s.nastepny_miesiac = !s.nastepny_miesiac; },
    wiecej() { s.wiecej = !s.wiecej; },
    cel(el) { s.cel_id = el.dataset.wartosc || null; if (s.cel_id && s.rodzaj === 'przelew') s.filar = 'majatek'; },
    tag(el) {
      const n = el.dataset.wartosc, l = (czytajTagi(s.tagi) || '').split(',').filter(Boolean);
      el.form.d_tagi.value = s.tagi = (l.includes(n) ? l.filter(x => x !== n) : [...l, n]).join(', ');
    },
    nazwa(el) {
      const c = nazwy().find(x => x.nazwa === el.dataset.wartosc);
      el.form.d_nazwa.value = s.nazwa = c.nazwa;
      s.reczna = false;
      if (!edytowany && !seria && s.rodzaj !== 'przelew') s.konto_id = kontaAktywne().some(k => k.id === c.konto_id) ? c.konto_id : null;
    },
    wczesniejsza(el) { s.kategoria_id = el.dataset.wartosc; s.reczna = true; },
    wybierz: wybierzKategorie,
    podkategoria(el) { s.kategoria_id = kategoria() === el.dataset.wartosc ? el.dataset.id : el.dataset.wartosc; s.reczna = true; },
    konto(el) { s.konto_id = el.dataset.wartosc; s.kontoReczne = true; },
    na(el) { s.na_id = el.dataset.wartosc; },
    osoba(el) { s.osoba_id = s.osoba_id === el.dataset.wartosc ? null : el.dataset.wartosc; },
    odkladam() { s.filar = s.filar ? null : 'majatek'; if (!s.filar) s.cel_id = null; },
    filar(el) { s.filar = el.dataset.wartosc; },
    podziel() { podziel(edytowany.t.id); },
    async status() { await ustawStatus([edytowany.t.id], czyLiczySie(edytowany.t) ? 'anulowana' : 'zapisana'); zamknij(); },
    async zapisz() {
      if (glos && brakuje().length) throw new Error(`Brakuje: ${brakuje().join('; ')}.`);
      if (planuje()) { await zapiszWPlanie(); if (glos) await rozliczGlos(); return zamknij(); }
      const kwota = grosze(s.kwota), data = s.data || dzien(), konto_id = zKonta();
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (data > dzien()) throw new Error('Ta data jest w przyszłości. Wybierz dzisiejszą albo wcześniejszą, a dla przyszłej płatności rodzaj „Nadchodzące”.');
      if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      if (!edytowany && !mimoPowtorki({ kwota, data, konto_id, typ: s.rodzaj === 'przelew' ? 'przelew-wyplyw' : typ() })) return;
      if (s.rodzaj === 'przelew') {
        if (!s.na_id) throw new Error('Wybierz konto, na które idą pieniądze.');
        const kwotaNa = dwieWaluty() ? grosze(s.kwota_na) : kwota;
        const strony = przelew({ z: konto_id, na: s.na_id, kwota, kwotaNa, data, nazwa: s.nazwa.trim() || undefined });
        const dodatkowe = { ...(s.filar || edytowany?.t.filar ? { filar: s.filar } : {}), ...dodatki(edytowany?.t) };
        Object.assign(strony[0], dodatkowe);
        if (edytowany) await popraw(strony.map(({ id, id_pary, status, typ, ...pola }, i) => [i ? edytowany.d : edytowany.t, pola]));
        else if (znajdz('KONTA', s.na_id)?.splata_z && !dwieWaluty()) {
          const { wpisy, inne } = splata({ z: konto_id, na: s.na_id, kwota, data, nazwa: strony[0].nazwa }, splatyOdroczone(s.na_id));
          await dodajWpisy(wpisy.map(w => w.typ === 'przelew-wyplyw' ? { ...w, ...dodatkowe } : w), inne, `Zapisano spłatę: ${kwotaTxt(kwota)}`);
        } else await dodajWpisy(strony);
      } else {
        const t = edytowany?.t, { osoba_id, imie, inne } = pozycza() ? wybranaOsoba() : { osoba_id: t && ['wydatek', 'przychod'].includes(t.typ) ? t.osoba_id || null : null, inne: [] };
        const kategoria_id = zKategoria() ? kategoria() : t?.kategoria_id || null, wyjatek = wyjatekBudzetu(kategoria_id);
        if (kategoriaWymagana() && !kategoria_id) throw new Error('Wybierz kategorię. Pożyczka i tak nie wejdzie do budżetu.');
        const pola = { typ: typ(), kwota, data, konto_id, kategoria_id, osoba_id, nazwa: s.nazwa.trim() || (pozycza() ? tytulPozyczki(imie) : nazwaZastepcza(s.rodzaj, null, kategoria_id)), ...(wyjatek || t?.filar ? { filar: wyjatek } : {}), ...(naNastepny() || t?.nastepny_miesiac ? { nastepny_miesiac: naNastepny() || null } : {}), ...dodatki(t) };
        // Korekta z wybraną kategorią staje się zwykłym wpisem, bez niej zostaje poza budżetem.
        if (t?.korekta) Object.assign(pola, kategoria_id || pozycza() ? { korekta: null } : { typ: s.rodzaj === 'wydatek' ? 'przelew-wyplyw' : 'przelew-wplyw', filar: null });
        if (s.w) {
          const w = otwarteDlaParagonow().find(x => x.klucz === s.w.klucz);
          if (!w) throw new Error('Ta płatność jest już załatwiona.');
          const { wpisy: [z], wyjatki } = wplata(w, { kwota, data, konto_id }, s.calosc || kwota > w.zostalo);
          await dodajWpisy([{ ...pola, osoba_id: z.osoba_id, kategoria_id: zKategoria() ? kategoria_id : z.kategoria_id, planowana_id: z.planowana_id, planowany_termin: z.planowany_termin }], wyjatki);
        } else if (t) {
          const e = poEdycji(t, pola, { transakcje: wiersze('TRANSAKCJE'), planowane: wiersze('PLANOWANE'), konta: mapa('KONTA'), otwarte: t.splata_id ? splatyOdroczone(t.konto_id) : [] });
          await popraw([[t, e.pola], ...resztaPlatnosci(t, pola, wiersze('TRANSAKCJE'))], [...e.inne, ...inne], e.uwaga);
        }
        else await dodajWpisy([pola], inne);
      }
      if (glos) await rozliczGlos();
      zamknij();
    },
  },
};

/** Wyjątek zapisujemy tylko wtedy, gdy różni się od grupy kategorii. */
const wyjatekBudzetu = kategoria_id => typ() === 'wydatek' && s.filar !== filar({ typ: 'wydatek', kategoria_id }, mapa('KATEGORIE')) ? s.filar : null;

async function zapiszWPlanie() {
  const konto_id = zKonta(), kategoria_id = zKategoria() ? kategoria() : null, osoba_id = s.osoba_id || null, p = seria?.p, filarWpisu = wyjatekBudzetu(kategoria_id);
  const nazwa = s.nazwa.trim() || (osoba_id ? tytulPozyczki(znajdz('OSOBY', osoba_id)?.nazwa || '') : znajdz('KATEGORIE', kategoria_id)?.nazwa);
  const plan = seria?.jak === 'opis' ? null : harmonogram({ ...s, data: s.data || dzien(), powtarzanie: s.tryb === 'nadchodzace' ? '' : s.powtarzanie });
  if (!nazwa) throw new Error('Podaj nazwę albo wybierz kategorię.');
  if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
  if (p?.konto_dziecka_id && waluta(konto_id) !== waluta(p.konto_dziecka_id)) throw new Error('To konto ma inną walutę niż konto dziecka.');
  // Bez zmiany rodzaju o subskrypcji nadal decyduje kategoria.
  const subskrypcja = s.tryb === 'subskrypcja', nowyTryb = p ? s.tryb !== seria.tryb : subskrypcja;
  const opis = { nazwa, typ: typ(), konto_id, kategoria_id, osoba_id, ...(nowyTryb ? { subskrypcja } : {}), ...(filarWpisu || p?.filar ? { filar: filarWpisu } : {}), ...dodatki(p) };
  const { cofnij } = await zapisz(p?.id ? zmianySerii(znajdz('PLANOWANE', p.id), opis, plan, danePlanu()) : [nowaSeriaDoZapisu({ ...p, ...opis, ...plan })]);
  komunikat(p?.id ? `Zapisano: ${nazwa}` : `Dodano do Planowanych: ${nazwa}, ${dataTxt(plan.termin)}`, cofnij);
}

export function nazwaZastepcza(rodzaj, osoba_id, kategoria_id) {
  const o = znajdz('OSOBY', osoba_id);
  return o && rodzaj === 'wydatek' ? dlaKogo(o) : o ? 'Oddaje: ' + o.nazwa : znajdz('KATEGORIE', kategoria_id)?.nazwa || (rodzaj === 'wydatek' ? 'Wydatek' : 'Przychód');
}
