import { kontaAktywne, saldoKonta, doWydania, razem, wiersze } from '../dane.js';
import { kwotaTxt, czyLiczySie } from '../pieniadze.js';
import { poKolei, bezDrugiejStrony } from '../transakcje.js';
import { esc } from '../util.js';
import { wpis, nazwaDnia } from './wpisy.js';
import { edytuj } from './dodaj.js';

export const ekran = {
  tytul: 'Start',
  bezNaglowka: true,
  render() {
    const konta = kontaAktywne(), ostatnie = bezDrugiejStrony(wiersze('TRANSAKCJE').filter(czyLiczySie)).sort(poKolei).slice(0, 6);
    return `<div class="duza"><h1>Bezpiecznie do wydania</h1><strong>${kwotaTxt(doWydania())}</strong><small>Na razie suma wybranych kont. Zaległości i rachunki odejmie moduł Planowane.</small></div>
    <div class="siatka">${ostatnie.length ? `<section class="karta lista"><div class="naglowek"><h2>Ostatnie</h2><a href="#transakcje">Wszystkie</a></div>${ostatnie.map((t, i) => (t.data === ostatnie[i - 1]?.data ? '' : `<span class="etykieta dzien">${esc(nazwaDnia(t.data))}</span>`) + wpis(t, { akcja: 'edytuj' })).join('')}</section>` : ''}
    <section class="karta lista"><div class="naglowek"><h2>Konta</h2><b>${kwotaTxt(razem())}</b></div>
    ${konta.map(k => `<div class="rzad"><span class="opis"><b>${esc(k.nazwa)}</b></span><strong>${kwotaTxt(saldoKonta(k), k.waluta)}</strong></div>`).join('')
      || '<p class="pusto">Zacznij od <a href="#ustawienia">wczytania pliku startowego</a> albo <a href="#konta">dodania konta</a>.</p>'}</section></div>`;
  },
  akcje: { edytuj(el) { edytuj(el.dataset.id); } },
};
