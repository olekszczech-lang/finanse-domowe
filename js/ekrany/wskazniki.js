// Zakładka Analiza w Krypto: wskaźniki rynku z krótkim wyjaśnieniem. Opisuje stan, nie doradza kupna ani sprzedaży.
import { zCen, altcoiny, fundingRoczny, ruchKodu, oceny } from '../wskazniki.js';
import { polaczenie, wywolaj } from '../api.js';
import * as db from '../db.js';
import { esc } from '../util.js';

let dane = null, ceny = null, blad = '', trwa = false, proba = 0;
const GODZINA = 36e5;
const NAZWY = { realized: 'Realized Price', sth: 'STH Realized Price', zscore: 'MVRV-Z Score', wiek: 'LTH Supply', wiekDawniej: 'LTH Supply sprzed 90 dni' };

const odrysuj = () => dispatchEvent(new Event('odrysuj'));
const przyjmij = d => { dane = d; ceny = zCen(d.dni); };

/** Najpierw zapamiętana kopia, potem świeże dane. */
export async function pobierzAnalize(idy) {
  if (trwa) return;
  trwa = true;
  proba = Date.now();
  try {
    if (!dane) { const kopia = await db.meta('krypto_analiza'); if (kopia) przyjmij(kopia); }
    odrysuj();
    if (!polaczenie()) return;
    const { czas, dni, funding, strach, lancuch, kod, bledy } = await wywolaj('krypto', { co: 'analiza', monety: idy });
    // Bez cen zostają poprzednie: wykres sprzed dnia mówi więcej niż puste miejsce.
    przyjmij({ czas, dni: dni.length ? dni : dane?.dni || [], funding, strach, lancuch, kod, bledy });
    await db.zapiszMeta('krypto_analiza', dane);
    blad = '';
  } catch (e) { blad = e.message; } finally { trwa = false; odrysuj(); }
}

const liczba = (x, m = 0) => x.toLocaleString('pl-PL', { maximumFractionDigits: m, minimumFractionDigits: m, useGrouping: 'always' }).replace('-', '−');
const usd = x => liczba(x) + '\u00a0$';
const proc = x => (x > 0 ? '+' : '') + liczba(x * 100) + '%';
const dzien = t => new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
const rok = t => new Date(t).getUTCFullYear();
const gdzie = x => `${liczba(Math.abs(x) * 100)}% ${x < 0 ? 'poniżej' : 'powyżej'}`;

/** Suwak: gdzie jest dzisiejsza wartość między dwoma końcami, x od 0 do 1. */
const suwak = (x, lewy, prawy) => `<svg class="wsk-suwak" height="16" aria-hidden="true"><rect y="5" width="100%" height="6" rx="3"/><circle cx="${(2 + Math.min(1, Math.max(0, x)) * 96).toFixed(1)}%" cy="8" r="6"/></svg><span class="naglowek wsk-konce"><small>${lewy}</small><small>${prawy}</small></span>`;
const wsk = (nazwa, wartosc, opis, jak, { kl = '', skala = '' } = {}) => `<div class="wsk"><div class="naglowek"><b>${nazwa}</b><strong${kl ? ` class="${kl}"` : ''}>${wartosc}</strong></div><small>${opis}</small>${skala}<details><summary>Jak to czytać</summary><small>${jak}</small></details></div>`;
const brak = (nazwa, jak) => wsk(nazwa, 'brak danych', 'Źródło teraz nie odpowiada. Spróbuję ponownie później.', jak, { kl: 'cichy' });
const grupa = (tytul, wniosek, kl, lista) => `<section class="karta wsk-grupa"><h2>${tytul}</h2><p class="wsk-wniosek ${kl}">${wniosek}</p>${lista.filter(Boolean).join('')}</section>`;

/** Ten sam powód przy kilku wskaźnikach opisujemy raz: „A, B: powód”. */
function opisBledow(bledy) {
  const poPowodzie = new Map();
  for (const b of bledy) { const i = b.indexOf(': '), n = b.slice(0, i), p = b.slice(i + 2); poPowodzie.set(p, [...(poPowodzie.get(p) || []), NAZWY[n] || n]); }
  return [...poPowodzie].map(([p, n]) => n.join(', ') + ': ' + p).join(' ');
}

function wykres(c) {
  const k = c.korytarz.filter(x => rok(x.t) >= rok(c.czas) - 5), t0 = k[0].t, t1 = k.at(-1).t;
  const min = Math.log(Math.min(...k.map(x => Math.min(x.dol, x.cena)))), max = Math.log(Math.max(...k.map(x => Math.max(x.gora, x.cena))));
  const x = t => (t - t0) / (t1 - t0) * 100, y = v => (max - Math.log(v)) / (max - min) * 100, p = (l, f) => l.map(q => x(q.t).toFixed(2) + ',' + y(f(q)).toFixed(2)).join(' ');
  const progi = [1e3, 2.5e3, 5e3, 1e4, 2.5e4, 5e4, 1e5, 2.5e5, 5e5, 1e6].filter(v => y(v) > 3 && y(v) < 97), lata = Array.from({ length: 5 }, (_, i) => rok(t1) - 4 + i);
  return `<div class="wsk-wykres"><svg role="img" aria-label="Cena bitcoina na tle korytarza z ostatnich lat. Dziś ${usd(c.cena)}, korytarz od ${usd(k.at(-1).dol)} do ${usd(k.at(-1).gora)}." viewBox="0 0 100 100" preserveAspectRatio="none">
    <polygon points="${p(k, q => q.gora)} ${p([...k].reverse(), q => q.dol)}"/><polyline class="uwaga" points="${p(k, q => q.srednia)}"/><polyline points="${p(k, q => q.cena)}"/></svg>
    <svg class="wsk-osy" aria-hidden="true">${progi.map(v => `<text x="100%" y="${(y(v) * 0.9).toFixed(1)}%" dx="62" dy="4" text-anchor="end">${liczba(v / 1000, v % 1000 ? 1 : 0)} tys.</text>`).join('')}${lata.map(r => `<text x="${x(Date.UTC(r, 0, 1)).toFixed(1)}%" y="99%" text-anchor="middle">${r}</text>`).join('')}</svg></div>
    <p class="wsk-legenda"><small><i></i>Cena</small><small class="uwaga"><i></i>Średnia z 20 tygodni</small><small class="k-majatek"><i class="pole"></i>Korytarz</small></p>`;
}

function grupy(rynek, monety) {
  const c = ceny, l = dane.lancuch, strach = dane.strach[0], o = oceny(c, l, strach), alt = altcoiny(rynek?.top || []), fund = fundingRoczny(dane.funding);
  const odczyt = x => `Odczyt z ${dzien(x.dzien)}.`, rekord = rynek?.top.find(m => m.id === 'bitcoin')?.szczyt;
  const jak = {
    realized: 'To średnia cena, po której ostatnio zmieniły właściciela wszystkie bitcoiny. Poniżej niej przeciętny posiadacz jest na stracie. Tak bywało pod koniec bessy, ale cena potrafiła jeszcze spaść.',
    zscore: 'Porównuje wartość rynku z tym, ile zapłacili posiadacze. Około zera i niżej bywało tanio, wysoko bywało drogo. Szczyty są coraz niższe, więc stare progi ostrzegawcze przestają działać.',
    sth: 'W hossie ta cena często działa jak podłoga, a w bessie jak sufit. Powrót ponad nią to jeden z pierwszych znaków poprawy.',
    lth: 'Gdy przybywa monet bez ruchu, cierpliwi posiadacze je zbierają. Gdy ubywa, sprzedają albo przenoszą. Tutaj liczą się monety bez ruchu od 6 miesięcy, a w serwisach zwykle od 155 dni, więc wyniki się różnią.',
    strach: 'Łączy zmienność, obrót, media i udział BTC. Skrajny strach może trwać tygodniami, więc sam nie jest sygnałem zakupu. Źródło: <a href="https://alternative.me/crypto/fear-and-greed-index/" target="_blank" rel="noopener">Alternative.me</a>.',
    funding: 'To opłata, którą płacą sobie grający na kredyt na wzrost i na spadek. Gdy jest bardzo wysoka, na przykład ponad 30% rocznie, rośnie ryzyko gwałtownej przeceny. Średnia z 30 dni na OKX.',
    alt: 'O sezonie altcoinów mówi się zwykle, gdy przez 90 dni wygrywa co najmniej trzy czwarte monet. Lepszy wynik może oznaczać tylko mniejszy spadek.',
  };
  const wycena = { niska: ['Tanio na tle historii', 'k-majatek'], wysoka: ['Drogo na tle historii', 'uwaga'], przecietna: ['Ani tanio, ani drogo', ''] }[o.wycena] || ['Brak danych', 'cichy'];
  const trend = { spadkowy: ['Trend spadkowy', 'uwaga'], wzrostowy: ['Trend wzrostowy', 'k-majatek'], niepewny: ['Bez wyraźnego kierunku', ''] }[o.trend] || ['Brak danych', 'cichy'];
  const wiek = l.wiek?.wartosc, dawniej = l.wiekDawniej?.wartosc, udzialStarych = wiek && wiek.stare / wiek.razem;

  const lista = [
    grupa('Czy jest tanio?', ...wycena, [
      c && wsk('Średnia z 200 tygodni', proc(c.s200t.roznica), `Cena jest ${gdzie(c.s200t.roznica)} średniej z prawie 4 lat (${usd(c.s200t.srednia)}).`, 'Pokazuje, ile przeciętnie płacono przez ostatnie 4 lata. Poniżej niej cena bywała rzadko, ale potrafiła tam zostać wiele miesięcy.', { skala: suwak(c.s200t.miejsce, 'najtaniej od ' + rok(c.s200t.od), 'najdrożej') }),
      c && wsk('Spadek od rekordu', proc(rekord == null ? c.szczyt.spadek : rekord / 100), `Najwyższe zamknięcie dnia: ${usd(c.szczyt.cena)}, ${dzien(c.szczyt.czas)}.`, 'Pokazuje skalę przeceny, a nie jej koniec. W poprzednich bessach spadek przekraczał 70%.'),
      l.realized ? wsk('Realized Price', usd(l.realized.wartosc), `${c ? `Bitcoin jest dziś ${gdzie(c.cena / l.realized.wartosc - 1)}. ` : ''}${odczyt(l.realized)}`, jak.realized) : brak('Realized Price', jak.realized),
      l.zscore ? wsk('MVRV-Z Score', liczba(l.zscore.wartosc, 2), `Tylko dla BTC. ${odczyt(l.zscore)}`, jak.zscore) : brak('MVRV-Z Score', jak.zscore),
    ]),
    grupa('W którą stronę idzie rynek?', ...trend, c ? [
      wsk('Średnia z 200 dni', proc(c.s200d.roznica), `Cena jest ${c.s200d.roznica < 0 ? 'poniżej' : 'powyżej'} średniej (${usd(c.s200d.srednia)}).`, 'Cena nad średnią to zwykle trend wzrostowy, pod nią spadkowy. Sygnał przychodzi z opóźnieniem, dlatego nie łapie szczytów ani dołków.', { skala: suwak(c.s200d.miejsce, 'najniżej od ' + rok(c.s200d.od), 'najwyżej') }),
      wsk('Pas wsparcia hossy', c.cena < c.pas[0] ? 'Pod pasem' : c.cena > c.pas[1] ? 'Nad pasem' : 'W pasie', `Pas to dziś od ${usd(c.pas[0])} do ${usd(c.pas[1])} (średnie z 20 i 21 tygodni).`, 'Drugi wskaźnik znany od Benjamina Cowena. W hossie cena zwykle odbija się od pasa, a w bessie nie może się nad nim utrzymać.'),
      wsk('RSI, tygodniowe', liczba(c.rsi), c.rsi < 30 ? 'Strefa wyprzedania (poniżej 30).' : c.rsi > 70 ? 'Strefa przegrzania (powyżej 70).' : 'Między wyprzedaniem (30) a przegrzaniem (70).', 'Mierzy tempo zmian z 14 tygodni. W silnym trendzie może długo zostać przy jednym końcu skali.', { skala: suwak(c.rsi / 100, '0', '100') }),
    ] : []),
    grupa('Co robią posiadacze?', c && l.sth ? (c.cena < l.sth.wartosc ? 'Nowi kupujący są na stracie' : 'Nowi kupujący są na plusie') : 'Brak danych', c && l.sth ? c.cena < l.sth.wartosc ? 'uwaga' : 'k-majatek' : 'cichy', [
      l.sth ? wsk('STH Realized Price', usd(l.sth.wartosc), `Średni zakup z ostatnich 5 miesięcy. ${c ? `Bitcoin jest dziś ${gdzie(c.cena / l.sth.wartosc - 1)}. ` : ''}${odczyt(l.sth)}`, jak.sth) : brak('STH Realized Price', jak.sth),
      wiek ? wsk('LTH Supply', liczba(udzialStarych * 100) + '%', `Tyle bitcoinów leży bez ruchu ponad 6 miesięcy: ${liczba(wiek.stare / 1e6, 1)} mln.${dawniej ? ` Przez 90 dni ${wiek.stare < dawniej.stare ? 'ubyło' : 'przybyło'} ${liczba(Math.abs(wiek.stare - dawniej.stare) / 1e6, 1)} mln.` : ''} ${odczyt(l.wiek)}`, jak.lth, { skala: suwak(udzialStarych, '0%', '100% monet') }) : brak('LTH Supply', jak.lth),
      wsk('CBD', '<a href="https://studio.glassnode.com/charts/indicators.CostBasisDistributionHeatmap" target="_blank" rel="noopener">Wykres Glassnode</a>', 'Pokazuje, przy jakich cenach kupiono najwięcej monet.', 'Duże skupiska często działają jak wsparcie pod ceną albo opór nad nią. Glassnode nie udostępnia tych danych za darmo do pobrania, dlatego jest tu tylko link.'),
    ]),
    grupa('Jakie są nastroje?', o.nastroje || 'Brak danych', o.nastroje ? '' : 'cichy', [
      strach == null ? brak('Strach i chciwość', jak.strach) : wsk('Strach i chciwość', liczba(strach), dane.strach[30] == null ? 'Indeks od 0 do 100.' : `Miesiąc temu było ${liczba(dane.strach[30])}.`, jak.strach, { skala: suwak(strach / 100, '0, strach', '100, chciwość') }),
      fund == null ? brak('Koszt gry na wzrost', jak.funding) : wsk('Koszt gry na wzrost', liczba(fund) + '% rocznie', fund > 30 ? 'Dużo osób gra na wzrost na kredyt, więc rynek jest przegrzany.' : fund < 0 ? 'Przeważa gra na spadek.' : 'Rynek nie jest przegrzany kredytem.', jak.funding),
      c && wsk('Zmienność, 30 dni', liczba(c.zmiennosc.teraz * 100) + '% rocznie', `W ostatnim roku było to ${liczba(c.zmiennosc.rok * 100)}%.`, 'Im wyższa, tym mniejsza kwota daje takie samo ryzyko. Nie mówi, w którą stronę pójdzie cena.', { skala: suwak(c.zmiennosc.miejsce, 'najspokojniej od ' + rok(c.zmiennosc.od), 'najgwałtowniej') }),
    ]),
    grupa('Gdzie płyną pieniądze?', !alt ? 'Brak danych' : alt.lepsze > alt.razem / 2 ? 'Altcoiny lepsze od BTC' : 'Bitcoin lepszy od altcoinów', alt ? '' : 'cichy', [
      rynek && wsk('Udział BTC w rynku', liczba(rynek.btc) + '%', 'Część wartości całego rynku, która przypada na bitcoina.', 'Rosnący udział oznacza, że pieniądze uciekają do BTC. Spadający, że płyną do mniejszych, bardziej ryzykownych monet.', { skala: suwak(rynek.btc / 100, '0%', '100%') }),
      alt ? wsk('Altcoiny lepsze od BTC', `${alt.lepsze} z ${alt.razem}`, 'Tyle dużych monet miało w 30 dni lepszy wynik niż bitcoin.', jak.alt, { skala: suwak(alt.lepsze / alt.razem, '0', String(alt.razem)) }) : brak('Altcoiny lepsze od BTC', jak.alt),
    ]),
    grupa('Czy projekt się rozwija?', 'Zmiany w kodzie, 4 tygodnie', '', monety.length ? monety.slice(0, 10).map(m => kod(m, dane.kod[m.id])) : ['<p class="pusto">Dodaj monety do obserwowanych w zakładce Rynek.</p>']),
  ];
  const male = { niska: 'Niska', wysoka: 'Wysoka', przecietna: 'Przeciętna' }[o.wycena] || 'brak danych', kierunek = { spadkowy: 'Spadkowy', wzrostowy: 'Wzrostowy', niepewny: 'Niepewny' }[o.trend] || 'brak danych';
  const zdanie = [{ niska: 'Bitcoin jest tani na tle historii.', wysoka: 'Bitcoin jest drogi na tle historii.', przecietna: 'Bitcoin nie jest ani tani, ani drogi na tle historii.' }[o.wycena], { spadkowy: 'Trend jest spadkowy.', wzrostowy: 'Trend jest wzrostowy.', niepewny: 'Trend nie ma wyraźnego kierunku.' }[o.trend]].filter(Boolean).join(' ');
  return { lista, zdanie, kafle: [['Wycena', male, wycena[1]], ['Trend', kierunek, trend[1]], ['Nastroje', o.nastroje || 'brak danych', ''], ['Wahania', o.wahania || 'brak danych', o.wahania === 'Duże' ? 'uwaga' : '']] };
}

function kod(m, k) {
  const jak = 'Spadek przez wiele miesięcy może znaczyć, że projekt gaśnie. To wskazówka do wyboru monety na lata, a nie momentu zakupu. Liczę tylko główne repozytorium, a liczbę zmian łatwo zawyżyć.';
  if (!k) return brak(esc(m.symbol), jak);
  if (!k.repo) return wsk(esc(m.symbol), 'brak kodu', 'CoinGecko nie podaje repozytorium tej monety.', jak, { kl: 'cichy' });
  const r = ruchKodu(k.tygodnie), osoby = `${k.pelne ? '' : 'Co najmniej '}${k.osoby}`;
  return wsk(esc(m.symbol), liczba(r.teraz), `${r.wobecRoku === null ? 'Brak zmian przez cały rok.' : Math.abs(r.wobecRoku) < 0.005 ? 'Tyle co w zwykłym miesiącu.' : `To ${gdzie(r.wobecRoku)} średniej z 4 tygodni w ostatnim roku.`} Osoby zmieniające kod: ${osoby.toLowerCase()}. <a href="https://github.com/${esc(k.repo)}" target="_blank" rel="noopener">${esc(k.repo)}</a>`, jak, { kl: r.wobecRoku !== null && r.wobecRoku < -0.5 ? 'uwaga' : '' });
}

/** rynek: ostatnie ceny z zakładki Rynek; monety: obserwowane. */
export function analizaHtml(rynek, monety, instrukcja) {
  if (Date.now() - proba > (dane && !blad ? GODZINA : 3e5)) setTimeout(() => pobierzAnalize(monety.map(m => m.id))); // po narysowaniu, nie w trakcie
  const stary = /^Nieznana akcja/.test(blad), link = `<a href="${instrukcja}" target="_blank" rel="noopener">Instrukcja</a>`;
  const uwaga = blad ? `<p class="uwaga">${stary ? 'Serwer nie zna jeszcze analizy rynku. Podmień plik Krypto w skrypcie i wdróż nową wersję. ' + link : esc(blad)}</p>` : '';
  if (!dane) return uwaga || `<p class="cichy" role="status">${trwa || polaczenie() ? 'Pobieram dane do analizy…' : ''}</p>`;
  const g = grupy(rynek, monety), k = ceny?.korytarz.at(-1), w = ceny?.wKorytarzu;
  return `${uwaga}<p class="wsk-wniosek">${g.zdanie}</p>
    <dl class="kr-dane wsk-kafle">${g.kafle.map(([n, v, kl]) => `<div><dt>${n}</dt><dd class="${kl}">${v}</dd></div>`).join('')}</dl>
    ${ceny ? `<section class="karta"><h2>Korytarz w stylu Cowena</h2><p class="wsk-wniosek">${w < 0 ? 'Poniżej korytarza' : w > 1 ? 'Powyżej korytarza' : `${w < 1 / 3 ? 'Dolna' : w > 2 / 3 ? 'Górna' : 'Środkowa'} część, ${liczba(w * 100)}% wysokości`}</p>
      <small>Bitcoin ${usd(ceny.cena)}, a korytarz sięga dziś od ${usd(k.dol)} do ${usd(k.gora)}.</small>${wykres(ceny)}
      <details><summary>Jak to czytać</summary><small>Środek to średnia z 20 tygodni, a granice zwężają się z czasem, bo wahania bitcoina maleją. Blisko dołu bywały dołki, blisko góry szczyty. Granice są dopasowane do lat 2018–2026, więc opisują przeszłość i nie są prognozą. Wzór Benjamina Cowena nie jest publiczny, dlatego to własna wersja.</small></details></section>` : ''}
    <div class="siatka">${g.lista.join('')}</div>
    ${dane.bledy.length ? `<p class="uwaga">Część źródeł nie odpowiedziała: ${esc(opisBledow(dane.bledy))}</p>` : ''}
    <p class="cichy">Wskaźniki opisują przeszłość i często się mylą. To pomoc w ocenie ryzyka, a nie porada, żeby kupić albo sprzedać. Dane z ${esc(new Date(dane.czas).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}: OKX, CoinGecko, Alternative.me, <a href="https://bitcoin-data.com" target="_blank" rel="noopener">BGeometrics</a>, GitHub.</p>`;
}
