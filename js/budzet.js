// Budżet miesiąca według 50/30/20. Bez DOM i bez bazy, żeby dało się go sprawdzić testem.
import { FILARY, filar, czyLiczySie } from './pieniadze.js';

/** "2026-01", -1 → "2025-12" */
export function sasiedni(miesiac, o) {
  const [r, m] = miesiac.split('-').map(Number);
  return new Date(Date.UTC(r, m - 1 + o, 1)).toISOString().slice(0, 7);
}

/**
 * otwarte: niezapłacone terminy z planu (planowane.wystapienia). dochod: stała podstawa w groszach albo null.
 * Podstawa bez stałej kwoty to wpływy miesiąca, a w bieżącym także te, które plan dopiero zapowiada.
 * kategorie w filarze: Map(id kategorii głównej | 'raty' | 'przelewy' | 'bez' → kwota).
 */
export function budzet(miesiac, { transakcje, otwarte, kategorie, konta, osoby, podzial, dochod, dzis }) {
  const w = { wplywy: 0, oczekiwane: 0, bezKategorii: 0, inneWaluty: 0, filary: Object.fromEntries(Object.keys(FILARY).map(f => [f, { wydane: 0, plan: 0, kategorie: new Map() }])) };
  // Kieszonkowe liczy się raz, w dniu wypłaty, więc ruchy na koncie dziecka są poza budżetem domu.
  const dziecka = t => osoby.get(konta.get(t.konto_id)?.wlasciciel_id)?.rola === 'dziecko';
  // shortcut: tylko złotówki; inne waluty dojdą razem z kursami.
  const wZlotowkach = t => (konta.get(t.konto_id)?.waluta || 'PLN') === 'PLN';

  for (const t of transakcje) {
    if (!t.data.startsWith(miesiac) || !czyLiczySie(t) || dziecka(t)) continue;
    // Zwrot za zakup to wpływ z kategorią wydatku: zmniejsza wydatki, zamiast powiększać dochód.
    const zwrot = t.typ === 'przychod' && filar({ ...t, typ: 'wydatek' }, kategorie), f = zwrot || filar(t, kategorie), kwota = zwrot ? -t.kwota : t.kwota;
    if (!f && t.typ !== 'przychod' && t.typ !== 'wydatek') continue;
    if (!wZlotowkach(t)) w.inneWaluty++;
    else if (t.typ === 'przychod' && !zwrot) w.wplywy += t.kwota;
    else if (!f) w.bezKategorii += t.kwota;
    else {
      const k = kategorie.get(t.kategoria_id), id = t.typ === 'splata-oddana' ? 'raty' : t.typ === 'przelew-wyplyw' ? 'przelewy' : k?.rodzic_id || k?.id || 'bez';
      w.filary[f].wydane += kwota;
      w.filary[f].kategorie.set(id, (w.filary[f].kategorie.get(id) || 0) + kwota);
    }
  }
  // Zaległości z poprzednich miesięcy też trzeba zapłacić w tym.
  if (miesiac === dzis.slice(0, 7)) for (const { p, kiedy, zostalo } of otwarte) {
    if (kiedy.slice(0, 7) > miesiac || dziecka(p) || !wZlotowkach(p)) continue;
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
