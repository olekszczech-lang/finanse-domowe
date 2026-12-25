// IndexedDB: kopia tabel, kolejka zmian do wysłania i kursor synchronizacji.
// Nazwa bazy jest własna, bo adres github.io bywa wspólny z innymi aplikacjami.

let baza;
function otworz() {
  return baza ??= new Promise((ok, blad) => {
    const r = indexedDB.open('finanse-domowe', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('wiersze', { keyPath: ['tabela', 'id'] });
      r.result.createObjectStore('kolejka', { keyPath: ['tabela', 'id'] });
      r.result.createObjectStore('meta');
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { baza = null; blad(r.error); };
  });
}

const wynik = r => new Promise((ok, blad) => { r.onsuccess = () => ok(r.result); r.onerror = () => blad(r.error); });

/** Cała praca w jednej transakcji: albo zapisze się wszystko, albo nic. */
async function transakcja(tryb, praca) {
  const tx = (await otworz()).transaction(['wiersze', 'kolejka', 'meta'], tryb);
  const koniec = new Promise((ok, blad) => {
    tx.oncomplete = ok;
    tx.onabort = tx.onerror = () => blad(tx.error || new Error('Zapis na urządzeniu nie powiódł się.'));
  });
  koniec.catch(() => {});
  let w;
  try { w = await praca(n => tx.objectStore(n)); } catch (e) { try { tx.abort(); } catch { /* już zamknięta */ } throw e; }
  await koniec;
  return w;
}

export const wszystkieWiersze = () => transakcja('readonly', s => wynik(s('wiersze').getAll()));
export const kolejka = () => transakcja('readonly', s => wynik(s('kolejka').getAll()));
export const meta = klucz => transakcja('readonly', s => wynik(s('meta').get(klucz)));

/** zmiany: [{ tabela, id, pola }]. Zapisuje wiersze i dokłada zmienione pola do kolejki. */
export const zapiszZmiany = zmiany => transakcja('readwrite', async s => {
  for (const { tabela, id, pola } of zmiany) {
    const w = await wynik(s('wiersze').get([tabela, id]));
    s('wiersze').put({ tabela, id, dane: { ...w?.dane, ...pola, id } });
    const k = await wynik(s('kolejka').get([tabela, id]));
    s('kolejka').put({ tabela, id, pola: { ...k?.pola, ...pola }, wersja: (k?.wersja || 0) + 1 });
  }
});

/** Po odpowiedzi serwera. Wpis zmieniony w trakcie wysyłki zostaje w kolejce. */
export const potwierdz = (wyslane, bledy) => transakcja('readwrite', async s => {
  for (const w of wyslane) {
    const k = await wynik(s('kolejka').get([w.tabela, w.id]));
    if (!k || k.wersja !== w.wersja) continue;
    const blad = bledy.get(w.tabela + '/' + w.id);
    if (blad) s('kolejka').put({ ...k, blad });
    else s('kolejka').delete([w.tabela, w.id]);
  }
});

/** Pobrane wiersze. Zmiany czekające na wysłanie nakładają się na wiersz z serwera. */
export const przyjmij = ({ wiersze, ukryte, kursor, zakres, odNowa }) => transakcja('readwrite', async s => {
  const czekaja = new Map((await wynik(s('kolejka').getAll())).map(k => [k.tabela + '/' + k.id, k]));
  if (odNowa)
    for (const [tabela, id] of await wynik(s('wiersze').getAllKeys()))
      if (!czekaja.has(tabela + '/' + id)) s('wiersze').delete([tabela, id]);
  for (const { tabela, dane } of wiersze)
    s('wiersze').put({ tabela, id: dane.id, dane: { ...dane, ...czekaja.get(tabela + '/' + dane.id)?.pola } });
  for (const { tabela, id } of ukryte) if (!czekaja.has(tabela + '/' + id)) s('wiersze').delete([tabela, id]);
  s('meta').put(kursor, 'kursor');
  s('meta').put(zakres, 'zakres');
});

export const zapiszMeta = (klucz, wartosc) => transakcja('readwrite', s => { s('meta').put(wartosc, klucz); });

/** Zmiany odrzucone przez serwer: ponów (zostają w kolejce) albo porzuć. */
export const ponowOdrzucone = () => transakcja('readwrite', async s => {
  for (const { blad, ...k } of await wynik(s('kolejka').getAll())) if (blad) s('kolejka').put(k);
});
export const porzucOdrzucone = () => transakcja('readwrite', async s => {
  for (const k of await wynik(s('kolejka').getAll())) if (k.blad) {
    s('kolejka').delete([k.tabela, k.id]);
    s('wiersze').delete([k.tabela, k.id]);
  }
  s('meta').delete('kursor'); // następne pobranie przywróci wersję z Arkusza
});

export const wyczysc = () => transakcja('readwrite', s => { for (const n of ['wiersze', 'kolejka', 'meta']) s(n).clear(); });
