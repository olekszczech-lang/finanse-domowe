// Wysyłka kolejki i pobieranie zmian. Ekran nigdy na to nie czeka.
import * as db from './db.js';
import * as api from './api.js';
import { oglos, gdyZmiana, kto } from './dane.js';

export const stan = { trwa: false, blad: '', czeka: 0, odrzucone: 0, ostatnio: null };
const sluchacze = new Set();
export const gdyStan = f => sluchacze.add(f);
function ustaw(zmiana) { Object.assign(stan, zmiana); for (const f of sluchacze) f(); }

async function policz() {
  const k = await db.kolejka();
  ustaw({ czeka: k.filter(x => !x.blad).length, odrzucone: k.filter(x => x.blad).length });
}

async function wyslij() {
  for (;;) {
    const paczka = (await db.kolejka()).filter(k => !k.blad).slice(0, 200);
    if (!paczka.length) return;
    const { bledy } = await api.wywolaj('zapisz', { zmiany: paczka.map(({ tabela, id, pola }) => ({ tabela, id, pola })) });
    await db.potwierdz(paczka, new Map(bledy.map(b => [b.tabela + '/' + b.id, b.blad])));
    await policz();
  }
}

async function pobierz() {
  const zakres = await db.meta('zakres');
  let o = await api.wywolaj('pobierz', { od: (await db.meta('kursor')) || 0 });
  // Zmienił się zestaw widocznych kont: stara kopia mogłaby pokazywać za dużo albo za mało.
  const odNowa = zakres !== undefined && zakres !== o.zakres;
  if (odNowa) o = await api.wywolaj('pobierz', { od: 0 });
  Object.assign(kto, o.kto);
  await db.zapiszMeta('kto', o.kto);
  await db.przyjmij({ ...o, odNowa });
  if (o.wiersze.length || o.ukryte.length || odNowa) await oglos('pobranie');
}

let ponow = false;
export async function synchronizuj() {
  if (!api.polaczenie()) return policz();
  if (stan.trwa) { ponow = true; return; }
  ustaw({ trwa: true });
  try {
    // Blokada między kartami przeglądarki, żeby dwie nie wysyłały tej samej kolejki.
    await navigator.locks.request('finanse-domowe-sync', async () => { await wyslij(); await pobierz(); });
    ustaw({ blad: '', ostatnio: new Date() });
  } catch (e) {
    ustaw({ blad: e.message });
  } finally {
    ustaw({ trwa: false });
    await policz();
  }
  if (ponow) { ponow = false; return synchronizuj(); }
}

export async function polacz(url, token) {
  const p = { url: url.trim(), token: token.trim() };
  const o = await api.wywolaj('ping', {}, p);
  api.zapamietaj(p.url, p.token);
  Object.assign(kto, o.kto);
  await db.zapiszMeta('kto', o.kto);
  await db.zapiszMeta('kursor', 0); // nowy adres może prowadzić do innego stanu Arkusza
  await synchronizuj();
}

export async function start() {
  Object.assign(kto, await db.meta('kto'));
  let czasomierz;
  gdyZmiana(powod => {
    if (powod !== 'zapis') return;
    policz();
    clearTimeout(czasomierz);
    czasomierz = setTimeout(synchronizuj, 1500);
  });
  addEventListener('online', synchronizuj);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) synchronizuj(); });
  setInterval(() => { if (!document.hidden) synchronizuj(); }, 120000);
  synchronizuj();
}
