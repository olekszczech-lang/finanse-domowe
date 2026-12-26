// Karta jednego długu w Pożyczkach: ile zostało z całości i pasek postępu.
import { kwotaTxt } from '../pieniadze.js';
import { esc } from '../util.js';
import { ikona } from '../ikony.js';

/** strona: 'oddaje' (ktoś Tobie) | 'oddajesz'. razem: 0, gdy nie wiadomo, ile było na początku. tresc: HTML po rozwinięciu. */
export function kartaDlugu({ akcja, id, on, znak = 'dlon', nazwa, opis = '', strona, zostalo, razem = 0, tresc = () => '' }) {
  // W dół, żeby 100% znaczyło naprawdę wszystko.
  const procent = razem ? Math.floor((razem - Math.min(zostalo, razem)) * 100 / razem) : 0;
  return `<section class="karta dlug"><button type="button" class="rzad" aria-expanded="${!!on}" data-akcja="${akcja}" data-id="${esc(id)}"><span class="opis"><b>${esc(nazwa)}</b>${opis ? `<small>${esc(opis)}</small>` : ''}</span><span class="znak ${strona === 'oddaje' ? 'k-majatek' : 'uwaga'}">${ikona(znak)}</span>${ikona('dol', 20)}</button>
    <div class="dlug-kwota"><small>${strona === 'oddaje' ? 'Do odzyskania' : 'Do oddania'}</small><span><strong>${kwotaTxt(zostalo)}</strong>${razem > zostalo ? ` <small>z ${kwotaTxt(razem)}</small>` : ''}</span></div>
    ${razem ? `<progress class="${strona === 'oddaje' ? 'k-majatek' : 'uwaga'}" max="100" value="${procent}" aria-hidden="true"></progress><small>${procent}% spłacone</small>` : ''}
    ${on ? `<div class="szczegoly">${tresc()}</div>` : ''}</section>`;
}
