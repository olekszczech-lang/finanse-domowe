import { kontaAktywne, saldoKonta, razem, wiersze } from '../dane.js';
import { kwotaTxt, czyLiczySie } from '../pieniadze.js';
import { poKolei, bezDrugiejStrony } from '../transakcje.js';
import { esc } from '../util.js';
import { wpis, nazwaDnia, kropka, wciecie, razemZSubkontem } from './wpisy.js';
import { edytuj } from './dodaj.js';
import { stanWydatkow, kartaZaleglych, akcjePlatnosci, dataTxt } from './planowane.js';
import { kartaBudzetu } from './budzet.js';
import { kartaSkrzynki } from './skrzynka.js';
import { kartaWyciagow } from './import.js';
import { kartaKieszonkowego, wyplac } from './kieszonkowe.js';
import { kartaKrypto } from './krypto.js';
import { pytajnik } from './instrukcje.js';
import { przyciskZgloszenia } from './zgloszenia.js';

export const ekran = {
  tytul: 'Start',
  bezNaglowka: true,
  render() {
    const konta = kontaAktywne(), ostatnie = bezDrugiejStrony(wiersze('TRANSAKCJE').filter(czyLiczySie)).sort(poKolei).slice(0, 6), w = stanWydatkow();
    const okres = w.wyplata ? 'do wypłaty ' + dataTxt(w.wyplata) : 'przez 30 dni';
    return `<div class="duza start">${pytajnik('start')}${przyciskZgloszenia}<h1>Bezpiecznie do wydania</h1><strong>${kwotaTxt(w.kwota)}</strong><small>${w.kwota < 0 ? 'Tyle brakuje na zaległości i rachunki ' + okres : `${kwotaTxt(w.dziennie)} dziennie ${okres}`}. Na kontach ${kwotaTxt(w.kwota + w.odjete + w.naRzadkie + w.naOdlozenie)}, zaległości i rachunki ${kwotaTxt(w.odjete)}${w.naRzadkie ? `, na rzadkie wydatki ${kwotaTxt(w.naRzadkie)}` : ''}${w.naOdlozenie ? `, do odłożenia ${kwotaTxt(w.naOdlozenie)}` : ''}.</small></div>
    <div class="siatka">${kartaKieszonkowego()}${wiersze('PLANOWANE').length ? kartaZaleglych(3) : ''}${kartaSkrzynki()}${kartaWyciagow()}${ostatnie.length ? `<section class="karta lista"><div class="naglowek"><h2>Ostatnie</h2><a href="#transakcje">Wszystkie</a></div>${ostatnie.map((t, i) => (t.data === ostatnie[i - 1]?.data ? '' : `<span class="etykieta dzien">${esc(nazwaDnia(t.data))}</span>`) + wpis(t, { akcja: 'edytuj' })).join('')}</section>` : ''}
    <section class="karta lista"><div class="naglowek"><h2>Konta</h2><b>${kwotaTxt(razem())}</b></div>
    ${konta.map(k => `<div class="rzad${wciecie(k)}"><span class="opis"><b>${kropka(k)}${esc(k.nazwa)}</b>${razemZSubkontem(k) && `<small>${razemZSubkontem(k)}</small>`}</span><strong>${kwotaTxt(saldoKonta(k), k.waluta)}</strong></div>`).join('')
      || '<p class="pusto">Zacznij od <a href="#ustawienia">wczytania pliku startowego</a> albo <a href="#konta">dodania konta</a>.</p>'}</section>${kartaBudzetu()}${kartaKrypto()}</div>`;
  },
  akcje: { ...akcjePlatnosci, wyplac, edytuj(el) { edytuj(el.dataset.id); } },
};
