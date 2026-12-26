// Formularz wpisu: dodawanie z klawiaturą kwoty i edycja.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne } from '../dane.js';
import { FILARY, filar, grosze, kwotaTxt, przelew, kierunek, czyLiczySie } from '../pieniadze.js';
import { podpowiedz, czeste } from '../transakcje.js';
import { esc, dzien, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { splata, poEdycji } from '../odroczone.js';
import { splatyOdroczone, dataTxt } from './planowane.js';
import { pytajnik } from './instrukcje.js';
import { adresPanelu, podziel } from './skrzynka.js';
import { kontoDomyslne, osobyRozliczen, dlaKogo, kafle, klasaKonta, typWpisu, kategorieDla, podkategorie, dodajWpisy, ustawStatus, druga } from './wpisy.js';

const pusty = () => ({ rodzaj: 'wydatek', kwota: '', kwota_na: '', nazwa: '', data: '', kategoria_id: null, reczna: false, konto_id: null, na_id: null, osoba_id: null, filar: null });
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
    nazwa: t.nazwa || '', data: t.data, kategoria_id: t.kategoria_id || null, reczna: !!t.kategoria_id, konto_id: t.konto_id, na_id: d?.konto_id, osoba_id: t.osoba_id || null, filar: t.filar || null };
  location.hash = '#dodaj';
}

const zKonta = () => s.konto_id || kontoDomyslne();
const kategoria = () => s.reczna ? s.kategoria_id : podpowiedz(s.nazwa, s.rodzaj, wiersze('TRANSAKCJE'), mapa('KATEGORIE'));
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
  return `<button type="button" class="d-wybrana${g ? ' k-' + esc(g.grupa) : ''}" data-akcja="wybierz"><i>${ikona(g?.ikona, 32)}</i><span><b>${esc(g?.nazwa || 'Wybierz kategorię')}</b><small>${g ? 'Dotknij, żeby zmienić kategorię' : 'Teraz wpis jest bez kategorii'}</small></span>${ikona('dol', 20)}</button>
    ${pod.length ? pasek('d-pod', wybor(pod.map(p => [p.id, p.nazwa]), id, { akcja: 'podkategoria', id: glowna }, 'Podkategoria')) : ''}`;
}
// Okno jest poza #widok, więc przerysowanie ekranu go nie zamyka.
const okno = document.getElementById('kategorie');
function wybierzKategorie() {
  const id = kategoria();
  okno.innerHTML = `<div class="naglowek"><h2 id="kat-tytul">Wybierz kategorię</h2><button type="button" class="ciemny" data-zamknij>Zamknij</button></div>
    <div class="i-tresc">${kafle(kategorieDla(s.rodzaj), znajdz('KATEGORIE', id)?.rodzic_id || id, 'kategoria')}${id ? przycisk('Bez kategorii', { wartosc: '' }) : ''}</div>`;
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
  const o = znajdz('OSOBY', s.osoba_id);
  return [o ? (s.rodzaj === 'wydatek' ? 'Pożyczka: ' : 'Oddaje: ') + o.nazwa : znajdz('KATEGORIE', kategoria())?.nazwa || 'Bez kategorii', z].join(', ');
}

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
  if (z.target.name !== 'd_nazwa' || s.rodzaj === 'przelew') return;
  document.getElementById('d-kategorie').innerHTML = kategorie();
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
    const wydatek = s.rodzaj === 'wydatek', przelewam = s.rodzaj === 'przelew', osoby = osobyRozliczen();
    const rodzaje = edytowany?.d ? [] : [['wydatek', 'Wydatek'], ['przychod', 'Przychód'], ...(edytowany ? [] : [['przelew', 'Przelew']])];
    const anulowany = edytowany && !czyLiczySie(edytowany.t);
    return `<form id="dodaj" data-akcja="zapisz" novalidate autocomplete="off">
    <div class="d-gora"><button type="button" class="kwadrat" aria-label="Zamknij" data-akcja="zamknij">${ikona('krzyzyk', 26)}</button><h1 class="${edytowany ? '' : 'tylko-czytnik'}">${edytowany ? 'Edycja' : 'Dodaj transakcję'}</h1>
      ${rodzaje.length ? wybor(rodzaje, s.rodzaj, { akcja: 'rodzaj' }, 'Rodzaj') : ''}</div>
    <div class="d-srodek">
      <div class="d-kwota">${pytajnik('dodaj')}<input id="d-kwota" name="d_kwota" inputmode="none" aria-label="Kwota" placeholder="0" maxlength="14" value="${esc(s.kwota)}"><span>${esc(waluta(zKonta()) === 'PLN' ? 'zł' : waluta(zKonta()))}</span>${adresPanelu() && wydatek && !edytowany ? `<a class="kwadrat" href="${esc(adresPanelu())}" target="_blank" rel="noopener" aria-label="Zdjęcie paragonu w panelu">${ikona('aparat', 26)}</a>` : ''}</div>
      ${wydatek && !edytowany ? pasek('d-czeste', wybor(czeste(wiersze('TRANSAKCJE'), dzien(-90)).map(c => [c.nazwa, c.nazwa]), s.nazwa, { akcja: 'sklep' }, 'Częste zakupy')) : ''}
      ${przelewam ? '' : `<div id="d-kategorie">${kategorie()}</div>`}
      ${przelewam ? '<span class="etykieta">Z konta</span>' : ''}${konta('konto', zKonta(), przelewam ? 'Z konta' : 'Konto')}
      ${wydatek && !edytowany && znajdz('KONTA', zKonta())?.splata_z ? `<small>Spłata trafi do Planowanych na ${dataTxt(new Date(Date.parse(s.data || dzien()) + 30 * 864e5).toISOString().slice(0, 10))}. Raty, inny termin i konto spłaty ustawisz w Pożyczkach.</small>` : ''}
      ${przelewam ? `<span class="etykieta">Na konto</span>${konta('na', s.na_id, 'Na konto')}${edytowany?.t.typ === 'wydatek' ? '<small>To kieszonkowe: w budżecie liczy się raz, jako Twój wydatek.</small>' : edytowany?.t.typ === 'pozyczka-udzielona' ? '<small>To zakup dziecka z pieniędzy rodzica: obniża saldo dziecka i czeka na oddanie, a do budżetu nie wchodzi.</small>' : `<small>Przelew między swoimi kontami, także zasilenie karty krypto, nie jest wydatkiem.</small>${przelacznik('To oszczędności, licz jako odłożone', s.filar === 'majatek', { akcja: 'odkladam' })}`}` : ''}
      ${dwieWaluty() ? `<label for="d-na">Ile dotarło (${esc(waluta(s.na_id))})</label><input id="d-na" name="d_kwota_na" inputmode="decimal" value="${esc(s.kwota_na)}">` : ''}
      ${!przelewam && osoby.length ? pasek('d-osoby', wybor(osoby.map(o => [o.id, wydatek ? dlaKogo(o) : 'Oddaje: ' + o.nazwa]), s.osoba_id, { akcja: 'osoba' }, wydatek ? 'Zakup za kogoś' : 'Zwrot pożyczki')) : ''}
      ${wydatek && edytowany && !s.osoba_id && kategoria() ? `<span class="etykieta">Grupa w budżecie, tylko dla tego wpisu</span>${wybor(Object.entries(FILARY), filar({ typ: 'wydatek', filar: s.filar, kategoria_id: kategoria() }, mapa('KATEGORIE')), { akcja: 'filar' }, 'Grupa w budżecie')}` : ''}
      ${s.osoba_id && !przelewam && !edytowany?.t.planowana_id ? '<small>To rozliczenie, więc nie wejdzie do budżetu 50/30/20.</small>' : ''}
      <div class="d-pola"><input name="d_nazwa" aria-label="Nazwa" placeholder="Nazwa, niekonieczna" maxlength="120" value="${esc(s.nazwa)}"><input name="d_data" type="date" aria-label="Data" max="${dzien()}" value="${esc(s.data || dzien())}"></div>
      ${edytowany ? przycisk(anulowany ? 'Przywróć wpis' : 'Anuluj wpis', { akcja: 'status' }) : ''}
      ${edytowany && !anulowany && !edytowany.d && !edytowany.t.planowana_id && waluta(edytowany.t.konto_id) === 'PLN' ? przycisk('Podziel na części', { akcja: 'podziel' }) : ''}
      <a class="link" href="#zgloszenia">Zgłoś problem albo pomysł</a>
    </div>
    <div class="d-dol"><div class="klawisze">${KLAWISZE.map(k => `<button type="button" data-klawisz="${k}"${k === '⌫' ? ' aria-label="Usuń cyfrę"' : k === ',' ? ' aria-label="Przecinek"' : ''}>${k}</button>`).join('')}</div>
      <button class="glowny d-zapisz"><span>${edytowany ? 'Zapisz zmiany' : 'Zapisz'}</span><small id="d-razem">${esc(podsumowanie())}</small></button></div></form>`;
  },
  akcje: {
    zamknij,
    rodzaj(el) { s.rodzaj = el.dataset.wartosc; s.kategoria_id = null; s.reczna = false; s.osoba_id = s.filar = null; },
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
    odkladam() { s.filar = s.filar ? null : 'majatek'; },
    filar(el) { s.filar = el.dataset.wartosc; },
    podziel() { podziel(edytowany.t.id); },
    async status() { await ustawStatus([edytowany.t.id], czyLiczySie(edytowany.t) ? 'anulowana' : 'zapisana'); zamknij(); },
    async zapisz() {
      const kwota = grosze(s.kwota), data = s.data || dzien(), konto_id = zKonta();
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (data > dzien()) throw new Error('Ta data jest w przyszłości. Wybierz dzisiejszą albo wcześniejszą.');
      if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      if (s.rodzaj === 'przelew') {
        if (!s.na_id) throw new Error('Wybierz konto, na które idą pieniądze.');
        const kwotaNa = dwieWaluty() ? grosze(s.kwota_na) : kwota;
        const strony = przelew({ z: konto_id, na: s.na_id, kwota, kwotaNa, data, nazwa: s.nazwa.trim() || undefined });
        if (s.filar || edytowany?.t.filar) strony[0].filar = s.filar;
        if (edytowany) await popraw(strony.map(({ id, id_pary, status, typ, ...pola }, i) => [i ? edytowany.d : edytowany.t, pola]));
        else if (znajdz('KONTA', s.na_id)?.splata_z && !dwieWaluty()) {
          const { wpisy, inne } = splata({ z: konto_id, na: s.na_id, kwota, data, nazwa: strony[0].nazwa }, splatyOdroczone(s.na_id));
          await dodajWpisy(wpisy, inne, `Zapisano spłatę: ${kwotaTxt(kwota)}`);
        } else await dodajWpisy(strony);
      } else {
        const kategoria_id = kategoria(), { rodzaj, osoba_id } = s, t = edytowany?.t;
        // Wpis z importu może mieć typ, którego ten formularz nie nadaje. Zostaje, dopóki nie zmienisz rodzaju ani osoby.
        const typ = t && (t.osoba_id || null) === osoba_id && (kierunek(t.typ) < 0) === (rodzaj === 'wydatek') ? t.typ : typWpisu(rodzaj, osoba_id);
        // Wyjątek zapisujemy tylko wtedy, gdy różni się od grupy kategorii.
        const wyjatek = typ === 'wydatek' && s.filar !== filar({ typ, kategoria_id }, mapa('KATEGORIE')) ? s.filar : null;
        const pola = { typ, kwota, data, konto_id, kategoria_id, osoba_id, nazwa: s.nazwa.trim() || nazwaZastepcza(rodzaj, osoba_id, kategoria_id), ...(wyjatek || t?.filar ? { filar: wyjatek } : {}) };
        if (t) {
          const e = poEdycji(t, pola, { transakcje: wiersze('TRANSAKCJE'), planowane: wiersze('PLANOWANE'), konta: mapa('KONTA'), otwarte: t.splata_id ? splatyOdroczone(t.konto_id) : [] });
          await popraw([[t, e.pola]], e.inne, e.uwaga);
        }
        else await dodajWpisy([pola]);
      }
      zamknij();
    },
  },
};

export function nazwaZastepcza(rodzaj, osoba_id, kategoria_id) {
  const o = znajdz('OSOBY', osoba_id);
  return o && rodzaj === 'wydatek' ? dlaKogo(o) : o ? 'Oddaje: ' + o.nazwa : znajdz('KATEGORIE', kategoria_id)?.nazwa || (rodzaj === 'wydatek' ? 'Wydatek' : 'Przychód');
}
