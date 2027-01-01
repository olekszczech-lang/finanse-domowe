// Czy każde kupno, sprzedaż i płatność monetami ma potwierdzenie: wyciąg, paragon albo wgrany plik.
import { ileDni } from './planowane.js';

/**
 * operacje: kupno, sprzedaż i ręczne płatności z KRYPTO_OPERACJE. platnosci: z zKarty(), każda z `wpis` z TRANSAKCJE.
 * wyciagi, dowody: wiersze tabel WYCIAGI i DOWODY. Wynik: [{ klucz, co: 'gielda' | 'karta', konto_id, data, kwota, nazwa, operacja, dowod, wWyciagu }], najnowsze pierwsze.
 * screeny: `dowody` z pliku panelu ([{ id, data, symbol, ilosc }], tylko OKX), symbol(moneta_id) → skrót monety.
 * dowod: 'plik', 'screen', 'api' (pobrane z OKX, bez pliku), 'wyciag', 'paragon' albo ''. wWyciagu: operacja przyszła z wyciągu, ale jego pliku nie ma na Dysku.
 */
export function sprawdzDowody({ operacje, platnosci, wyciagi, dowody, screeny = [], symbol = id => id, kontaOkx = new Set() }) {
  const pliki = dowody.filter(d => d.status === 'zapisany'), zapisane = wyciagi.filter(w => w.status === 'zapisany');
  const wOkresie = (d, p) => d.konto_id === p.konto_id && d.od <= p.data && p.data <= d.do;
  const plik = (p, idy) => pliki.some(d => d.wpis_id ? idy.includes(d.wpis_id) : d.co === p.co && wOkresie(d, p));
  // Godzina na screenie jest lokalna, a w historii z giełdy nie zawsze, stąd dzień różnicy, ale tylko przy zgodnej ilości.
  const screen = o => kontaOkx.has(o.konto_id) && screeny.some(s => s.symbol === symbol(o.moneta_id) && (s.ilosc > 0 ? Math.abs(s.ilosc - o.ilosc) <= o.ilosc / 100 && Math.abs(ileDni(s.data, o.data)) <= 1 : s.data === o.data));
  const lista = operacje.map(o => {
    const p = { klucz: o.id, co: 'gielda', konto_id: o.konto_id, data: o.data, kwota: o.kwota, operacja: o };
    return { ...p, dowod: plik(p, [o.id]) ? 'plik' : screen(o) ? 'screen' : o.id.startsWith('okx:') ? 'api' : '' };
  });
  // Podzielony zakup to kilka wpisów, ale jedna płatność i jeden dowód.
  const razem = new Map();
  for (const x of platnosci) {
    const k = x.konto_id + '|' + (x.wpis.platnosc_id || x.wpis.id);
    razem.set(k, [...(razem.get(k) || []), x]);
  }
  for (const czesci of razem.values()) {
    const [{ konto_id, data, wpis }] = czesci, p = { klucz: wpis.id, co: 'karta', konto_id, data, kwota: czesci.reduce((s, x) => s + x.kwota, 0), nazwa: wpis.nazwa };
    const dowod = plik(p, czesci.map(x => x.wpis.id)) ? 'plik' : zapisane.some(w => wOkresie(w, p)) ? 'wyciag' : wpis.platnosc_id?.startsWith('paragon:') ? 'paragon' : '';
    lista.push({ ...p, dowod, wWyciagu: !dowod && !!wpis.odcisk });
  }
  return lista.sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : 0);
}

/** Transakcje z danym `dowod` (domyślnie bez żadnego), po jednej grupie na miesiąc, konto i rodzaj, bo tak giełda wydaje wyciągi: [{ miesiac, konto_id, co, pozycje }]. */
export function bezDowodu(lista, dowod = '') {
  const grupy = new Map();
  for (const p of lista.filter(p => p.dowod === dowod)) {
    const miesiac = p.data.slice(0, 7), k = [miesiac, p.konto_id, p.co].join('|');
    if (!grupy.has(k)) grupy.set(k, { klucz: k, miesiac, konto_id: p.konto_id, co: p.co, pozycje: [] });
    grupy.get(k).pozycje.push(p);
  }
  return [...grupy.values()];
}
