// Własne strategie zakupu krypto: plan kwoty, zakupy zaliczone do planu i sygnały dla reszty. Bez DOM. Kwoty w groszach PLN, ceny sygnałów w dolarach.

/** Kupiono i zostało. Srednia: grosze za jedną monetę, z prowizją; null, gdy nic jeszcze nie kupiono. cena: dzisiejsza cena w zł albo null. */
export function stanStrategii(s, operacje, cena) {
  const zakupy = operacje.filter(o => o.strategia_id === s.id && o.rodzaj === 'kupno' && o.status !== 'anulowana');
  const wydane = zakupy.reduce((x, o) => x + o.kwota + (o.kwota_prowizji || 0), 0), ilosc = zakupy.reduce((x, o) => x + o.ilosc, 0);
  return { zakupy, wydane, ilosc, zostalo: Math.max(0, s.kwota - wydane), ponad: Math.max(0, wydane - s.kwota), srednia: ilosc ? wydane / ilosc : null, wartosc: cena == null ? null : Math.round(ilosc * cena * 100) };
}

/** Zakupy tej samej monety, których nie ma jeszcze w żadnej strategii, od najnowszych. */
export const wolneZakupy = (s, operacje) => operacje.filter(o => o.rodzaj === 'kupno' && o.moneta_id === s.moneta_id && o.kwota > 0 && !o.strategia_id && o.status !== 'anulowana')
  .sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);

/** Trzy równe zakupy (−15%, −30% i zmiana trendu) i termin na resztę. Punkt wyjścia do zmiany, a nie wynik obliczeń. baza: cena w dolarach. */
export function propozycja(zostalo, baza, dzis) {
  const czesc = Math.floor(zostalo / 300) * 100, [r, m, d] = dzis.split('-').map(Number), termin = new Date(Date.UTC(r, m + 5, 1));
  termin.setUTCDate(Math.min(d, new Date(Date.UTC(r, m + 6, 0)).getUTCDate())); // 31 sierpnia + 6 miesięcy to koniec lutego
  return [
    { rodzaj: 'ponizej', prog: Math.round(baza * 0.85), kwota: czesc },
    { rodzaj: 'ponizej', prog: Math.round(baza * 0.7), kwota: czesc },
    { rodzaj: 'trend', tygodnie: 3, kwota: zostalo - 2 * czesc },
    { rodzaj: 'termin', termin: termin.toISOString().slice(0, 10), kwota: null },
  ];
}
