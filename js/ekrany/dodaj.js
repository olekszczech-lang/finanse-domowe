// Formularz wpisu: dodawanie z klawiaturą kwoty i edycja.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, kto } from '../dane.js';
import { FILARY, filar, grosze, kwotaTxt, przelew, kierunek, czyLiczySie } from '../pieniadze.js';
import { podpowiedz, czeste, poKolei, uprosc, czytajTagi, uzywaneTagi } from '../transakcje.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { splata, poEdycji } from '../odroczone.js';
import { splatyOdroczone, dataTxt, POWTARZANIE, harmonogram, nowaSeriaDoZapisu } from './planowane.js';
import { pytajnik } from './instrukcje.js';
import { adresPanelu, podziel } from './skrzynka.js';
import { kontoDomyslne, osobyRozliczen, dlaKogo, kafle, klasaKonta, kategorieDla, podkategorie, dodajWpisy, mimoPowtorki, ustawStatus, druga } from './wpisy.js';

// Pożyczył i Winien razem z kierunkiem pieniędzy dają cztery typy z pieniadze.js.
const POZYCZKI = { pozyczyl: { wydatek: 'pozyczka-udzielona', przychod: 'splata-otrzymana' }, winien: { wydatek: 'splata-oddana', przychod: 'pozyczka-otrzymana' } };
const KIERUNKI = { pozyczyl: [['wydatek', 'Pożyczam'], ['przychod', 'Oddaje mi']], winien: [['przychod', 'Pożyczam od kogoś'], ['wydatek', 'Oddaję']] };
const TRYBY = { domyslny: 'Domyślny', nadchodzace: 'Nadchodzące', subskrypcja: 'Subskrypcja', powtarzalne: 'Powtarzalne', pozyczyl: 'Pożyczył', winien: 'Winien' };
const BARWY = { domyslny: 'turkusowy', nadchodzace: 'pomaranczowy', subskrypcja: 'fioletowy', powtarzalne: 'niebieski', pozyczyl: 'zielony', winien: 'czerwony' };
const PLANOWANE = ['nadchodzace', 'subskrypcja', 'powtarzalne'];
const NOWA = 'nowa'; // zamiast osoba_id, gdy wpisujesz nową osobę

const pusty = () => ({ rodzaj: 'wydatek', tryb: 'domyslny', nowa: '', powtarzanie: 'miesiac:1', razy: '', cel_id: null, tagi: '', opis: '', wiecej: false, kwota: '', kwota_na: '', nazwa: '', data: '', kategoria_id: null, reczna: false, nastepny_miesiac: false, konto_id: null, na_id: null, osoba_id: null, filar: null });
let s = pusty(), edytowany = null, skad = '#start';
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
    nazwa: t.nazwa || '', data: t.data, kategoria_id: t.kategoria_id || null, reczna: !!t.kategoria_id, konto_id: t.konto_id, na_id: d?.konto_id, osoba_id: t.osoba_id || null, filar: t.filar || null,
    tryb: d ? 'domyslny' : Object.keys(POZYCZKI).find(k => Object.values(POZYCZKI[k]).includes(t.typ)) || 'domyslny', cel_id: t.cel_id || null, tagi: (t.tagi || '').replaceAll(',', ', '), opis: t.opis || '', nastepny_miesiac: !!t.nastepny_miesiac };
  location.hash = '#dodaj';
}

const zKonta = () => s.konto_id || kontoDomyslne();
const kategoria = () => s.reczna ? s.kategoria_id : podpowiedz(s.nazwa, s.rodzaj, wiersze('TRANSAKCJE'), mapa('KATEGORIE'));
const planuje = () => PLANOWANE.includes(s.tryb) && s.rodzaj !== 'przelew';
const pozycza = () => s.rodzaj !== 'przelew' && s.tryb in POZYCZKI;
const typ = () => pozycza() ? POZYCZKI[s.tryb][s.rodzaj] : s.rodzaj;
const zKategoria = () => !pozycza() || typ() === 'pozyczka-udzielona';
const kategoriaWymagana = () => typ() === 'pozyczka-udzielona';
const naNastepny = () => typ() === 'przychod' && s.nastepny_miesiac;
const zCelem = () => typ() === 'wydatek' || (s.rodzaj === 'przelew' && (!edytowany || edytowany.t.typ === 'przelew-wyplyw'));
const waluta = id => znajdz('KONTA', id)?.waluta || 'PLN';
const dwieWaluty = () => s.rodzaj === 'przelew' && s.na_id && waluta(s.na_id) !== waluta(zKonta());

const pasek = (id, html) => `<div class="pasek" id="${id}">${html}</div>`;
function konta(akcja, wybrane, opis) {
  const lista = kontaAktywne(), obecne = znajdz('KONTA', wybrane);
  if (obecne && !lista.includes(obecne)) lista.push(obecne);
  return pasek('d-' + akcja, wybor(lista.map(k => [k.id, k.nazwa, klasaKonta(k)]), wybrane, { akcja }, opis));
}

/** Kategorie rysują się osobno, bo zmieniają się podczas pisania nazwy. */
function kategorie() {
  const id = kategoria(), k = znajdz('KATEGORIE', id), glowna = k?.rodzic_id || id;
  const g = znajdz('KATEGORIE', glowna), pod = g ? podkategorie(glowna) : [];
  return `<button type="button" class="d-wybrana${g ? ' k-' + esc(g.grupa) : ''}" data-akcja="wybierz"><i>${ikona(g?.ikona, 32)}</i><span><b>${esc(g?.nazwa || 'Wybierz kategorię')}</b><small>${g ? 'Dotknij, żeby zmienić kategorię' : kategoriaWymagana() ? 'Przy pożyczce trzeba ją wybrać' : 'Teraz wpis jest bez kategorii'}</small></span>${ikona('dol', 20)}</button>
    ${pod.length ? pasek('d-pod', wybor(pod.map(p => [p.id, p.nazwa, 'kol k-' + esc(g.grupa)]), id, { akcja: 'podkategoria', id: glowna }, 'Podkategoria')) : ''}`;
}
// Okno jest poza #widok, więc przerysowanie ekranu go nie zamyka.
const okno = document.getElementById('kategorie');
function wybierzKategorie() {
  const id = kategoria();
  okno.innerHTML = `<div class="naglowek"><h2 id="kat-tytul">Wybierz kategorię</h2><button type="button" class="ciemny" data-zamknij>Zamknij</button></div>
    <div class="i-tresc">${kafle(kategorieDla(s.rodzaj), znajdz('KATEGORIE', id)?.rodzic_id || id, 'kategoria')}${id && !kategoriaWymagana() ? przycisk('Bez kategorii', { wartosc: '' }) : ''}</div>`;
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
  if (pozycza()) return `${tytulPozyczki(s.osoba_id === NOWA ? s.nowa.trim() || 'nowa osoba' : znajdz('OSOBY', s.osoba_id)?.nazwa || 'wybierz osobę')}, ${z}`;
  return [planuje() && 'Termin ' + dataTxt(s.data || dzien()), znajdz('KATEGORIE', kategoria())?.nazwa || 'Bez kategorii', z].filter(Boolean).join(', ');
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
/** Id osoby i ewentualny nowy wiersz OSOBY. Imię, które już jest na liście, nie tworzy drugiej osoby. */
function wybranaOsoba() {
  if (s.osoba_id !== NOWA) {
    if (!s.osoba_id && edytowany?.t.typ !== typ()) throw new Error('Wybierz osobę albo dodaj nową.');
    return { osoba_id: s.osoba_id, imie: znajdz('OSOBY', s.osoba_id)?.nazwa || '', inne: [] };
  }
  const imie = s.nowa.trim(), jest = wiersze('OSOBY').find(o => uprosc(o.nazwa) === uprosc(imie));
  if (!imie) throw new Error('Podaj imię lub nazwę osoby.');
  if (jest && jest.rola !== 'rozliczenia') throw new Error(jest.rola === 'dziecko' ? 'Pożyczki dzieci dodasz w Kieszonkowem.' : `${jest.nazwa} to domownik. Podaj inną nazwę.`);
  const osoba_id = jest?.id || crypto.randomUUID();
  return { osoba_id, imie: jest?.nazwa || imie, inne: jest ? [] : [{ tabela: 'OSOBY', id: osoba_id, pola: { nazwa: imie, rola: 'rozliczenia' } }] };
}

const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
const powtarzanie = () => `<div class="dwa"><div><label for="d-powtarzanie">Powtarzanie</label><select id="d-powtarzanie" name="d_powtarzanie">${opcje(Object.entries(POWTARZANIE).filter(([w]) => w), s.powtarzanie)}</select></div>
  <div><label for="d-razy">Ile razy</label><input id="d-razy" name="d_razy" inputmode="numeric" placeholder="bez końca" value="${esc(s.razy)}"></div></div>`;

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
const dodatki = t => Object.fromEntries(Object.entries({ cel_id: zCelem() ? s.cel_id : null, tagi: czytajTagi(s.tagi), opis: s.opis.trim() || null }).filter(([k, v]) => v || t?.[k]));

const KLAWISZE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', ',', '0', '⌫'];
function klawisz(k) {
  const pole = document.getElementById('d-kwota');
  // Przy edycji pierwsza cyfra zaczyna kwotę od nowa.
  let v = k !== '⌫' && edytowany && s.kwota === naTekst(edytowany.t.kwota) ? '' : s.kwota;
  if (k === '⌫') v = v.slice(0, -1);
  else if (k === ',') v = v.includes(',') ? v : (v || '0') + ',';
  else if (!/,\d\d$/.test(v) && v.length < 9) v = v === '0' ? k : v + k;
  pole.value = s.kwota = v;
}
// Klawisze i pisanie nie przerysowują ekranu: przy szybkim stukaniu ginęłyby dotknięcia, a na telefonie klawiatura.
document.addEventListener('click', z => { const k = z.target.closest('#dodaj [data-klawisz]'); if (k) klawisz(k.dataset.klawisz); });
document.addEventListener('input', z => {
  if (!z.target.closest('#dodaj')) return;
  s[z.target.name.slice(2)] = z.target.value;
  if (!['d_nazwa', 'd_nowa', 'd_data'].includes(z.target.name) || s.rodzaj === 'przelew') return;
  if (z.target.name === 'd_nazwa' && zKategoria()) document.getElementById('d-kategorie').innerHTML = kategorie();
  document.getElementById('d-razem').textContent = podsumowanie();
});
addEventListener('hashchange', z => {
  if (location.hash === '#dodaj') {
    skad = new URL(z.oldURL).hash || '#start';
    document.getElementById('komunikat').hidden = true; // zasłaniałby przyciski formularza
  }
  else { s = pusty(); edytowany = null; }
});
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
    const wydatek = s.rodzaj === 'wydatek', przelewam = s.rodzaj === 'przelew', plan = planuje(), nowyWydatek = wydatek && s.tryb === 'domyslny' && !edytowany;
    const rodzaje = edytowany?.d ? [] : pozycza() ? KIERUNKI[s.tryb] : [['wydatek', 'Wydatek'], ['przychod', 'Przychód'], ...(edytowany ? [] : [['przelew', 'Przelew']])];
    const anulowany = edytowany && !czyLiczySie(edytowany.t);
    return `<form id="dodaj" data-akcja="zapisz" novalidate autocomplete="off">
    <div class="d-gora"><button type="button" class="kwadrat" aria-label="Zamknij" data-akcja="zamknij">${ikona('krzyzyk', 26)}</button><h1 class="${edytowany && !pozycza() ? '' : 'tylko-czytnik'}">${edytowany ? 'Edycja' : 'Dodaj transakcję'}</h1>
      ${rodzaje.length ? wybor(rodzaje, s.rodzaj, { akcja: 'rodzaj' }, 'Rodzaj') : ''}</div>
    <div class="d-srodek"><div class="d-kol">
      <div class="d-kwota">${pytajnik('dodaj')}<input id="d-kwota" name="d_kwota" inputmode="none" aria-label="Kwota" placeholder="0" maxlength="14" value="${esc(s.kwota)}"><span>${esc(waluta(zKonta()) === 'PLN' ? 'zł' : waluta(zKonta()))}</span>${adresPanelu() && nowyWydatek ? `<a class="kwadrat" href="${esc(adresPanelu())}" target="_blank" rel="noopener" aria-label="Zdjęcie paragonu w panelu">${ikona('aparat', 26)}</a>` : ''}</div>
      ${nowyWydatek ? pasek('d-czeste', wybor(czeste(wiersze('TRANSAKCJE'), dzien(-90)).map(c => [c.nazwa, c.nazwa]), s.nazwa, { akcja: 'sklep' }, 'Częste zakupy')) : ''}
      ${!przelewam && zKategoria() ? `<div id="d-kategorie">${kategorie()}</div>` : ''}
      <div class="d-pola"><input name="d_nazwa" aria-label="Nazwa" placeholder="Nazwa, niekonieczna" maxlength="120" value="${esc(s.nazwa)}"><input name="d_data" type="date" aria-label="${plan ? 'Termin' : 'Data'}"${plan ? '' : ` max="${dzien()}"`} value="${esc(s.data || dzien())}"></div>
    </div><div class="d-kol">
      ${przelewam ? '' : pasek('d-tryb', wybor(Object.entries(TRYBY).filter(([t]) => !edytowany || !PLANOWANE.includes(t)).map(([t, n]) => [t, n, 'kol kol-' + BARWY[t]]), s.tryb, { akcja: 'tryb' }, 'Rodzaj wpisu'))}
      ${pozycza() ? osoby() : ''}
      ${typ() === 'przychod' && !plan ? przelacznik('Licz do budżetu na następny miesiąc', s.nastepny_miesiac, { akcja: 'nastepny' }) : ''}
      ${plan && s.tryb !== 'nadchodzace' ? powtarzanie() : ''}
      ${plan ? '<small>Trafi do Planowanych. Konto zmieni się dopiero, gdy oznaczysz płatność jako zapłaconą.</small>' : ''}
      ${przelewam ? '<span class="etykieta">Z konta</span>' : ''}${konta('konto', zKonta(), przelewam ? 'Z konta' : 'Konto')}
      ${wydatek && !plan && !edytowany && typ() !== 'splata-oddana' && znajdz('KONTA', zKonta())?.splata_z ? `<small>Spłata trafi do Planowanych na ${dataTxt(new Date(Date.parse(s.data || dzien()) + 30 * 864e5).toISOString().slice(0, 10))}. Raty, inny termin i konto spłaty ustawisz w Pożyczkach.</small>` : ''}
      ${przelewam ? `<span class="etykieta">Na konto</span>${konta('na', s.na_id, 'Na konto')}${edytowany?.t.typ === 'wydatek' ? '<small>To kieszonkowe: w budżecie liczy się raz, jako Twój wydatek.</small>' : edytowany?.t.typ === 'pozyczka-udzielona' ? '<small>To zakup dziecka z pieniędzy rodzica: obniża saldo dziecka i czeka na oddanie, a do budżetu nie wchodzi.</small>' : `<small>Przelew między swoimi kontami, także zasilenie karty krypto, nie jest wydatkiem.</small>${przelacznik('To oszczędności, licz jako odłożone', s.filar === 'majatek', { akcja: 'odkladam' })}`}` : ''}
      ${dwieWaluty() ? `<label for="d-na">Ile dotarło (${esc(waluta(s.na_id))})</label><input id="d-na" name="d_kwota_na" inputmode="decimal" value="${esc(s.kwota_na)}">` : ''}
      ${wiecej()}
      ${edytowany ? przycisk(anulowany ? 'Przywróć wpis' : 'Anuluj wpis', { akcja: 'status' }) : ''}
      ${edytowany && !anulowany && !edytowany.d && !edytowany.t.planowana_id && waluta(edytowany.t.konto_id) === 'PLN' ? przycisk('Podziel na części', { akcja: 'podziel' }) : ''}
      <a class="link" href="#zgloszenia">Zgłoś problem albo pomysł</a>
    </div></div>
    <div class="d-dol"><div class="klawisze">${KLAWISZE.map(k => `<button type="button" data-klawisz="${k}"${k === '⌫' ? ' aria-label="Usuń cyfrę"' : k === ',' ? ' aria-label="Przecinek"' : ''}>${k}</button>`).join('')}</div>
      <button class="glowny d-zapisz"><span>${edytowany ? 'Zapisz zmiany' : plan ? 'Dodaj do planu' : 'Zapisz'}</span><small id="d-razem">${esc(podsumowanie())}</small></button></div></form>`;
  },
  akcje: {
    zamknij,
    rodzaj(el) { s.rodzaj = el.dataset.wartosc; s.kategoria_id = null; s.reczna = false; s.filar = s.cel_id = null; },
    tryb(el) {
      const kierunek = s.rodzaj, byla = pozycza();
      s.tryb = el.dataset.wartosc;
      if (pozycza()) s.rodzaj = KIERUNKI[s.tryb][0][0];
      else if (byla) s.rodzaj = 'wydatek';
      if (s.rodzaj !== kierunek) { s.kategoria_id = null; s.reczna = false; }
      if (typ() !== 'wydatek') s.filar = s.cel_id = null;
    },
    nastepny() { s.nastepny_miesiac = !s.nastepny_miesiac; },
    wiecej() { s.wiecej = !s.wiecej; },
    cel(el) { s.cel_id = el.dataset.wartosc || null; if (s.cel_id && s.rodzaj === 'przelew') s.filar = 'majatek'; },
    tag(el) {
      const n = el.dataset.wartosc, l = (czytajTagi(s.tagi) || '').split(',').filter(Boolean);
      el.form.d_tagi.value = s.tagi = (l.includes(n) ? l.filter(x => x !== n) : [...l, n]).join(', ');
    },
    sklep(el) {
      const c = czeste(wiersze('TRANSAKCJE'), dzien(-90)).find(x => x.nazwa === el.dataset.wartosc);
      el.form.d_nazwa.value = s.nazwa = c.nazwa;
      s.reczna = false;
      s.konto_id = kontaAktywne().some(k => k.id === c.konto_id) ? c.konto_id : null;
    },
    wybierz: wybierzKategorie,
    podkategoria(el) { s.kategoria_id = kategoria() === el.dataset.wartosc ? el.dataset.id : el.dataset.wartosc; s.reczna = true; },
    konto(el) { s.konto_id = el.dataset.wartosc; },
    na(el) { s.na_id = el.dataset.wartosc; },
    osoba(el) { s.osoba_id = s.osoba_id === el.dataset.wartosc ? null : el.dataset.wartosc; },
    odkladam() { s.filar = s.filar ? null : 'majatek'; if (!s.filar) s.cel_id = null; },
    filar(el) { s.filar = el.dataset.wartosc; },
    podziel() { podziel(edytowany.t.id); },
    async status() { await ustawStatus([edytowany.t.id], czyLiczySie(edytowany.t) ? 'anulowana' : 'zapisana'); zamknij(); },
    async zapisz() {
      if (planuje()) { await zapiszWPlanie(); return zamknij(); }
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
        if (t) {
          const e = poEdycji(t, pola, { transakcje: wiersze('TRANSAKCJE'), planowane: wiersze('PLANOWANE'), konta: mapa('KONTA'), otwarte: t.splata_id ? splatyOdroczone(t.konto_id) : [] });
          await popraw([[t, e.pola]], [...e.inne, ...inne], e.uwaga);
        }
        else await dodajWpisy([pola], inne);
      }
      zamknij();
    },
  },
};

/** Wyjątek zapisujemy tylko wtedy, gdy różni się od grupy kategorii. */
const wyjatekBudzetu = kategoria_id => typ() === 'wydatek' && s.filar !== filar({ typ: 'wydatek', kategoria_id }, mapa('KATEGORIE')) ? s.filar : null;

async function zapiszWPlanie() {
  const konto_id = zKonta(), kategoria_id = kategoria(), nazwa = s.nazwa.trim() || znajdz('KATEGORIE', kategoria_id)?.nazwa, filarWpisu = wyjatekBudzetu(kategoria_id);
  const razowa = s.tryb === 'nadchodzace', plan = harmonogram({ kwota: s.kwota, termin: s.data || dzien(), powtarzanie: razowa ? '' : s.powtarzanie, razy: s.razy });
  if (!nazwa) throw new Error('Podaj nazwę albo wybierz kategorię.');
  if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
  const { cofnij } = await zapisz([nowaSeriaDoZapisu({ nazwa, typ: s.rodzaj, konto_id, kategoria_id, osoba_id: null, ...plan, ...(s.tryb === 'subskrypcja' ? { subskrypcja: true } : {}), ...(filarWpisu ? { filar: filarWpisu } : {}), ...dodatki() })]);
  komunikat(`Dodano do Planowanych: ${nazwa}, ${dataTxt(plan.termin)}`, cofnij);
}

export function nazwaZastepcza(rodzaj, osoba_id, kategoria_id) {
  const o = znajdz('OSOBY', osoba_id);
  return o && rodzaj === 'wydatek' ? dlaKogo(o) : o ? 'Oddaje: ' + o.nazwa : znajdz('KATEGORIE', kategoria_id)?.nazwa || (rodzaj === 'wydatek' ? 'Wydatek' : 'Przychód');
}
