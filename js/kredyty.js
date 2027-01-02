// Kredyty z ratami w Planowanych. Bez DOM i bez bazy, żeby dało się je sprawdzić testem.
import { czyLiczySie } from './pieniadze.js';

export const RODZAJE_KREDYTU = { hipoteczny: 'Kredyt hipoteczny', gotowkowy: 'Kredyt gotówkowy', ratalny: 'Zakup na raty', leasing: 'Leasing', inny: 'Inna pożyczka' };

/** "7,25%" → 7.25; null, gdy to nie procent. */
export function procent(tekst) {
  const m = String(tekst).replace(/[\s%]/g, '').replace(',', '.');
  return /^\d{1,2}(\.\d{1,4})?$/.test(m) ? Number(m) : null;
}
// shortcut: odsetki za 1/12 roku, a bank liczy dni, więc wynik różni się o parę złotych; stan z banku wpisuje się w „Zmień”.
export const odsetki = (kapital, oprocentowanie) => Math.round(kapital * oprocentowanie / 1200);

/** Rata równa przy podanej liczbie rat. */
export function rataRowna(kapital, oprocentowanie, raty) {
  const q = oprocentowanie / 1200;
  return Math.ceil(q ? kapital * q / (1 - (1 + q) ** -raty) : kapital / raty);
}

// Tego samego dnia liczą się tylko wpłaty zapisane po wpisaniu stanu. Import dokłada wpisy później, więc jego `dodano` tego nie rozstrzyga.
const poStanie = (t, k) => t.data > k.data_stanu || (t.data === k.data_stanu && !!k.stan_czas && !t.import_id && t.dodano > k.stan_czas);

/** Kapitał po ratach i nadpłatach zapisanych po dniu stanu. Odsetki liczą się raz na termin, także gdy rata przyszła w częściach. */
export function kapital(kredyt, planowane, transakcje) {
  const serie = new Set(planowane.filter(p => p.kredyt_id === kredyt.id).map(p => p.id)), terminy = new Set();
  let zostalo = kredyt.kwota;
  const wplaty = transakcje.filter(t => czyLiczySie(t) && poStanie(t, kredyt) && (serie.has(t.planowana_id) || t.kredyt_id === kredyt.id)).sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0);
  for (const t of wplaty) {
    const termin = t.planowana_id && t.planowany_termin; // rata podzielona na dwa konta to dwie serie, a odsetki są jedne
    if (termin && !terminy.has(termin)) { terminy.add(termin); zostalo += odsetki(zostalo, kredyt.oprocentowanie); }
    zostalo = Math.max(0, zostalo - t.kwota);
  }
  return zostalo;
}

/** Ile rat i odsetek zostało przy stałej racie; null, gdy rata nie pokrywa odsetek. */
export function reszta(kwota, oprocentowanie, rata) {
  let raty = 0, suma = 0;
  while (kwota > 0) {
    const o = odsetki(kwota, oprocentowanie);
    if (rata <= o) return null;
    suma += o; raty++;
    kwota += o - rata;
  }
  return { raty, odsetki: suma };
}
