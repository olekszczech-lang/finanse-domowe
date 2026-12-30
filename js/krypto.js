// Portfel krypto i dziennik do PIT-38. Bez DOM i bazy. Kwoty w groszach PLN, ilości monet jako zwykłe liczby.
import { czyLiczySie } from './pieniadze.js';

export const RODZAJE = { kupno: 'Kupno', sprzedaz: 'Sprzedaż', platnosc: 'Płatność kartą', zamiana: 'Zamiana monet', nagroda: 'Nagroda lub cashback', przeniesienie: 'Przeniesienie między giełdami', koszty: 'Bilans z PIT-38', pay: 'Przelew do OKX Pay', zpay: 'Powrót z OKX Pay' };
const ZBYCIE = ['sprzedaz', 'platnosc'];
export const UBYWA = [...ZBYCIE, 'pay'];
export const bezSzumu = x => Number(x.toPrecision(12)); // 0,1 + 0,2 ma dać 0,3

/** "0,0125" → 0.0125; null, gdy to nie dodatnia liczba. */
export function liczba(tekst) {
  const t = String(tekst ?? '').replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  return /^\d{1,15}(\.\d{0,18})?$/.test(t) && Number(t) > 0 ? Number(t) : null;
}

export const wazne = operacje => operacje.filter(o => o.status !== 'anulowana').sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : (a.dodano || '') < (b.dodano || '') ? -1 : 1);

/**
 * Średnia cena zakupu razem z prowizją. Zamiana przenosi koszt na nową monetę, więc BTC kupiony za USDC ma koszt w złotych, za które kupiono USDC.
 * Przeniesienie zmienia tylko giełdę: ubywa opłata sieciowa, a cały koszt zostaje przy monetach, które dotarły.
 * `ceny`: Map(moneta_id → cena w zł). Moneta bez ceny ma wartość null i nie wchodzi do sumy.
 */
export function portfel(operacje, ceny) {
  const m = new Map();
  const moneta = id => m.get(id) || m.set(id, { id, ilosc: 0, koszt: 0, zrealizowany: 0, brakuje: 0 }).get(id);
  const dodaj = (id, ilosc, koszt) => { const x = moneta(id); x.ilosc = bezSzumu(x.ilosc + ilosc); x.koszt += koszt; };
  const zdejmij = (id, ilosc) => {
    const x = moneta(id), koszt = x.ilosc > 0 ? x.koszt * Math.min(1, ilosc / x.ilosc) : 0;
    if (ilosc > x.ilosc * (1 + 1e-9)) x.brakuje = bezSzumu(x.brakuje + ilosc - x.ilosc);
    x.ilosc = bezSzumu(Math.max(0, x.ilosc - ilosc));
    x.koszt = x.ilosc ? x.koszt - koszt : 0;
    return koszt;
  };
  for (const o of wazne(operacje)) {
    if (o.rodzaj === 'kupno') dodaj(o.moneta_id, o.ilosc, o.kwota + (o.kwota_prowizji || 0));
    // Pay to osobne konto w aplikacji: monety wychodzą z portfela bez zysku i bez PIT-38, bo podatek liczy się od zapłaty kartą.
    else if (o.rodzaj === 'pay') zdejmij(o.moneta_id, o.ilosc);
    else if (o.rodzaj === 'zpay') dodaj(o.moneta_id, o.ilosc, o.kwota);
    else if (o.rodzaj === 'nagroda') dodaj(o.moneta_id, o.ilosc, 0);
    else if (o.rodzaj === 'zamiana') dodaj(o.moneta_id, o.ilosc, zdejmij(o.moneta_za_id, o.ilosc_za));
    else if (o.rodzaj === 'przeniesienie') dodaj(o.moneta_id, o.ilosc, zdejmij(o.moneta_id, o.ilosc_za));
    else if (ZBYCIE.includes(o.rodzaj)) { const koszt = zdejmij(o.moneta_id, o.ilosc); moneta(o.moneta_id).zrealizowany += o.kwota - (o.kwota_prowizji || 0) - koszt; }
  }
  const monety = [...m.values()].map(x => {
    const wartosc = !x.ilosc ? 0 : ceny.has(x.id) ? Math.round(x.ilosc * ceny.get(x.id) * 100) : null, koszt = Math.round(x.koszt);
    return { ...x, koszt, zrealizowany: Math.round(x.zrealizowany), wartosc, wynik: wartosc === null ? null : wartosc - koszt, srednia: x.ilosc ? x.koszt / x.ilosc / 100 : 0 };
  }).sort((a, b) => (b.wartosc ?? -1) - (a.wartosc ?? -1));
  const suma = pole => monety.reduce((s, x) => s + (x.wartosc === null ? 0 : x[pole]), 0), wartosc = suma('wartosc');
  for (const x of monety) x.udzial = wartosc && x.wartosc ? x.wartosc / wartosc : 0;
  return { monety, wartosc, koszt: suma('koszt'), wynik: suma('wynik'), zrealizowany: monety.reduce((s, x) => s + x.zrealizowany, 0), bezCeny: monety.filter(x => x.wartosc === null).length };
}

/** Ile monet wychodzi z wpisów na jednej giełdzie, do porównania z jej saldem. */
export function stanKonta(operacje, konto_id) {
  const s = new Map(), ruch = (id, ile) => s.set(id, bezSzumu((s.get(id) || 0) + ile));
  for (const o of wazne(operacje)) {
    if (o.rodzaj === 'przeniesienie' && o.konto_za_id === konto_id) ruch(o.moneta_id, -o.ilosc_za);
    if (o.konto_id !== konto_id || o.rodzaj === 'koszty') continue;
    ruch(o.moneta_id, UBYWA.includes(o.rodzaj) ? -o.ilosc : o.ilosc);
    if (o.rodzaj === 'zamiana') ruch(o.moneta_za_id, -o.ilosc_za);
  }
  return s;
}

/**
 * Zakupy z kart, które płacą monetami, jako płatności do PIT-38. Zwrot za zakup zmniejsza przychód. konta: Set, kategorie: Map.
 * Płatność dopisana też ręcznie w Portfelu (to samo konto i kwota, do 3 dni różnicy) liczy się raz. bezPary: ręczne, których nie ma wśród zakupów.
 */
export function zKarty(transakcje, konta, kategorie, operacje) {
  const bezPary = wazne(operacje).filter(o => o.rodzaj === 'platnosc' && konta.has(o.konto_id));
  const zwrot = t => { const k = kategorie.get(t.kategoria_id); return t.typ === 'przychod' && !!k && (kategorie.get(k.rodzic_id) || k).grupa !== 'przychod'; };
  const platnosci = transakcje.filter(t => czyLiczySie(t) && konta.has(t.konto_id) && (t.typ === 'wydatek' || t.typ === 'pozyczka-udzielona' || zwrot(t))).filter(t => {
    const i = zwrot(t) ? -1 : bezPary.findIndex(o => o.konto_id === t.konto_id && o.kwota === t.kwota && Math.abs(Date.parse(o.data) - Date.parse(t.data)) <= 3 * 864e5);
    if (i >= 0) bezPary.splice(i, 1);
    return i < 0;
  }).map(t => ({ rodzaj: 'platnosc', data: t.data, dodano: t.dodano, konto_id: t.konto_id, kwota: zwrot(t) ? -t.kwota : t.kwota }));
  return { platnosci, bezPary };
}

/**
 * Lata do PIT-38. Przychód to sprzedaż i zapłata monetami, koszt to zakup za zwykłe pieniądze i prowizje, w roku poniesienia.
 * Zamiana monety na monetę i nagrody nic tu nie wnoszą. Nadwyżka kosztów przechodzi na następny rok.
 * Bilans ze złożonego zeznania (`koszty`, data 1 stycznia następnego roku) zastępuje nadwyżkę z wpisów, więc dopisane starsze zakupy nie liczą się drugi raz.
 */
export function podatek(operacje) {
  const lata = new Map();
  for (const o of wazne(operacje)) {
    const r = Number(o.data.slice(0, 4)), x = lata.get(r) || lata.set(r, { rok: r, przychod: 0, koszty: 0, bilans: null }).get(r);
    if (ZBYCIE.includes(o.rodzaj)) x.przychod += o.kwota;
    if (o.rodzaj === 'kupno') x.koszty += o.kwota;
    if (o.rodzaj === 'kupno' || ZBYCIE.includes(o.rodzaj)) x.koszty += o.kwota_prowizji || 0;
    if (o.rodzaj === 'koszty') x.bilans += o.kwota;
  }
  const ostatniBilans = Math.max(0, ...[...lata.values()].filter(x => x.bilans !== null).map(x => x.rok));
  let nadwyzka = 0;
  return [...lata.values()].sort((a, b) => a.rok - b.rok).map(({ bilans, ...x }) => {
    const zPoprzednich = bilans ?? nadwyzka, roznica = x.przychod - x.koszty - zPoprzednich;
    nadwyzka = Math.max(0, -roznica);
    const dochod = Math.max(0, roznica);
    return { ...x, rozliczony: x.rok < ostatniBilans, zPoprzednich, dochod, nadwyzka, podatek: Math.round(Math.round(dochod / 100) * 0.19) * 100 }; // podstawa i podatek w pełnych złotych
  });
}

/** Transakcja z OKX → pola operacji. `idMonety(symbol)` zwraca id albo rzuca błąd, gdy moneta jest nieznana. */
export function zOkx(t, konto_id, idMonety) {
  const [baza, kwotowana] = t.para.split('-'), prowizja = -t.prowizja; // OKX podaje opłatę ze znakiem minus
  if (prowizja && ![baza, kwotowana].includes(t.waluta_prowizji)) throw new Error(`prowizja w ${t.waluta_prowizji}`);
  const wBazie = t.waluta_prowizji === baza ? prowizja : 0, wKwotowanej = t.waluta_prowizji === kwotowana ? prowizja : 0;
  const wartosc = t.cena * t.ilosc, kupno = t.strona === 'buy', zl = x => Math.round(x * t.kurs * 100);
  const wspolne = { konto_id, data: t.data, dodano: t.czas, status: 'zapisana', moneta_id: idMonety(baza), ilosc: bezSzumu(kupno ? t.ilosc - wBazie : t.ilosc + wBazie) };
  if (t.kurs) return { ...wspolne, rodzaj: kupno ? 'kupno' : 'sprzedaz', kwota: zl(wartosc), kwota_prowizji: Math.max(0, zl(wKwotowanej)), waluta: kwotowana, kurs: t.kurs };
  const druga = idMonety(kwotowana), ile = bezSzumu(kupno ? wartosc + wKwotowanej : wartosc - wKwotowanej);
  return kupno ? { ...wspolne, rodzaj: 'zamiana', moneta_za_id: druga, ilosc_za: ile }
    : { ...wspolne, rodzaj: 'zamiana', moneta_id: druga, ilosc: ile, moneta_za_id: wspolne.moneta_id, ilosc_za: wspolne.ilosc };
}

/**
 * Czego brakuje do PIT-38: [{ co: 'zakup', moneta_id, ilosc } | { co: 'konto', moneta_id, ilosc, konto_id } | { co: 'kwota', operacja }].
 * zakup: wydano więcej monet, niż kupiono. konto: razem się zgadza, ale na tej giełdzie nie ma historii. kwota: operacja za pieniądze bez kwoty albo kursu.
 */
export function braki(operacje) {
  const w = wazne(operacje), lista = portfel(w, new Map()).monety.filter(m => m.brakuje).map(m => ({ co: 'zakup', moneta_id: m.id, ilosc: m.brakuje })), znane = new Set(lista.map(b => b.moneta_id));
  for (const konto_id of new Set(w.flatMap(o => [o.konto_id, o.konto_za_id]).filter(Boolean)))
    for (const [moneta_id, ile] of stanKonta(w, konto_id)) if (ile < -1e-9 && !znane.has(moneta_id)) lista.push({ co: 'konto', moneta_id, ilosc: -ile, konto_id });
  for (const operacja of w) if (operacja.rodzaj === 'kupno' || ZBYCIE.includes(operacja.rodzaj))
    if (!(operacja.kwota > 0) || (operacja.waluta && operacja.waluta !== 'PLN' && !operacja.kurs)) lista.push({ co: 'kwota', operacja });
  return lista;
}

/**
 * Jak rozdzielić wpłatę, żeby bez sprzedaży zbliżyć się do docelowych udziałów. monety: [{ id, wartosc, cel }], cel w procentach, razem 100.
 * Zwraca [{ id, kwota }], suma to dokładnie wpłata. Monet ponad celem nie dokupuje.
 */
export function rozdzielWplate(monety, wplata) {
  const razem = monety.reduce((s, m) => s + m.wartosc, 0) + wplata;
  const lista = monety.map(m => ({ id: m.id, brak: Math.max(0, razem * m.cel / 100 - m.wartosc) })).filter(m => m.brak).sort((a, b) => b.brak - a.brak), suma = lista.reduce((s, m) => s + m.brak, 0);
  const wynik = lista.map(m => ({ id: m.id, kwota: Math.floor(wplata * m.brak / suma) }));
  if (wynik.length) wynik[0].kwota += wplata - wynik.reduce((s, m) => s + m.kwota, 0);
  return wynik.filter(m => m.kwota);
}

/** Dziennik do Excela: średnik i przecinek dziesiętny, bo tak czyta go polska wersja. */
export function dziennikCsv(operacje, nazwaMonety) {
  const zl = g => g == null ? '' : (g / 100).toFixed(2).replace('.', ','), ile = x => x == null ? '' : String(x).includes('e') ? x.toFixed(18).replace(/0+$/, '').replace('.', ',') : String(x).replace('.', ',');
  const wiersze = wazne(operacje).map(o => [o.data, RODZAJE[o.rodzaj], nazwaMonety(o.moneta_id), ile(o.ilosc), nazwaMonety(o.moneta_za_id), ile(o.ilosc_za), zl(o.kwota), zl(o.kwota_prowizji), o.waluta || '', ile(o.kurs)]);
  return '\ufeff' + [['Data', 'Rodzaj', 'Moneta', 'Ilość', 'Oddana moneta', 'Oddana ilość', 'Kwota PLN', 'Prowizja PLN', 'Waluta', 'Kurs NBP'], ...wiersze]
    .map(w => w.map(p => `"${String(p ?? '').replaceAll('"', '""')}"`).join(';')).join('\r\n');
}
