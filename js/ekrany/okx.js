// Zakładka OKX w Krypto: gdzie są pieniądze, ile kosztowała droga PLN → EUR → monety i co się działo na koncie.
import { wiersze, znajdz, zapisz, zapiszUstawienie, ustawienie, kontaAktywne, saldoKonta, kursy, kto } from '../dane.js';
import { kwotaTxt, wZlotych, przelew } from '../pieniadze.js';
import { stanKonta } from '../krypto.js';
import { zdarzenia, doOperacji, kosztWymiany, wymianyWBanku, partie, wPay, stablecoin, HORYZONTY } from '../okx.js';
import { wydziel } from '../subkonta.js';
import { sasiedni } from '../budzet.js';
import { polaczenie, wywolaj } from '../api.js';
import * as db from '../db.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { nazwaDnia, nazwaMiesiaca } from './wpisy.js';

export const INSTRUKCJA = 'https://github.com/olekszczech-lang/finanse-domowe/blob/main/apps-script/WDROZENIE.md#7-krypto-ceny-alerty-i-konto-okx';
const GODZINA = 3600000;
let stan = null; // { czas, salda: { symbol: ilość }, pominiete, bledy }
let blad = '', trwa = false, proba = 0, miesiac = dzien().slice(0, 7);

export const kontaGield = () => kontaAktywne().filter(k => k.wlasciciel_id === kto.osoba_id || k.wlasciciel_id === 'wspolne');
export const kontoOkx = () => ustawienie('krypto_konto_okx', '') || kontaGield().find(k => /okx/i.test(k.nazwa) && !k.nadrzedne_id)?.id || '';
/** Subkonto, z którego płaci karta. Bez niego zakupy monet zabrałyby z Majątku pieniądze na bieżące wydatki. */
export const kontoPay = () => wiersze('KONTA').find(k => k.nadrzedne_id && k.nadrzedne_id === kontoOkx() && !k.ukryte);
const ilosc = (x, s) => new Intl.NumberFormat('pl-PL', { maximumFractionDigits: 8 }).format(x) + ' ' + esc(s);
const procent = (koszt, oddane) => (koszt / oddane * 100).toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + '%';
const operacje = () => wiersze('KRYPTO_OPERACJE').filter(o => o.status !== 'anulowana');

// ---------- pobieranie ----------

export async function wczytajStan() { stan ||= await db.meta('okx') || null; }

/** Po odświeżeniu cen, najwyżej raz na godzinę. Błąd widać w zakładce OKX, więc nie przerywa niczego innego. */
export async function pobierzSamo(idMonety) {
  await wczytajStan();
  if (!kto.admin || !polaczenie() || !kontoPay() || Date.now() - Math.max(proba, Date.parse(stan?.czas) || 0) < GODZINA) return;
  await pobierz(idMonety).catch(() => {});
}

/** idMonety(symbol) → { id, symbol, nazwa } albo błąd, gdy moneta jest nieznana. */
async function pobierz(idMonety) {
  if (trwa) return 0;
  trwa = true;
  proba = Date.now();
  try {
    const n = await zapiszZOkx(idMonety);
    blad = '';
    return n;
  } catch (e) { blad = e.message; throw e; } finally { trwa = false; }
}

async function zapiszZOkx(szukajMonety) {
  const konto = kontoOkx(), pay = kontoPay(), stare = wiersze('OKX_RUCHY');
  // Trzy dni zapasu, bo OKX pokazuje część ruchów z opóźnieniem.
  const od = handel => Math.max(0, Math.max(0, ...stare.filter(r => (r.zrodlo === 'handel') === handel).map(r => Date.parse(r.czas))) - 3 * 864e5);
  const o = await wywolaj('krypto', { co: 'okx', od: od(false), od_handel: od(true) });
  if (!o.ruchy || o.transakcje) throw new Error('stary-serwer');
  const zmiany = [], pominiete = [], noweMonety = new Map(), ruchy = [...stare];
  const idMonety = s => {
    const m = szukajMonety(s);
    if (!znajdz('KRYPTO_MONETY', m.id)) noweMonety.set(m.id, m);
    return m.id;
  };
  for (const { id, ...pola } of o.ruchy) if (!znajdz('OKX_RUCHY', id)) {
    ruchy.push({ id, ...pola });
    zmiany.push({ tabela: 'OKX_RUCHY', id, pola: { ...pola, konto_id: konto } });
  }
  const operacja = (id, pola) => zmiany.push({ tabela: 'KRYPTO_OPERACJE', id, pola, gdyCofniete: { status: 'anulowana' } });

  // Zlecenie z limitem może realizować się po kawałku, więc zapisany zakup rośnie razem z nim.
  const uroslo = (z, o) => z.id.startsWith('zlecenie:') && o.status !== 'anulowana' && (z.symbol === 'EUR' ? z.ilosc_za : z.ilosc) > o.ilosc * 1.000001;
  const nowe = zdarzenia(ruchy).filter(z => { const jest = znajdz('KRYPTO_OPERACJE', 'okx:' + z.id); return ['zakup', 'pay', 'zpay', 'nagroda'].includes(z.co) && (!jest || uroslo(z, jest)); });
  const ceny = await cenyZChwili(nowe);
  for (const z of nowe) try {
    const pola = doOperacji(z, konto, idMonety, s => ceny.get(s + z.czas) ?? null);
    operacja('okx:' + z.id, pola);
    // Saldo Pay sprzed podziału konta już zawiera wcześniejsze zasilenia.
    if ((z.co === 'pay' || z.co === 'zpay') && pola.kwota > 0 && z.data > (znajdz('KONTA', konto).data_salda || '')) {
      const strony = z.co === 'pay' ? { z: konto, na: pay.id } : { z: pay.id, na: konto };
      const juz = wiersze('TRANSAKCJE').some(t => t.typ === 'przelew-wplyw' && t.status !== 'anulowana' && t.konto_id === strony.na && t.data === z.data && Math.abs(t.kwota - pola.kwota) <= pola.kwota * 0.03);
      if (!juz) for (const { id, ...t } of przelew({ ...strony, kwota: pola.kwota, data: z.data, nazwa: z.co === 'pay' ? 'Zasilenie OKX Pay' : 'Powrót z OKX Pay' }))
        zmiany.push({ tabela: 'TRANSAKCJE', id, pola: { ...t, opis: `${String(z.ilosc).replace('.', ',')} ${z.symbol}`, dodano: z.czas }, gdyCofniete: { status: 'anulowana' } });
    }
  } catch (e) { pominiete.push(e.message); }

  for (const { id, ...pola } of noweMonety.values()) zmiany.unshift({ tabela: 'KRYPTO_MONETY', id, pola: { symbol: pola.symbol, nazwa: pola.nazwa, obserwowana: false } });
  if (zmiany.length) await zapisz(zmiany);
  const salda = { ...o.salda };
  for (const e of o.earn) salda[e.symbol] = (salda[e.symbol] || 0) + e.ilosc;
  stan = { czas: new Date().toISOString(), salda, pominiete: [...new Set(pominiete)], bledy: o.bledy };
  await db.zapiszMeta('okx', stan);
  return zmiany.filter(z => z.tabela === 'KRYPTO_OPERACJE').length;
}

/** Map(symbol + czas → cena w EUR z minuty wymiany). */
async function cenyZChwili(lista) {
  const pytania = lista.filter(z => z.co !== 'nagroda').flatMap(z => [z.symbol, z.symbol_za].filter(s => s && s !== 'EUR').map(symbol => ({ symbol, czas: z.czas }))), wynik = new Map();
  for (let i = 0; i < pytania.length; i += 100) {
    const paczka = pytania.slice(i, i + 100), { ceny } = await wywolaj('krypto', { co: 'cenyOkx', pytania: paczka.map(p => ({ symbol: p.symbol, czas: Date.parse(p.czas) })) });
    paczka.forEach((p, j) => wynik.set(p.symbol + p.czas, ceny[j]));
  }
  return wynik;
}

// ---------- widok ----------

/** Obecne saldo jest prawdziwe na dzień ostatniej zmiany konta, więc doliczają się dopiero późniejsze zasilenia. */
const saldoZ = k => k.zmieniono?.slice(0, 10) || dzien(-1);

function podzialKont() {
  const k = znajdz('KONTA', kontoOkx());
  return k ? `<section class="karta"><h2>Najpierw oddziel pieniądze na bieżące wydatki</h2>
    <p>Konto „${esc(k.nazwa)}” z obecnym saldem i wydatkami kartą stanie się subkontem „${esc(k.nazwa)} Pay”. Nad nim powstanie konto „${esc(k.nazwa)}” na oszczędności i monety, poza kwotą „Masz teraz”.</p>
    <p>Obecne saldo ${kwotaTxt(saldoKonta(k), k.waluta)} przyjmuję za prawdziwe na dzień: ${esc(nazwaDnia(saldoZ(k)).toLowerCase())}. Późniejsze zasilenia Pay dopiszą się same jako przelewy, a potem porównaj saldo z OKX.</p>
    <p class="cichy">Bez tego kupione monety mieszałyby się z pieniędzmi na zakupy. Można to cofnąć.</p><div class="obok">${przycisk('Oddziel OKX Pay', { akcja: 'oddzielPay' }, 'glowny')}</div></section>`
    : '<section class="karta"><p class="pusto">Najpierw dodaj konto OKX na ekranie <a href="#konta">Konta</a>.</p></section>';
}

const symbolMonety = id => znajdz('KRYPTO_MONETY', id)?.symbol || id;
const wartosc = (symbol, ile, cenaZl) => { const c = symbol === 'PLN' ? 1 : ['EUR', 'USD'].includes(symbol) ? kursy()[symbol] : cenaZl(symbol); return c ? Math.round(ile * c * 100) : null; };
/** Partie warte co najmniej złotówkę, bo resztki po przelewach nie potrzebują celu. */
const zostalo = cenaZl => partie(operacje(), kontoOkx()).map(p => ({ ...p, symbol: symbolMonety(p.moneta_id), zl: wartosc(symbolMonety(p.moneta_id), p.ilosc, cenaZl) })).filter(p => p.zl === null || p.zl >= 100);

function gdziePieniadze(cenaZl, lista) {
  const pay = kontoPay(), saldo = wZlotych(saldoKonta(pay), pay.waluta, kursy()), pieniadzePay = wPay(operacje(), kontoOkx(), saldo ?? 0), grupa = h => lista.filter(p => p.horyzont === h);
  const rzad = (nazwa, l, uwaga = '', zPay = 0) => `<div class="rzad"><span class="opis"><b>${nazwa}</b><small${uwaga}>${esc(Object.entries(l.reduce((s, p) => ({ ...s, [p.symbol]: (s[p.symbol] || 0) + p.ilosc }), {})).map(([s, i]) => ilosc(i, s)).concat(zPay ? ['w Pay ' + kwotaTxt(zPay)] : []).join(', ')) || 'nic'}${l.some(p => p.zl === null) ? ', część bez ceny' : ''}</small></span><strong>${kwotaTxt(l.reduce((s, p) => s + (p.zl || 0), zPay))}</strong></div>`;
  const gotowka = ['EUR', 'PLN', 'USD'].map(symbol => ({ symbol, ilosc: stan?.salda[symbol] || 0, zl: wartosc(symbol, stan?.salda[symbol] || 0, cenaZl) })).filter(p => p.ilosc && (p.zl === null || p.zl >= 100)), nierozdzielone = [...gotowka, ...grupa(null)];
  return `<section class="karta lista"><div class="naglowek"><h2>Na co są pieniądze</h2></div>
    <a class="rzad" href="#konta"><span class="opis"><b>Bieżące w Pay</b><small>${pieniadzePay.biezace === saldo ? `Saldo ${esc(pay.nazwa)} według wpisów` : `Z salda ${kwotaTxt(saldo ?? 0)}`}</small></span><strong>${saldo === null ? 'brak kursu' : kwotaTxt(pieniadzePay.biezace)}</strong></a>
    ${grupa('biezace').length ? rzad('Bieżące, jeszcze nie w Pay', grupa('biezace')) : ''}${['krotko', 'srednio', 'dlugo'].map(h => rzad(HORYZONTY[h], grupa(h), '', pieniadzePay[h])).join('')}${nierozdzielone.length ? rzad('Bez celu', nierozdzielone, ' class="uwaga"') : ''}</section>`;
}

const wyborCelu = (id, wybrany, opis, pusty = '', pole = 'horyzont') => `<select name="okx_cel_${esc(id)}" data-zmiana="horyzont" data-pole="${pole}" data-id="${esc(id)}" aria-label="${esc(opis)}">${pusty && `<option value="">${pusty}</option>`}${Object.entries(HORYZONTY).map(([k, n]) => `<option value="${k}"${k === wybrany ? ' selected' : ''}>${n}</option>`).join('')}</select>`;

/** Zakupy, z których coś jeszcze zostało na OKX. Najpierw te bez celu. */
function cele(lista) {
  if (!lista.length) return '';
  const w = [...lista].sort((a, b) => !!a.horyzont - !!b.horyzont || (a.data < b.data ? 1 : -1)), czeka = lista.filter(p => !p.horyzont).length;
  return `<section class="karta lista"><div class="naglowek"><h2>Cel zakupu</h2>${czeka ? `<span class="uwaga">do wyboru: ${czeka}</span>` : ''}</div>
    ${w.map(p => `<div class="operacja"><span class="opis"><b>${ilosc(p.ilosc, p.symbol)}</b><small>${esc(nazwaDnia(p.data))}${p.zl === null ? '' : ', teraz ' + kwotaTxt(p.zl)}</small></span>
      ${wyborCelu(p.id, p.horyzont, `Na co jest ${p.symbol}, ${nazwaDnia(p.data)}`, 'Wybierz cel')}</div>`).join('')}
    <p class="cichy stopka">Widać to, co zostało na OKX. Zasilenie Pay jest bieżące, dopóki nie wybierzesz inaczej w Ruchach.</p></section>`;
}

/** Wszystko, co kosztowało: wymiany w banku i na giełdzie. [{ nazwa, data, oddane, koszt }] */
function kroki(lista) {
  const konta = new Set([kontoOkx(), kontoPay().id]), bank = wymianyWBanku(lista.filter(z => z.co === 'wplata'), wiersze('TRANSAKCJE'), konta);
  return { bank, kroki: [...lista.filter(z => bank.has(z.id)).map(z => ({ nazwa: 'PLN → EUR w banku', data: z.data, ...bank.get(z.id) })),
    ...operacje().filter(o => o.konto_id === kontoOkx() && kosztWymiany(o)).map(o => ({ nazwa: o.rodzaj === 'zamiana' ? `${symbolMonety(o.moneta_za_id)} → ${symbolMonety(o.moneta_id)}` : o.rodzaj === 'kupno' ? `${o.waluta || 'PLN'} → ${symbolMonety(o.moneta_id)}` : `${symbolMonety(o.moneta_id)} → ${o.waluta || 'PLN'}`, data: o.data, ...kosztWymiany(o) }))] };
}

function koszty(wszystkie, bezBanku) {
  const razem = new Map(), wMiesiacu = wszystkie.filter(k => k.data.startsWith(miesiac));
  for (const k of wMiesiacu) { const r = razem.get(k.nazwa) || razem.set(k.nazwa, { oddane: 0, koszt: 0 }).get(k.nazwa); r.oddane += k.oddane; r.koszt += k.koszt; }
  const suma = l => l.reduce((s, k) => s + k.koszt, 0);
  return `<section class="karta lista"><div class="naglowek"><h2>Koszt wymian</h2></div>
    <div class="naglowek"><button type="button" class="kwadrat" data-akcja="okxMiesiac" data-o="-1" aria-label="Poprzedni miesiąc">${ikona('wstecz', 20)}</button><b>${esc(nazwaMiesiaca(miesiac))}</b><button type="button" class="kwadrat" data-akcja="okxMiesiac" data-o="1" aria-label="Następny miesiąc"${miesiac >= dzien().slice(0, 7) ? ' disabled' : ''}>${ikona('prawo', 20)}</button></div>
    ${[...razem].map(([nazwa, r]) => `<div class="rzad"><span class="opis"><b>${esc(nazwa)}</b><small>wymienione ${kwotaTxt(r.oddane)}, koszt ${procent(r.koszt, r.oddane)}</small></span><strong>${kwotaTxt(r.koszt)}</strong></div>`).join('') || '<p class="pusto">Nie ma wymian ze znanym kosztem w tym miesiącu.</p>'}
    ${razem.size > 1 ? `<div class="rzad"><span class="opis"><b>Razem</b></span><strong>${kwotaTxt(suma(wMiesiacu))}</strong></div>` : ''}
    ${bezBanku ? `<p class="uwaga stopka">Wpłaty EUR bez znalezionej wymiany z PLN: ${bezBanku}. Wczytaj wyciąg z Revoluta, a policzę też ten krok.</p>` : ''}
    <p class="cichy stopka">Od początku: ${kwotaTxt(suma(wszystkie))}. W banku liczę różnicę do średniego kursu NBP, a na OKX do ceny giełdowej z tej samej minuty. Kwota ujemna to zysk. Kosztu samej płatności kartą OKX nie udostępnia.</p></section>`;
}

const NAZWY = { wplata: 'Wpłata', wyplata: 'Wypłata', pay: 'Do Pay', zpay: 'Z Pay', earn: 'Do Earn', zearn: 'Z Earn', nagroda: 'Nagroda', bezceny: 'Zakup bez ceny' };
function historia(lista, bank) {
  const w = lista.filter(z => z.data.startsWith(miesiac) && z.co !== 'handlowe').reverse();
  return `<section class="karta lista"><div class="naglowek"><h2>Ruchy</h2><small>${esc(nazwaMiesiaca(miesiac))}</small></div>${w.map(z => {
    const o = znajdz('KRYPTO_OPERACJE', 'okx:' + z.id), k = z.co === 'zakup' ? o && kosztWymiany(o) : bank.get(z.id);
    const nazwa = z.co === 'zakup' ? `${z.symbol_za} → ${z.symbol}` : NAZWY[z.co] ? `${NAZWY[z.co]}: ${z.symbol}` : `Nierozpoznany ruch ${z.symbol}, kod ${z.typ_okx}`;
    const cel = z.co === 'pay' && o && o.status !== 'anulowana' ? wyborCelu(o.id, o.horyzont || 'biezace', `Na co jest zasilenie Pay, ${nazwaDnia(z.data)}`)
      : z.co === 'zakup' && o && o.status !== 'anulowana' && o.rodzaj !== 'kupno' ? (pole => wyborCelu(o.id, o[pole], `Z jakiego terminu: ${nazwa}, ${nazwaDnia(z.data)}`, 'Z jakiego terminu?', pole))(o.rodzaj === 'zamiana' ? 'z_horyzontu' : 'horyzont') : '';
    return `<div class="${cel ? 'operacja' : 'rzad'}"><span class="opis"><b>${esc(nazwa)}</b><small>${esc(nazwaDnia(z.data))}${k ? `, koszt ${kwotaTxt(k.koszt)} (${procent(k.koszt, k.oddane)})` : ''}${z.co === 'bezceny' ? ', dopisz go w Portfelu' : ''}</small></span><span class="kr-cena"><strong>${z.minus ? '−' : ''}${ilosc(z.ilosc, z.symbol)}</strong>${z.co === 'zakup' ? `<small>−${ilosc(z.ilosc_za, z.symbol_za)}</small>` : ''}</span>${cel}</div>`;
  }).join('') || '<p class="pusto">Nie ma ruchów w tym miesiącu.</p>'}</section>`;
}

function polaczenieHtml() {
  if (!kto.admin || !polaczenie()) return '<section class="karta"><p class="cichy">Dane z OKX pobiera tylko właściciel, na urządzeniu połączonym z Arkuszem.</p></section>';
  const suma = {};
  for (const [id, ile] of stanKonta(wiersze('KRYPTO_OPERACJE'), kontoOkx())) { const s = znajdz('KRYPTO_MONETY', id)?.symbol || id; suma[s] = (suma[s] || 0) + ile; }
  // Do 0,02 monety za dolara to zaokrąglenia OKX, a nie brakujący ruch.
  const roznice = stan ? [...new Set([...Object.keys(stan.salda), ...Object.keys(suma)])].filter(s => !['EUR', 'PLN', 'USD'].includes(s) && Math.abs((stan.salda[s] || 0) - (suma[s] || 0)) > (stablecoin(s) ? 0.02 : Math.max(stan.salda[s] || 0, suma[s] || 0) * 1e-4)) : [];
  const opcje = kontaGield().filter(k => !k.nadrzedne_id).map(k => `<option value="${esc(k.id)}"${k.id === kontoOkx() ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('');
  return `<section class="karta"><h2>Połączenie z OKX</h2>
    ${blad ? `<p class="uwaga" role="status">${blad === 'stary-serwer' ? `Skrypt w Arkuszu ma starszą wersję. Podmień w nim plik Krypto i wdróż nową wersję. <a href="${INSTRUKCJA}" target="_blank" rel="noopener">Instrukcja</a>` : esc(blad)}</p>` : ''}
    ${stan ? `<p class="cichy">Ostatnio pobrane: ${esc(new Date(stan.czas).toLocaleString('pl-PL', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }))}</p>
      ${roznice.length ? `<p class="uwaga">Saldo nie zgadza się z wpisami. Monety przysłane z innej giełdy dodaj w Portfelu jako „Przeniesienie między giełdami”.</p>${roznice.map(s => `<p><b>${esc(s)}</b> <small>na OKX ${ilosc(stan.salda[s] || 0, '')}, z wpisów ${ilosc(suma[s] || 0, '')}</small></p>`).join('')}` : '<p>Monety na OKX zgadzają się z wpisami.</p>'}
      ${stan.pominiete.length ? `<p class="uwaga">Pominięte: ${esc(stan.pominiete.join('; '))}.</p>` : ''}${stan.bledy.length ? `<p class="uwaga">Nie udało się odczytać: ${esc(stan.bledy.join('; '))}</p>` : ''}` : ''}
    <form data-akcja="okx"><label for="kr-okx">Konto w aplikacji</label><select id="kr-okx" name="kr_okx" data-zmiana="kontoOkx"><option value="">Wybierz</option>${opcje}</select>
      <div class="obok"><button class="ciemny">Pobierz z OKX</button><a class="ciemny" href="${INSTRUKCJA}" target="_blank" rel="noopener">Instrukcja</a></div></form>
    <small>Pobiera się samo po otwarciu Krypto, najwyżej raz na godzinę. Klucz „tylko odczyt” zostaje w Twoim skrypcie Google.</small></section>`;
}

/** cenaZl(symbol): cena monety w złotych albo null. */
export function okxHtml(cenaZl) {
  if (!kontoPay()) return podzialKont();
  const lista = zdarzenia(wiersze('OKX_RUCHY')), zakupy = zostalo(cenaZl), { bank, kroki: wszystkie } = kroki(lista);
  const bezBanku = lista.filter(z => z.co === 'wplata' && z.symbol === 'EUR' && z.data.startsWith(miesiac) && !bank.has(z.id)).length;
  return `<div class="siatka">${gdziePieniadze(cenaZl, zakupy)}${cele(zakupy)}${koszty(wszystkie, bezBanku)}${historia(lista, bank)}${polaczenieHtml()}</div>`;
}

export const akcjeOkx = idMonety => ({
  async oddzielPay() {
    const k = znajdz('KONTA', kontoOkx()), id = crypto.randomUUID();
    const [glowne, ...reszta] = wydziel(k, 'Pay', { id, dzis: saldoZ(k), operacje: wiersze('KRYPTO_OPERACJE') });
    glowne.pola.oszczednosci = true;
    const { cofnij } = await zapisz([glowne, ...reszta, { tabela: 'USTAWIENIA', id: 'krypto_konto_okx', pola: { wartosc: JSON.stringify(id) }, gdyCofniete: { wartosc: '""' } }]);
    komunikat(`Oddzielono ${k.nazwa} Pay`, cofnij);
  },
  async kontoOkx(el) { await zapiszUstawienie('krypto_konto_okx', el.value); },
  okxMiesiac(el) { miesiac = sasiedni(miesiac, Number(el.dataset.o)); },
  async horyzont(el) {
    const { cofnij } = await zapisz([{ tabela: 'KRYPTO_OPERACJE', id: el.dataset.id, pola: { [el.dataset.pole]: el.value || null } }]);
    komunikat(el.value ? 'Termin: ' + HORYZONTY[el.value].toLowerCase() : 'Bez terminu', cofnij);
  },
  async okx() {
    if (!kontoPay()) throw new Error('Najpierw oddziel OKX Pay.');
    const n = await pobierz(idMonety).catch(e => { throw e.message === 'stary-serwer' ? new Error('Skrypt w Arkuszu ma starszą wersję.') : e; });
    komunikat(n ? 'Nowe operacje z OKX: ' + n : 'Nie ma nowych operacji.');
  },
});
