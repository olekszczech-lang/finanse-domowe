// Tekst z prostego pliku PDF (OpenPDF, bez szyfrowania). Bez DOM i bez biblioteki.
// shortcut: czyta tylko strony zapisane wprost w pliku; gdy bank zmieni sposób tworzenia PDF, sięgnąć po pdf.js.

const naTekst = bajty => { let t = ''; for (let i = 0; i < bajty.length; i += 8192) t += String.fromCharCode(...bajty.subarray(i, i + 8192)); return t; };
const naBajty = tekst => Uint8Array.from(tekst, z => z.charCodeAt(0));
const ZNAKI = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };
const bezUkosnikow = t => t.replace(/\\([0-7]{1,3}|\r\n|[\s\S])/g, (_, z) => /^[0-7]/.test(z) ? String.fromCharCode(parseInt(z, 8) & 255) : /^[\r\n]/.test(z) ? '' : ZNAKI[z] ?? z);

/** Bajty pliku → linie tekstu w kolejności z pliku, po jednej na każdy blok BT…ET. */
export async function liniePdf(bajty) {
  const plik = naTekst(bajty), strumienie = new Map();
  for (const m of plik.matchAll(/(\d+) 0 obj\s*<<((?:(?!endobj)[\s\S]){0,600}?)>>\s*stream\r?\n/g)) {
    const dlugosc = Number(m[2].match(/\/Length (\d+)/)?.[1]), od = m.index + m[0].length;
    if (!m[2].includes('/FlateDecode') || !dlugosc || /\/Length1|\/Subtype/.test(m[2])) continue; // czcionki i obrazy
    const surowe = new Blob([bajty.subarray(od, od + dlugosc)]).stream().pipeThrough(new DecompressionStream('deflate'));
    strumienie.set(m[1], naTekst(new Uint8Array(await new Response(surowe).arrayBuffer())));
  }
  // Czcionka z polskimi znakami ma w pliku własną tabelę: numer kształtu → znak.
  const tabele = new Map();
  for (const [, nazwa, nr] of plik.matchAll(/\/(F\d+) (\d+) 0 R/g)) {
    const mapa = strumienie.get(plik.match(new RegExp(`(?:^|\\s)${nr} 0 obj\\s*<<[^\\r\\n]*?/ToUnicode (\\d+) 0 R`))?.[1]);
    if (mapa) tabele.set(nazwa, new Map([...mapa.matchAll(/<([\da-f]{4})><([\da-f]{4})><([\da-f]{4})>/gi)].flatMap(([, a, b, c]) =>
      Array.from({ length: parseInt(b, 16) - parseInt(a, 16) + 1 }, (_, i) => [parseInt(a, 16) + i, String.fromCharCode(parseInt(c, 16) + i)]))));
  }
  const zwykly = new TextDecoder('windows-1252'), linie = [];
  for (const s of strumienie.values()) {
    let tabela, linia = '';
    for (const [caly, czcionka, napis] of s.matchAll(/\bBT\b|\bET\b|\/(F\d+) [\d.]+ Tf|\(((?:\\[\s\S]|[^\\()])*)\)\s*Tj/g)) {
      if (czcionka) tabela = tabele.get(czcionka);
      else if (napis !== undefined) {
        const t = bezUkosnikow(napis);
        linia += tabela ? t.replace(/[\s\S]{2}/g, z => tabela.get(z.charCodeAt(0) * 256 + z.charCodeAt(1)) ?? '?') : zwykly.decode(naBajty(t));
      } else if (caly === 'ET' && linia.trim()) { linie.push(linia.trim()); linia = ''; }
    }
  }
  return linie;
}
