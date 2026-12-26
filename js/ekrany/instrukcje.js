// Lista instrukcji i okno z instrukcją. Okno jest poza #widok, więc przerysowanie ekranu go nie zamyka.
import { INSTRUKCJE } from '../instrukcje.js';
import { esc } from '../util.js';
import { ikona } from '../ikony.js';

const okno = document.getElementById('instrukcja');

/** „?” w nagłówku ekranu; nic, gdy ekran nie ma instrukcji. */
export const pytajnik = id => Object.hasOwn(INSTRUKCJE, id) ? `<button type="button" class="kwadrat pytajnik" data-instrukcja="${id}" aria-label="Instrukcja: ${esc(INSTRUKCJE[id].tytul)}">${ikona('pomoc', 24)}</button>` : '';

document.addEventListener('click', z => {
  const id = z.target.closest('[data-instrukcja]')?.dataset.instrukcja;
  if (id) {
    const { tytul, kroki } = INSTRUKCJE[id];
    okno.innerHTML = `<div class="naglowek"><h2 id="i-tytul">${esc(tytul)}</h2><button type="button" class="ciemny" data-zamknij autofocus>Zamknij</button></div>
      <div class="i-tresc">${kroki.map(([t, o]) => `<section><h3>${esc(t)}</h3><p>${esc(o)}</p></section>`).join('')}</div>`;
    okno.showModal();
    okno.lastElementChild.scrollTop = 0;
  } else if (z.target === okno || z.target.closest('[data-zamknij]')) okno.close();
});
addEventListener('hashchange', () => okno.close());

export const ekran = {
  tytul: 'Instrukcje',
  render: () => `<p class="cichy">Tę samą instrukcję otworzysz znakiem zapytania na każdym ekranie.</p>
    <section class="karta lista">${Object.entries(INSTRUKCJE).map(([id, i]) => `<button type="button" class="rzad" data-instrukcja="${id}"><span class="opis"><b>${esc(i.tytul)}</b></span>${ikona('prawo', 20)}</button>`).join('')}</section>`,
};
