// Majątek netto: co masz minus co jesteś winien. Bez DOM i bez bazy.
import { wZlotych } from './pieniadze.js';
import { stanCelu } from './cele.js';
import { zalicz, dziecka, naZlote } from './budzet.js';

/** Konta z operacjami krypto: ich saldo i wartość monet to te same pieniądze. */
export const kontaZMonetami = operacje => new Set(operacje.filter(o => o.status !== 'anulowana' && o.rodzaj !== 'koszty').flatMap(o => [o.konto_id, o.konto_za_id]).filter(Boolean));

/**
 * konta: [{ id, waluta, splata_z, saldo }], krypto: wartość portfela, pozyczki: { oddaje, oddajesz }.
 * Konto z operacjami krypto pomijamy: zakup monet nie zmienia jego salda, więc te same pieniądze policzyłyby się drugi raz w portfelu.
 * Ujemne saldo konta odroczonego (Allegro Pay) to dług. pominiete i bezKursu: id kont poza sumą.
 */
export function majatek({ konta, kursy, operacje, krypto, pozyczki }) {
  const gieldy = kontaZMonetami(operacje);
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

/**
 * Map(konto → ile leży na nim na ten cel) dla kont z Set `konta`. Wydatki na cel z tych kont zmniejszają kwotę.
 * Przelew z celem, ale bez `filar`, to przeniesienie już odłożonych pieniędzy na inne konto, a nie nowa wpłata.
 */
// shortcut: gdy konto z celem ma też zwykłe pieniądze, przelew bez celu nie mówi, które odeszły; wybór celu przy wypłacie, gdy zacznie to mylić.
export function gdzieCel(cel, transakcje, dane, konta) {
  const { wpisy } = stanCelu(cel, transakcje, dane), pary = new Set(wpisy.map(t => t.id_pary).filter(Boolean)), tu = new Map();
  const wplywy = new Map(transakcje.filter(t => t.typ === 'przelew-wplyw' && pary.has(t.id_pary)).map(t => [t.id_pary, t.konto_id])), przeniesienia = [];
  let wydane = 0;
  for (const t of wpisy) {
    const p = zalicz(t, dane), na = wplywy.get(t.id_pary);
    if (p?.co === 'majatek' && t.typ === 'przelew-wyplyw') { if (na) tu.set(na, (tu.get(na) || 0) + p.kwota); }
    else if (na && !t.filar && t.typ === 'przelew-wyplyw') przeniesienia.push({ t, na, ile: naZlote(t.kwota, t, dane.konta, dane.kursy) || 0 });
    else if (konta.has(t.konto_id) && p && !['majatek', 'wplyw', 'waluta'].includes(p.co)) wydane += p.kwota;
  }
  for (const { t, na, ile } of przeniesienia.sort((a, b) => a.t.data < b.t.data ? -1 : a.t.data > b.t.data ? 1 : 0)) {
    const x = Math.min(ile, tu.get(t.konto_id) || 0);
    if (!x) continue;
    tu.set(t.konto_id, tu.get(t.konto_id) - x);
    tu.set(na, (tu.get(na) || 0) + x);
  }
  // Odłożone na konto, którego tu nie ma, i wydane na majątek nie leży już na żadnym z tych kont.
  for (const id of [...tu.keys()]) if (!konta.has(id)) tu.delete(id);
  for (const [id, ile] of tu) {
    const zeszlo = Math.min(ile, Math.max(0, wydane));
    wydane -= zeszlo;
    tu.set(id, ile - zeszlo);
  }
  return tu;
}

/**
 * Pieniądze pod ręką: bez kont dzieci, kont oszczędnościowych, długu odroczonego i kwot odłożonych na aktywne cele.
 * konta: [{ …, saldo }] bez ukrytych. Zwraca { konta: [{ k, naCele, kwota }], razem, naCele, bezKursu }; kwota jest w walucie konta, a razem w PLN.
 */
export function podReka({ konta, transakcje, cele, dane }) {
  const moje = new Map(konta.filter(k => !k.oszczednosci && !k.splata_z && !dziecka({ konto_id: k.id }, dane.konta, dane.osoby)).map(k => [k.id, k]));
  const odlozone = new Map();
  for (const c of cele) if (c.status !== 'anulowana') for (const [id, ile] of gdzieCel(c, transakcje, dane, moje)) odlozone.set(id, (odlozone.get(id) || 0) + ile);
  const w = { konta: [], razem: 0, naCele: 0, bezKursu: [] };
  for (const k of moje.values()) {
    const naCele = (k.waluta || 'PLN') === 'PLN' ? Math.min(odlozone.get(k.id) || 0, Math.max(0, k.saldo)) : 0, kwota = k.saldo - naCele, zl = wZlotych(kwota, k.waluta, dane.kursy);
    w.konta.push({ k, naCele, kwota });
    w.naCele += naCele;
    if (zl === null) w.bezKursu.push(k.id); else w.razem += zl;
  }
  return w;
}
