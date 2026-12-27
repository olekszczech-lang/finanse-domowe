// Majątek netto: co masz minus co jesteś winien. Bez DOM i bez bazy.
import { wZlotych } from './pieniadze.js';
import { stanCelu } from './cele.js';
import { zalicz, dziecka } from './budzet.js';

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

/**
 * Pieniądze pod ręką: bez kont dzieci, kont oszczędnościowych, długu odroczonego i kwot odłożonych na aktywne cele.
 * konta: [{ …, saldo }] bez ukrytych. Zwraca { konta: [{ k, naCele, kwota }], razem, naCele, bezKursu }; kwota jest w walucie konta, a razem w PLN.
 */
// shortcut: gdy konto z celem ma też zwykłe pieniądze, przelew bez celu nie mówi, które odeszły; wybór celu przy wypłacie, gdy zacznie to mylić.
export function podReka({ konta, transakcje, cele, dane }) {
  const moje = new Map(konta.filter(k => !k.oszczednosci && !k.splata_z && !dziecka({ konto_id: k.id }, dane.konta, dane.osoby)).map(k => [k.id, k]));
  const wplywy = new Map(transakcje.filter(t => t.typ === 'przelew-wplyw' && t.id_pary).map(t => [t.id_pary, t.konto_id])), odlozone = new Map();
  for (const c of cele.filter(c => c.status !== 'anulowana')) {
    const { wpisy } = stanCelu(c, transakcje, dane), tu = new Map();
    let wydane = 0;
    for (const t of wpisy) {
      const p = zalicz(t, dane), na = wplywy.get(t.id_pary);
      // Odłożone na konto, którego tu nie ma, i wydane na majątek nie leży już na żadnym z tych kont.
      if (p?.co === 'majatek' && t.typ === 'przelew-wyplyw') { if (moje.has(na)) tu.set(na, (tu.get(na) || 0) + p.kwota); }
      else if (moje.has(t.konto_id) && p && !['majatek', 'wplyw', 'waluta'].includes(p.co)) wydane += p.kwota;
    }
    for (const [id, ile] of tu) {
      const zeszlo = Math.min(ile, Math.max(0, wydane));
      wydane -= zeszlo;
      odlozone.set(id, (odlozone.get(id) || 0) + ile - zeszlo);
    }
  }
  const w = { konta: [], razem: 0, naCele: 0, bezKursu: [] };
  for (const k of moje.values()) {
    const naCele = (k.waluta || 'PLN') === 'PLN' ? Math.min(odlozone.get(k.id) || 0, Math.max(0, k.saldo)) : 0, kwota = k.saldo - naCele, zl = wZlotych(kwota, k.waluta, dane.kursy);
    w.konta.push({ k, naCele, kwota });
    w.naCele += naCele;
    if (zl === null) w.bezKursu.push(k.id); else w.razem += zl;
  }
  return w;
}
