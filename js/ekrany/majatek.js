// Majątek netto i jego zmiana miesiąc po miesiącu. Punkt wykresu zapisuje się raz dziennie w wierszu bieżącego miesiąca.
import { wiersze, znajdz, zapisz, kontaAktywne, saldoKonta, kursy, kto } from '../dane.js';
import { kwotaTxt } from '../pieniadze.js';
import { majatek } from '../majatek.js';
import { sasiedni } from '../budzet.js';
import { dodajDni } from '../planowane.js';
import { esc, dzien } from '../util.js';
import { ikona } from '../ikony.js';
import { bilansPozyczek } from './pozyczki.js';
import { portfelKrypto, odswiez } from './krypto.js';
import { slupki, akcjeWykresu } from './analiza.js';
import { nazwaMiesiaca } from './transakcje.js';

const policz = () => majatek({ konta: kontaAktywne().map(k => ({ ...k, saldo: saldoKonta(k) })), kursy: kursy(), operacje: wiersze('KRYPTO_OPERACJE'), krypto: portfelKrypto().wartosc, pozyczki: bilansPozyczek() });
const teraz = () => dzien().slice(0, 7);
const doWiersza = m => ({ saldo_konta: m.konta, saldo_krypto: m.krypto, saldo_pozyczone: m.pozyczone, saldo_dlugi: m.dlugi });

/** Zapisuje stan bieżącego miesiąca. Tylko właściciel, bo druga osoba może nie widzieć wszystkich kont. */
export async function zapiszMigawke() {
  if (!kto.admin || !kontaAktywne().length || znajdz('MAJATEK', teraz())?.data === dzien()) return;
  if (wiersze('KRYPTO_OPERACJE').some(o => o.status !== 'anulowana')) await odswiez();
  const m = policz();
  if (portfelKrypto().bezCeny || m.bezKursu.length) return; // niepełna suma zrobiłaby na wykresie fałszywy spadek
  // konto_id właściciela: bez jego zgody druga osoba nie dostanie tych kwot z serwera.
  await zapisz([{ tabela: 'MAJATEK', id: teraz(), pola: { ...doWiersza(m), data: dzien(), konto_id: wiersze('KONTA').find(k => k.wlasciciel_id === kto.osoba_id)?.id || null } }]);
}

const nazwy = idy => idy.map(id => znajdz('KONTA', id)?.nazwa).join(', ');
export const ekran = {
  tytul: 'Majątek',
  render() {
    const m = policz(), { bezCeny } = portfelKrypto(), stare = wiersze('MAJATEK').filter(w => w.id < teraz()).sort((a, b) => a.id < b.id ? -1 : 1);
    const punkty = [...stare, { id: teraz(), ...doWiersza(m) }].map(w => {
      const razem = w.saldo_konta + w.saldo_krypto + w.saldo_pozyczone - w.saldo_dlugi, od = w.id + '-01';
      return { ...w, razem, plus: Math.max(0, razem), minus: Math.min(0, razem), od, doDnia: dodajDni(sasiedni(w.id, 1) + '-01', -1) };
    });
    const bylo = punkty.at(-2), roznica = bylo && m.razem - bylo.razem;
    const rzad = (nazwa, opis, znak, kwota, adres) => `<a class="rzad" href="#${adres}"><span class="znak">${ikona(znak)}</span><span class="opis"><b>${nazwa}</b><small>${esc(opis)}</small></span><strong${kwota < 0 ? ' class="uwaga"' : ''}>${kwotaTxt(kwota)}</strong>${ikona('prawo', 20)}</a>`;
    return `<div class="duza"><span class="etykieta">Majątek netto</span><strong>${kwotaTxt(m.razem)}</strong>${bylo ? `<small>${roznica < 0 ? 'Ubyło' : 'Przybyło'} ${kwotaTxt(Math.abs(roznica))} od: ${esc(nazwaMiesiaca(bylo.id))}</small>` : ''}</div>
    <div class="siatka"><section class="karta lista"><div class="naglowek"><h2>Z czego się składa</h2></div>
      ${rzad('Konta', m.pominiete.length ? 'Bez: ' + nazwy(m.pominiete) : 'Wszystkie widoczne konta', 'portfel', m.konta, 'konta')}
      ${rzad('Krypto', 'Monety po ostatniej pobranej cenie', 'wzrost', m.krypto, 'krypto')}
      ${rzad('Pożyczone innym', 'Bieżące rozliczenia, które wrócą', 'dlon', m.pozyczone, 'pozyczki')}
      ${rzad('Długi', 'Kredyty, raty, Allegro Pay i rozliczenia', 'kalendarz', m.dlugi ? -m.dlugi : 0, 'pozyczki')}
      ${m.pominiete.length ? `<p class="cichy stopka">Pieniądze z konta ${esc(nazwy(m.pominiete))} są w monetach, więc jego saldo nie liczy się drugi raz. Gotówki leżącej na giełdzie tu nie ma.</p>` : ''}
      ${m.bezKursu.length ? `<p class="uwaga stopka">Bez kursu, poza sumą: ${esc(nazwy(m.bezKursu))}.</p>` : ''}${bezCeny ? `<p class="uwaga stopka">Monety bez ceny, poza sumą: ${bezCeny}. Odśwież ceny w zakładce Krypto.</p>` : ''}
      <p class="cichy stopka">Mieszkania, auta i innych rzeczy tu nie ma, a kredyt na nie jest, więc wynik może być ujemny.${kto.admin ? '' : ' Liczone tylko z kont, które widzisz.'}</p></section>
    <section class="karta"><div class="naglowek"><h2>Miesiąc po miesiącu</h2></div>${stare.length ? slupki('majatek', punkty, 'miesiac', [['plus', 'Majątek', 'k-majatek'], ['minus', 'Więcej długów niż majątku', 'zle']],
      { opis: 'Dotknij słupka, żeby zobaczyć kwotę.', tekst: s => `${nazwaMiesiaca(s.id)}: ${kwotaTxt(s.razem)}`, kolumny: [['razem', 'Razem'], ['saldo_konta', 'Konta'], ['saldo_krypto', 'Krypto'], ['saldo_pozyczone', 'Pożyczone'], ['saldo_dlugi', 'Długi']] })
      : '<p class="pusto">Wykres pojawi się w następnym miesiącu. Aplikacja sama zapamięta stan z każdego miesiąca, w którym ją otworzysz.</p>'}</section></div>`;
  },
  akcje: { ...akcjeWykresu },
};
