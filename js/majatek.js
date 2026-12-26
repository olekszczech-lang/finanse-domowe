// Majątek netto: co masz minus co jesteś winien. Bez DOM i bez bazy.
import { wZlotych } from './pieniadze.js';

/**
 * konta: [{ id, waluta, splata_z, saldo }], krypto: wartość portfela, pozyczki: { oddaje, oddajesz }.
 * Konto z operacjami krypto pomijamy: zakup monet nie zmienia jego salda, więc te same pieniądze policzyłyby się drugi raz w portfelu.
 * Ujemne saldo konta odroczonego (Allegro Pay) to dług. pominiete i bezKursu: id kont poza sumą.
 */
export function majatek({ konta, kursy, operacje, krypto, pozyczki }) {
  const gieldy = new Set(operacje.filter(o => o.status !== 'anulowana' && o.rodzaj !== 'koszty').flatMap(o => [o.konto_id, o.konto_za_id]));
  const w = { konta: 0, krypto, pozyczone: pozyczki.oddaje, dlugi: pozyczki.oddajesz, pominiete: [], bezKursu: [] };
  for (const k of konta) {
    const zl = wZlotych(k.saldo, k.waluta, kursy);
    if (gieldy.has(k.id)) w.pominiete.push(k.id);
    else if (zl === null) w.bezKursu.push(k.id);
    else if (k.splata_z && zl < 0) w.dlugi -= zl;
    else w.konta += zl;
  }
  return { ...w, razem: w.konta + w.krypto + w.pozyczone - w.dlugi };
}
