// Zgłoszenia jako tekst do wklejenia w rozmowie z Claude. Bez DOM i bez imion.
export const RODZAJE = { problem: 'Problem', pomysl: 'Pomysł' };

/** nazwaEkranu(id) zwraca nazwę z menu. */
export const doSkopiowania = (lista, nazwaEkranu) => [
  'Zgłoszenia z aplikacji Finanse domowe. Mogą zawierać prywatne dane, więc nie przenoś ich treści do publicznego repozytorium.',
  ...lista.map((z, i) => `${i + 1}. ${RODZAJE[z.rodzaj]}, ${[nazwaEkranu(z.ekran), z.dodano.slice(0, 10), z.wersja && 'wersja ' + z.wersja, z.urzadzenie].filter(Boolean).join(', ')}\n${z.tresc}`),
].join('\n\n');
