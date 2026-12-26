// Cashflow, wydatki, wpływy i plan na wykresach. Liczby bierze z analiza.js, więc zgadzają się z Budżetem.
import { wiersze, znajdz, mapa, doWydania, saldoKonta, kursy, kto } from '../dane.js';
import { FILARY, kwotaTxt } from '../pieniadze.js';
import { analiza, analizaPlanu, idKategoriiPlanu, potrzebyKont, poprzedni, podzialka } from '../analiza.js';
import { sasiedni } from '../budzet.js';
import { dodajDni, ileDni, czyWplyw } from '../planowane.js';
import { poKolei } from '../transakcje.js';
import { esc, dzien, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { wpis, nazwaDnia, kropka } from './wpisy.js';
import { edytuj } from './dodaj.js';
import { otwarte, dataTxt } from './planowane.js';
import { pokaz, nazwaMiesiaca, zakresTxt } from './transakcje.js';

const OKRESY = [['miesiac', 'Ten miesiąc'], ['poprzedni', 'Poprzedni miesiąc'], ['3', '3 miesiące'], ['6', '6 miesięcy'], ['12', '12 miesięcy'], ['rok', 'Ten rok'], ['wszystko', 'Od początku'], ['wlasny', 'Własny okres']];
const OKRESY_PLANU = [['30', '30 dni'], ['91', '3 miesiące'], ['182', '6 miesięcy'], ['365', '12 miesięcy']];
const FILARY_WYDATKOW = [['potrzeby', FILARY.potrzeby, 'k-potrzeby'], ['zachcianki', FILARY.zachcianki, 'k-zachcianki'], ['bez', 'Bez kategorii', 'k-bez']];
const OBIE_STRONY = [['wplywy', 'Wpływy', 'k-przychod'], ['wydatki', 'Wydatki', 'k-bez']];
const STRONY = { wydatki: ['Wydatki', 'wydatków', 'Gdzie wydajesz najwięcej', 'wydatki'], wplywy: ['Wpływy', 'wpływów', 'Skąd wpływa najwięcej', 'przychody'] };
const ILE = 8, WYSOKOSC = 160;

let widok = 'cashflow', czescPlanu = 'kategorie', okres = 'miesiac', okresPlanu = '91', wlasny = null; // wlasny: { od, doDnia }
let otwarta = null, wszystkie = false, wskazany = null; // wskazany: 'wykres|numer słupka'
const tabele = new Set(); // wykresy pokazane jako tabela

const dane = () => ({ transakcje: wiersze('TRANSAKCJE'), kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() });
const pierwszyDzien = () => wiersze('TRANSAKCJE').reduce((d, t) => t.data < d ? t.data : d, dzien());

function zakres() {
  const doDnia = dzien(), m = doDnia.slice(0, 7);
  if (okres === 'wlasny') return wlasny || { od: m + '-01', doDnia };
  if (okres === 'wszystko') return { od: pierwszyDzien(), doDnia };
  if (okres === 'poprzedni') return { od: sasiedni(m, -1) + '-01', doDnia: dodajDni(m + '-01', -1) };
  return { od: okres === 'rok' ? m.slice(0, 4) + '-01-01' : sasiedni(m, okres === 'miesiac' ? 0 : 1 - Number(okres)) + '-01', doDnia };
}

// ---------- wykresy ----------

const krotko = g => new Intl.NumberFormat('pl-PL', { notation: 'compact', maximumFractionDigits: 1 }).format(g / 100).replace('-', '−');
const data = (d, o) => new Date(d + 'T12:00').toLocaleDateString('pl-PL', o);
const PODPISY = {
  dzien: d => String(Number(d.slice(8))),
  tydzien: d => data(d, { day: 'numeric', month: 'short' }),
  miesiac: d => data(d, { month: 'short', year: '2-digit' }),
  kwartal: d => `${Math.ceil(Number(d.slice(5, 7)) / 3)} kw. ${d.slice(2, 4)}`,
};
const os = (tyki, y) => `<svg class="os" aria-hidden="true" width="100%" height="${WYSOKOSC + 20}">${tyki.map(t => `<line x1="52" x2="100%" y1="${y(t)}" y2="${y(t)}"${t ? '' : ' class="zero"'}/><text x="46" y="${y(t) + 4}">${krotko(t)}</text>`).join('')}</svg>`;
const skala = tyki => v => 10 + (tyki.at(-1) - v) / (tyki.at(-1) - tyki[0]) * WYSOKOSC;
const legenda = serie => serie.length < 2 ? '' : `<div class="legenda">${serie.map(([, n, k]) => `<span><i class="${k}"></i>${n}</span>`).join('')}</div>`;
const tabela = (id, naglowki, rzedy) => `${przycisk(tabele.has(id) ? 'Ukryj tabelę' : 'Pokaż tabelę', { akcja: 'tabela', id })}
  ${tabele.has(id) ? `<div class="tabela"><table><thead><tr>${naglowki.map(n => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${rzedy.map(([n, ...k]) => `<tr><th scope="row">${esc(n)}</th>${k.map(x => `<td>${kwotaTxt(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : ''}`;

/** Słupki w czasie. serie: [[pole, nazwa, klasa]]; obok: słupki przy sobie zamiast jeden na drugim; wpisy: filtry listy po dotknięciu słupka; tekst: własny opis słupka; kolumny: własne kolumny tabeli. */
export function slupki(id, lista, krok, serie, { obok = false, opis = '', wpisy = null, bezTabeli = false, tekst = null, kolumny = null } = {}) {
  const uzyte = serie.filter(([p]) => lista.some(s => s[p])), tyle = s => obok ? Math.max(...serie.map(([p]) => s[p])) : serie.reduce((x, [p]) => x + Math.max(0, s[p]), 0);
  if (!uzyte.length) return '<p class="pusto">Brak kwot w tym okresie.</p>';
  const min = Math.min(0, ...lista.flatMap(s => uzyte.map(([p]) => s[p]))), ujemne = min < 0 && !!tekst, tyki = podzialka(ujemne ? min : 0, Math.max(0, ...lista.map(tyle))), y = skala(tyki), zero = y(0), co = Math.ceil(lista.length / 6), n = wskazany?.startsWith(id + '|') ? Number(wskazany.split('|')[1]) : -1;
  const suma = s => obok ? '' : kwotaTxt(serie.reduce((x, [p]) => x + s[p], 0)), czesci = s => uzyte.length > 1 || obok ? uzyte.map(([p, nazwa]) => `${nazwa} ${kwotaTxt(s[p])}`).join(', ') : '';
  tekst ||= s => `${zakresTxt(s)}: ${[suma(s), czesci(s)].filter(Boolean).join('. ')}`;
  // shortcut: odcinek ze zwrotami większymi niż zakupy ma słupek zerowej wysokości; prawdziwą kwotę podaje opis i tabela.
  const prostokaty = s => {
    let dol = zero;
    return uzyte.map(([p, , k], i) => {
      if (ujemne && s[p] < 0) return `<rect class="${k}" width="100%" y="${zero}" height="${y(s[p]) - zero}" rx="4"/>`;
      const h = Math.max(0, zero - y(Math.max(0, s[p])));
      if (!h) return '';
      const x = obok ? i * 100 / uzyte.length : 0, gora = (obok ? zero : dol) - h, stopa = obok || dol === zero;
      if (!obok) dol = gora;
      // Dolny słupek wystaje pod oś i jest tam ucięty, więc zaokrągla się tylko u góry. Między warstwami zostaje 2 px przerwy.
      return `<rect class="${k}" x="${x}%" width="${obok ? 92 / uzyte.length : 100}%" y="${gora}" height="${stopa && !ujemne ? h + 4 : Math.max(1, h - 2)}" rx="${Math.min(4, h)}"/>`;
    }).join('');
  };
  const poczatkowy = opis || 'Dotknij słupka, żeby zobaczyć kwoty.', wybrany = lista[n];
  return `<div class="wykres"><p class="cichy" role="status">${esc(wybrany ? tekst(wybrany) : poczatkowy)}</p>${legenda(uzyte)}
    <div class="pole">${os(tyki, y)}<div class="slupki">${lista.map((s, i) => `<button type="button" tabindex="-1" aria-pressed="${i === n}" aria-label="${esc(tekst(s))}" data-opis="${esc(tekst(s))}" data-akcja="wskaz" data-id="${id}" data-o="${i}"><svg aria-hidden="true" class="${obok ? 'para' : ''}" width="100%" height="${y(tyki[0])}">${prostokaty(s)}</svg><span>${i % co ? '' : esc(PODPISY[krok](s.od))}</span></button>`).join('')}</div></div>
    ${wybrany && wpisy ? `<div class="obok">${przycisk('Pokaż wpisy', { akcja: 'wpisy', od: wybrany.od, do: wybrany.doDnia, ...wpisy })}</div>` : ''}
    ${bezTabeli ? '' : kolumny ? tabela(id, ['Okres', ...kolumny.map(k => k[1])], lista.map(s => [zakresTxt(s), ...kolumny.map(([p]) => s[p])])) : tabela(id, ['Okres', ...(obok || uzyte.length < 2 ? [] : ['Razem']), ...uzyte.map(u => u[1])], lista.map(s => [zakresTxt(s), ...(obok || uzyte.length < 2 ? [] : [serie.reduce((x, [p]) => x + s[p], 0)]), ...uzyte.map(([p]) => s[p])]))}</div>`;
}

/** Ekran, który rysuje `slupki`, dodaje je do swoich akcji. */
export const akcjeWykresu = {
  wskaz(el) { const k = el.dataset.id + '|' + el.dataset.o; wskazany = wskazany === k ? null : k; opisany = null; },
  tabela(el) { if (!tabele.delete(el.dataset.id)) tabele.add(el.dataset.id); },
};

/** Stan kont dzień po dniu: linia schodkowa. */
function liniaStanu(stan) {
  const kwoty = stan.map(s => s.kwota), min = Math.min(...kwoty), tyki = podzialka(Math.min(0, min), Math.max(0, ...kwoty)), y = skala(tyki), n = stan.length, dno = kwoty.indexOf(min);
  const punkty = stan.map((s, i) => `${i},${y(s.kwota)} ${i + 1},${y(s.kwota)}`).join(' '), co = Math.ceil(n / 5);
  const tekst = s => `${data(s.data, { day: 'numeric', month: 'long', year: 'numeric' })}: ${kwotaTxt(s.kwota)}${s.co.length ? '. ' + s.co.join(', ') : ''}`;
  return `<div class="wykres"><p class="cichy">${esc(`Najniżej ${data(stan[dno].data, { day: 'numeric', month: 'long' })}: ${kwotaTxt(min)}`)}</p>
    <div class="pole">${os(tyki, y)}<div class="stan"><svg role="img" aria-label="${esc(`Stan kont według planu. Dziś ${kwotaTxt(kwoty[0])}, najniżej ${kwotaTxt(min)}, na końcu ${kwotaTxt(kwoty.at(-1))}`)}" width="100%" height="${WYSOKOSC + 40}">
      <svg viewBox="0 0 ${n} ${WYSOKOSC + 20}" preserveAspectRatio="none" width="100%" height="${WYSOKOSC + 20}"><polyline vector-effect="non-scaling-stroke" points="${punkty}"/></svg>
      ${stan.map((s, i) => `<rect x="${i / n * 100}%" width="${100 / n}%" y="0" height="${WYSOKOSC + 20}" data-opis="${esc(tekst(s))}"/>`).join('')}
      <circle class="${min < 0 ? 'zle' : ''}" cx="${(dno + .5) / n * 100}%" cy="${y(min)}" r="5"/>
      ${stan.map((s, i) => i % co || i > n * .85 ? '' : `<text x="${i / n * 100}%" y="${WYSOKOSC + 34}">${data(s.data, { day: 'numeric', month: 'short' })}</text>`).join('')}</svg></div></div>
    ${tabela('stan', ['Dzień', 'Na kontach'], stan.filter((s, i) => !i || s.co.length).map(s => [data(s.data, { day: 'numeric', month: 'short', year: 'numeric' }) + (s.co.length ? ', ' + s.co.join(', ') : ''), s.kwota]))}</div>`;
}

/** Kolor kawałka koła i jego wiersza na liście. Od ósmej pozycji wszystko jest w „Pozostałych”. */
const kolor = i => i < ILE - 1 ? 'kolor-' + (i + 1) : 'k-bez';
/** Wykres kołowy. pozycje: [{ id, nazwa, kwota }] od największej, w tej samej kolejności co lista pod nim. */
function kolo(pozycje, napis) {
  const dodatnie = pozycje.filter(p => p.kwota > 0), razem = dodatnie.reduce((s, p) => s + p.kwota, 0);
  if (!razem) return '';
  const ile = dodatnie.length > ILE ? ILE - 1 : ILE, kawalki = dodatnie.slice(0, ile), reszta = dodatnie.slice(ile), wReszcie = reszta.some(p => p.id === otwarta);
  if (reszta.length) kawalki.push({ id: 'reszta', nazwa: `Pozostałe (${reszta.length})`, kwota: reszta.reduce((s, p) => s + p.kwota, 0) });
  const tekst = p => `${kwotaTxt(p.kwota)}\n${p.nazwa}\n${Math.round(p.kwota / razem * 100)}%`, wybrana = dodatnie.find(p => p.id === otwarta);
  const punkt = u => `${(110 + 84 * Math.sin(u * 2 * Math.PI)).toFixed(2)} ${(110 - 84 * Math.cos(u * 2 * Math.PI)).toFixed(2)}`;
  let od = 0;
  const luki = kawalki.map((p, i) => {
    // Pełne koło jednym łukiem byłoby puste, bo początek i koniec to ten sam punkt.
    const czesc = Math.min(p.kwota / razem, .9999), przerwa = kawalki.length > 1 ? Math.min(.004, czesc / 3) : 0, d = `M${punkt(od + przerwa / 2)}A84 84 0 ${czesc - przerwa > .5 ? 1 : 0} 1 ${punkt(od + czesc - przerwa / 2)}`;
    od += p.kwota / razem;
    return `<path class="${kolor(i)}${p.id === otwarta || (p.id === 'reszta' && wReszcie) ? ' wybrany' : ''}" d="${d}" data-id="${esc(p.id)}" data-opis="${esc(tekst(p))}"/>`;
  }).join('');
  return `<div class="wykres kolo${wybrana ? ' jest' : ''}"><svg role="img" aria-label="${esc(`${napis} ${kwotaTxt(razem)}: ${kawalki.map(p => `${p.nazwa} ${Math.round(p.kwota / razem * 100)}%`).join(', ')}`)}" viewBox="0 0 220 220">${luki}</svg><p>${esc(wybrana ? tekst(wybrana) : `${kwotaTxt(razem)}\n${napis}`)}</p></div>`;
}
// Kawałek koła działa jak jego wiersz na liście, a „Pozostałe” rozwijają listę.
document.addEventListener('click', z => {
  const id = z.target.closest?.('.kolo path')?.dataset.id;
  if (!id) return;
  const wiersz = () => [...document.querySelectorAll('#widok [data-akcja=otworz]')].find(b => b.dataset.id === id);
  (id === 'reszta' ? document.querySelector('#widok [data-akcja=wszystkie][aria-expanded=false]') : wiersz())?.click();
  requestAnimationFrame(() => wiersz()?.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }));
});

// Mysz albo palec nad wykresem: kwoty w miejscu wskazania.
let opisany = null; // { p, tekst } sprzed wskazania
document.addEventListener('pointerover', z => {
  const el = z.target.closest?.('.wykres [data-opis]'), p = el?.closest('.wykres').querySelector('p');
  if (opisany && opisany.p !== p) { opisany.p.textContent = opisany.tekst; opisany = null; }
  if (!p) return;
  opisany ||= { p, tekst: p.textContent };
  p.textContent = el.dataset.opis;
});

// ---------- przepływy ----------

const kafel = (nazwa, kwota, opis = '', klasa = '') => `<div><small>${nazwa}</small><strong class="${klasa}">${kwotaTxt(kwota)}</strong>${opis ? `<small>${esc(opis)}</small>` : ''}</div>`;
function zmiana(teraz, bylo) {
  if (!(bylo > 0)) return '';
  const p = Math.round((teraz - bylo) / bylo * 100);
  if (p > 200) return 'wcześniej ' + kwotaTxt(bylo);
  return p ? `o ${Math.abs(p)}% ${p > 0 ? 'więcej' : 'mniej'}` : 'tyle samo';
}
const pasek = (kwota, max, klasa) => `<progress class="${klasa}" aria-hidden="true" max="${max}" value="${Math.max(0, kwota)}"></progress>`;

const opisKategorii = (id, wplywy) => { const k = znajdz('KATEGORIE', id); return id === 'raty' ? ['Raty pożyczek', 'dlon'] : id === 'odroczone' ? ['Spłaty zakupów odroczonych', 'przelew'] : [k?.nazwa || 'Bez kategorii', k?.ikona || (wplywy ? 'portfel' : undefined)]; };
const wiecejMniej = ile => ile > ILE ? `<button type="button" class="link" data-akcja="wszystkie" aria-expanded="${wszystkie}">${wszystkie ? 'Pokaż mniej' : `Pokaż wszystkie (${ile})`}</button>` : '';

/** Wpisy kategorii od najnowszych, a po dotknięciu słupka tylko z jego okresu. */
function podglad(wpisy, filtry, slupek) {
  const lista = wpisy.filter(t => !slupek || (t.data >= slupek.od && t.data <= slupek.doDnia)).sort(poKolei);
  return `<div class="wpisy-kategorii">${lista.slice(0, ILE).map((t, i, l) => (t.data === l[i - 1]?.data ? '' : `<span class="etykieta dzien">${esc(nazwaDnia(t.data))}</span>`) + wpis(t, { akcja: 'edytuj' })).join('') || '<p class="pusto">Brak wpisów w tym okresie.</p>'}</div>
    ${lista.length > ILE ? `<div class="obok">${przycisk(`Wszystkie wpisy (${lista.length})`, { akcja: 'wpisy', ...filtry, ...(slupek ? { od: slupek.od, do: slupek.doDnia } : {}) })}</div>` : ''}`;
}

function kategoria([id, k], nr, a, przed, max, strona) {
  const [nazwa, znak] = opisKategorii(id, strona === 'wplywy'), on = otwarta === id, klasa = kolor(nr), [, czego, , rodzaj] = STRONY[strona];
  const opis = [`${Math.round(k.kwota / a[strona] * 100)}% ${czego}`, przed && (zmiana(k.kwota, przed.strony[strona].kategorie.get(id)?.kwota) || 'wcześniej nic')].filter(Boolean).join(', ');
  const pod = [...k.pod].sort((x, y) => y[1] - x[1]), slupek = wskazany?.startsWith('kategoria|') ? a.slupki[wskazany.split('|')[1]] : null;
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(id)}"><span class="znak ${klasa}">${ikona(znak)}</span>
    <span class="opis"><b>${esc(nazwa)}</b>${pasek(k.kwota, max, klasa)}<small>${esc(opis)}</small></span><strong>${kwotaTxt(k.kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${slupki('kategoria', a.slupki.map((s, i) => ({ ...s, kwota: k.slupki[i] })), a.krok, [['kwota', nazwa, klasa]], { bezTabeli: true, opis: 'Dotknij słupka, żeby zobaczyć tylko jego wpisy.' })}
    ${pod.length > 1 || pod[0][0] ? `<div class="podzial">${pod.map(([p, kwota]) => `<div class="naglowek"><span>${esc(p ? znajdz('KATEGORIE', p).nazwa : 'Bez podkategorii')}</span><strong>${kwotaTxt(kwota)}</strong></div>`).join('')}</div>` : ''}
    ${podglad(k.wpisy, id === 'raty' ? { rodzaj: 'pozyczki' } : id === 'bez' ? { rodzaj: 'bez' } : { rodzaj, kategoria: id }, slupek)}</div>` : ''}</div>`;
}

/** Cashflow, wydatki albo wpływy z wybranego okresu. */
function przeplywy() {
  const o = zakres(), d = dane(), a = analiza(o, d), pierwszy = pierwszyDzien(), wczesniej = poprzedni(o, okres === 'rok' ? 12 : undefined);
  const formularz = okres === 'wlasny' ? `<form class="karta waska" data-akcja="wlasny" novalidate><div class="dwa"><div><label for="a-od">Od</label><input id="a-od" name="a_od" type="date" max="${dzien()}" value="${o.od}"></div>
    <div><label for="a-do">Do</label><input id="a-do" name="a_do" type="date" max="${dzien()}" value="${o.doDnia}"></div></div><div class="obok"><button class="glowny">Pokaż</button></div></form>` : '';
  if (!a.wydatki && !a.wplywy && !a.odlozone && !a.pozyczki) return formularz + '<section class="karta"><p class="pusto">Brak wpisów w tym okresie. Wybierz inny okres albo <a href="#import">zaimportuj wyciąg</a>.</p></section>';
  // Porównanie tylko wtedy, gdy wpisy sięgają całego wcześniejszego okresu.
  const przed = pierwszy.slice(0, 7) <= wczesniej.od.slice(0, 7) ? analiza(wczesniej, d) : null;
  const dni = ileDni(o.od > pierwszy ? o.od : pierwszy, o.doDnia) + 1;
  const suma = (nazwa, f) => kafel(nazwa, a[f], przed ? zmiana(a[f], przed[f]) : ''), srednio = f => kafel(dni > 62 ? 'Średnio na miesiąc' : 'Średnio na dzień', Math.round(a[f] / dni * (dni > 62 ? 365.25 / 12 : 1)));
  const gora = (kafle, uwaga) => `${formularz}<section class="karta"><div class="naglowek"><h2>${esc(zakresTxt(o))}</h2></div><div class="kafelki">${kafle}</div>${przed ? `<small>Porównanie z okresem: ${esc(zakresTxt(wczesniej))}.</small>` : ''}${uwaga}</section>`;
  return (widok === 'cashflow' ? cashflow : strona)(a, przed, gora, suma, srednio) + uwagi(a);
}

function cashflow(a, przed, gora, suma) {
  const slupkiWyniku = a.slupki.map(s => ({ ...s, plus: Math.max(0, s.wynik), minus: Math.min(0, s.wynik) }));
  return `${gora(`${suma('Wpływy', 'wplywy')}${suma('Wydatki', 'wydatki')}${suma('Odłożone', 'odlozone')}${kafel('Pożyczki i zwroty', a.pozyczki, 'oddane Tobie minus pożyczone innym')}${kafel(a.wynik < 0 ? 'Ubyło' : 'Przybyło', Math.abs(a.wynik), przed ? `wcześniej ${przed.wynik < 0 ? 'ubyło' : 'przybyło'} ${kwotaTxt(Math.abs(przed.wynik))}` : '', a.wynik < 0 ? 'zle' : 'k-majatek')}`,
    '<small>Przybyło albo ubyło = wpływy − wydatki − odłożone + pożyczki i zwroty.</small>')}
  <div class="siatka"><section class="karta"><div class="naglowek"><h2>Wpływy i wydatki</h2></div>${slupki('strony', a.slupki, a.krok, OBIE_STRONY, { obok: true, wpisy: { rodzaj: 'wszystko' } })}</section>
  <section class="karta"><div class="naglowek"><h2>Ile przybyło albo ubyło</h2></div>${slupki('wynik', slupkiWyniku, a.krok, [['plus', 'Przybyło', 'k-majatek'], ['minus', 'Ubyło', 'zle']],
    { tekst: s => `${zakresTxt(s)}: ${s.wynik < 0 ? 'ubyło' : 'przybyło'} ${kwotaTxt(Math.abs(s.wynik))}. Od początku okresu ${kwotaTxt(s.narastajaco)}`, kolumny: [['wplywy', 'Wpływy'], ['wydatki', 'Wydatki'], ['odlozone', 'Odłożone'], ['pozyczki', 'Pożyczki i zwroty'], ['wynik', 'Wynik'], ['narastajaco', 'Narastająco']], wpisy: { rodzaj: 'wszystko' } })}</section></div>`;
}

function strona(a, przed, gora, suma, srednio) {
  const [tytul, , najwiecej, rodzaj] = STRONY[widok], wydatki = widok === 'wydatki', { kategorie: mapaKategorii, nazwy: mapaNazw } = a.strony[widok];
  const kategorie = [...mapaKategorii].sort((x, y) => y[1].kwota - x[1].kwota), nazwy = [...mapaNazw.values()].filter(n => n.kwota > 0).sort((x, y) => y.kwota - x.kwota).slice(0, ILE);
  const filary = FILARY_WYDATKOW.map(([f, n]) => [n, a.slupki.reduce((s, x) => s + x[f], 0)]).filter(([, kwota]) => kwota).map(([n, kwota]) => `${n} ${kwotaTxt(kwota)}`).join(', ');
  return `${gora(suma(tytul, widok) + srednio(widok), wydatki && a.dlaInnych ? `<small>Zakupy i pożyczki dla innych: ${kwotaTxt(a.dlaInnych)}. Nie są wliczone w wydatki, znajdziesz je w <a href="#pozyczki">Pożyczkach</a>.</small>` : '')}
  <div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Kategorie</h2></div>${kolo(kategorie.map(([id, k]) => ({ id, nazwa: opisKategorii(id)[0], kwota: k.kwota })), tytul)}
    ${kategorie.slice(0, wszystkie || kategorie.slice(ILE).some(([id]) => id === otwarta) ? undefined : ILE).map((k, i) => kategoria(k, i, a, przed, Math.max(1, kategorie[0][1].kwota), widok)).join('') || `<p class="pusto">Brak ${STRONY[widok][1]}.</p>`}${wiecejMniej(kategorie.length)}</section>
  <div class="kolumna"><section class="karta"><div class="naglowek"><h2>${tytul} w czasie</h2></div>${wydatki ? slupki('czas', a.slupki, a.krok, FILARY_WYDATKOW, { opis: filary, wpisy: { rodzaj } }) : slupki('czas', a.slupki, a.krok, [['wplywy', tytul, 'k-przychod']], { wpisy: { rodzaj } })}</section>
  <section class="karta lista"><div class="naglowek"><h2>${najwiecej}</h2></div>${nazwy.map(n => `<button type="button" class="rzad" data-akcja="wpisy" data-rodzaj="${rodzaj}" data-szukaj="${esc(n.nazwa)}"><span class="opis"><b>${esc(n.nazwa)}</b>${pasek(n.kwota, nazwy[0].kwota, 'k-bez')}<small>${n.razy === 1 ? '1 wpis' : `Wpisy: ${n.razy}, średnio ${kwotaTxt(Math.round(n.kwota / n.razy))}`}</small></span><strong>${kwotaTxt(n.kwota)}</strong>${ikona('prawo', 20)}</button>`).join('') || `<p class="pusto">Brak ${STRONY[widok][1]}.</p>`}</section></div></div>`;
}
const uwagi = a => `${a.inneWaluty ? `<p class="cichy">Pozycje w walutach bez kursu, których tu nie ma: ${a.inneWaluty}.</p>` : ''}${kto.admin ? '' : '<p class="cichy">Liczone tylko z kont, które widzisz.</p>'}`;

// ---------- plan ----------

const walutaKonta = id => znajdz('KONTA', id)?.waluta || 'PLN';
const termin = ({ p, kiedy, zostalo }, opis) => `<div class="rzad"><span class="opis"><b>${esc(p.nazwa)}</b><small${kiedy < dzien() ? ' class="uwaga"' : ''}>${esc([dataTxt(kiedy) + (kiedy < dzien() ? ', zaległe' : ''), opis].filter(Boolean).join(', '))}</small></span><strong${czyWplyw(p.typ) ? ' class="k-majatek"' : ''}>${czyWplyw(p.typ) ? '+' : ''}${kwotaTxt(zostalo, walutaKonta(p.konto_id))}</strong></div>`;
const terminyTxt = n => n === 1 ? '1 płatność' : 'Płatności: ' + n;

function planKategorii(a) {
  const lista = [...a.kategorie].sort((x, y) => y[1].kwota - x[1].kwota);
  if (!lista.length) return '<p class="pusto">Nic do zapłaty w tym okresie.</p>';
  return kolo(lista.map(([id, k]) => ({ id, nazwa: opisKategorii(id)[0], kwota: k.kwota })), 'Do zapłaty') + lista.slice(0, wszystkie || lista.slice(ILE).some(([id]) => id === otwarta) ? undefined : ILE).map(([id, k], i) => {
    const [nazwa, znak] = opisKategorii(id), on = otwarta === id;
    return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(id)}"><span class="znak ${kolor(i)}">${ikona(znak)}</span><span class="opis"><b>${esc(nazwa)}</b>${pasek(k.kwota, lista[0][1].kwota, kolor(i))}<small>${terminyTxt(k.terminy.length)}, ${Math.round(k.kwota / a.wydatki * 100)}% planu</small></span><strong>${kwotaTxt(k.kwota)}</strong>${ikona('dol', 20)}</button>
    ${on ? `<div class="szczegoly">${k.terminy.map(t => termin(t, znajdz('KONTA', t.p.konto_id)?.nazwa)).join('')}</div>` : ''}</div>`;
  }).join('') + wiecejMniej(lista.length);
}

function planKont(lista) {
  return (lista.map(k => {
    const on = otwarta === 'konto:' + k.id, w = walutaKonta(k.id), stan = k.jest == null ? '' : `Jest ${kwotaTxt(k.jest, w)}${k.wplywy ? `, wpłynie ${kwotaTxt(k.wplywy, w)}` : ''}`;
    const wynik = k.jest == null ? '' : k.brakuje ? `<small class="uwaga">Dołóż ${kwotaTxt(k.brakuje, w)}. ${k.kiedyBrak === dzien() ? 'Brakuje już dziś' : 'Zabraknie ' + esc(dataTxt(k.kiedyBrak))}</small>` : '<small class="k-majatek">Wystarczy na wszystkie płatności</small>';
    return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc('konto:' + k.id)}"><span class="znak">${ikona('portfel')}</span><span class="opis"><b>${kropka(znajdz('KONTA', k.id))}${esc(znajdz('KONTA', k.id)?.nazwa || 'Bez konta')}</b>${stan ? `<small>${stan}</small>` : ''}${wynik}</span><strong>${kwotaTxt(k.zaplata, w)}</strong>${ikona('dol', 20)}</button>
    ${on ? `<div class="szczegoly">${k.terminy.map(t => termin(t, opisKategorii(idKategoriiPlanu(t.p, mapa('KATEGORIE')))[0])).join('')}</div>` : ''}</div>`;
  }).join('') || '<p class="pusto">Nic do zapłaty w tym okresie.</p>') + '<p class="cichy stopka">Po prawej suma płatności z konta. „Dołóż” mówi, ile przelać, żeby starczyło każdego dnia. Liczą się tylko wpływy zaplanowane na to samo konto, a codziennych zakupów tu nie ma.</p>';
}

function plan() {
  if (!wiersze('PLANOWANE').some(p => p.status !== 'anulowana')) return '<section class="karta"><p class="pusto">Nie masz jeszcze planu. Dodaj rachunki, raty i wypłatę w <a href="#planowane">Planowanych</a>.</p></section>';
  const doDnia = dzien(Number(okresPlanu)), terminy = otwarte(doDnia), wspolne = { ...dane(), dzis: dzien(), doDnia };
  const a = analizaPlanu(terminy, { ...wspolne, naKontach: doWydania() }), roznica = a.wplywy - a.wydatki;
  return `<section class="karta"><div class="naglowek"><h2>${esc(zakresTxt({ od: dzien(), doDnia }))}</h2><a href="#planowane">Planowane</a></div>
    <div class="kafelki">${kafel('Do zapłaty', a.wydatki, a.zalegle ? 'w tym zaległe ' + kwotaTxt(a.zalegle) : '')}${kafel('Wpływy', a.wplywy)}${kafel(roznica < 0 ? 'Brakuje' : 'Zostaje po rachunkach', Math.abs(roznica), '', roznica < 0 ? 'zle' : '')}</div>
    ${a.spoznione ? `<small>Spóźnione wpływy ${kwotaTxt(a.spoznione)} nie są doliczone, dopóki nie oznaczysz ich jako „Wpłynęło”.</small>` : ''}</section>
  <div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Na co pójdą pieniądze</h2></div>${wybor([['kategorie', 'Kategorie'], ['konta', 'Konta']], czescPlanu, { akcja: 'czescPlanu' }, 'Podział płatności')}
    ${czescPlanu === 'konta' ? planKont(potrzebyKont(terminy, { ...wspolne, saldo: id => saldoKonta(znajdz('KONTA', id)) })) : planKategorii(a)}</section>
  <div class="kolumna"><section class="karta"><div class="naglowek"><h2>Stan kont według planu</h2></div>${liniaStanu(a.stan)}<small>Pieniądze z kont do wydania po zaplanowanych wpływach i płatnościach. Codziennych zakupów tu nie ma, więc naprawdę zostanie mniej.</small></section>
  <section class="karta"><div class="naglowek"><h2>Wpływy i płatności</h2></div>${slupki('plan', a.slupki, a.krok, [OBIE_STRONY[0], ['wydatki', 'Do zapłaty', 'k-bez']], { obok: true })}</section></div></div>
  ${uwagi(a)}`;
}

export const ekran = {
  tytul: 'Analiza',
  render() {
    const planu = widok === 'plan';
    return `${wybor([['cashflow', 'Cashflow'], ['wydatki', 'Wydatki'], ['wplywy', 'Wpływy'], ['plan', 'Plan']], widok, { akcja: 'widok' }, 'Co pokazać')}
    <div class="pasek" id="a-okresy">${wybor(planu ? OKRESY_PLANU : OKRESY, planu ? okresPlanu : okres, { akcja: 'okres' }, 'Okres')}</div>
    ${planu ? plan() : przeplywy()}`;
  },
  akcje: {
    widok(el) { widok = el.dataset.wartosc; wskazany = otwarta = null; wszystkie = false; },
    czescPlanu(el) { czescPlanu = el.dataset.wartosc; otwarta = null; wszystkie = false; },
    edytuj(el) { edytuj(el.dataset.id); },
    okres(el) { if (widok === 'plan') okresPlanu = el.dataset.wartosc; else okres = el.dataset.wartosc; wskazany = null; },
    wlasny(f) {
      const od = f.a_od.value, doDnia = f.a_do.value;
      if (!od || !doDnia || od < '2000' || od > doDnia || doDnia > dzien()) throw new Error('Wybierz dzień początkowy i późniejszy końcowy, najdalej dzisiejszy.');
      wlasny = { od, doDnia };
      wskazany = null;
    },
    ...akcjeWykresu,
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; wskazany = null; },
    wszystkie() { wszystkie = !wszystkie; },
    wpisy({ dataset: d }) { const o = zakres(); pokaz({ rodzaj: d.rodzaj || 'wydatki', kategoria: d.kategoria || '', szukaj: d.szukaj || '', okres: { od: d.od || o.od, doDnia: d.do || o.doDnia } }); },
  },
};
