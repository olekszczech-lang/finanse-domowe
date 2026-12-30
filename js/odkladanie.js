// Pieniądze, których nie warto wydać, choć leżą na koncie: fundusz na rzadkie wydatki i „najpierw odłóż”. Bez DOM i bez bazy.
import { zalicz, miesiacBudzetu } from './budzet.js';
import { czyWplyw } from './planowane.js';

export const nrMiesiaca = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7));
/** Przez ile miesięcy zbierać na płatność; 0, gdy wraca częściej niż co pół roku. Na jednorazową najwyżej rok. */
export const okres = p => !p.powtarzanie ? 12 : p.powtarzanie === 'rok' ? 12 * (p.co_ile || 1) : p.powtarzanie === 'miesiac' && p.co_ile >= 6 ? p.co_ile : 0;

/**
 * Ile z pieniędzy na kontach powinno już czekać na rzadkie wydatki z planu. od: dzień włączenia funduszu, wcześniej nic nie zbieramy.
 * Płatności do dnia `koniec` (przed wypłatą) pomija, bo odejmuje je już bezpiecznie(). Pełna kwota jest gotowa miesiąc przed terminem.
 * { lista: [{ w, miesiecznie, odlozone }], miesiecznie, odlozone }
 */
export function fundusz(otwarte, { od, koniec, dzis, konta }) {
  const lista = [];
  for (const w of otwarte) {
    const { p, kiedy, zostalo } = w, n = okres(p), k = konta.get(p.konto_id);
    if (!n || kiedy <= koniec || czyWplyw(p.typ) || p.konto_do_id || p.konto_dziecka_id) continue;
    if (k && (!k.do_wydania || (k.waluta || 'PLN') !== 'PLN')) continue;
    const start = Math.max(nrMiesiaca(od), nrMiesiaca(kiedy) - n), ile = Math.max(1, nrMiesiaca(kiedy) - start), minelo = nrMiesiaca(dzis) - start + 1;
    if (minelo > 0) lista.push({ w, miesiecznie: Math.ceil(zostalo / ile), odlozone: Math.min(zostalo, Math.ceil(zostalo * minelo / ile)) });
  }
  const suma = pole => lista.reduce((s, x) => s + x[pole], 0);
  return { lista, miesiecznie: suma('miesiecznie'), odlozone: suma('odlozone') };
}

/** Ile w miesiącu trafiło do Majątku, tak samo jak w budżecie. */
export const odlozoneW = (miesiac, transakcje, dane) => transakcje.reduce((s, t) => { const p = miesiacBudzetu(t) === miesiac && zalicz(t, dane); return p?.co === 'majatek' ? s + p.kwota : s; }, 0);

const SUBSKRYPCJE = 'kat-rozrywka-sport-subskrypcje-oprogramowanie-i-subskrypcje'; // id z pliku startowego
/** Oznaczona ręcznie albo, gdy nikt nie wybrał, z kategorii subskrypcji. */
export const czySubskrypcja = p => p.typ === 'wydatek' && !!p.powtarzanie && (p.subskrypcja ?? p.kategoria_id === SUBSKRYPCJE);
/** Koszt serii w ciągu roku. */
export const rocznie = p => Math.round(p.kwota * ({ tydzien: 365.25 / 7, miesiac: 12, rok: 1 }[p.powtarzanie] || 0) / (p.co_ile || 1));
