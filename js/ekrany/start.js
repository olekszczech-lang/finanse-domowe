import { kontaAktywne, saldoKonta, doWydania, razem } from '../dane.js';
import { kwotaTxt } from '../pieniadze.js';
import { esc } from '../util.js';

export const ekran = {
  tytul: 'Start',
  bezNaglowka: true,
  render() {
    const konta = kontaAktywne();
    return `<div class="duza"><h1>Bezpiecznie do wydania</h1><strong>${kwotaTxt(doWydania())}</strong><small>Na razie suma wybranych kont. Zaległości i rachunki odejmie moduł Planowane.</small></div>
    <section class="karta lista"><div class="naglowek"><h2>Konta</h2><b>${kwotaTxt(razem())}</b></div>
    ${konta.map(k => `<div class="rzad"><span class="opis"><b>${esc(k.nazwa)}</b></span><strong>${kwotaTxt(saldoKonta(k), k.waluta)}</strong></div>`).join('')
      || '<p class="pusto">Zacznij od <a href="#ustawienia">wczytania pliku startowego</a> albo <a href="#konta">dodania konta</a>.</p>'}</section>`;
  },
};
