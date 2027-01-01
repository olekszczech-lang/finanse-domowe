// Zakładka Dowody w Krypto: czego nie potwierdza żaden plik i wgranie go na Dysk właściciela.
import { wiersze, znajdz, zapisz, kto } from '../dane.js';
import { kwotaTxt } from '../pieniadze.js';
import { RODZAJE } from '../krypto.js';
import { sprawdzDowody, bezDowodu } from '../dowody.js';
import { polaczenie, wywolaj } from '../api.js';
import { esc, dzien, komunikat } from '../util.js';
import { ikona } from '../ikony.js';
import { screenyGieldy } from './skrzynka.js';
import { nazwaDnia, nazwaMiesiaca } from './wpisy.js';

const LIMIT = 10e6, RODZAJE_PLIKOW = '.pdf,.csv,.txt,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.heic';
let otwarta = null, wysylam = false, ilePlikow = 10;

const nazwaKonta = id => znajdz('KONTA', id)?.nazwa || 'inne konto';
/** pit: wynik doPit() z krypto.js, żeby dowody dotyczyły dokładnie tego, co wchodzi do PIT-38. */
const lista = pit => sprawdzDowody({ operacje: pit.operacje, platnosci: pit.platnosci, wyciagi: wiersze('WYCIAGI'), dowody: wiersze('DOWODY'),
  screeny: screenyGieldy(), symbol: id => znajdz('KRYPTO_MONETY', id)?.symbol, kontaOkx: new Set(wiersze('KONTA').filter(k => /okx/i.test(k.nazwa)).map(k => k.id)) });
/** Trwający miesiąc jeszcze nie ma wyciągu, więc nie jest brakiem. */
const poTerminie = g => g.miesiac < dzien().slice(0, 7);
export const ileBezDowodu = pit => kto.admin ? bezDowodu(lista(pit)).filter(poTerminie).reduce((s, g) => s + g.pozycje.length, 0) : 0;

const wgraj = (napis, dane) => `<label class="link">${esc(napis)}<input type="file" accept="${RODZAJE_PLIKOW}" data-zmiana="wgrajDowod"${Object.entries(dane).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('')}${wysylam ? ' disabled' : ''} class="tylko-czytnik"></label>`;
const nazwaPozycji = (p, symbol) => p.operacja ? `${RODZAJE[p.operacja.rodzaj]} ${symbol(p.operacja.moneta_id)}` : p.nazwa || 'Płatność kartą';

function grupa(g, symbol) {
  const tu = otwarta === g.klucz, n = g.pozycje.length, karta = g.co === 'karta', zWyciagu = g.pozycje.filter(p => p.wWyciagu).length;
  return `<div class="pozycja"><button type="button" class="rzad" aria-expanded="${tu}" data-akcja="otworzDowody" data-id="${esc(g.klucz)}"><span class="opis"><b>${esc(nazwaMiesiaca(g.miesiac))}</b><small>${esc(nazwaKonta(g.konto_id))}, ${karta ? 'płatności kartą' : 'kupno i sprzedaż'}</small></span><strong>${n}</strong>${ikona('dol', 20)}</button>
    ${tu ? `${zWyciagu ? `<p class="cichy">Z wyciągu: ${zWyciagu}, ale tego pliku nie ma na Dysku. Wgraj go tutaj.</p>` : ''}
      ${poTerminie(g) ? wgraj(karta ? 'Wgraj wyciąg karty za ten miesiąc' : 'Wgraj historię z giełdy za ten miesiąc', { id: g.klucz, co: 'miesiac' }) : ''}
      ${g.pozycje.map(p => `<div class="rzad"><span class="opis"><b>${esc(nazwaPozycji(p, symbol))}</b><small>${esc(nazwaDnia(p.data))}${p.kwota == null ? '' : ', ' + kwotaTxt(p.kwota)}</small></span>${wgraj('Wgraj plik', { id: p.klucz, co: 'jedna' })}</div>`).join('')}` : ''}</div>`;
}

export function dowody({ pit, symbol }) {
  function html() {
    if (!kto.admin) return '<section class="karta"><p class="pusto">Dowody zbiera właściciel aplikacji, bo pliki leżą na jego Dysku.</p></section>';
    const wszystkie = lista(pit()), grupy = bezDowodu(wszystkie), zApi = bezDowodu(wszystkie, 'api'), braki = grupy.filter(poTerminie), czekaja = grupy.filter(g => !poTerminie(g));
    const ile = co => wszystkie.filter(p => p.dowod === co).length, bez = braki.reduce((s, g) => s + g.pozycje.length, 0);
    const pliki = wiersze('DOWODY').filter(d => d.status === 'zapisany').sort((a, b) => a.dodano < b.dodano ? 1 : -1);
    return `<div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Bez dowodu</h2><b class="${bez ? 'uwaga' : 'k-majatek'}">${bez}</b></div>
      <p class="cichy" role="status">${wysylam ? 'Wysyłam plik na Dysk…' : `Potwierdzone: ${wszystkie.length - grupy.reduce((s, g) => s + g.pozycje.length, 0)} z ${wszystkie.length}. Wyciąg: ${ile('wyciag')}, paragon: ${ile('paragon')}, screen: ${ile('screen')}, dane z OKX: ${ile('api')}, wgrany plik: ${ile('plik')}.`}</p>
      ${polaczenie() ? '' : '<p class="uwaga">Żeby wgrywać pliki, połącz aplikację z Arkuszem w <a href="#ustawienia">Ustawieniach</a>.</p>'}
      ${braki.map(g => grupa(g, symbol)).join('') || `<p class="pusto">${wszystkie.length ? 'Każda transakcja z zakończonych miesięcy jest potwierdzona.' : 'Nie ma jeszcze transakcji krypto.'}</p>`}</section>
    ${czekaja.length ? `<section class="karta lista"><h2>Ten miesiąc</h2><p class="cichy">Wyciąg będzie po końcu miesiąca. Do tego czasu możesz wgrać potwierdzenie jednej transakcji.</p>${czekaja.map(g => grupa(g, symbol)).join('')}</section>` : ''}
    ${zApi.length ? `<section class="karta lista"><div class="naglowek"><h2>Dane z OKX, bez pliku</h2><b>${ile('api')}</b></div><p class="cichy">Te operacje pobrał przycisk „Pobierz z OKX”, więc nie są brakiem. Do PIT-38 warto mieć też oficjalną historię z OKX. Gdy ją wgrasz, miesiąc stąd zniknie.</p>${zApi.map(g => grupa(g, symbol)).join('')}</section>` : ''}
    <section class="karta lista"><h2>Wgrane pliki</h2><p class="cichy">Leżą na Dysku w folderze „Paragony i wyciągi → Dowody krypto”, według roku i miesiąca. Aplikacja nie czyta ich treści, więc sprawdź, czy obejmują cały miesiąc.</p>
      ${pliki.slice(0, ilePlikow).map(d => `<div class="rzad"><span class="opis"><b><a href="https://drive.google.com/file/d/${encodeURIComponent(d.id)}/view" target="_blank" rel="noopener">${esc(d.nazwa)}</a></b><small>${d.wpis_id ? 'Jedna transakcja' : esc(nazwaMiesiaca(d.od.slice(0, 7)))}, ${esc(nazwaKonta(d.konto_id))}</small></span><button type="button" class="kwadrat" data-akcja="odepnijDowod" data-id="${esc(d.id)}" aria-label="${esc('Odepnij: ' + d.nazwa)}">${ikona('krzyzyk', 20)}</button></div>`).join('') || '<p class="pusto">Nie ma jeszcze żadnych.</p>'}
      ${pliki.length > ilePlikow ? '<button type="button" class="link" data-akcja="starszeDowody">Pokaż starsze</button>' : ''}</section></div>`;
  }

  const akcje = {
    otworzDowody(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; },
    starszeDowody() { ilePlikow += 50; },
    async wgrajDowod(el) {
      const [plik] = el.files, { id, co } = el.dataset;
      if (!plik || wysylam) return;
      const jedna = co === 'jedna' && lista(pit()).find(p => p.klucz === id), [miesiac, konto_id, rodzaj] = jedna ? [jedna.data.slice(0, 7), jedna.konto_id, jedna.co] : id.split('|');
      if (plik.size > LIMIT) throw new Error('Ten plik ma ponad 10 MB. Wgraj mniejszy.');
      if (!plik.size) throw new Error('Ten plik jest pusty.');
      const opis = jedna ? `${jedna.data} ${nazwaPozycji(jedna, symbol)}` : `${miesiac} ${nazwaKonta(konto_id)} ${rodzaj === 'karta' ? 'karta' : 'giełda'}`;
      wysylam = true;
      dispatchEvent(new Event('odrysuj'));
      try {
        const tresc = await new Promise((ok, zle) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = () => zle(new Error('Nie udało się odczytać tego pliku.')); r.readAsDataURL(plik); });
        const nowy = await wywolaj('krypto', { co: 'dowod', miesiac, nazwa: `${opis} - ${plik.name}`, tresc }).catch(e => {
          throw /^Nieznana akcja|is not defined/.test(e.message) ? new Error('Skrypt w Arkuszu ma starszą wersję. Kroki są w instrukcji wdrożenia, część 11.') : e;
        });
        const [rok, mies] = miesiac.split('-').map(Number), ostatni = `${miesiac}-${new Date(rok, mies, 0).getDate()}`;
        const { cofnij } = await zapisz([{ tabela: 'DOWODY', id: nowy.id, pola: { nazwa: nowy.nazwa, co: rodzaj, konto_id, wpis_id: jedna ? id : null, od: jedna ? jedna.data : miesiac + '-01', do: jedna ? jedna.data : ostatni, status: 'zapisany', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } }]);
        komunikat('Dowód zapisany na Dysku', cofnij);
      } finally { wysylam = false; }
    },
    async odepnijDowod(el) { komunikat('Odpięto. Plik zostaje na Dysku.', (await zapisz([{ tabela: 'DOWODY', id: el.dataset.id, pola: { status: 'anulowana' } }])).cofnij); },
  };
  return { html, akcje };
}
