// Wykresy wydatków i planu. Liczby bierze z analiza.js, więc zgadzają się z Budżetem.
import { wiersze, znajdz, mapa, doWydania, kto } from '../dane.js';
import { FILARY, kwotaTxt } from '../pieniadze.js';
import { analiza, analizaPlanu, poprzedni, podzialka } from '../analiza.js';
import { sasiedni } from '../budzet.js';
import { dodajDni, ileDni } from '../planowane.js';
import { esc, dzien, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { otwarte } from './planowane.js';
import { pokaz, nazwaMiesiaca, zakresTxt } from './transakcje.js';

const OKRESY = [['miesiac', 'Ten miesiąc'], ['poprzedni', 'Poprzedni miesiąc'], ['3', '3 miesiące'], ['6', '6 miesięcy'], ['12', '12 miesięcy'], ['rok', 'Ten rok'], ['wszystko', 'Od początku'], ['wlasny', 'Własny okres']];
const OKRESY_PLANU = [['30', '30 dni'], ['91', '3 miesiące'], ['182', '6 miesięcy'], ['365', '12 miesięcy']];
const FILARY_WYDATKOW = [['potrzeby', FILARY.potrzeby, 'k-potrzeby'], ['zachcianki', FILARY.zachcianki, 'k-zachcianki'], ['bez', 'Bez kategorii', 'k-bez']];
const OBIE_STRONY = [['wplywy', 'Wpływy', 'k-przychod'], ['wydatki', 'Wydatki', 'k-bez']];
const ILE = 8, WYSOKOSC = 160;

let widok = 'wydatki', okres = 'miesiac', okresPlanu = '91', wlasny = null; // wlasny: { od, doDnia }
let otwarta = null, wszystkie = false, wskazany = null; // wskazany: 'wykres|numer słupka'
const tabele = new Set(); // wykresy pokazane jako tabela

const dane = () => ({ transakcje: wiersze('TRANSAKCJE'), kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY') });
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

/** Słupki w czasie. serie: [[pole, nazwa, klasa]]; obok: słupki przy sobie zamiast jeden na drugim; wpisy: rodzaj listy po dotknięciu słupka. */
function slupki(id, lista, krok, serie, { obok = false, opis = '', wpisy = null, bezTabeli = false } = {}) {
  const uzyte = serie.filter(([p]) => lista.some(s => s[p])), tyle = s => obok ? Math.max(...serie.map(([p]) => s[p])) : serie.reduce((x, [p]) => x + Math.max(0, s[p]), 0);
  if (!uzyte.length) return '<p class="pusto">Brak kwot w tym okresie.</p>';
  const tyki = podzialka(0, Math.max(...lista.map(tyle))), y = skala(tyki), zero = y(0), co = Math.ceil(lista.length / 6), n = wskazany?.startsWith(id + '|') ? Number(wskazany.split('|')[1]) : -1;
  const suma = s => obok ? '' : kwotaTxt(serie.reduce((x, [p]) => x + s[p], 0)), czesci = s => uzyte.length > 1 || obok ? uzyte.map(([p, nazwa]) => `${nazwa} ${kwotaTxt(s[p])}`).join(', ') : '';
  const tekst = s => `${zakresTxt(s)}: ${[suma(s), czesci(s)].filter(Boolean).join('. ')}`;
  // shortcut: odcinek ze zwrotami większymi niż zakupy ma słupek zerowej wysokości; prawdziwą kwotę podaje opis i tabela.
  const prostokaty = s => {
    let dol = zero;
    return uzyte.map(([p, , k], i) => {
      const h = Math.max(0, zero - y(Math.max(0, s[p])));
      if (!h) return '';
      const x = obok ? i * 100 / uzyte.length : 0, gora = (obok ? zero : dol) - h, stopa = obok || dol === zero;
      if (!obok) dol = gora;
      // Dolny słupek wystaje pod oś i jest tam ucięty, więc zaokrągla się tylko u góry. Między warstwami zostaje 2 px przerwy.
      return `<rect class="${k}" x="${x}%" width="${obok ? 92 / uzyte.length : 100}%" y="${gora}" height="${stopa ? h + 4 : Math.max(1, h - 2)}" rx="${Math.min(4, h)}"/>`;
    }).join('');
  };
  const poczatkowy = opis || 'Dotknij słupka, żeby zobaczyć kwoty.', wybrany = lista[n];
  return `<div class="wykres"><p class="cichy" role="status">${esc(wybrany ? tekst(wybrany) : poczatkowy)}</p>${legenda(uzyte)}
    <div class="pole">${os(tyki, y)}<div class="slupki">${lista.map((s, i) => `<button type="button" tabindex="-1" aria-pressed="${i === n}" aria-label="${esc(tekst(s))}" data-opis="${esc(tekst(s))}" data-akcja="wskaz" data-id="${id}" data-o="${i}"><svg aria-hidden="true" class="${obok ? 'para' : ''}" width="100%" height="${zero}">${prostokaty(s)}</svg><span>${i % co ? '' : esc(PODPISY[krok](s.od))}</span></button>`).join('')}</div></div>
    ${wybrany && wpisy ? `<div class="obok">${przycisk('Pokaż wpisy', { akcja: 'wpisy', od: wybrany.od, do: wybrany.doDnia, ...wpisy })}</div>` : ''}
    ${bezTabeli ? '' : tabela(id, ['Okres', ...(obok || uzyte.length < 2 ? [] : ['Razem']), ...uzyte.map(u => u[1])], lista.map(s => [zakresTxt(s), ...(obok || uzyte.length < 2 ? [] : [serie.reduce((x, [p]) => x + s[p], 0)]), ...uzyte.map(([p]) => s[p])]))}</div>`;
}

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

// Mysz albo palec nad wykresem: kwoty w miejscu wskazania.
let opisany = null; // { p, tekst } sprzed wskazania
document.addEventListener('pointerover', z => {
  const el = z.target.closest?.('.wykres [data-opis]'), p = el?.closest('.wykres').querySelector('p');
  if (opisany && opisany.p !== p) { opisany.p.textContent = opisany.tekst; opisany = null; }
  if (!p) return;
  opisany ||= { p, tekst: p.textContent };
  p.textContent = el.dataset.opis;
});

// ---------- wydatki ----------

const kafel = (nazwa, kwota, opis = '', klasa = '') => `<div><small>${nazwa}</small><strong class="${klasa}">${kwotaTxt(kwota)}</strong>${opis ? `<small>${esc(opis)}</small>` : ''}</div>`;
function zmiana(teraz, bylo) {
  if (!(bylo > 0)) return '';
  const p = Math.round((teraz - bylo) / bylo * 100);
  if (p > 200) return 'wcześniej ' + kwotaTxt(bylo);
  return p ? `o ${Math.abs(p)}% ${p > 0 ? 'więcej' : 'mniej'}` : 'tyle samo';
}
const pasek = (kwota, max, klasa) => `<progress class="${klasa}" aria-hidden="true" max="${max}" value="${Math.max(0, kwota)}"></progress>`;

function kategoria(id, k, a, przed, max) {
  const wiersz = znajdz('KATEGORIE', id), nazwa = id === 'raty' ? 'Raty pożyczek' : wiersz?.nazwa || 'Bez kategorii', on = otwarta === id, klasa = 'k-' + k.filar;
  const opis = [`${Math.round(k.kwota / a.wydatki * 100)}% wydatków`, przed && (zmiana(k.kwota, przed.kategorie.get(id)?.kwota) || 'wcześniej nic')].filter(Boolean).join(', ');
  const pod = [...k.pod].sort((x, y) => y[1] - x[1]);
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(id)}"><span class="znak ${klasa}">${ikona(id === 'raty' ? 'dlon' : wiersz?.ikona)}</span>
    <span class="opis"><b>${esc(nazwa)}</b>${pasek(k.kwota, max, klasa)}<small>${esc(opis)}</small></span><strong>${kwotaTxt(k.kwota)}</strong>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">${slupki('kategoria', a.slupki.map((s, i) => ({ ...s, kwota: k.slupki[i] })), a.krok, [['kwota', nazwa, klasa]], { bezTabeli: true })}
    ${pod.length > 1 || pod[0][0] ? `<div class="podzial">${pod.map(([p, kwota]) => `<div class="naglowek"><span>${esc(p ? znajdz('KATEGORIE', p).nazwa : 'Bez podkategorii')}</span><strong>${kwotaTxt(kwota)}</strong></div>`).join('')}</div>` : ''}
    <div class="obok">${przycisk('Pokaż wpisy', { akcja: 'wpisy', ...(id === 'raty' ? { rodzaj: 'pozyczki' } : wiersz ? { kategoria: id } : { rodzaj: 'bez' }) })}</div></div>` : ''}</div>`;
}

function wydatki() {
  const o = zakres(), d = dane(), a = analiza(o, d), pierwszy = pierwszyDzien(), wczesniej = poprzedni(o, okres === 'rok' ? 12 : undefined);
  const formularz = okres === 'wlasny' ? `<form class="karta waska" data-akcja="wlasny" novalidate><div class="dwa"><div><label for="a-od">Od</label><input id="a-od" name="a_od" type="date" max="${dzien()}" value="${o.od}"></div>
    <div><label for="a-do">Do</label><input id="a-do" name="a_do" type="date" max="${dzien()}" value="${o.doDnia}"></div></div><div class="obok"><button class="glowny">Pokaż</button></div></form>` : '';
  if (!a.wydatki && !a.wplywy && !a.odlozone) return formularz + '<section class="karta"><p class="pusto">Brak wpisów w tym okresie. Wybierz inny okres albo <a href="#import">zaimportuj wyciąg</a>.</p></section>';
  // Porównanie tylko wtedy, gdy wpisy sięgają całego wcześniejszego okresu.
  const przed = pierwszy.slice(0, 7) <= wczesniej.od.slice(0, 7) ? analiza(wczesniej, d) : null;
  const dni = ileDni(o.od > pierwszy ? o.od : pierwszy, o.doDnia) + 1, zostalo = a.wplywy - a.wydatki - a.odlozone;
  const porownanie = f => przed ? zmiana(a[f], przed[f]) : '';
  const kategorie = [...a.kategorie].sort((x, y) => y[1].kwota - x[1].kwota), nazwy = [...a.nazwy.values()].filter(n => n.kwota > 0).sort((x, y) => y.kwota - x.kwota).slice(0, ILE);
  const filary = Object.entries({ potrzeby: 0, zachcianki: 0, bez: 0 }).map(([f]) => a.slupki.reduce((s, x) => s + x[f], 0));
  return `${formularz}<section class="karta"><div class="naglowek"><h2>${esc(zakresTxt(o))}</h2></div>
    <div class="kafelki">${kafel('Wydatki', a.wydatki, porownanie('wydatki'))}${kafel(dni > 62 ? 'Średnio na miesiąc' : 'Średnio na dzień', Math.round(a.wydatki / dni * (dni > 62 ? 365.25 / 12 : 1)))}${kafel('Wpływy', a.wplywy, porownanie('wplywy'))}${kafel('Odłożone', a.odlozone, porownanie('odlozone'))}${kafel('Zostało z wpływów', zostalo, '', zostalo < 0 ? 'zle' : '')}</div>
    ${przed ? `<small>Porównanie z okresem: ${esc(zakresTxt(wczesniej))}.</small>` : ''}
    ${a.dlaInnych ? `<small>Zakupy i pożyczki dla innych: ${kwotaTxt(a.dlaInnych)}. Nie są wliczone w wydatki, znajdziesz je w <a href="#pozyczki">Pożyczkach</a>.</small>` : ''}</section>
  <section class="karta"><div class="naglowek"><h2>Wydatki w czasie</h2></div>${slupki('czas', a.slupki, a.krok, FILARY_WYDATKOW, { opis: FILARY_WYDATKOW.map(([, n], i) => filary[i] && `${n} ${kwotaTxt(filary[i])}`).filter(Boolean).join(', '), wpisy: {} })}</section>
  <div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Kategorie</h2></div>${kategorie.slice(0, wszystkie ? undefined : ILE).map(([id, k]) => kategoria(id, k, a, przed, kategorie[0][1].kwota || 1)).join('') || '<p class="pusto">Brak wydatków.</p>'}
    ${kategorie.length > ILE ? `<button type="button" class="link" data-akcja="wszystkie">${wszystkie ? 'Pokaż mniej' : `Pokaż wszystkie (${kategorie.length})`}</button>` : ''}</section>
  <div class="kolumna">${a.slupki.length > 1 && a.krok !== 'dzien' ? `<section class="karta"><div class="naglowek"><h2>Wpływy i wydatki</h2></div>${slupki('strony', a.slupki, a.krok, OBIE_STRONY, { obok: true })}</section>` : ''}
  <section class="karta lista"><div class="naglowek"><h2>Gdzie wydajesz najwięcej</h2></div>${nazwy.map(n => `<button type="button" class="rzad" data-akcja="wpisy" data-szukaj="${esc(n.nazwa)}"><span class="opis"><b>${esc(n.nazwa)}</b>${pasek(n.kwota, nazwy[0].kwota, 'k-bez')}<small>${n.razy === 1 ? '1 wpis' : `Wpisy: ${n.razy}, średnio ${kwotaTxt(Math.round(n.kwota / n.razy))}`}</small></span><strong>${kwotaTxt(n.kwota)}</strong>${ikona('prawo', 20)}</button>`).join('') || '<p class="pusto">Brak wydatków.</p>'}</section></div></div>
  ${uwagi(a)}`;
}
const uwagi = a => `${a.inneWaluty ? `<p class="cichy">Pozycje w innych walutach, których tu nie ma: ${a.inneWaluty}.</p>` : ''}${kto.admin ? '' : '<p class="cichy">Liczone tylko z kont, które widzisz.</p>'}`;

// ---------- plan ----------

function plan() {
  if (!wiersze('PLANOWANE').some(p => p.status !== 'anulowana')) return '<section class="karta"><p class="pusto">Nie masz jeszcze planu. Dodaj rachunki, raty i wypłatę w <a href="#planowane">Planowanych</a>.</p></section>';
  const doDnia = dzien(Number(okresPlanu)), a = analizaPlanu(otwarte(doDnia), { dzis: dzien(), doDnia, naKontach: doWydania(), konta: mapa('KONTA'), osoby: mapa('OSOBY') });
  const pozycje = [...a.pozycje.values()].sort((x, y) => y.kwota - x.kwota), roznica = a.wplywy - a.wydatki;
  const rzad = ({ p, kwota, razy }) => {
    const k = znajdz('KATEGORIE', p.kategoria_id), g = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k, klasa = p.osoba_id ? 'k-potrzeby' : 'k-' + (g?.grupa || 'bez');
    return `<div class="rzad"><span class="znak ${klasa}">${ikona(p.osoba_id ? 'dlon' : g?.ikona || 'kalendarz')}</span><span class="opis"><b>${esc(p.nazwa)}</b>${pasek(kwota, pozycje[0].kwota, klasa)}<small>${razy === 1 ? '1 płatność' : 'Płatności: ' + razy}, ${Math.round(kwota / a.wydatki * 100)}% planu</small></span><strong>${kwotaTxt(kwota)}</strong></div>`;
  };
  return `<section class="karta"><div class="naglowek"><h2>${esc(zakresTxt({ od: dzien(), doDnia }))}</h2><a href="#planowane">Planowane</a></div>
    <div class="kafelki">${kafel('Do zapłaty', a.wydatki, a.zalegle ? 'w tym zaległe ' + kwotaTxt(a.zalegle) : '')}${kafel('Wpływy', a.wplywy)}${kafel(roznica < 0 ? 'Brakuje' : 'Zostaje po rachunkach', Math.abs(roznica), '', roznica < 0 ? 'zle' : '')}</div>
    ${a.spoznione ? `<small>Spóźnione wpływy ${kwotaTxt(a.spoznione)} nie są doliczone, dopóki nie oznaczysz ich jako „Wpłynęło”.</small>` : ''}</section>
  <section class="karta"><div class="naglowek"><h2>Stan kont według planu</h2></div>${liniaStanu(a.stan)}<small>Pieniądze z kont do wydania po zaplanowanych wpływach i płatnościach. Codziennych zakupów tu nie ma, więc naprawdę zostanie mniej.</small></section>
  <div class="siatka"><section class="karta"><div class="naglowek"><h2>Wpływy i płatności</h2></div>${slupki('plan', a.slupki, a.krok, [OBIE_STRONY[0], ['wydatki', 'Do zapłaty', 'k-bez']], { obok: true })}</section>
  <section class="karta lista"><div class="naglowek"><h2>Na co pójdą pieniądze</h2></div>${pozycje.slice(0, wszystkie ? undefined : ILE).map(rzad).join('') || '<p class="pusto">Nic do zapłaty w tym okresie.</p>'}
    ${pozycje.length > ILE ? `<button type="button" class="link" data-akcja="wszystkie">${wszystkie ? 'Pokaż mniej' : `Pokaż wszystkie (${pozycje.length})`}</button>` : ''}</section></div>
  ${uwagi(a)}`;
}

export const ekran = {
  tytul: 'Analiza',
  render() {
    const planu = widok === 'plan';
    return `${wybor([['wydatki', 'Wydatki'], ['plan', 'Plan']], widok, { akcja: 'widok' }, 'Co pokazać')}
    <div class="pasek" id="a-okresy">${wybor(planu ? OKRESY_PLANU : OKRESY, planu ? okresPlanu : okres, { akcja: 'okres' }, 'Okres')}</div>
    ${planu ? plan() : wydatki()}`;
  },
  akcje: {
    widok(el) { widok = el.dataset.wartosc; wskazany = otwarta = null; wszystkie = false; },
    okres(el) { if (widok === 'plan') okresPlanu = el.dataset.wartosc; else okres = el.dataset.wartosc; wskazany = null; },
    wlasny(f) {
      const od = f.a_od.value, doDnia = f.a_do.value;
      if (!od || !doDnia || od < '2000' || od > doDnia || doDnia > dzien()) throw new Error('Wybierz dzień początkowy i późniejszy końcowy, najdalej dzisiejszy.');
      wlasny = { od, doDnia };
      wskazany = null;
    },
    wskaz(el) { const k = el.dataset.id + '|' + el.dataset.o; wskazany = wskazany === k ? null : k; opisany = null; },
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; wskazany = null; },
    wszystkie() { wszystkie = !wszystkie; },
    tabela(el) { if (!tabele.delete(el.dataset.id)) tabele.add(el.dataset.id); },
    wpisy({ dataset: d }) { const o = zakres(); pokaz({ rodzaj: d.rodzaj || 'wydatki', kategoria: d.kategoria || '', szukaj: d.szukaj || '', okres: { od: d.od || o.od, doDnia: d.do || o.doDnia } }); },
  },
};
