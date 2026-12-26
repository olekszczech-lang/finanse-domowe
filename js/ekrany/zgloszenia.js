import { wiersze, znajdz, zapisz, kto } from '../dane.js';
import { esc, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { dataTxt } from './planowane.js';
import { wersja } from './ustawienia.js';

// Claude czyta zgłoszenia i odznacza je prosto w Arkuszu, z krótką `odpowiedz`.
const RODZAJE = { problem: 'Problem', pomysl: 'Pomysł' };
// Szkic przeżywa przejście na inny ekran, żeby można było sprawdzić szczegóły.
const s = { rodzaj: 'problem', ekran: '', tresc: '' };
let widoczne = 'nowe';
document.addEventListener('input', z => { if (z.target.name === 'zg_tresc') s.tresc = z.target.value; });
/** Wejście do zgłoszeń z każdego ekranu. */
export const przyciskZgloszenia = `<a class="kwadrat zglos" href="#zgloszenia" aria-label="Zgłoś problem albo pomysł">${ikona('dymek', 24)}</a>`;
addEventListener('hashchange', z => {
  const skad = new URL(z.oldURL).hash.slice(1) || 'start';
  if (!s.tresc && skad !== 'wiecej' && skad !== 'zgloszenia') s.ekran = skad;
});

/** Nazwy ekranów z menu bocznego (import z app.js byłby kołowy). */
const ekrany = () => [['', 'Cała aplikacja'], ['dodaj', 'Dodawanie transakcji'], ...[...document.querySelectorAll('#boczne a')].map(a => [a.hash.slice(1), a.querySelector('span').textContent])];
const nazwaEkranu = id => ekrany().find(e => e[0] === (id || ''))?.[1] || id;
const lista = status => wiersze('ZGLOSZENIA').filter(z => z.status === status).sort((a, b) => a.dodano < b.dodano ? 1 : -1);
const zmien = (id, pola) => zapisz([{ tabela: 'ZGLOSZENIA', id, pola }]);

function zgloszenie(z) {
  const opis = [RODZAJE[z.rodzaj], nazwaEkranu(z.ekran), dataTxt(dzienZ(z.dodano)), znajdz('OSOBY', z.osoba_id)?.nazwa].filter(Boolean).join(', ');
  return `<div class="pozycja"><div class="rzad"><span class="znak">${ikona(z.rodzaj)}</span><span class="opis"><span class="zg-tresc">${esc(z.tresc)}</span><small>${esc(opis)}</small>${z.odpowiedz ? `<small class="k-majatek">Claude: ${esc(z.odpowiedz)}</small>` : ''}</span></div>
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
      <button class="glowny">Zapisz zgłoszenie</button></form>
    <section class="karta">${wybor([['nowe', 'Otwarte: ' + lista('nowe').length], ['zrobione', 'Zrobione: ' + lista('zrobione').length]], widoczne, { akcja: 'pokaz' }, 'Które zgłoszenia')}
      ${pokazane.map(zgloszenie).join('') || `<p class="pusto">${widoczne === 'nowe' ? 'Nie ma otwartych zgłoszeń.' : 'Nic jeszcze nie jest oznaczone jako zrobione.'}</p>`}</section></div>`;
  },
  akcje: {
    rodzaj(el) { s.rodzaj = el.dataset.wartosc; },
    gdzie(el) { s.ekran = el.value; },
    pokaz(el) { widoczne = el.dataset.wartosc; },
    async dodaj() {
      const tresc = s.tresc.trim();
      if (!tresc) throw new Error('Opisz problem albo pomysł.');
      const { cofnij } = await zapisz([{ tabela: 'ZGLOSZENIA', pola: { rodzaj: s.rodzaj, ekran: s.ekran, tresc, status: 'nowe', odpowiedz: null, osoba_id: kto.osoba_id, wersja,
        urzadzenie: /iPhone|iPad|Android/.exec(navigator.userAgent)?.[0] || 'komputer', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } }]);
      s.tresc = '';
      widoczne = 'nowe';
      komunikat('Zapisano zgłoszenie', cofnij);
    },
    async status(el) {
      const { id, wartosc } = el.dataset;
      komunikat({ zrobione: 'Oznaczono jako zrobione', nowe: 'Otwarto ponownie', anulowana: 'Usunięto zgłoszenie' }[wartosc], (await zmien(id, { status: wartosc })).cofnij);
    },
  },
};
