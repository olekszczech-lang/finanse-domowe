// Rozmowa z Apps Script. Adres i token są tylko na tym urządzeniu.
const KLUCZ = 'finanse-domowe:polaczenie';
const ADRES = /^https:\/\/script\.google\.com\/(a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

export const polaczenie = () => JSON.parse(localStorage.getItem(KLUCZ) || 'null');
export const zapomnij = () => localStorage.removeItem(KLUCZ);
export function zapamietaj(url, token) { localStorage.setItem(KLUCZ, JSON.stringify({ url, token })); }

export async function wywolaj(akcja, dane = {}, p = polaczenie()) {
  if (!ADRES.test(p?.url || '')) throw new Error('Adres powinien zaczynać się od https://script.google.com/ i kończyć na /exec.');
  let r;
  try {
    // text/plain, bo Apps Script nie odpowiada na zapytanie wstępne CORS
    r = await fetch(p.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: p.token, akcja, ...dane }), signal: AbortSignal.timeout(90000) });
  } catch { throw new Error(navigator.onLine ? 'Arkusz nie odpowiada. Sprawdź adres i ustawienie „Kto ma dostęp: Każdy”.' : 'Brak internetu.'); }
  let j;
  try { j = await r.json(); } catch { throw new Error('Pod tym adresem nie odpowiada serwer aplikacji. Sprawdź wdrożenie i ustawienie „Kto ma dostęp: Każdy”.'); }
  if (!j.ok) throw new Error(j.blad || 'Nieznany błąd serwera.');
  return j;
}
