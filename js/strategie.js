// Własne strategie krypto: plan kwoty, zaliczone zakupy i sprzedaże, przykładowe sygnały. Bez DOM. Kwoty w groszach PLN, ceny sygnałów w dolarach.

import { bezSzumu } from './krypto.js';

const czysto = o => o.rodzaj === 'sprzedaz' ? o.kwota - (o.kwota_prowizji || 0) : o.kwota + (o.kwota_prowizji || 0);
/**
 * Kupiono, sprzedano i co zostało. `zostalo`: pieniądze z planu, które czekają na zakup; sprzedaż ich nie zwiększa.
 * `srednia`: grosze za jedną kupioną monetę, z prowizją, albo null. `cena`: dzisiejsza cena w zł albo null.
 * shortcut: liczy sprzedaż za pieniądze; zamiana monety na monetę wymaga wyceny z jej dnia, dodać, gdy ktoś tak wychodzi ze strategii.
 */
export function stanStrategii(s, operacje, cena) {
  const wpisy = operacje.filter(o => o.strategia_id === s.id && o.status !== 'anulowana'), rodzaju = r => wpisy.filter(o => o.rodzaj === r), suma = (lista, f) => lista.reduce((x, o) => x + f(o), 0);
  const kupna = rodzaju('kupno'), sprzedaze = rodzaju('sprzedaz'), wydane = suma(kupna, czysto), odzyskane = suma(sprzedaze, czysto), kupione = suma(kupna, o => o.ilosc);
  const ilosc = Math.max(0, bezSzumu(kupione - suma(sprzedaze, o => o.ilosc))), wartosc = cena == null ? null : Math.round(ilosc * cena * 100);
  return { wpisy: [...kupna, ...sprzedaze], wydane, odzyskane, ilosc, zostalo: Math.max(0, s.kwota - wydane), ponad: Math.max(0, wydane - s.kwota), srednia: kupione ? wydane / kupione : null, wartosc, wynik: wartosc === null ? null : wartosc + odzyskane - wydane };
}

/** Zakupy i sprzedaże tej samej monety, których nie ma jeszcze w żadnej strategii, od najnowszych. */
export const wolneOperacje = (s, operacje) => operacje.filter(o => ['kupno', 'sprzedaz'].includes(o.rodzaj) && o.moneta_id === s.moneta_id && o.kwota > 0 && !o.strategia_id && o.status !== 'anulowana')
  .sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);

function zaMiesiace(dzien, ile) {
  const [r, m, d] = dzien.split('-').map(Number), ostatni = new Date(Date.UTC(r, m + ile, 0)).getUTCDate(); // 31 sierpnia + 6 miesięcy to koniec lutego
  return new Date(Date.UTC(r, m - 1 + ile, Math.min(d, ostatni))).toISOString().slice(0, 10);
}

/** Trzy równe zakupy (−15%, −30% i zmiana trendu) i termin na resztę. Punkt wyjścia do zmiany, a nie wynik obliczeń. baza: cena w dolarach. */
export function propozycja(zostalo, baza, dzis) {
  const czesc = Math.floor(zostalo / 300) * 100;
  return [
    { rodzaj: 'ponizej', prog: Math.round(baza * 0.85), kwota: czesc },
    { rodzaj: 'ponizej', prog: Math.round(baza * 0.7), kwota: czesc },
    { rodzaj: 'trend', tygodnie: 3, kwota: zostalo - 2 * czesc },
    { rodzaj: 'termin', termin: zaMiesiace(dzis, 6), kwota: null },
  ];
}

/** Zysk 20%, strata 15% i termin miesiąc przed dniem, w którym pieniądze są potrzebne. Też tylko punkt wyjścia. */
export function propozycjaSprzedazy(baza, potrzebne_od, dzis) {
  const wczesniej = potrzebne_od && zaMiesiace(potrzebne_od, -1);
  return [{ rodzaj: 'powyzej', prog: Math.round(baza * 1.2) }, { rodzaj: 'ponizej', prog: Math.round(baza * 0.85) }, { rodzaj: 'termin', termin: wczesniej > dzis ? wczesniej : potrzebne_od > dzis ? potrzebne_od : zaMiesiace(dzis, 6) }]
    .map(p => ({ ...p, co: 'sprzedaj', procent: 100 }));
}
