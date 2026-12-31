// Krótki termin w zakładce Analiza: skrajne poziomy na giełdzie spot OKX i próba na historii. Niczego nie kupuje.
import { rsi, poziomy, probaHistorii } from '../wskazniki.js';
import { polaczenie, wywolaj } from '../api.js';
import * as db from '../db.js';
import { esc, wybor } from '../util.js';
import { liczba as czytaj } from '../krypto.js';

const INTERWALY = [['15m', '15 minut'], ['1H', '1 godzina'], ['4H', '4 godziny']];
let u = { moneta: '', interwal: '1H', prowizja: 0.2 }, wczytane = false, dane = null, blad = '', pytanie = '', proba = 0;

const odrysuj = () => dispatchEvent(new Event('odrysuj'));
const kluczDanych = m => m && m.symbol + u.interwal;
const wybrana = monety => monety.find(m => m.id === u.moneta) || monety[0];

export async function pobierzSwiece(monety) {
  if (!wczytane) { wczytane = true; Object.assign(u, await db.meta('krypto_krotko')); }
  const m = wybrana(monety), k = kluczDanych(m);
  if (!m || pytanie === k) return;
  pytanie = k;
  proba = Date.now();
  blad = '';
  odrysuj();
  try {
    const { swiece } = await wywolaj('krypto', { co: 'swiece', symbol: m.symbol, interwal: u.interwal });
    if (pytanie === k) dane = { k, czas: Date.now(), poziomy: poziomy(swiece), rsi: rsi(swiece.map(s => s[4])) };
  } catch (e) { if (pytanie === k) blad = e.message; } finally { if (pytanie === k) { pytanie = ''; odrysuj(); } }
}

const zapisz = zmiana => { Object.assign(u, zmiana); proba = 0; blad = ''; return db.zapiszMeta('krypto_krotko', { ...u }); };
export const akcjeKrotko = {
  krotkoMoneta: el => zapisz({ moneta: el.value }),
  krotkoInterwal: el => zapisz({ interwal: el.dataset.wartosc }),
  krotkoProwizja(el) {
    const p = el.value.trim() === '0' ? 0 : czytaj(el.value);
    if (p === null || p > 5) throw new Error('Wpisz prowizję w procentach, na przykład 0,2.');
    return zapisz({ prowizja: p });
  },
};

const eur = x => new Intl.NumberFormat('pl-PL', { style: 'currency', currency: 'EUR', useGrouping: 'always', ...(x >= 1 ? {} : { maximumSignificantDigits: 4 }) }).format(x);
const proc = (x, m = 1) => (x > 0 ? '+' : '') + (x * 100).toLocaleString('pl-PL', { minimumFractionDigits: m, maximumFractionDigits: m }).replace('-', '−') + '%';
const kl = x => x < 0 ? 'uwaga' : 'k-majatek';
const wiersz = (nazwa, opis, wartosc, klasa = '') => `<div class="rzad"><span class="opis"><b>${nazwa}</b><small>${opis}</small></span><strong${klasa ? ` class="${klasa}"` : ''}>${wartosc}</strong></div>`;

function wykres(p) {
  const l = p.slice(-120), min = Math.min(...l.map(x => Math.min(x.wejscie, x.swieca[3]))), max = Math.max(...l.map(x => Math.max(x.wyjscie, x.swieca[2]))), o = l.at(-1);
  const x = i => (i / (l.length - 1) * 100).toFixed(2), y = v => (max - v) / (max - min) * 100, linia = (f, lista = l.map((q, i) => [q, i])) => lista.map(([q, i]) => x(i) + ',' + y(f(q)).toFixed(2)).join(' ');
  const pary = l.map((q, i) => [q, i]);
  return `<div class="wsk-wykres"><svg role="img" aria-label="Cena z ostatnich ${l.length} świec. Teraz ${eur(o.cena)}, dolny poziom ${eur(o.wejscie)}, górny ${eur(o.wyjscie)}." viewBox="0 0 100 100" preserveAspectRatio="none">
    <polygon points="${linia(q => q.wyjscie)} ${linia(q => q.wejscie, [...pary].reverse())}"/><polyline class="uwaga" points="${linia(q => q.srodek)}"/><polyline points="${linia(q => q.cena)}"/></svg>
    <svg class="wsk-osy" aria-hidden="true">${[0, 40, 80].map(i => `<text x="${x(i)}%" y="99%"${i ? ' text-anchor="middle"' : ''}>${new Date(l[i].t).toLocaleString('pl-PL', u.interwal === '15m' ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short' })}</text>`).join('')}<text x="100%" y="99%" text-anchor="end">teraz</text></svg></div>
    <p class="wsk-legenda"><small><i></i>Cena</small><small class="uwaga"><i></i>Środek</small><small class="k-majatek"><i class="pole"></i>Między poziomami</small></p>`;
}

export function krotkoHtml(monety, instrukcja) {
  const m = wybrana(monety);
  if (!m) return '<p class="pusto">Dodaj monety do obserwowanych w zakładce Rynek.</p>';
  const aktualne = dane?.k === kluczDanych(m) ? dane : null;
  if (polaczenie() && !pytanie && (!wczytane || Date.now() - proba > 3e5)) setTimeout(() => pobierzSwiece(monety));
  const stary = /^Nieznana akcja/.test(blad);
  const ustawienia = `<section class="karta"><h2>Skrajne poziomy, spot</h2><label for="kr-skrot">Moneta</label><select id="kr-skrot" name="kr_skrot" data-zmiana="krotkoMoneta">${monety.map(x => `<option value="${esc(x.id)}"${x === m ? ' selected' : ''}>${esc(x.symbol)}</option>`).join('')}</select>
    <span class="etykieta">Jedna świeca</span>${wybor(INTERWALY, u.interwal, { akcja: 'krotkoInterwal' }, 'Długość świecy')}
    <label for="kr-prow">Prowizja za jedną transakcję, w procentach</label><input id="kr-prow" inputmode="decimal" data-zmiana="krotkoProwizja" value="${u.prowizja.toLocaleString('pl-PL', { maximumFractionDigits: 3 })}">
    <small>Na OKX spot to zwykle 0,1% przy zleceniu z limitem i 0,2% przy natychmiastowym.</small></section>`;
  const uwaga = blad ? `<p class="uwaga">${stary ? `Serwer nie zna jeszcze krótkiego terminu. Podmień plik Krypto w skrypcie i wdróż nową wersję. <a href="${instrukcja}" target="_blank" rel="noopener">Instrukcja</a>` : esc(blad)}</p>` : '';
  if (!aktualne) return ustawienia + (uwaga || (polaczenie() ? '<p class="cichy" role="status">Pobieram ceny z OKX…</p>' : ''));
  if (!aktualne.poziomy) return ustawienia + uwaga + '<p class="pusto">Ta para ma na OKX za krótką historię.</p>';

  const p = aktualne.poziomy, o = p.at(-1), r = aktualne.rsi, prow = u.prowizja / 100, h = probaHistorii(p, prow);
  const netto = (z, na) => na * (1 - prow) / (z * (1 + prow)) - 1, zysk = netto(o.wejscie, o.wyjscie), strata = netto(o.wejscie, o.stop), dni = Math.round((o.t - p[0].t) / 864e5);
  const stan = o.cena <= o.wejscie ? ['Skrajnie nisko', 'k-majatek'] : o.cena >= o.wyjscie ? ['Skrajnie wysoko', 'uwaga'] : [`Między poziomami, ${Math.round((o.cena - o.wejscie) / (o.wyjscie - o.wejscie) * 100)}% drogi w górę`, ''];
  const opisRsi = r < 30 ? 'wyprzedanie' : r > 70 ? 'przegrzanie' : 'bez skrajności';
  return `${ustawienia}${uwaga}<div class="siatka">
    <section class="karta"><h2>${esc(m.symbol)} teraz ${eur(o.cena)}</h2><p class="wsk-wniosek ${stan[1]}">${stan[0]}</p>${wykres(p)}
      ${wiersz('Wyjście, górny poziom', `${proc(o.wyjscie / o.cena - 1)} od ceny teraz`, eur(o.wyjscie))}
      ${wiersz('Wejście, dolny poziom', `${proc(o.wejscie / o.cena - 1)} od ceny teraz`, eur(o.wejscie))}
      ${wiersz('Stop, gdy spada dalej', 'Tu przyjmujesz stratę', eur(o.stop))}
      <small>RSI ${Math.round(r)}, ${opisRsi}. Poziomy przesuwają się z każdą świecą. Ceny z ${new Date(aktualne.czas).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}, OKX, para ${esc(m.symbol)}/EUR.</small>
      <details><summary>Jak to czytać</summary><small>Środek to średnia z 20 świec, a poziomy leżą 2 odchylenia od niej (wstęgi Bollingera). Cena rzadko je przekracza, ale w silnym spadku potrafi długo iść wzdłuż dolnego. Dlatego dotknięcie poziomu mówi, że jest skrajnie, a nie że cena zawróci.</small></details></section>
    <section class="karta"><h2>Ile zostaje po prowizji</h2>
      ${wiersz('Od wejścia do wyjścia', `Bez prowizji ${proc(o.wyjscie / o.wejscie - 1)}`, proc(zysk), kl(zysk))}
      ${wiersz('Od wejścia do stopu', `Bez prowizji ${proc(o.stop / o.wejscie - 1)}`, proc(strata), 'uwaga')}
      <small>${zysk <= 0 ? 'Prowizja zjada cały ruch między poziomami, więc taka transakcja nie ma sensu.' : `Żeby wyjść na zero, trzeba trafić ${Math.ceil(-strata / (zysk - strata) * 100)} razy na 100. Różnica między ceną kupna i sprzedaży na giełdzie obniża wynik jeszcze trochę.`}</small></section>
    <section class="karta"><h2>Jak działało w ostatnich ${dni} dniach</h2>${h.ile ? `<p class="wsk-wniosek ${kl(h.srednio)}">${h.srednio < 0 ? 'Traciło' : 'Zarabiało'} średnio ${proc(Math.abs(h.srednio), 2).replace('+', '')} na transakcji</p>
      ${wiersz('Zyskowne transakcje', 'Po prowizji', `${h.zyskowne} z ${h.ile}`)}${wiersz('Zawiodło', 'Cena spadła do stopu albo zysk nie pokrył prowizji', `${h.ile - h.zyskowne} z ${h.ile}`)}
      ${wiersz('Najgorsza transakcja', 'Po prowizji', proc(h.najgorszy), 'uwaga')}${wiersz('Wszystkie razem', 'Za każdym razem cała kwota', proc(h.razem), kl(h.razem))}${wiersz('Samo trzymanie monety', 'W tym samym czasie', proc(h.trzymanie), kl(h.trzymanie))}` : '<p class="pusto">Cena ani razu nie przeszła całej drogi.</p>'}
      <small>Zasada próby: kupno na dolnym poziomie, sprzedaż na górnym albo na stopie. ${h.ile < 30 ? 'Transakcji jest mało, więc wynik może być przypadkiem. ' : ''}Przeszłość nie gwarantuje przyszłości.</small></section></div>
    <p class="uwaga">Sprawdziłem tę zasadę na BTC, ETH i SOL, na świecach 15 min, 1 h i 4 h, do 3 lat wstecz. Średnio traciła w każdym z 9 przypadków, nawet bez prowizji. Traktuj poziomy jako pomoc przy wyborze ceny zakupu, a nie sposób na zarabianie.</p>
    <p class="cichy">Sprzedaż za euro albo złote wchodzi do PIT-38. To opis rynku, a nie porada.</p>`;
}
