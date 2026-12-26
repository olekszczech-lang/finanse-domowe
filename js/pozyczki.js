// Które zakupy pokrył który zwrot i ile z każdego zostało. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
import { czyLiczySie, doOddania } from './pieniadze.js';

/** Zwrot danego rodzaju pożyczki. */
export const ZWROT = { 'pozyczka-udzielona': 'splata-otrzymana', 'pozyczka-otrzymana': 'splata-oddana' };
const odNajstarszych = (a, b) => a.data.localeCompare(b.data) || (a.dodano || '').localeCompare(b.dodano || '') || a.id.localeCompare(b.id);
export const wybraneW = zwrot => String(zwrot.rozlicza || '').split(',').filter(Boolean);

/**
 * { pozyczki: [{ t, zostalo, zwroty: [{ t, kwota }] }], zwroty: [{ t, wolne, za: [{ t, kwota }] }] }, od najstarszych.
 * Najpierw zwroty pokrywają to, co wskazano w `rozlicza` (id wpisów po przecinku), potem bez wskazania wpis o tej samej kwocie, a reszta idzie na najstarsze otwarte.
 * Liczone zawsze z wpisów, więc anulowanie albo zmiana kwoty zwrotu od razu otwiera zakupy na nowo.
 */
export function pokrycie(osoba_id, typ, transakcje) {
  const moje = transakcje.filter(t => t.osoba_id === osoba_id && czyLiczySie(t)).sort(odNajstarszych);
  const pozyczki = moje.filter(t => t.typ === typ).map(t => ({ t, zostalo: doOddania(t), zwroty: [] }));
  const zwroty = moje.filter(t => t.typ === ZWROT[typ]).map(t => ({ t, wolne: t.kwota, za: [] }));
  const pokryj = (z, lista) => {
    for (const p of lista) {
      const kwota = Math.min(z.wolne, p.zostalo);
      if (!kwota) continue;
      z.wolne -= kwota; p.zostalo -= kwota;
      z.za.push({ t: p.t, kwota }); p.zwroty.push({ t: z.t, kwota });
    }
  };
  for (const z of zwroty) { const wybrane = wybraneW(z.t); pokryj(z, pozyczki.filter(p => wybrane.includes(p.t.id))); }
  for (const z of zwroty) if (!z.za.length) pokryj(z, pozyczki.filter(p => p.zostalo === z.wolne && p.t.data <= z.t.data).slice(-1));
  for (const z of zwroty) pokryj(z, pozyczki);
  return { pozyczki, zwroty };
}

/** Oznacza wpisy jako rozliczone wcześniej: to, co z nich zostało, znika z długu, a salda kont się nie zmieniają. */
export const rozliczoneWczesniej = pozyczki => pozyczki.filter(p => p.zostalo).map(({ t, zostalo }) => ({ tabela: 'TRANSAKCJE', id: t.id, pola: { kwota_rozliczona: t.kwota - doOddania(t) + zostalo } }));

/**
 * Postęp serii rat: { zostalo, razem, zalega }. `lista` to terminy z planowane.wystapienia, pominięte się nie liczą.
 * Zapłacony termin liczy się kwotą wpłaty, bo mogła być inna niż w planie.
 */
export function postep(lista, dzis) {
  const w = { zostalo: 0, razem: 0, zalega: 0 };
  for (const x of lista) {
    w.razem += x.otwarte ? x.kwota : x.zaplacono;
    if (!x.otwarte) continue;
    w.zostalo += x.zostalo;
    if (x.kiedy < dzis) w.zalega += x.zostalo;
  }
  return w;
}

const idWlasnej = t => 'wlasne:' + t.id;
/** Ile kosztował cały zakup: część do zwrotu i część wydzielona jako własny wydatek. */
export function calyZakup(t, transakcje) {
  const w = transakcje.get(idWlasnej(t));
  return t.kwota + (w && czyLiczySie(w) ? w.kwota : 0);
}
/**
 * Zmiany dla dane.zapisz(): do zwrotu jest `kwota`, a reszta zakupu to własny wydatek w budżecie. Zero: cały zakup jest własny.
 * Obie części mają wspólny `platnosc_id` i `odcisk`, więc suma na koncie się nie zmienia, a import nie doda ich drugi raz.
 */
export function zmianaKwoty(t, kwota, transakcje) {
  const calosc = calyZakup(t, transakcje), wlasna = calosc - kwota, id = idWlasnej(t);
  if (kwota < 0 || wlasna < 0) throw new Error('Do zwrotu może być najwyżej tyle, ile kosztował zakup.');
  // Zakup dziecka ma drugą stronę na jego koncie: dziecko wydaje tylko to, co odda.
  const druga = t.id_pary && [...transakcje.values()].find(x => x.id_pary === t.id_pary && x.id !== t.id);
  if (t.id_pary && !druga) throw new Error('Ten wpis może zmienić tylko osoba, która widzi oba konta.');
  const kategoria_id = t.kategoria_id ?? druga?.kategoria_id ?? null;
  const dziecka = druga ? [{ tabela: 'TRANSAKCJE', id: druga.id, pola: kwota ? { kwota } : { status: 'anulowana', id_pary: null } }] : [];
  if (!kwota) return [{ tabela: 'TRANSAKCJE', id: t.id, pola: { typ: 'wydatek', osoba_id: null, kwota: calosc, kategoria_id, ...(druga ? { id_pary: null } : {}) } }, ...dziecka, ...anuluj(id, transakcje)];
  if (!wlasna) return [{ tabela: 'TRANSAKCJE', id: t.id, pola: { kwota } }, ...dziecka, ...anuluj(id, transakcje)];
  const platnosc_id = t.platnosc_id || 'podzial:' + t.id;
  return [{ tabela: 'TRANSAKCJE', id: t.id, pola: { kwota, platnosc_id } }, ...dziecka,
    { tabela: 'TRANSAKCJE', id, gdyCofniete: { status: 'anulowana', odcisk: null }, pola: { typ: 'wydatek', status: 'zapisana', kwota: wlasna, data: t.data, konto_id: t.konto_id, kategoria_id,
      nazwa: t.nazwa, opis: 'Część bez zwrotu', platnosc_id, odcisk: t.odcisk ?? null, import_id: t.import_id ?? null, dodano: t.dodano ?? null, ...(t.splata_id ? { splata_id: t.splata_id } : {}) } }];
}
const anuluj = (id, transakcje) => transakcje.has(id) ? [{ tabela: 'TRANSAKCJE', id, pola: { status: 'anulowana', odcisk: null } }] : [];
