// Limity 50/30/20, limity kategorii i podsumowanie miesiąca.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, mapa, kursy, kto } from '../dane.js';
import { FILARY, grosze, kwotaTxt, rozliczenie } from '../pieniadze.js';
import { budzet, sasiedni } from '../budzet.js';
import { kontaZMonetami } from '../majatek.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { osobyRozliczen } from './wpisy.js';
import { otwarte } from './planowane.js';
import { pokaz, nazwaMiesiaca } from './transakcje.js';
import { PODZIAL } from './ustawienia.js';

const teraz = () => dzien().slice(0, 7);
let wybrany = null, otwarta = null, wszystkie = false, zmianaDochodu = false; // wybrany: null to bieżący miesiąc
addEventListener('hashchange', () => { wybrany = otwarta = null; wszystkie = zmianaDochodu = false; });

const policz = m => budzet(m, { transakcje: wiersze('TRANSAKCJE'), otwarte: otwarte(), kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), podzial: ustawienie('podzial', PODZIAL), dochod: ustawienie('budzet_dochod', null), dzis: dzien(), kursy: kursy(), operacje: wiersze('KRYPTO_OPERACJE'), gieldy: kontaZMonetami(wiersze('KRYPTO_OPERACJE')) });
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');

const miara = (wydane, limit, klasa) => `<progress class="${klasa}" aria-hidden="true" max="${limit || 1}" value="${limit ? Math.min(wydane, limit) : 0}"></progress>`;

/** Nagłówek, pasek i opis jednego filaru. */
function filarHtml(f, b) {
  const { wydane, limit, plan } = b.filary[f], roznica = limit - wydane, majatek = f === 'majatek', ponad = roznica < 0 && !majatek;
  const stan = !limit ? '' : majatek ? (roznica > 0 ? 'do odłożenia ' + kwotaTxt(roznica) : 'cel osiągnięty') : (ponad ? 'ponad limit ' : 'zostało ') + kwotaTxt(Math.abs(roznica));
  const opis = limit ? `${kwotaTxt(wydane)} z ${kwotaTxt(limit)}, czyli ${Math.round(wydane / b.podstawa * 100)}% dochodu` : (majatek ? 'Odłożone ' : 'Wydane ') + kwotaTxt(wydane);
  const brakuje = !majatek && limit && !ponad && plan > roznica;
  return `<div class="filar"><div class="naglowek"><h2 class="k-${f}">${FILARY[f]} <span class="cichy">${ustawienie('podzial', PODZIAL)[f]}%</span></h2><b${ponad ? ' class="uwaga"' : ''}>${stan}</b></div>
    ${miara(wydane, limit, ponad ? 'uwaga' : 'k-' + f)}<small>${opis}</small>
    ${plan ? `<small${brakuje ? ' class="uwaga"' : ''}>W planie do zapłaty jeszcze ${kwotaTxt(plan)}${brakuje ? `, zabraknie ${kwotaTxt(plan - roznica)}` : ''}</small>` : ''}</div>`;
}

const ZBIORCZE = { raty: ['Raty pożyczek', 'dlon', 'pozyczki'], przelewy: ['Przelewy na oszczędności', 'przelew', 'przelewy'] };
function kategoria(id, kwota, f) {
  if (id === 'bez') return `<div class="rzad"><span class="opis"><b>Bez kategorii</b></span><strong>${kwotaTxt(kwota)}</strong></div>`;
  if (id === 'monety') return `<a class="rzad" href="#krypto"><span class="znak k-${f}">${ikona('wzrost')}</span><span class="opis"><b>Zakupy na długi termin</b><small>Monety z terminem długoterminowym</small></span><strong>${kwotaTxt(kwota)}</strong>${ikona('prawo', 20)}</a>`;
  if (id in ZBIORCZE) {
    const [nazwa, znak, rodzaj] = ZBIORCZE[id];
    return `<button type="button" class="rzad" data-akcja="wpisy" data-rodzaj="${rodzaj}"><span class="znak k-${f}">${ikona(znak)}</span><span class="opis"><b>${nazwa}</b></span><strong>${kwotaTxt(kwota)}</strong>${ikona('prawo', 20)}</button>`;
  }
  // Wpis przeniesiony do innego filaru nie obciąża limitu swojej kategorii.
  const k = znajdz('KATEGORIE', id), limit = k.grupa === f && f !== 'majatek' ? k.kwota_limitu : null, on = otwarta === f + id, ponad = limit && kwota > limit;
  const opis = limit ? `<small${ponad ? ' class="uwaga"' : ''}>${ponad ? 'Ponad limit ' + kwotaTxt(kwota - limit) : `Zostało ${kwotaTxt(limit - kwota)} z ${kwotaTxt(limit)}`}</small>${miara(kwota, limit, ponad ? 'uwaga' : 'k-' + f)}` : '';
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(f + id)}">
    <span class="znak k-${f}">${ikona(k.ikona)}</span><span class="opis"><b>${esc(k.nazwa)}</b>${opis}</span><strong>${kwotaTxt(kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${k.grupa === f && f !== 'majatek' ? `<form data-akcja="limit" data-id="${esc(id)}" novalidate autocomplete="off"><label for="b-limit">Limit na miesiąc</label><div class="obok"><input id="b-limit" name="b_limit" inputmode="decimal" placeholder="bez limitu" value="${limit ? naTekst(limit) : ''}"><button class="ciemny">Zapisz</button></div></form>` : ''}
    <div class="obok">${przycisk('Pokaż wpisy', { akcja: 'wpisy', id })}</div></div>` : ''}</div>`;
}

function kategorie(f, b) {
  const kwoty = new Map(b.filary[f].kategorie);
  for (const k of wiersze('KATEGORIE')) if (!k.rodzic_id && k.grupa === f && !kwoty.has(k.id) && (k.kwota_limitu || (wszystkie && !k.ukryta))) kwoty.set(k.id, 0);
  return [...kwoty].sort((a, c) => c[1] - a[1]).map(([id, kwota]) => kategoria(id, kwota, f)).join('');
}

function podsumowanie(b, m) {
  const pop = sasiedni(m, -1), p = policz(pop), jest = p.wplywy || p.wydatki || p.odlozone || p.naPozniej;
  const zostalo = x => x.wplywy - x.wydatki - x.odlozone - x.naPozniej;
  const rzad = (nazwa, f) => `<div class="rzad"><span class="opis"><b>${nazwa}</b>${jest ? `<small>${esc(nazwaMiesiaca(pop))}: ${kwotaTxt(f(p))}</small>` : ''}</span><strong${f(b) < 0 ? ' class="uwaga"' : ''}>${kwotaTxt(f(b))}</strong></div>`;
  return `<section class="karta lista"><div class="naglowek"><h2>Podsumowanie miesiąca</h2></div>
    ${rzad('Wpływy', x => x.wplywy)}${rzad('Wydatki', x => x.wydatki)}${rzad('Odłożone do Majątku', x => x.odlozone)}${b.naPozniej || p.naPozniej ? rzad('Odłożone na później, poza Majątkiem', x => x.naPozniej) : ''}${rzad('Zostało z wpływów', zostalo)}</section>`;
}

function dochod(b) {
  const staly = ustawienie('budzet_dochod', null);
  const opis = staly ? 'Stała kwota, taka sama w każdym miesiącu.' : b.podstawa ? `Wpłynęło ${kwotaTxt(b.wplywy)}${b.oczekiwane ? `, w planie jeszcze ${kwotaTxt(b.oczekiwane)}` : ''}.` : 'W tym miesiącu nie ma wpływów, więc nie da się policzyć limitów. Dodaj wypłatę w Planowanych albo ustaw stały dochód.';
  return `<section class="karta"><div class="naglowek"><h2>Dochód do podziału</h2><strong>${kwotaTxt(b.podstawa)}</strong></div><p class="cichy">${opis}</p>
    ${!kto.admin ? '' : zmianaDochodu ? `<form data-akcja="dochod" novalidate autocomplete="off"><label for="b-dochod">Stały dochód miesięczny</label><div class="obok"><input id="b-dochod" name="b_dochod" inputmode="decimal" placeholder="puste: licz z wpływów" value="${staly ? naTekst(staly) : ''}"><button class="glowny">Zapisz</button>${przycisk('Anuluj', { akcja: 'zmienDochod' })}</div><small>Tę kwotę zobaczy też druga osoba w aplikacji.</small></form>`
    : `<div class="obok">${przycisk(staly ? 'Zmień stały dochód' : 'Ustaw stały dochód', { akcja: 'zmienDochod' })}<a class="ciemny" href="#ustawienia">Zmień podział</a></div>`}</section>`;
}

/** Trzy paski na Start. Bez dochodu nie ma limitów, więc nie ma też karty. */
export function kartaBudzetu() {
  const b = policz(teraz());
  return b.podstawa ? `<section class="karta"><div class="naglowek"><h2>Budżet na ${esc(nazwaMiesiaca(teraz()))}</h2><a href="#budzet">Szczegóły</a></div>${Object.keys(FILARY).map(f => filarHtml(f, b)).join('')}</section>` : '';
}

export const ekran = {
  tytul: 'Budżet',
  render() {
    const m = wybrany || teraz(), b = policz(m);
    const pozyczki = wiersze('TRANSAKCJE').filter(t => (znajdz('KONTA', t.konto_id)?.waluta || 'PLN') === 'PLN');
    const winni = osobyRozliczen().map(o => [o.nazwa, rozliczenie(o.id, pozyczki).oddaje]).filter(([, kwota]) => kwota);
    return `<div class="miesiac"><button type="button" class="kwadrat ciemny" aria-label="Poprzedni miesiąc" data-akcja="miesiac" data-o="-1">${ikona('wstecz')}</button><h2 role="status">${esc(nazwaMiesiaca(m))}</h2>
      <button type="button" class="kwadrat ciemny" aria-label="Następny miesiąc" data-akcja="miesiac" data-o="1"${m >= teraz() ? ' disabled' : ''}>${ikona('prawo')}</button></div>
    ${b.podstawa ? '' : dochod(b)}
    ${b.bezKategorii ? `<section class="karta"><p class="uwaga">Wydatki bez kategorii: ${kwotaTxt(b.bezKategorii)}. Nie wchodzą do żadnego limitu.</p><div class="obok">${przycisk('Uzupełnij kategorie', { akcja: 'wpisy', rodzaj: 'bez' })}</div></section>` : ''}
    <div class="siatka">${Object.keys(FILARY).map(f => `<section class="karta">${filarHtml(f, b)}<div>${kategorie(f, b)}</div></section>`).join('')}</div>
    <div class="obok">${przycisk(wszystkie ? 'Ukryj kategorie bez wydatków' : 'Pokaż wszystkie kategorie', { akcja: 'wszystkie' })}</div>
    <div class="siatka">${podsumowanie(b, m)}${b.podstawa ? dochod(b) : ''}
    ${winni.length ? `<section class="karta lista"><div class="naglowek"><h2>Poza budżetem</h2><a href="#pozyczki">Pożyczki</a></div>${winni.map(([n, kwota]) => `<div class="rzad"><span class="opis"><b>${esc(n)}</b><small>Do oddania Tobie</small></span><strong class="uwaga">${kwotaTxt(kwota)}</strong></div>`).join('')}</section>` : ''}</div>
    ${b.inneWaluty ? `<p class="cichy">Wpisy w walutach bez kursu, których tu nie ma: ${b.inneWaluty}.</p>` : ''}${kto.admin ? '' : '<p class="cichy">Liczone tylko z kont, które widzisz.</p>'}`;
  },
  akcje: {
    miesiac(el) { const m = sasiedni(wybrany || teraz(), Number(el.dataset.o)); wybrany = m >= teraz() ? null : m; },
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; },
    wszystkie() { wszystkie = !wszystkie; },
    wpisy(el) { pokaz({ miesiac: wybrany || teraz(), rodzaj: el.dataset.rodzaj || 'wydatki', kategoria: el.dataset.id || '' }); },
    zmienDochod() { zmianaDochodu = !zmianaDochodu; },
    async limit(form) {
      const kwota_limitu = kwotaLubPusto(form.b_limit.value), k = znajdz('KATEGORIE', form.dataset.id);
      const { cofnij } = await zapisz([{ tabela: 'KATEGORIE', id: k.id, pola: { kwota_limitu } }]);
      form.reset();
      otwarta = null;
      komunikat(kwota_limitu ? `${k.nazwa}: limit ${kwotaTxt(kwota_limitu)} na miesiąc` : `${k.nazwa}: bez limitu`, cofnij);
    },
    async dochod(form) {
      const kwota = kwotaLubPusto(form.b_dochod.value), { cofnij } = await zapiszUstawienie('budzet_dochod', kwota);
      form.reset();
      zmianaDochodu = false;
      komunikat(kwota ? 'Stały dochód: ' + kwotaTxt(kwota) : 'Dochód liczy się z wpływów', cofnij);
    },
  },
};
function kwotaLubPusto(tekst) {
  if (!tekst.trim()) return null;
  const g = grosze(tekst);
  if (!(g > 0)) throw new Error('Wpisz kwotę większą od zera albo zostaw puste pole.');
  return g;
}
