import { wiersze, znajdz, zapisz, kto } from '../dane.js';
import { esc, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { INSTRUKCJE } from '../instrukcje.js';
import { dataTxt } from './planowane.js';
import { wersja } from './ustawienia.js';

// Claude czyta zgłoszenia i odznacza je prosto w Arkuszu, z krótką `odpowiedz`.
const RODZAJE = { problem: 'Problem', pomysl: 'Pomysł' };
// Szkic przeżywa przejście na inny ekran, żeby można było sprawdzić szczegóły.
const s = { rodzaj: 'problem', ekran: '', tresc: '', zrzut: null };
let widoczne = 'nowe', powiekszony = null;
document.addEventListener('input', z => { if (z.target.name === 'zg_tresc') s.tresc = z.target.value; });

// shortcut: jeden zrzut, zmniejszony do czterech komórek Arkusza; więcej zdjęć dopiero z zapisem na Dysku przez Kod.gs.
const KOMORKA = 48000, CZESCI = ['czesc_1', 'czesc_2', 'czesc_3', 'czesc_4'];
async function naJpeg(plik) {
  let obraz;
  try { obraz = await createImageBitmap(plik); } catch { throw new Error('Nie udało się odczytać tego zdjęcia.'); }
  const plotno = document.createElement('canvas');
  for (let skala = Math.min(1, 2000 / Math.max(obraz.width, obraz.height)); ; skala *= 0.85) {
    plotno.width = Math.max(1, Math.round(obraz.width * skala));
    plotno.height = Math.max(1, Math.round(obraz.height * skala));
    plotno.getContext('2d').drawImage(obraz, 0, 0, plotno.width, plotno.height);
    const jpeg = plotno.toDataURL('image/jpeg', 0.8).split(',')[1];
    if (jpeg.length <= KOMORKA * CZESCI.length) return jpeg;
  }
}
const naKomorki = jpeg => Object.fromEntries(CZESCI.map((c, i) => [c, jpeg?.slice(i * KOMORKA, (i + 1) * KOMORKA) || null]));
const zrzutZ = id => { const w = znajdz('ZRZUTY', id); return w ? CZESCI.map(c => w[c] || '').join('') : ''; };
const obrazek = (jpeg, opis) => `<img src="data:image/jpeg;base64,${esc(jpeg)}" alt="${opis}">`;
document.addEventListener('paste', async z => {
  const plik = location.hash === '#zgloszenia' && [...z.clipboardData.files].find(p => p.type.startsWith('image/'));
  if (!plik) return;
  z.preventDefault();
  try { s.zrzut = await naJpeg(plik); } catch (e) { komunikat(e.message); }
  dispatchEvent(new Event('odrysuj'));
});

/** Wejście do zgłoszeń z każdego ekranu. */
export const przyciskZgloszenia = `<a class="kwadrat zglos" href="#zgloszenia" aria-label="Zgłoś problem albo pomysł">${ikona('dymek', 24)}</a>`;
addEventListener('hashchange', z => {
  const skad = new URL(z.oldURL).hash.slice(1) || 'start';
  if (!s.tresc && skad !== 'wiecej' && skad !== 'zgloszenia') s.ekran = skad;
});

/** Nazwy ekranów z instrukcji, bo ma je każdy ekran (import z app.js byłby kołowy). */
const ekrany = () => [['', 'Cała aplikacja'], ...Object.entries(INSTRUKCJE).filter(([id]) => id !== 'poczatek').map(([id, i]) => [id, i.tytul]), ['instrukcje', 'Instrukcje']];
const nazwaEkranu = id => ekrany().find(e => e[0] === (id || ''))?.[1] || id;
const lista = status => wiersze('ZGLOSZENIA').filter(z => z.status === status).sort((a, b) => a.dodano < b.dodano ? 1 : -1);

function zgloszenie(z) {
  const opis = [RODZAJE[z.rodzaj], nazwaEkranu(z.ekran), dataTxt(dzienZ(z.dodano)), znajdz('OSOBY', z.osoba_id)?.nazwa].filter(Boolean).join(', '), zrzut = zrzutZ(z.id), duzy = powiekszony === z.id;
  return `<div class="pozycja"><div class="rzad"><span class="znak">${ikona(z.rodzaj)}</span><span class="opis"><span class="zg-tresc">${esc(z.tresc)}</span><small>${esc(opis)}</small>${z.odpowiedz ? `<small class="k-majatek">Claude: ${esc(z.odpowiedz)}</small>` : ''}</span></div>
    ${zrzut ? `<button type="button" class="zrzut" aria-expanded="${duzy}" aria-label="${duzy ? 'Zmniejsz' : 'Powiększ'} zrzut ekranu" data-akcja="powieksz" data-id="${esc(z.id)}">${obrazek(zrzut, '')}</button>` : ''}
    <div class="obok zg-akcje">${z.status === 'nowe' ? przycisk('Zrobione', { akcja: 'status', id: z.id, wartosc: 'zrobione' }) : przycisk('Otwórz ponownie', { akcja: 'status', id: z.id, wartosc: 'nowe' })}${przycisk('Usuń', { akcja: 'status', id: z.id, wartosc: 'anulowana' })}</div></div>`;
}
const dzienZ = czas => new Date(czas).toLocaleDateString('sv-SE'); // RRRR-MM-DD w czasie lokalnym

export const ekran = {
  tytul: 'Zgłoszenia',
  render() {
    const pokazane = lista(widoczne);
    return `<div class="siatka"><form class="karta" data-akcja="dodaj"><h2>Nowe zgłoszenie</h2>
      ${wybor(Object.entries(RODZAJE), s.rodzaj, { akcja: 'rodzaj' }, 'Rodzaj zgłoszenia')}
      <label for="zg-ekran">Czego dotyczy</label><select id="zg-ekran" name="zg_ekran" data-zmiana="gdzie">${ekrany().map(([id, n]) => `<option value="${esc(id)}"${id === s.ekran ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <label for="zg-tresc">${s.rodzaj === 'problem' ? 'Co się stało i co miało się stać' : 'Co ma się zmienić i po co'}</label><textarea id="zg-tresc" name="zg_tresc" rows="5" maxlength="4000" required>${esc(s.tresc)}</textarea>
      ${s.zrzut ? `<div class="zrzut">${obrazek(s.zrzut, 'Dołączony zrzut ekranu')}</div>${przycisk('Usuń zrzut', { akcja: 'bezZrzutu' })}`
    : '<label class="link">Dodaj zrzut ekranu<input type="file" accept="image/*" data-zmiana="zrzut" class="tylko-czytnik"></label>'}
      <small>Na laptopie możesz też wkleić zrzut (Ctrl+V). Zobaczą go obie osoby, a po rozwiązaniu zgłoszenia zniknie z listy.</small>
      <button class="glowny">Zapisz zgłoszenie</button></form>
    <section class="karta">${wybor([['nowe', 'Otwarte: ' + lista('nowe').length], ['zrobione', 'Zrobione: ' + lista('zrobione').length]], widoczne, { akcja: 'pokaz' }, 'Które zgłoszenia')}
      ${pokazane.map(zgloszenie).join('') || `<p class="pusto">${widoczne === 'nowe' ? 'Nie ma otwartych zgłoszeń.' : 'Nic jeszcze nie jest oznaczone jako zrobione.'}</p>`}</section></div>`;
  },
  akcje: {
    rodzaj(el) { s.rodzaj = el.dataset.wartosc; },
    gdzie(el) { s.ekran = el.value; },
    pokaz(el) { widoczne = el.dataset.wartosc; },
    powieksz(el) { powiekszony = powiekszony === el.dataset.id ? null : el.dataset.id; },
    async zrzut(el) { if (el.files[0]) s.zrzut = await naJpeg(el.files[0]); },
    bezZrzutu() { s.zrzut = null; },
    async dodaj() {
      const tresc = s.tresc.trim();
      if (!tresc) throw new Error('Opisz problem albo pomysł.');
      const id = crypto.randomUUID();
      const { cofnij } = await zapisz([{ tabela: 'ZGLOSZENIA', id, pola: { rodzaj: s.rodzaj, ekran: s.ekran, tresc, status: 'nowe', odpowiedz: null, osoba_id: kto.osoba_id, wersja,
        urzadzenie: /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0] || 'komputer', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } },
      ...(s.zrzut ? [{ tabela: 'ZRZUTY', id, pola: naKomorki(s.zrzut), gdyCofniete: naKomorki(null) }] : [])]);
      s.tresc = '';
      s.zrzut = null;
      widoczne = 'nowe';
      komunikat('Zapisano zgłoszenie', cofnij);
    },
    async status(el) {
      const { id, wartosc } = el.dataset;
      // Zrzut kasujemy razem z zamknięciem, bo serwer przy każdej synchronizacji czyta całe karty.
      const { cofnij } = await zapisz([{ tabela: 'ZGLOSZENIA', id, pola: { status: wartosc } }, ...(wartosc !== 'nowe' && zrzutZ(id) ? [{ tabela: 'ZRZUTY', id, pola: naKomorki(null) }] : [])]);
      komunikat({ zrobione: 'Oznaczono jako zrobione', nowe: 'Otwarto ponownie', anulowana: 'Usunięto zgłoszenie' }[wartosc], cofnij);
    },
  },
};
