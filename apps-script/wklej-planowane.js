// Przepisuje js/planowane.js do Kod.gs, bo Apps Script nie zna modułów. Uruchom po każdej zmianie tamtego pliku.
import { readFileSync, writeFileSync } from 'node:fs';
const kod = new URL('Kod.gs', import.meta.url);
export const wklejony = () => {
  const zrodlo = readFileSync(new URL('../js/planowane.js', import.meta.url), 'utf8').replace(/^export /gm, '');
  return readFileSync(kod, 'utf8').replace(/(\/\/ >>> kopia js\/planowane\.js\n)[^]*(\/\/ <<< koniec kopii)/, (_, a, b) => a + zrodlo + b);
};
if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) writeFileSync(kod, wklejony());
