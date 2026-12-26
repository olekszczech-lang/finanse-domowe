// Cele oszczędnościowe. Bez DOM i bez bazy, żeby dało się je sprawdzić testem.
import { czyLiczySie } from './pieniadze.js';
import { zalicz } from './budzet.js';

/**
 * Odłożone na cel to dokładnie to, co budżet liczy z tych wpisów jako Majątek, więc obie kwoty zawsze się zgadzają.
 * Wydatek z innej grupy to „wydane na cel”: nie cofa postępu, bo te pieniądze policzyły się przy odkładaniu.
 */
export function stanCelu(cel, transakcje, dane) {
  const w = { wpisy: transakcje.filter(t => t.cel_id === cel.id && czyLiczySie(t)), odlozone: 0, wydane: 0, inneWaluty: 0 };
  for (const t of w.wpisy) {
    const p = zalicz(t, dane);
    if (p?.co === 'waluta') w.inneWaluty++;
    else if (p?.co === 'majatek') w.odlozone += p.kwota;
    else if (p && p.co !== 'wplyw') w.wydane += p.kwota;
  }
  w.zostalo = Math.max(0, cel.kwota_celu - w.odlozone);
  // W dół, żeby 100% oznaczało cel naprawdę osiągnięty.
  w.procent = Math.min(100, Math.max(0, Math.floor(w.odlozone / cel.kwota_celu * 100)));
  return w;
}
