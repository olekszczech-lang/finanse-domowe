// Terminy, zaległości i „bezpiecznie do wydania”. Bez DOM, bazy i importów: Kod.gs ma dosłowną kopię tego pliku.
// Po zmianie uruchom: node apps-script/wklej-planowane.js. Pilnuje tego test.

export const czyWplyw = typ => typ === 'przychod' || typ === 'splata-otrzymana';
export const dodajDni = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const ileDni = (od, doDnia) => Math.round((Date.parse(doDnia) - Date.parse(od)) / 864e5);
/** Zawsze licząc od pierwszego terminu: 31 stycznia → 28 lutego → 31 marca. */
function dodajMiesiace(d, n) {
  const [r, m, dz] = d.split('-').map(Number);
  const ostatni = new Date(Date.UTC(r, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(r, m - 1 + n, Math.min(dz, ostatni))).toISOString().slice(0, 10);
}

/** Wszystkie terminy płatności do dnia `doDnia` włącznie. */
export function terminy(p, doDnia) {
  const lista = [], co = p.co_ile || 1, razy = p.powtarzanie ? p.liczba_rat || 5000 : 1;
  for (let i = 0; i < razy; i++) {
    const d = p.powtarzanie === 'tydzien' ? dodajDni(p.termin, 7 * co * i) : dodajMiesiace(p.termin, co * i * (p.powtarzanie === 'rok' ? 12 : 1));
    if (d > doDnia || (p.koniec && d > p.koniec)) break;
    lista.push(d);
  }
  return lista;
}

/**
 * Każdy termin jest osobną pozycją, więc dwie niezapłacone raty to dwie zaległości.
 * Zapłacone wynika z transakcji (planowana_id + planowany_termin), dlatego anulowanie wpisu przywraca zaległość.
 */
export function wystapienia(planowane, wyjatki, transakcje, doDnia) {
  const wplaty = new Map(), zmienione = new Map(), wynik = [];
  for (const t of transakcje) if (t.planowana_id && t.status !== 'anulowana') {
    const k = t.planowana_id + ':' + t.planowany_termin;
    wplaty.set(k, (wplaty.get(k) || 0) + t.kwota);
  }
  let zasieg = doDnia;
  for (const w of wyjatki) {
    zmienione.set(w.planowana_id + ':' + w.termin, w);
    if (w.przelozono_na && w.przelozono_na <= doDnia && w.termin > zasieg) zasieg = w.termin;
  }
  for (const p of planowane) {
    if (p.status === 'anulowana') continue;
    terminy(p, zasieg).forEach((termin, i) => {
      const klucz = p.id + ':' + termin, w = zmienione.get(klucz) || {}, zaplacono = wplaty.get(klucz) || 0;
      const kwota = w.kwota || p.kwota, kiedy = w.przelozono_na || termin, zostalo = Math.max(0, kwota - zaplacono);
      if (kiedy <= doDnia) wynik.push({ klucz, p, termin, kiedy, kwota, zaplacono, zostalo, numer: i + 1,
        ruszone: !!(zaplacono || w.kwota || w.przelozono_na || w.status), otwarte: zostalo > 0 && w.status !== 'pominieta' });
    });
  }
  return wynik.sort((a, b) => a.kiedy < b.kiedy ? -1 : a.kiedy > b.kiedy ? 1 : 0);
}

/** Najbliższa wypłata: pierwszy wpływ wart co najmniej połowę największego, żeby zasiłek nie skracał okresu. Bez wypłat 30 dni. */
export function doWyplaty(otwarte, dzis) {
  const wplywy = otwarte.filter(w => w.p.typ === 'przychod' && w.kiedy >= dzis);
  const prog = Math.max(0, ...wplywy.map(w => w.kwota)) / 2, wyplata = wplywy.find(w => w.kwota >= prog)?.kiedy || null;
  const koniec = wyplata ? dodajDni(wyplata, -1) : dodajDni(dzis, 30);
  return { wyplata, koniec: koniec < dzis ? dzis : koniec };
}

/** Pieniądze na kontach minus zaległości i płatności przed wypłatą. Oczekiwanych wpływów nie dolicza. */
export function bezpiecznie(naKontach, otwarte, konta, dzis) {
  const { wyplata, koniec } = doWyplaty(otwarte, dzis);
  const zTychKont = w => { const k = konta.get(w.p.konto_id); return !k || (k.do_wydania && (k.waluta || 'PLN') === 'PLN'); };
  const odjete = otwarte.filter(w => !czyWplyw(w.p.typ) && w.kiedy <= koniec && zTychKont(w)).reduce((s, w) => s + w.zostalo, 0);
  const kwota = naKontach - odjete, dni = Math.max(1, ileDni(dzis, koniec) + 1);
  return { kwota, odjete, wyplata, koniec, dziennie: Math.floor(Math.max(0, kwota) / dni) };
}
