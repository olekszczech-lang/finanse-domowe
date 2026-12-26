// Budżet miesiąca według 50/30/20. Bez DOM i bez bazy, żeby dało się go sprawdzić testem.
import { FILARY, filar, czyLiczySie, wZlotych } from './pieniadze.js';

/** "2026-01", -1 → "2025-12" */
export function sasiedni(miesiac, o) {
  const [r, m] = miesiac.split('-').map(Number);
  return new Date(Date.UTC(r, m - 1 + o, 1)).toISOString().slice(0, 7);
}

/** Kieszonkowe liczy się raz, w dniu wypłaty, więc ruchy na koncie dziecka są poza budżetem domu. */
export const dziecka = (t, konta, osoby) => osoby.get(konta.get(t.konto_id)?.wlasciciel_id)?.rola === 'dziecko';
// shortcut: ostatni kurs także dla starych wpisów; kurs z dnia wpisu, gdy wpisów w walutach będzie dużo.
/** Kwota wpisu albo terminu w groszach PLN; null, gdy nie ma kursu. */
export const naZlote = (kwota, t, konta, kursy) => wZlotych(kwota, konta.get(t.konto_id)?.waluta, kursy);

/** Miesiąc, do którego budżet liczy wpis. Wypłata z końca miesiąca może iść na następny. */
export const miesiacBudzetu = t => t.nastepny_miesiac ? sasiedni(t.data.slice(0, 7), 1) : t.data.slice(0, 7);

/**
 * Gdzie wpis trafia w budżecie i analizie: { co: filar | 'wplyw' | 'bez' | 'waluta', kwota, id } albo null, gdy jest poza nimi.
 * id: kategoria główna | 'raty' | 'przelewy' | 'bez'. Zwrot za zakup ma kwotę ujemną.
 */
export function zalicz(t, { kategorie, konta, osoby, kursy }) {
  if (!czyLiczySie(t) || dziecka(t, konta, osoby)) return null;
  // Zwrot za zakup to wpływ z kategorią wydatku: zmniejsza wydatki, zamiast powiększać dochód.
  const zwrot = t.typ === 'przychod' && filar({ ...t, typ: 'wydatek' }, kategorie), f = zwrot || filar(t, kategorie);
  if (!f && t.typ !== 'przychod' && t.typ !== 'wydatek') return null;
  const kwota = naZlote(t.kwota, t, konta, kursy);
  if (kwota === null) return { co: 'waluta' };
  const k = kategorie.get(t.kategoria_id);
  if (t.typ === 'przychod' && !zwrot) return { co: 'wplyw', kwota, id: k?.rodzic_id || k?.id || 'bez' };
  const id = t.typ === 'splata-oddana' ? 'raty' : t.typ === 'przelew-wyplyw' ? 'przelewy' : k?.rodzic_id || k?.id || 'bez';
  return { co: f || 'bez', kwota: zwrot ? -kwota : kwota, id };
}

/**
 * otwarte: niezapłacone terminy z planu (planowane.wystapienia). dochod: stała podstawa w groszach albo null.
 * Podstawa bez stałej kwoty to wpływy miesiąca, a w bieżącym także te, które plan dopiero zapowiada.
 * kategorie w filarze: Map(id kategorii głównej | 'raty' | 'przelewy' | 'bez' → kwota).
 */
export function budzet(miesiac, { transakcje, otwarte, kategorie, konta, osoby, podzial, dochod, dzis, kursy }) {
  const w = { wplywy: 0, oczekiwane: 0, bezKategorii: 0, inneWaluty: 0, filary: Object.fromEntries(Object.keys(FILARY).map(f => [f, { wydane: 0, plan: 0, kategorie: new Map() }])) };
  for (const t of transakcje) {
    const p = miesiacBudzetu(t) === miesiac && zalicz(t, { kategorie, konta, osoby, kursy });
    if (!p) continue;
    if (p.co === 'waluta') w.inneWaluty++;
    else if (p.co === 'wplyw') w.wplywy += p.kwota;
    else if (p.co === 'bez') w.bezKategorii += p.kwota;
    else {
      w.filary[p.co].wydane += p.kwota;
      w.filary[p.co].kategorie.set(p.id, (w.filary[p.co].kategorie.get(p.id) || 0) + p.kwota);
    }
  }
  // Zaległości z poprzednich miesięcy też trzeba zapłacić w tym.
  if (miesiac === dzis.slice(0, 7)) for (const { p, kiedy, zostalo: wWalucie } of otwarte) {
    const zostalo = naZlote(wWalucie, p, konta, kursy);
    if (kiedy.slice(0, 7) > miesiac || dziecka(p, konta, osoby) || zostalo === null) continue;
    const f = filar({ ...p, planowana_id: p.id }, kategorie);
    if (f) w.filary[f].plan += zostalo;
    else if (p.typ === 'przychod' && kiedy.startsWith(miesiac)) w.oczekiwane += zostalo;
  }
  w.podstawa = dochod || w.wplywy + w.oczekiwane;
  for (const f in FILARY) w.filary[f].limit = Math.round(w.podstawa * podzial[f] / 100);
  w.wydatki = w.filary.potrzeby.wydane + w.filary.zachcianki.wydane + w.bezKategorii;
  w.odlozone = w.filary.majatek.wydane;
  return w;
}
