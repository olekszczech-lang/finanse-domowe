// Oszczędności krótko-, średnio- i długoterminowe: na co, ile jest i ile dokładać. Cele i plan bierze z ich ekranów, a horyzont monet z zakładki OKX.
import { wiersze, znajdz, mapa, zapisz, zapiszUstawienie, ustawienie, kontaAktywne, saldoKonta, kursy, kto } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { kontaZMonetami } from '../majatek.js';
import { HORYZONTY, partie } from '../okx.js';
import { OKRESY, GRANICE, doZbierania, pozycje, gdzie, plan, podzial } from '../oszczednosci.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { kropka } from './wpisy.js';
import { cenyMonet } from './krypto.js';
import { kontoOkx } from './okx.js';
import { akcjePlatnosci, dataTxt, doOdlozenia, otwarte, terminyFunduszu, doKonca } from './planowane.js';

const DALEKO_DNI = 366 * 30, RESZTKA = 100; // monety warte mniej niż złotówkę to zaokrąglenia po wymianie
const granice = () => ({ ...GRANICE, ...ustawienie('horyzonty', {}) });
const naTekst = g => g ? (g / 100).toFixed(2).replace('.', ',') : '';

function policz() {
  const dane = { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() }, cele = wiersze('CELE'), transakcje = wiersze('TRANSAKCJE'), dzis = dzien(), g = granice();
  const operacje = wiersze('KRYPTO_OPERACJE'), gieldy = kontaZMonetami(operacje), ceny = cenyMonet();
  if (kontoOkx()) gieldy.add(kontoOkx());
  const wycenione = [...gieldy].flatMap(id => partie(operacje, id)).map(x => ({ horyzont: x.horyzont, kwota: ceny.has(x.moneta_id) ? Math.round(x.ilosc * ceny.get(x.moneta_id) * 100) : null }));
  const monety = wycenione.filter(x => x.kwota >= RESZTKA), bezCeny = wycenione.filter(x => x.kwota === null).length;
  const serie = wiersze('PLANOWANE').filter(p => p.status !== 'anulowana' && doZbierania(p, dane));
  const p = pozycje({ cele, otwarte: otwarte(dzien(DALEKO_DNI), serie), transakcje, zFunduszu: terminyFunduszu(), koniec: doKonca(), dzis, granice: g, dane });
  const m = gdzie({ konta: kontaAktywne().map(k => ({ ...k, saldo: saldoKonta(k) })), gieldy, monety, cele, transakcje, dzis, granice: g, dane });
  return { g, m, bezCeny, bezKursu: p.bezKursu, plan: plan(p.lista, m.wolne, dzis) };
}

/** Po „do” i „od”: „12 miesięcy”, „2 lat” */
const okresTxt = n => n === 1 ? 'miesiąca' : n % 12 || n < 24 ? n + ' miesięcy' : n / 12 + ' lat';
const zakres = (h, g) => h === 'krotko' ? 'do ' + okresTxt(g.krotko) : h === 'srednio' ? `od ${okresTxt(g.krotko)} do ${okresTxt(g.srednio)}` : 'od ' + okresTxt(g.srednio);

function kartaMiesiaca(p) {
  const { cel, odlozone, zostalo } = doOdlozenia(), c = podzial(cel || p.miesiecznie, p), jest = cel || p.miesiecznie, brakuje = p.miesiecznie - cel;
  return `<section class="karta"><div class="naglowek"><h2>Najpierw odłóż</h2>${cel ? `<strong>${kwotaTxt(cel)} <small>miesięcznie</small></strong>` : ''}</div>
    <p class="cichy">${!cel ? 'Wpisz, ile chcesz odkładać co miesiąc. Zniknie z kwoty do wydania od razu, a nie dopiero, gdy coś zostanie.' : zostalo ? `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Pozostałe ${kwotaTxt(zostalo)} jest odjęte od kwoty do wydania.` : `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Plan wykonany.`}</p>
    ${cel ? `<progress class="k-majatek" max="${cel}" value="${Math.max(0, Math.min(cel, odlozone))}" aria-label="Odłożone w tym miesiącu"></progress>` : ''}
    ${jest ? `<span class="etykieta">Jak to podzielić</span><div class="kafelki">${OKRESY.map(h => `<div><small>${HORYZONTY[h]}</small><strong>${kwotaTxt(c[h])}</strong></div>`).join('')}</div>` : ''}
    ${brakuje > 0 ? `<small${cel ? ' class="uwaga"' : ''}>Żeby zdążyć ze wszystkim, co ma termin, trzeba odkładać ${kwotaTxt(p.miesiecznie)} miesięcznie${cel ? `, o ${kwotaTxt(brakuje)} więcej niż teraz` : ''}.</small>` : cel && p.miesiecznie ? '<small>Ta kwota wystarcza na wszystko, co ma termin.</small>' : ''}
    <div class="obok">${kto.admin && brakuje > 0 ? przycisk('Ustaw ' + kwotaTxt(p.miesiecznie), { akcja: 'ustaw', kwota: p.miesiecznie }, 'glowny') : ''}<a class="ciemny" href="#nowy-przelew">Zapisz przelew</a></div>
    ${kto.admin ? `<form data-akcja="najpierw" novalidate autocomplete="off"><label for="o-najpierw">Kwota na miesiąc</label><div class="obok"><input id="o-najpierw" name="o_najpierw" inputmode="decimal" placeholder="puste: nie odejmuj" value="${naTekst(cel)}"><button class="ciemny">Zapisz</button></div></form>` : ''}</section>`;
}

function wiersz(x) {
  const cel = x.rodzaj === 'cel', k = znajdz('KATEGORIE', x.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k, jest = x.kwota - x.brakuje;
  const opis = [x.kiedy ? 'do ' + dataTxt(x.kiedy) : 'bez terminu', !x.brakuje ? 'gotowe' : `brakuje ${kwotaTxt(x.brakuje)}${x.miesiecznie ? `, po ${kwotaTxt(x.miesiecznie)} miesięcznie` : ''}`, x.fundusz && 'zbiera fundusz na rzadkie wydatki'].filter(Boolean).join(', ');
  const tresc = `<span class="znak k-${cel ? 'majatek' : esc(glowna?.grupa)}">${ikona(cel ? x.ikona : glowna?.ikona || 'kalendarz')}</span><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc(opis)}</small><progress class="k-majatek" max="${x.kwota || 1}" value="${jest}" aria-label="${esc(x.nazwa)}: zebrane"></progress>${x.zWolnych && x.odlozone ? `<small>${kwotaTxt(x.odlozone)} odłożone na ten cel i ${kwotaTxt(x.zWolnych)} z wolnych</small>` : ''}</span><strong>${kwotaTxt(x.kwota)}</strong>${ikona('prawo', 20)}`;
  return cel ? `<a class="rzad" href="#cele">${tresc}</a>` : `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(x.id)}">${tresc}</button>`;
}

function kartaHoryzontu(h, { g, m, plan: p }) {
  const { lista, brakuje, miesiecznie, nadwyzka } = p[h];
  return `<section class="karta lista"><div class="naglowek"><h2>${HORYZONTY[h]} <span class="cichy">${zakres(h, g)}</span></h2></div>
    <div class="kafelki stopka"><div><small>Masz</small><strong>${kwotaTxt(m.naCele[h] + m.wolne[h])}</strong></div><div><small>Brakuje</small><strong>${kwotaTxt(brakuje)}</strong></div><div><small>Miesięcznie</small><strong>${kwotaTxt(miesiecznie)}</strong></div></div>
    ${lista.map(wiersz).join('') || '<p class="pusto">Nie ma tu celu ani rzadkiej płatności z planu.</p>'}
    ${nadwyzka ? `<p class="cichy stopka">Wolne, bez przeznaczenia: ${kwotaTxt(nadwyzka)}.</p>` : ''}</section>`;
}

function kartaMiejsc({ m, bezCeny }) {
  const wybor = k => `<select data-zmiana="horyzont" data-id="${esc(k.id)}" aria-label="Horyzont: ${esc(k.nazwa)}">${OKRESY.map(h => `<option value="${h}"${h === (k.horyzont || 'krotko') ? ' selected' : ''}>${HORYZONTY[h]}</option>`).join('')}</select>`;
  const monety = OKRESY.filter(h => m.monety[h]);
  return `<section class="karta lista"><div class="naglowek"><h2>Gdzie leżą</h2></div>
    ${m.konta.map(({ k, kwota }) => `<div class="operacja"><span class="opis"><b>${kropka(k)}${esc(k.nazwa)}</b>${k.oszczednosci ? '' : '<small>Pieniądze na cele na zwykłym koncie</small>'}</span><strong>${kwotaTxt(kwota)}</strong>${k.oszczednosci ? wybor(k) : ''}</div>`).join('')}
    ${monety.map(h => `<a class="rzad" href="#krypto"><span class="opis"><b>Monety na giełdzie</b><small>${HORYZONTY[h]}, po ostatniej cenie</small></span><strong>${kwotaTxt(m.monety[h])}</strong>${ikona('prawo', 20)}</a>`).join('')}
    ${m.bezCelu ? `<a class="rzad" href="#krypto"><span class="opis"><b>Monety bez celu</b><small class="uwaga">Poza sumą. Wybierz ich cel w Krypto, w zakładce OKX.</small></span><strong>${kwotaTxt(m.bezCelu)}</strong>${ikona('prawo', 20)}</a>` : ''}
    ${m.konta.length || monety.length || m.bezCelu ? '' : '<p class="pusto">Oznacz konto oszczędnościowe w <a href="#konta">Kontach</a>: dotknij konta i włącz „Konto oszczędnościowe”.</p>'}
    ${m.bezKursu.length ? `<p class="uwaga stopka">Bez kursu, poza sumą: ${esc(m.bezKursu.join(', '))}.</p>` : ''}${bezCeny ? '<p class="uwaga stopka">Część monet nie ma ceny i jest poza sumą. Odśwież ceny w Krypto.</p>' : ''}</section>`;
}

const kartaGranic = g => !kto.admin ? '' : `<form class="karta" data-akcja="granice" novalidate autocomplete="off"><h2>Granice horyzontów</h2>
    <div class="dwa"><div><label for="o-krotko">Krótkoterminowe do ilu miesięcy</label><input id="o-krotko" name="o_krotko" inputmode="numeric" value="${g.krotko}"></div><div><label for="o-srednio">Średnioterminowe do ilu lat</label><input id="o-srednio" name="o_srednio" inputmode="decimal" value="${String(g.srednio / 12).replace('.', ',')}"></div></div>
    <div class="obok"><button class="ciemny">Zapisz granice</button></div><small>Dalsze terminy są długoterminowe. Cel bez terminu jest krótkoterminowy, dopóki nie wybierzesz inaczej w jego edycji.</small></form>`;

async function ustawKwote(kwota) {
  const { cofnij } = await zapiszUstawienie('odkladanie', kwota);
  komunikat(kwota ? `Co miesiąc najpierw odkładasz ${kwotaTxt(kwota)}` : 'Kwota do wydania nie odejmuje już oszczędności', cofnij);
}

export const ekran = {
  tytul: 'Oszczędności',
  render() {
    const s = policz();
    return `<div class="duza"><span class="etykieta">Odłożone razem</span><strong>${kwotaTxt(s.m.razem)}</strong><small>Konta oszczędnościowe, pieniądze na cele i monety z wybranym celem.</small></div>
    ${kartaMiesiaca(s.plan)}
    <div class="siatka">${OKRESY.map(h => kartaHoryzontu(h, s)).join('')}</div>
    ${s.bezKursu.length ? `<p class="uwaga">Bez kursu, niepoliczone: ${esc(s.bezKursu.join(', '))}.</p>` : ''}
    <div class="siatka">${kartaMiejsc(s)}${kartaGranic(s.g)}</div>`;
  },
  akcje: {
    zmien: akcjePlatnosci.zmien,
    ustaw: el => ustawKwote(Number(el.dataset.kwota)),
    async najpierw(form) {
      const tekst = form.o_najpierw.value.trim(), kwota = tekst ? grosze(tekst) : 0;
      if (kwota === null || kwota < 0) throw new Error('Wpisz kwotę, na przykład 500, albo zostaw puste pole.');
      await ustawKwote(kwota);
      form.reset();
    },
    async horyzont(el) {
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { horyzont: el.value } }]);
      komunikat(`${znajdz('KONTA', el.dataset.id).nazwa}: ${HORYZONTY[el.value].toLowerCase()}`, cofnij);
    },
    async granice(form) {
      const krotko = Number(form.o_krotko.value), srednio = Math.round(Number(form.o_srednio.value.replace(',', '.')) * 12);
      if (!(Number.isInteger(krotko) && krotko > 0)) throw new Error('Wpisz liczbę miesięcy, na przykład 12.');
      if (!(srednio > krotko)) throw new Error('Średni horyzont musi sięgać dalej niż krótki.');
      const { cofnij } = await zapiszUstawienie('horyzonty', { krotko, srednio });
      form.reset();
      komunikat('Zapisano granice horyzontów', cofnij);
    },
  },
};
