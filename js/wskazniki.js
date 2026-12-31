// Wskaźniki rynku liczone z surowych danych serwera (Krypto.gs, analiza_). Bez DOM. Ceny w dolarach.

const srednia = (a, n, i = a.length - 1) => { let s = 0; for (let j = i - n + 1; j <= i; j++) s += a[j]; return s / n; };
/** Cena podzielona przez średnią z n ostatnich wartości, dla każdego dnia, który ma pełną średnią. */
function doSredniej(a, n) {
  const w = [];
  let s = 0;
  a.forEach((x, i) => { s += x - (i >= n ? a[i - n] : 0); if (i >= n - 1) w.push(x / (s / n)); });
  return w;
}
/** Miejsce ostatniej wartości między najniższą a najwyższą w historii, 0–1, w skali logarytmicznej. */
function miejsce(a) {
  let min = Infinity, max = -Infinity;
  for (const x of a) { min = Math.min(min, x); max = Math.max(max, x); }
  return max > min ? Math.log(a.at(-1) / min) / Math.log(max / min) : 0.5;
}

/** RSI Wildera, 0–100. */
export function rsi(a, n = 14) {
  let g = 0, l = 0;
  for (let i = 1; i < a.length; i++) {
    const z = a[i] - a[i - 1], stare = i > n ? (n - 1) / n : 1; // pierwsze n zmian to zwykła średnia
    g = g * stare + Math.max(z, 0) / n;
    l = l * stare + Math.max(-z, 0) / n;
  }
  return l ? 100 - 100 / (1 + g / l) : g ? 100 : 50;
}

function ema(a, n) {
  let e = srednia(a, n, n - 1);
  for (let i = n; i < a.length; i++) e += (a[i] - e) * 2 / (n + 1);
  return e;
}

/** Roczna zmienność z dziennych zmian: ostatnie `n` dni przed pozycją i. */
function zmiennosc(kroki, n, i = kroki.length) {
  const k = kroki.slice(i - n, i), m = k.reduce((s, x) => s + x, 0) / n;
  return Math.sqrt(k.reduce((s, x) => s + (x - m) ** 2, 0) / n * 365);
}

/**
 * Korytarz w stylu Benjamina Cowena: średnia z 20 tygodni razy granice, które zwężają się z czasem. Jego wzór nie jest publiczny.
 * shortcut: granice dopasowane do szczytów i dołków 2018–2026; dopasować od nowa, gdy cena wyjdzie z korytarza na dłużej.
 */
const rokZ = t => 1970 + t / 864e5 / 365.25;
const GORA = t => Math.exp(0.80 * Math.exp(-0.187 * (rokZ(t) - 2021))), DOL = t => Math.exp(-0.62 * Math.exp(-0.04 * (rokZ(t) - 2018.94)));

/** dni: [[czas, cena]] rosnąco. Tydzień kończy się w niedzielę (UTC), a ostatni może być niepełny. null, gdy historia jest za krótka. */
export function zCen(dni) {
  const poTygodniu = new Map();
  for (const [t, c] of dni) poTygodniu.set(Math.floor((t / 864e5 + 3) / 7), [t, c]);
  const tyg = [...poTygodniu.values()], ceny = dni.map(d => d[1]), tc = tyg.map(d => d[1]);
  if (tyg.length < 200) return null;
  const cena = ceny.at(-1), kroki = ceny.slice(1).map((c, i) => Math.log(c / ceny[i]));
  const korytarz = tyg.slice(19).map(([t, c], i) => { const s = srednia(tc, 20, i + 19); return { t, cena: c, srednia: s, dol: s * DOL(t), gora: s * GORA(t) }; }), k = korytarz.at(-1);
  const s200t = srednia(tc, 200), s200d = srednia(ceny, 200), pas = [srednia(tc, 20), ema(tc, 21)].sort((a, b) => a - b);
  const wahania = [];
  for (let i = 30; i <= kroki.length; i++) wahania.push(zmiennosc(kroki, 30, i));
  let szczyt = dni[0];
  for (const d of dni) if (d[1] > szczyt[1]) szczyt = d;
  return {
    cena, czas: dni.at(-1)[0], korytarz, wKorytarzu: Math.log(cena / k.dol) / Math.log(k.gora / k.dol),
    s200t: { srednia: s200t, roznica: cena / s200t - 1, miejsce: miejsce(doSredniej(tc, 200)), od: tyg[199][0] },
    s200d: { srednia: s200d, roznica: cena / s200d - 1, miejsce: miejsce(doSredniej(ceny, 200)), od: dni[199][0] },
    pas, rsi: rsi(tc), szczyt: { cena: szczyt[1], czas: szczyt[0], spadek: cena / szczyt[1] - 1 },
    zmiennosc: { teraz: wahania.at(-1), rok: zmiennosc(kroki, 365), miejsce: miejsce(wahania), od: dni[30][0] },
  };
}

// Złoto i obligacje w tokenach.
const NIE_ALTY = ['tether-gold', 'pax-gold', 'superstate-short-duration-us-government-securities-fund-ustb'];
/** Ile dużych monet pobiło BTC w 30 dni. Bez BTC i jego opakowań oraz bez stablecoinów i funduszy w tokenach. top: pierwsza setka z zakładki Rynek. */
export function altcoiny(top) {
  const btc = top.find(m => m.id === 'bitcoin');
  if (btc?.z30 == null) return null;
  const alty = top.filter(m => m.z30 != null && Math.abs(m.cena / btc.cena - 1) > 0.02 && !(Math.abs(m.cena - 1) < 0.2 && Math.abs(m.z30) < 3) && !NIE_ALTY.includes(m.id)).slice(0, 50);
  return { lepsze: alty.filter(m => m.z30 > btc.z30).length, razem: alty.length };
}

/** Funding z OKX co 8 godzin → procent rocznie. */
export const fundingRoczny = f => f.length ? f.reduce((s, x) => s + x, 0) / f.length * 3 * 365 * 100 : null;

/** Zmiany w kodzie: ostatnie 4 tygodnie wobec zwykłych 4 tygodni w roku. */
export function ruchKodu(tygodnie) {
  const rok = tygodnie.reduce((s, x) => s + x, 0), teraz = tygodnie.slice(-4).reduce((s, x) => s + x, 0);
  return { teraz, rok, wobecRoku: rok ? teraz / (rok / 13) - 1 : null };
}

/** Słowne podsumowanie. c: wynik zCen(), l: dane z łańcucha, strach: ostatni odczyt. Każda część to null, gdy brakuje danych. */
export function oceny(c, l, strach) {
  const glosy = [];
  const glos = (x, nisko, wysoko) => { if (x != null) glosy.push(x < nisko ? -1 : x > wysoko ? 1 : 0); };
  if (c) { glos(c.wKorytarzu, 0.25, 0.75); glos(c.s200t.roznica, 0, 1); }
  if (c && l.realized) glos(c.cena / l.realized.wartosc, 1.1, 2.5);
  glos(l.zscore?.wartosc, 0.5, 2.5);
  const suma = glosy.reduce((s, x) => s + x, 0);
  return {
    wycena: !glosy.length ? null : suma <= -2 ? 'niska' : suma >= 2 ? 'wysoka' : 'przecietna',
    trend: !c ? null : c.cena < c.s200d.srednia && c.cena < c.pas[0] ? 'spadkowy' : c.cena > c.s200d.srednia && c.cena > c.pas[1] ? 'wzrostowy' : 'niepewny',
    nastroje: strach == null ? null : strach < 25 ? 'Skrajny strach' : strach < 45 ? 'Strach' : strach <= 55 ? 'Neutralne' : strach <= 75 ? 'Chciwość' : 'Skrajna chciwość',
    wahania: !c ? null : c.zmiennosc.teraz > c.zmiennosc.rok * 1.3 ? 'Duże' : c.zmiennosc.teraz < c.zmiennosc.rok * 0.7 ? 'Małe' : 'Zwykłe',
  };
}

/**
 * Skrajne poziomy krótkiego terminu: średnia z 20 zamkniętych świec ± 2 odchylenia, stop kolejne 2 odchylenia niżej.
 * swiece: [[czas, otwarcie, najwyżej, najniżej, zamknięcie]] rosnąco, ostatnia jeszcze trwa. null, gdy historia jest za krótka.
 */
const OKNO = 20, ODCH = 2;
export function poziomy(swiece) {
  if (swiece.length < OKNO * 5) return null;
  const c = swiece.map(s => s[4]);
  return swiece.slice(OKNO).map((s, j) => {
    const a = c.slice(j, j + OKNO), sr = srednia(a, OKNO), o = Math.sqrt(a.reduce((w, x) => w + (x - sr) ** 2, 0) / OKNO);
    return { t: s[0], cena: s[4], swieca: s, srodek: sr, wejscie: sr - ODCH * o, wyjscie: sr + ODCH * o, stop: sr - 2 * ODCH * o };
  });
}

/**
 * Próba na historii: kupno na dolnym poziomie, sprzedaż na górnym albo na stopie. Prowizja to ułamek za jedną stronę.
 * Gdy w jednej świecy cena sięga stopu i celu, liczy się stop, bo kolejności nie widać. Pozycji jeszcze otwartej nie liczymy.
 */
export function probaHistorii(p, prowizja) {
  const wyniki = [];
  let wejscie = null, stop;
  for (const { swieca: [, o, max, min], ...x } of p) {
    let cena = null;
    if (wejscie === null) {
      if (min > x.wejscie) continue;
      wejscie = Math.min(o, x.wejscie);
      stop = wejscie - (x.wejscie - x.stop);
      if (min <= stop) cena = stop;
    } else if (min <= stop) cena = Math.min(o, stop);
    else if (max >= x.wyjscie) cena = Math.max(o, x.wyjscie);
    if (cena !== null) { wyniki.push(cena * (1 - prowizja) / (wejscie * (1 + prowizja)) - 1); wejscie = null; }
  }
  const razem = wyniki.reduce((s, w) => s * (1 + w), 1) - 1;
  return { ile: wyniki.length, zyskowne: wyniki.filter(w => w > 0).length, srednio: wyniki.length ? wyniki.reduce((s, w) => s + w, 0) / wyniki.length : null, najgorszy: Math.min(0, ...wyniki), razem, trzymanie: p.at(-1).cena / p[0].cena - 1 };
}
