// Przy każdej zmianie plików podbij WERSJA, inaczej telefon zostanie przy starych.
const WERSJA = '0.59.1';
const PLIKI = [
  './', 'manifest.webmanifest', 'css/app.css',
  'fonts/figtree-latin-wght-normal.woff2', 'fonts/figtree-latin-ext-wght-normal.woff2',
  'icons/ikona-192.png', 'icons/ikona-512.png', 'icons/skrot-wydatek.png', 'icons/skrot-przelew.png', 'icons/skrot-glos.png',
  'js/app.js', 'js/api.js', 'js/budzet.js', 'js/limity.js', 'js/dane.js', 'js/db.js', 'js/ikony.js', 'js/instrukcje.js', 'js/krypto.js', 'js/okx.js', 'js/pdf.js', 'js/pieniadze.js', 'js/planowane.js', 'js/serie.js', 'js/skrzynka.js', 'js/sync.js', 'js/transakcje.js', 'js/glos.js', 'js/wskazniki.js', 'js/strategie.js', 'js/dowody.js', 'js/util.js', 'js/wyciagi.js', 'js/pozyczki.js', 'js/analiza.js', 'js/odroczone.js', 'js/kredyty.js', 'js/odkladanie.js', 'js/majatek.js', 'js/subkonta.js',
  'js/ekrany/start.js', 'js/ekrany/konta.js', 'js/ekrany/kategorie.js', 'js/ekrany/ustawienia.js',
  'js/cele.js', 'js/ekrany/cele.js', 'js/oszczednosci.js', 'js/ekrany/oszczednosci.js',
  'js/ekrany/wpisy.js', 'js/ekrany/dodaj.js', 'js/ekrany/glos.js', 'js/ekrany/szybkie.js', 'js/ekrany/transakcje.js',
  'js/ekrany/planowane.js', 'js/ekrany/pozyczki.js', 'js/ekrany/budzet.js', 'js/ekrany/import.js', 'js/ekrany/skrzynka.js', 'js/ekrany/krypto.js', 'js/ekrany/okx.js', 'js/ekrany/wskazniki.js', 'js/ekrany/krotko.js', 'js/ekrany/strategie.js', 'js/ekrany/dowody.js', 'js/ekrany/kieszonkowe.js', 'js/ekrany/instrukcje.js', 'js/ekrany/zgloszenia.js', 'js/ekrany/analiza.js', 'js/ekrany/majatek.js', 'js/ekrany/odroczone.js', 'js/ekrany/kredyty.js', 'js/ekrany/dlug.js',
];
// Przedrostek jest własny: pod tym samym adresem github.io mogą działać inne aplikacje.
const PRZEDROSTEK = 'finanse-domowe-';

self.addEventListener('install', z => z.waitUntil((async () => {
  const c = await caches.open(PRZEDROSTEK + WERSJA);
  await c.addAll(PLIKI.map(p => new Request(p, { cache: 'reload' })));
  await self.skipWaiting();
})()));
self.addEventListener('activate', z => z.waitUntil((async () => {
  for (const n of await caches.keys()) if (n.startsWith(PRZEDROSTEK) && n !== PRZEDROSTEK + WERSJA) await caches.delete(n);
  await self.clients.claim();
})()));
self.addEventListener('fetch', z => {
  if (z.request.method !== 'GET' || !z.request.url.startsWith(self.registration.scope)) return;
  z.respondWith((async () => {
    const c = await caches.open(PRZEDROSTEK + WERSJA);
    return await c.match(z.request.mode === 'navigate' ? './' : z.request, { ignoreSearch: true }) || fetch(z.request);
  })());
});
