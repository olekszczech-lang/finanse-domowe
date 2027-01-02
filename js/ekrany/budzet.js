// Limity 50/30/20, limity kategorii, podsumowanie miesiąca i porównanie planu z wydatkami.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, mapa, kursy, kto } from '../dane.js';
import { FILARY, grosze, kwotaTxt, rozliczenie } from '../pieniadze.js';
import { budzet, sasiedni } from '../budzet.js';
import { czesteKonto, historia, limitW, pierwszyMiesiac, ponadLimit, propozycje, raport, srednia, stanLimitow, wezly } from '../limity.js';
import { kontaZMonetami } from '../majatek.js';
import { dodajDni } from '../planowane.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kontoDomyslne, osobyRozliczen, podkategorie } from './wpisy.js';
import { otwarte, daneLimitow, pieniadzePodReka } from './planowane.js';
import { pokaz, nazwaMiesiaca } from './transakcje.js';
import { staleWKategorii } from './skrzynka.js';
import { PODZIAL } from './ustawienia.js';

const teraz = () => dzien().slice(0, 7);
let wybrany = null, otwarta = null, wszystkie = false, zmianaDochodu = false; // wybrany: null to bieżący miesiąc
let widok = '', pod = null, podpowiedzi = false; // widok: '' | 'raport'; pod: podkategoria, której limit jest otwarty
addEventListener('hashchange', () => { wybrany = otwarta = pod = null; wszystkie = zmianaDochodu = podpowiedzi = false; widok = ''; });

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
  const k = znajdz('KATEGORIE', id), zLimitem = k.grupa === f && f !== 'majatek', limit = zLimitem ? ileLimitu(k) : 0, on = otwarta === f + id, ponad = limit && kwota > limit;
  const opis = limit ? `${stanTxt(limit, kwota)}${miara(kwota, limit, ponad ? 'uwaga' : 'k-' + f)}`
    : zLimitem ? podkategorie(id).filter(ileLimitu).map(p => stanTxt(ileLimitu(p), dane.wezly.get(p.id)?.wydane || 0, p.nazwa + ': ')).join('') : '';
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(f + id)}">
    <span class="znak k-${f}">${ikona(k.ikona)}</span><span class="opis"><b>${esc(k.nazwa)}</b>${opis}</span><strong>${kwotaTxt(kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${zLimitem ? limityKategorii(k) : ''}
    <div class="obok">${przycisk('Pokaż wpisy', { akcja: 'wpisy', id })}</div></div>` : ''}</div>`;
}

function kategorie(f, b) {
  const kwoty = new Map(b.filary[f].kategorie);
  for (const k of wiersze('KATEGORIE')) if (!k.rodzic_id && k.grupa === f && !kwoty.has(k.id) && ((f !== 'majatek' && [k, ...podkategorie(k.id)].some(ileLimitu)) || (wszystkie && !k.ukryta))) kwoty.set(k.id, 0);
  return [...kwoty].sort((a, c) => c[1] - a[1]).map(([id, kwota]) => kategoria(id, kwota, f)).join('');
}

// ---------- limity ----------

let dane = null; // dane dla limity.js i węzły pokazanego miesiąca, liczone raz na rysowanie
function przygotuj(m) {
  const d = daneLimitow(dodajDni(sasiedni(teraz(), 1) + '-01', -1));
  dane = { ...d, miesiac: m, wezly: wezly(m, d) };
}
const ileLimitu = k => limitW(k, dane.miesiac, dane.limity).kwota;
const stanTxt = (limit, kwota, przed = '') => `<small${kwota > limit ? ' class="uwaga"' : ''}>${esc(przed)}${kwota > limit ? `${przed ? 'p' : 'P'}onad limit ${kwotaTxt(kwota - limit)}` : `${przed ? 'z' : 'Z'}ostało ${kwotaTxt(limit - kwota)} z ${kwotaTxt(limit)}`}</small>`;
const kontaLimitow = () => pieniadzePodReka().konta.map(x => x.k);
/** Konto, z którego limit pójdzie w Planowanych: najczęstsze w tej kategorii z ostatnich trzech miesięcy. */
const kontoLimitu = id => czesteKonto(id, sasiedni(teraz(), -3) + '-01', new Set(kontaLimitow().map(k => k.id)), dane) || kontoDomyslne();

/** Cała kategoria albo jedna podkategoria naraz, więc pole limitu jest na ekranie tylko raz. */
function limityKategorii(k) {
  if (dane.miesiac !== teraz()) return '<small>Limity zmienisz w bieżącym miesiącu. Wcześniejsze miesiące pamiętają swoje.</small>';
  const lista = podkategorie(k.id), wybrana = lista.find(p => p.id === pod) || k, suma = lista.reduce((s, p) => s + ileLimitu(p), 0), caly = ileLimitu(k);
  return `${lista.length ? wybor([['', 'Cała kategoria'], ...lista.map(p => [p.id, p.nazwa + (ileLimitu(p) ? ' ✓' : '')])], wybrana === k ? '' : pod, { akcja: 'pod' }, 'Czego dotyczy limit') : ''}
    ${formularzLimitu(wybrana, ileLimitu(wybrana))}
    ${caly && suma ? `<small${suma > caly ? ' class="uwaga"' : ''}>Limity podkategorii dają razem ${kwotaTxt(suma)}${suma > caly ? ', więcej niż limit całej kategorii' : ''}. W Planowanych liczy się limit całej kategorii.</small>` : ''}`;
}
function formularzLimitu(k, limit) {
  const h = historia(teraz(), dane), ile = srednia(k.id, h), stan = stanLimitow(teraz(), dane).find(x => x.k.id === k.id), konta = kontaLimitow(), stale = staleWKategorii(k.id);
  const konto_id = [limitW(k, teraz(), dane.limity).konto_id, kontoLimitu(k.id)].find(id => konta.some(x => x.id === id));
  return `<form data-akcja="limit" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa">
      <div><label for="b-limit">Limit na miesiąc: ${esc(k.nazwa)}</label><input id="b-limit" name="${esc('b_limit_' + k.id)}" inputmode="decimal" placeholder="bez limitu" value="${limit ? naTekst(limit) : ''}"></div>
      <div><label for="b-konto">Z którego konta płacisz</label><select id="b-konto" name="b_konto">${konta.map(x => `<option value="${esc(x.id)}"${x.id === konto_id ? ' selected' : ''}>${esc(x.nazwa)}</option>`).join('')}</select></div></div>
      ${h.length ? `<small>Wydane: ${h.map(x => `${esc(nazwaMiesiaca(x.miesiac))} ${kwotaTxt(x.wezly.get(k.id)?.wydane || 0)}`).join(', ')}.</small>` : ''}
      ${stale.kwota ? `<small>W tym stałe zakupy z Panelu: ok. ${kwotaTxt(stale.kwota)} na miesiąc (${esc(stale.nazwy.join(', '))}).</small>` : ''}
      ${stan?.otwarte ? `<small>Płatności z Planowanych zajmą z tego limitu jeszcze ${kwotaTxt(stan.otwarte)}, więc na zakupy zostaje ${kwotaTxt(stan.zostalo)}.</small>` : ''}
      <div class="obok"><button class="ciemny">Zapisz</button>${ile && ile !== limit ? przycisk(`Ustaw średnią: ${kwotaTxt(ile)}`, { akcja: 'srednia', kwota: ile }) : ''}</div></form>`;
}
function kartaPropozycji() {
  const lista = propozycje(teraz(), dane, historia(teraz(), dane));
  return `<section class="karta lista"><div class="naglowek"><h2>Limity z historii</h2></div><p class="cichy">Średnia z trzech ostatnich pełnych miesięcy, zaokrąglona w górę do 10 zł. Kwotę, konto i podkategorie zmienisz potem w kategorii.</p>
    ${lista.map(({ k, kwota }) => `<div class="rzad"><span class="znak k-${esc(k.grupa)}">${ikona(k.ikona)}</span><span class="opis"><b>${esc(k.nazwa)}</b><small>${kwotaTxt(kwota)} na miesiąc</small></span><button type="button" class="ciemny" aria-label="${esc(`Ustaw limit: ${k.nazwa}, ${kwotaTxt(kwota)}`)}" data-akcja="propozycja" data-id="${esc(k.id)}">Ustaw</button></div>`).join('') || '<p class="pusto">Nie ma już kategorii z regularnymi zakupami i bez limitu.</p>'}
    ${lista.length > 1 ? `<div class="obok">${przycisk('Ustaw wszystkie', { akcja: 'propozycja' })}</div>` : ''}</section>`;
}
/** Limit działa od bieżącego miesiąca aż do następnej zmiany. */
const wierszLimitu = (id, kwota, z_konta_id) => ({ tabela: 'LIMITY', id: `${id}:${teraz()}`, pola: { kategoria_id: id, od: teraz(), kwota, z_konta_id: z_konta_id || null, status: 'zapisana' }, gdyCofniete: { status: 'anulowana' } });
async function zapiszLimit(form, kwota) {
  const k = znajdz('KATEGORIE', form.dataset.id), { cofnij } = await zapisz([wierszLimitu(k.id, kwota, form.b_konto.value)]);
  form.reset();
  komunikat(kwota ? `${k.nazwa}: limit ${kwotaTxt(kwota)} na miesiąc` : `${k.nazwa}: bez limitu`, cofnij);
}

// ---------- plan a rzeczywistość ----------

const NAZWY = { raty: 'Raty pożyczek', bez: 'Bez kategorii', inne: 'Wpisy z inną grupą budżetu' };
const roznicaTxt = r => (r < 0 ? '+' : r ? '−' : '') + kwotaTxt(Math.abs(r));
function porownanie({ id, plan, wydane, limit, pod: podrzedne }, podrzedny) {
  const k = znajdz('KATEGORIE', id), r = plan - wydane, klasa = k ? 'k-' + (k.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k).grupa : '';
  return `<div class="rzad${podrzedny ? ' subkonto' : ''}">${podrzedny ? '' : `<span class="znak ${esc(klasa)}">${ikona(k?.ikona || (id === 'raty' ? 'dlon' : 'metka'))}</span>`}<span class="opis"><b>${esc(k?.nazwa || NAZWY[id])}</b>
    <small>${plan ? `${limit ? 'Limit' : 'Plan'} ${kwotaTxt(plan)}, wydane ${kwotaTxt(wydane)}` : 'Bez planu'}</small>${plan ? miara(wydane, plan, r < 0 ? 'uwaga' : klasa) : ''}</span><strong${plan && r < 0 ? ' class="uwaga"' : ''}>${plan ? roznicaTxt(r) : kwotaTxt(wydane)}</strong></div>${podrzedne.map(x => porownanie(x, true)).join('')}`;
}
function raportHtml(m) {
  const od = pierwszyMiesiac(dane.limity), miesiace = [];
  if (!od) return `<section class="karta"><p class="pusto">Rejestr zacznie się od miesiąca, w którym ustawisz pierwszy limit.</p></section>${przycisk('Podpowiedz limity z historii', { akcja: 'podpowiedzi' }, 'glowny')}`;
  for (let x = teraz(); x >= od && miesiace.length < 24; x = sasiedni(x, -1)) miesiace.push(x);
  const rzad = (nazwa, kwota, klasa = '') => `<div class="rzad"><span class="opis"><b>${nazwa}</b></span><strong class="${klasa}">${kwotaTxt(kwota)}</strong></div>`;
  const r = m >= od && raport(m, dane), rejestr = miesiace.map(x => {
    const y = raport(x, dane), ponad = ponadLimit(y);
    return `<button type="button" class="rzad"${x === m ? ' aria-current="true"' : ''} data-akcja="doMiesiaca" data-id="${x}"><span class="opis"><b>${esc(nazwaMiesiaca(x))}</b><small>Plan ${kwotaTxt(y.plan)}, wydane ${kwotaTxt(y.wydane)}${x === teraz() ? ', miesiąc trwa' : ''}</small>${ponad.length ? `<small class="uwaga">Ponad limit: ${esc(ponad.map(p => znajdz('KATEGORIE', p.id).nazwa).join(', '))}</small>` : ''}</span><strong${y.wydane > y.plan ? ' class="uwaga"' : ''}>${roznicaTxt(y.plan - y.wydane)}</strong>${ikona('prawo', 20)}</button>`;
  });
  return `${r ? `<div class="siatka"><section class="karta lista"><div class="naglowek"><h2>${m === teraz() ? 'Dotąd w tym miesiącu' : 'Cały miesiąc'}</h2></div>
      ${rzad('Plan', r.plan)}${rzad('Wydane', r.wydane)}${r.wydane > r.plan ? rzad('Więcej niż w planie', r.wydane - r.plan, 'uwaga') : rzad(m === teraz() ? 'Zostało z planu' : 'Mniej niż w planie', r.plan - r.wydane)}${r.pozaPlanem ? rzad('Wydane w kategoriach bez planu', r.pozaPlanem) : ''}</section>
    <section class="karta lista"><div class="naglowek"><h2>Rejestr miesięcy</h2></div>${rejestr.join('')}</section>
    <section class="karta lista"><div class="naglowek"><h2>Kategorie</h2></div><p class="cichy">Po prawej różnica: plus to więcej niż w planie, minus to mniej.</p>${r.wiersze.map(x => porownanie(x)).join('') || '<p class="pusto">Nie ma jeszcze planu ani wydatków.</p>'}</section></div>`
    : `<section class="karta lista"><p class="pusto">Wtedy nie było jeszcze limitów, więc nie ma czego porównać.</p>${rejestr.join('')}</section>`}`;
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
    przygotuj(m);
    const gora = `<div class="miesiac"><button type="button" class="kwadrat ciemny" aria-label="Poprzedni miesiąc" data-akcja="miesiac" data-o="-1">${ikona('wstecz')}</button><h2 role="status">${esc(nazwaMiesiaca(m))}</h2>
      <button type="button" class="kwadrat ciemny" aria-label="Następny miesiąc" data-akcja="miesiac" data-o="1"${m >= teraz() ? ' disabled' : ''}>${ikona('prawo')}</button></div>
    ${wybor([['', 'Budżet'], ['raport', 'Plan a rzeczywistość']], widok, { akcja: 'widok' }, 'Widok')}`;
    if (widok === 'raport') return gora + raportHtml(m);
    return `${gora}${b.podstawa ? '' : dochod(b)}
    ${b.bezKategorii ? `<section class="karta"><p class="uwaga">Wydatki bez kategorii: ${kwotaTxt(b.bezKategorii)}. Nie wchodzą do żadnego limitu.</p><div class="obok">${przycisk('Uzupełnij kategorie', { akcja: 'wpisy', rodzaj: 'bez' })}</div></section>` : ''}
    <div class="siatka">${Object.keys(FILARY).map(f => `<section class="karta">${filarHtml(f, b)}<div>${kategorie(f, b)}</div></section>`).join('')}</div>
    <div class="obok">${przycisk(wszystkie ? 'Ukryj kategorie bez wydatków' : 'Pokaż wszystkie kategorie', { akcja: 'wszystkie' })}${m === teraz() ? przycisk(podpowiedzi ? 'Ukryj podpowiedzi' : 'Podpowiedz limity z historii', { akcja: 'podpowiedzi' }) : ''}</div>${podpowiedzi && m === teraz() ? kartaPropozycji() : ''}
    <div class="siatka">${podsumowanie(b, m)}${b.podstawa ? dochod(b) : ''}
    ${winni.length ? `<section class="karta lista"><div class="naglowek"><h2>Poza budżetem</h2><a href="#pozyczki">Pożyczki</a></div>${winni.map(([n, kwota]) => `<div class="rzad"><span class="opis"><b>${esc(n)}</b><small>Do oddania Tobie</small></span><strong class="uwaga">${kwotaTxt(kwota)}</strong></div>`).join('')}</section>` : ''}</div>
    ${b.inneWaluty ? `<p class="cichy">Wpisy w walutach bez kursu, których tu nie ma: ${b.inneWaluty}.</p>` : ''}${kto.admin ? '' : '<p class="cichy">Liczone tylko z kont, które widzisz.</p>'}`;
  },
  akcje: {
    miesiac(el) { const m = sasiedni(wybrany || teraz(), Number(el.dataset.o)); wybrany = m >= teraz() ? null : m; },
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; pod = null; },
    pod(el) { pod = el.dataset.wartosc || null; },
    widok(el) { widok = el.dataset.wartosc; },
    doMiesiaca(el) { wybrany = el.dataset.id === teraz() ? null : el.dataset.id; scrollTo(0, 0); },
    podpowiedzi() { podpowiedzi = !podpowiedzi || widok === 'raport'; if (widok) wybrany = null; widok = ''; },
    wszystkie() { wszystkie = !wszystkie; },
    wpisy(el) { pokaz({ miesiac: wybrany || teraz(), rodzaj: el.dataset.rodzaj || 'wydatki', kategoria: el.dataset.id || '' }); },
    zmienDochod() { zmianaDochodu = !zmianaDochodu; },
    async limit(form) { await zapiszLimit(form, kwotaLubPusto(form['b_limit_' + form.dataset.id].value)); },
    async srednia(el) { await zapiszLimit(el.form, Number(el.dataset.kwota)); },
    async propozycja(el) {
      const lista = propozycje(teraz(), dane, historia(teraz(), dane)).filter(x => !el.dataset.id || x.k.id === el.dataset.id);
      if (!lista.length) return;
      const { cofnij } = await zapisz(lista.map(({ k, kwota }) => wierszLimitu(k.id, kwota, kontoLimitu(k.id))));
      komunikat(lista.length > 1 ? 'Ustawione limity: ' + lista.length : `${lista[0].k.nazwa}: limit ${kwotaTxt(lista[0].kwota)} na miesiąc`, cofnij);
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
