// Dane w pamięci. Ekrany czytają stąd i tylko tędy zapisują.
import * as db from './db.js';
import { saldo, wZlotych } from './pieniadze.js';

const tabele = new Map();
const sluchacze = new Set();
const kanal = new BroadcastChannel('finanse-domowe');

const tabela = n => tabele.get(n) || tabele.set(n, new Map()).get(n);
export const gdyZmiana = f => sluchacze.add(f);

export async function wczytaj() {
  const w = await db.wszystkieWiersze();
  tabele.clear();
  for (const { tabela: t, id, dane } of w) tabela(t).set(id, dane);
}
/** Po zmianie w bazie: odśwież pamięć, ekran i inne otwarte karty. powod: 'zapis' | 'pobranie'. */
export async function oglos(powod) {
  await wczytaj();
  kanal.postMessage(1);
  for (const f of sluchacze) f(powod);
}
kanal.onmessage = async () => { await wczytaj(); for (const f of sluchacze) f('pobranie'); };

export const znajdz = (t, id) => tabela(t).get(id);
export const mapa = t => tabela(t);
export const wiersze = t => [...tabela(t).values()].sort((a, b) => (a.kolejnosc ?? 1e9) - (b.kolejnosc ?? 1e9));

/**
 * zmiany: [{ tabela, id?, pola }] zapisane razem. Zwraca { idy, cofnij }.
 * Nowych wierszy nie kasujemy, więc cofnięcie dodania ustawia pola podane w `gdyCofniete`.
 */
export async function zapisz(zmiany) {
  const pelne = zmiany.map(z => ({ ...z, id: z.id || crypto.randomUUID() }));
  const cofanie = pelne.map(({ tabela: t, id, pola, gdyCofniete }) => {
    const bylo = znajdz(t, id);
    return { tabela: t, id, pola: bylo ? Object.fromEntries(Object.keys(pola).map(k => [k, bylo[k] ?? null])) : gdyCofniete };
  }).filter(z => z.pola);
  await db.zapiszZmiany(pelne.map(({ tabela: t, id, pola }) => ({ tabela: t, id, pola })));
  await oglos('zapis');
  return { idy: pelne.map(z => z.id), cofnij: () => zapisz(cofanie) };
}

export const kto = { osoba_id: 'osoba-1', admin: true };

export function ustawienie(id, domyslnie) {
  const w = znajdz('USTAWIENIA', id);
  if (!w) return domyslnie;
  try { return JSON.parse(w.wartosc); } catch { return domyslnie; }
}
export const zapiszUstawienie = (id, wartosc) => zapisz([{ tabela: 'USTAWIENIA', id, pola: { wartosc: JSON.stringify(wartosc) } }]);

export const saldoKonta = k => saldo(k, wiersze('TRANSAKCJE'));
export const kontaAktywne = () => wiersze('KONTA').filter(k => !k.ukryte);
export const kursy = () => ustawienie('kursy', {});
/** Suma w PLN po ostatnim kursie. Konta w walucie bez kursu nie wchodzą. */
export function razem(warunek = () => true) {
  return kontaAktywne().filter(warunek).reduce((s, k) => s + (wZlotych(saldoKonta(k), k.waluta, kursy()) ?? 0), 0);
}
/** Tylko złotówki, bo z nich płaci się rachunki. */
export const doWydania = () => razem(k => k.do_wydania && (k.waluta || 'PLN') === 'PLN');

/** Plik z kopią albo plik startowy. Dodaje tylko brakujące wiersze, istniejących nie zmienia. */
export async function wczytajPlik(tekst) {
  let j;
  try { j = JSON.parse(tekst); } catch { throw new Error('To nie jest plik z tej aplikacji.'); }
  if (j?.format !== 'finanse-domowe' || typeof j.tabele !== 'object') throw new Error('To nie jest plik z tej aplikacji.');
  const zmiany = [];
  for (const [t, lista] of Object.entries(j.tabele)) {
    if (!/^[A-Z][A-Z_]{1,30}$/.test(t) || !Array.isArray(lista)) throw new Error('Nieznana tabela w pliku: ' + t);
    for (const w of lista) {
      if (typeof w?.id !== 'string' || !w.id) throw new Error('Wiersz bez id w tabeli ' + t);
      const { id, rew, zmieniono, kto: _, ...pola } = w;
      if (!znajdz(t, id)) zmiany.push({ tabela: t, id, pola });
    }
  }
  if (zmiany.length) await zapisz(zmiany);
  return zmiany.length;
}
export function plikKopii() {
  return JSON.stringify({ format: 'finanse-domowe', wersja: 1, tabele: Object.fromEntries([...tabele].map(([t, m]) => [t, [...m.values()]])) }, null, 1);
}
