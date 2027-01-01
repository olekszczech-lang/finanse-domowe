// Oszczędności krótko-, średnio- i długoterminowe: na co, ile jest i ile dokładać. Cele i plan bierze z ich ekranów, a horyzont monet z zakładki OKX.
import { wiersze, znajdz, mapa, zapisz, zapiszUstawienie, ustawienie, kontaAktywne, saldoKonta, kursy, kto } from '../dane.js';
import { bezSzumu } from '../krypto.js';
import { grosze, kwotaTxt, przelew, wZlotych } from '../pieniadze.js';
import { kontaZMonetami } from '../majatek.js';
import { HORYZONTY, partie, wPay } from '../okx.js';
import { OKRESY, PRIORYTETY, podpowiedz, doZbierania, pozycje, gdzie, plan, podzial, zblizaSie, doPrzeniesienia, zmianaRodzaju } from '../oszczednosci.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { odmien } from '../serie.js';
import { dodajWpisy, kropka } from './wpisy.js';
import { kontaDoOdkladania } from './cele.js';
import { cenyMonet } from './krypto.js';
import { kontoOkx, kontoPay } from './okx.js';
import { akcjePlatnosci, dataTxt, doOdlozenia, otwarte, terminyFunduszu, doKonca } from './planowane.js';

const DALEKO_DNI = 366 * 30, RESZTKA = 100; // monety warte mniej niż złotówkę to zaokrąglenia po wymianie
const ZMIEN_NA = { krotko: 'krótkoterminowych', srednio: 'średnioterminowych', dlugo: 'długoterminowych' };
let przesun = null; // otwarte „Przesuń środki”: { co: klucz źródła, sprzedaj, h: nowy termin, na: konto }
let przenosiny = null; // po zmianie terminu: { tabela, id, nowy, kwota, z, na }, dopóki ktoś nie zapisze przelewu albo nie zamknie

const naTekst = g => g ? (g / 100).toFixed(2).replace('.', ',') : '';

const sposob = () => ustawienie('podzial_puli', 'wagi');
const SPOSOBY = [['wagi', 'Wszystkie naraz'], ['kolejno', 'Najpierw najważniejsze']];

function policz() {
  const dane = { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() }, cele = wiersze('CELE'), transakcje = wiersze('TRANSAKCJE'), dzis = dzien();
  const operacje = wiersze('KRYPTO_OPERACJE'), gieldy = kontaZMonetami(operacje), ceny = cenyMonet();
  const okx = kontoOkx(), pay = kontoPay();
  if (okx) gieldy.add(okx);
  const wycenione = [...gieldy].flatMap(id => partie(operacje, id).map(p => ({ ...p, konto_id: id }))).map(x => ({ ...x, kwota: ceny.has(x.moneta_id) ? Math.round(x.ilosc * ceny.get(x.moneta_id) * 100) : null }));
  const monety = wycenione.filter(x => x.kwota >= RESZTKA), bezCeny = wycenione.filter(x => x.kwota === null).length;
  if (pay) {
    gieldy.add(pay.id); // saldo Pay dzielą zasilenia z wybranym terminem, a reszta to bieżące
    for (const [horyzont, kwota] of Object.entries(wPay(operacje, okx, wZlotych(saldoKonta(pay), pay.waluta, dane.kursy) ?? 0))) monety.push({ horyzont, kwota, konto_id: pay.id });
  }
  const serie = wiersze('PLANOWANE').filter(p => p.status !== 'anulowana' && doZbierania(p, dane));
  const p = pozycje({ cele, otwarte: otwarte(dzien(DALEKO_DNI), serie), transakcje, zFunduszu: terminyFunduszu(), koniec: doKonca(), dane });
  const m = gdzie({ konta: kontaAktywne().map(k => ({ ...k, saldo: saldoKonta(k) })), gieldy, monety, cele, transakcje, dane });
  return { m, monety, bezCeny, lista: p.lista, bezKursu: p.bezKursu, plan: plan(p.lista, m.wolne, dzis, sposob()) };
}

function kartaMiesiaca(p) {
  const { cel, odlozone, zostalo } = doOdlozenia(), c = podzial(cel || p.miesiecznie, p), jest = cel || p.miesiecznie, brakuje = p.miesiecznie - cel;
  return `<section class="karta"><div class="naglowek"><h2>Najpierw odłóż</h2>${cel ? `<strong>${kwotaTxt(cel)} <small>miesięcznie</small></strong>` : ''}</div>
    <p class="cichy">${!cel ? 'Wpisz, ile chcesz odkładać co miesiąc. Zniknie z kwoty do wydania od razu, a nie dopiero, gdy coś zostanie.' : zostalo ? `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Pozostałe ${kwotaTxt(zostalo)} jest odjęte od kwoty do wydania.` : `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Plan wykonany.`}</p>
    ${cel ? `<progress class="k-majatek" max="${cel}" value="${Math.max(0, Math.min(cel, odlozone))}" aria-label="Odłożone w tym miesiącu"></progress>` : ''}
    ${jest ? `<span class="etykieta">Jak to podzielić</span><div class="kafelki">${OKRESY.map(h => `<div><small>${HORYZONTY[h]}</small><strong>${kwotaTxt(c[h])}</strong></div>`).join('')}</div>` : ''}
    ${brakuje > 0 ? `<small${cel ? ' class="uwaga"' : ''}>Żeby zdążyć ze wszystkim, co ma datę i wybrany termin${OKRESY.some(h => p[h].zFunduszu.length) ? ', poza płatnościami z funduszu' : ''}, trzeba odkładać ${kwotaTxt(p.miesiecznie)} miesięcznie${cel ? `, o ${kwotaTxt(brakuje)} więcej niż teraz` : ''}.</small>` : cel && p.miesiecznie ? '<small>Ta kwota wystarcza na wszystko, co ma datę i wybrany termin.</small>' : ''}
    <div class="obok">${kto.admin && brakuje > 0 ? przycisk('Ustaw ' + kwotaTxt(p.miesiecznie), { akcja: 'ustaw', kwota: p.miesiecznie }, 'glowny') : ''}<a class="ciemny" href="#nowy-przelew">Zapisz przelew</a></div>
    ${kto.admin ? `<form data-akcja="najpierw" novalidate autocomplete="off"><label for="o-najpierw">Kwota na miesiąc</label><div class="obok"><input id="o-najpierw" name="o_najpierw" inputmode="decimal" placeholder="puste: nie odejmuj" value="${naTekst(cel)}"><button class="ciemny">Zapisz</button></div></form>` : ''}</section>`;
}

function wiersz(x) {
  const cel = x.rodzaj === 'cel', k = znajdz('KATEGORIE', x.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k, jest = x.kwota - x.brakuje;
  const opis = [x.kiedy ? 'do ' + dataTxt(x.kiedy) : 'bez daty', !x.brakuje ? 'gotowe' : `brakuje ${kwotaTxt(x.brakuje)}${x.miesiecznie ? `, po ${kwotaTxt(x.miesiecznie)} miesięcznie` : ''}`].join(', ');
  const tresc = `<span class="znak k-${cel ? 'majatek' : esc(glowna?.grupa)}">${ikona(cel ? x.ikona : glowna?.ikona || 'kalendarz')}</span><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc(opis)}</small><progress class="k-majatek" max="${x.kwota || 1}" value="${jest}" aria-label="${esc(x.nazwa)}: zebrane"></progress>${jest ? `<small>Zebrane ${kwotaTxt(jest)}, ${Math.round(x.udzial * 100)}% zebranych w tym terminie${cel && x.priorytet !== 'zwykly' ? `, priorytet ${PRIORYTETY[x.priorytet].toLowerCase()}` : ''}</small>` : ''}</span><strong>${kwotaTxt(x.kwota)}</strong>${ikona('prawo', 20)}`;
  return cel ? `<a class="rzad" href="#cele">${tresc}</a>` : `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(x.id)}">${tresc}</button>`;
}

const wierszFunduszu = x => `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(x.id)}"><span class="opis"><b>${esc(x.nazwa)}</b><small>do ${dataTxt(x.kiedy)}, powinno już czekać ${kwotaTxt(x.fundusz.odlozone)}, co miesiąc ${kwotaTxt(x.fundusz.miesiecznie)} więcej</small></span><strong>${kwotaTxt(x.kwota)}</strong>${ikona('prawo', 20)}</button>`;

function kartaHoryzontu(h, { m, plan: p }) {
  const { lista, zFunduszu, brakuje, miesiecznie, nadwyzka } = p[h], masz = m.naCele[h] + m.wolne[h];
  // Cel liczy wpłaty, a „Masz” obecne salda i ceny monet, więc po wydaniu albo zmianie kursu mogą się różnić.
  const roznica = lista.reduce((s, x) => s + x.kwota - x.brakuje, nadwyzka) - masz;
  return `<section class="karta lista"><div class="naglowek"><h2>${HORYZONTY[h]}</h2></div>
    <div class="kafelki stopka"><div><small>Masz</small><strong>${kwotaTxt(masz)}</strong></div><div><small>Brakuje</small><strong>${kwotaTxt(brakuje)}</strong></div><div><small>Miesięcznie</small><strong>${kwotaTxt(miesiecznie)}</strong></div></div>
    ${lista.map(wiersz).join('') || '<p class="pusto">Nic tu jeszcze nie przypisano.</p>'}
    ${roznica > 0 ? `<p class="cichy stopka">„Masz” jest o ${kwotaTxt(roznica)} mniejsze niż zebrane przy celach: część już wydano, leży przy innym terminie albo monety staniały.</p>` : roznica < 0 ? `<p class="cichy stopka">${kwotaTxt(-roznica)} z „Masz” jest na cele z innym terminem albo ponad ich kwotę.</p>` : ''}
    ${nadwyzka ? `<p class="cichy stopka">Wolne, bez przeznaczenia: ${kwotaTxt(nadwyzka)}.</p>` : ''}
    ${zFunduszu.length ? `<span class="etykieta">Zbiera fundusz na rzadkie wydatki</span><p class="cichy">Poza sumami wyżej. To wyliczenie, ile z pieniędzy na zwykłym koncie warto zostawić na te płatności, a nie odłożone pieniądze.</p>${zFunduszu.map(wierszFunduszu).join('')}` : ''}</section>`;
}

const zebrane = p => OKRESY.flatMap(h => [...p[h].lista, ...p[h].zFunduszu]);

/** Pozycje, którym zostało mniej czasu, niż mówi ich termin. Zmienia go dopiero dotknięcie. */
function kartaZbliza({ plan: p, m }) {
  const lista = zblizaSie(zebrane(p), dzien());
  if (!lista.length) return '';
  return `<section class="karta lista"><div class="naglowek"><h2>Termin się zbliża</h2></div>${lista.map(x => {
    const { kwota } = doPrzeniesienia(x, x.nowy, m.naKontach);
    const czas = x.miesiecy < 0 ? 'Termin minął' : x.miesiecy ? `Jeszcze ${x.miesiecy} ${odmien('miesiac', x.miesiecy)}` : 'Mniej niż miesiąc';
    return `<div class="operacja"><span class="opis"><b>${esc(x.nazwa)}</b><small>${czas}, do ${dataTxt(x.kiedy)}. Teraz: ${HORYZONTY[x.h].toLowerCase()}.${kwota ? ` Do przełożenia: ${kwotaTxt(kwota)}.` : ''}</small></span>${przycisk('Przenieś do ' + ZMIEN_NA[x.nowy], { akcja: 'horyzont', pole: x.rodzaj === 'cel' ? 'CELE' : 'PLANOWANE', id: x.id, wartosc: x.nowy }, 'ciemny')}</div>`;
  }).join('')}</section>`;
}

/** Zmiana terminu nie rusza pieniędzy, więc tu widać, ile przełożyć, i można zapisać ten przelew. */
function kartaPrzenosin() {
  const x = przenosiny && znajdz(przenosiny.tabela, przenosiny.id);
  if (x?.horyzont !== przenosiny?.nowy) przenosiny = null; // ktoś cofnął albo zmienił termin jeszcze raz
  if (!przenosiny) return '';
  przenosiny.na ||= kontoNa(przenosiny.nowy); // konto mogło powstać dopiero teraz
  const { kwota, z, na, nowy } = przenosiny, konta = kontaDoOdkladania(), zGieldy = z && z === kontoOkx();
  const ile = z && !zGieldy ? Math.min(kwota, Math.max(0, saldoKonta(znajdz('KONTA', z)))) : kwota; // saldo giełdy nie mówi, ile są warte monety
  const lista = (pole, napis, wybrane) => `<div><label for="o-${pole}">${napis}</label><select id="o-${pole}" data-zmiana="kontoPrzenosin" data-pole="${pole}"><option value="">Wybierz konto</option>${konta.map(k => `<option value="${esc(k.id)}"${k.id === wybrane ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('')}</select></div>`;
  return `<section class="karta"><div class="naglowek"><h2>Przełóż pieniądze</h2></div>
    <p class="cichy">${esc(x.nazwa)} to teraz ${HORYZONTY[nowy].toLowerCase()}. Zebrane ${kwotaTxt(kwota)} leży jeszcze przy poprzednim terminie. Zrób przelew w banku albo na giełdzie, a potem zapisz go tutaj.</p>
    ${ile < kwota ? `<p class="uwaga">Na koncie ${esc(znajdz('KONTA', z).nazwa)} jest z tego ${kwotaTxt(ile)}. Resztę przełożysz osobno, na przykład z monet.</p>` : ''}${zGieldy ? '<p class="uwaga">Najpierw sprzedaj monety. Sprzedaż z OKX pobierze się sama, a w Krypto, OKX, Ruchy wybierzesz, z jakiego terminu była. Ich wartość mogła się zmienić, więc wpisz kwotę, która naprawdę wyszła.</p>' : ''}
    ${kontoNa(nowy) ? '' : `<p class="uwaga">Nie masz konta na termin ${HORYZONTY[nowy].toLowerCase()}. Dodaj je w <a href="#konta">Kontach</a> z tym rodzajem.</p>`}
    <form data-akcja="przeloz" novalidate autocomplete="off"><label for="o-ile">Ile przekładasz</label><input id="o-ile" name="o_ile_${esc(x.id)}" inputmode="decimal" value="${naTekst(ile)}">
      <div class="dwa">${lista('z', 'Z konta', z)}${lista('na', 'Na konto', na)}</div><div class="obok"><button class="glowny">Zapisz przelew</button>${przycisk('Zamknij', { akcja: 'bezPrzenosin' })}</div>
      <small>Ten przelew nie policzy się drugi raz jako odłożony.</small></form></section>`;
}

// shortcut: tylko konta w złotych, przelew między walutami wpisuje się w Dodaj; dwie kwoty, gdy portfel oszczędności będzie w EUR.
const wybieralne = id => kontaDoOdkladania().some(k => k.id === id) ? id : '';
const kontoNa = h => kontaDoOdkladania().find(k => k.oszczednosci && k.horyzont === h && k.id !== kontoOkx())?.id || (h === 'dlugo' ? wybieralne(kontoOkx()) : '');

/** Skąd można przesunąć: monety razem według terminu, części OKX Pay i konta oszczędnościowe. [{ klucz, nazwa, kwota, h, konto_id, moneta_id?, ilosc?, rodzaj }] */
function zrodla({ m, monety }) {
  const w = new Map();
  for (const x of monety) {
    if (x.kwota <= 0) continue;
    const klucz = [x.konto_id, x.moneta_id || 'pay', x.horyzont || ''].join('|'), nazwa = x.moneta_id ? znajdz('KRYPTO_MONETY', x.moneta_id)?.symbol || x.moneta_id : znajdz('KONTA', x.konto_id).nazwa;
    const z = w.get(klucz) || w.set(klucz, { klucz, nazwa, kwota: 0, ilosc: 0, h: x.horyzont || null, konto_id: x.konto_id, moneta_id: x.moneta_id, rodzaj: x.moneta_id ? 'moneta' : 'pay' }).get(klucz);
    z.kwota += x.kwota; z.ilosc = bezSzumu(z.ilosc + (x.ilosc || 0));
  }
  const konta = m.konta.filter(({ k, kwota }) => k.oszczednosci && kwota && wybieralne(k.id)).map(({ k, kwota }) => ({ klucz: k.id, nazwa: k.nazwa, kwota, h: k.horyzont || null, konto_id: k.id, rodzaj: 'konto' }));
  return [...w.values(), ...konta];
}
const terminTxt = h => (HORYZONTY[h] || 'Bez terminu').toLowerCase();

function kartaPrzesun(s) {
  if (!przesun) return '';
  const lista = zrodla(s), z = lista.find(x => x.klucz === przesun.co) || lista[0];
  if (!z) return '<section class="karta"><h2>Przesuń środki</h2><p class="pusto">Nie ma jeszcze monet z ceną ani pieniędzy na koncie oszczędnościowym.</p></section>';
  przesun.co = z.klucz;
  const przelewem = z.rodzaj === 'konto' || przesun.sprzedaj, opcje = (l, wybrane) => l.map(([id, n]) => `<option value="${esc(id)}"${id === wybrane ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const pole = (nazwa, napis, l, wybrane, pusty) => `<label for="o-p-${nazwa}">${napis}</label><select id="o-p-${nazwa}" data-zmiana="polePrzesun" data-pole="${nazwa}">${pusty ? `<option value="">${pusty}</option>` : ''}${opcje(l, wybrane)}</select>`;
  return `<section class="karta"><div class="naglowek"><h2>Przesuń środki</h2></div><form data-akcja="przesunZapisz" novalidate autocomplete="off">
    ${pole('co', 'Co przesuwasz', lista.map(x => [x.klucz, `${x.nazwa}, ${terminTxt(x.h)}: ${kwotaTxt(x.kwota)}`]), z.klucz)}
    ${z.rodzaj === 'konto' ? '' : wybor([['', z.rodzaj === 'pay' ? 'Zostaje w Pay' : 'Zostaje w krypto'], ['tak', z.rodzaj === 'pay' ? 'Przelewam na konto' : 'Sprzedaję']], przesun.sprzedaj ? 'tak' : '', { akcja: 'sposobPrzesun' }, 'Co robisz z tymi środkami')}
    <label for="o-p-ile">${przelewem && z.rodzaj === 'moneta' ? 'Ile dotarło na konto' : 'Ile, po obecnej wartości'}</label><input id="o-p-ile" name="o_p_ile_${esc(z.klucz)}" inputmode="decimal" value="${naTekst(z.kwota)}">
    ${przelewem ? pole('na', 'Na konto', kontaDoOdkladania().filter(k => k.id !== z.konto_id).map(k => [k.id, k.nazwa + (k.oszczednosci ? ', ' + terminTxt(k.horyzont) : '')]), przesun.na, 'Wybierz konto') : pole('h', 'Nowy termin', Object.entries(HORYZONTY).filter(([h]) => h !== z.h), przesun.h, 'Wybierz termin')}
    <small>${!przelewem ? 'Zmienia się tylko termin. Ilość, średnia cena zakupu i PIT-38 zostają takie same.' : z.rodzaj === 'moneta' ? 'Najpierw sprzedaj monety i wypłać złote. Sprzedaż z OKX pobierze się sama: w Krypto, OKX, Ruchy wybierz przy niej, z jakiego terminu była. Tutaj zapisujesz tylko przelew na konto.' : 'Przelew robisz sam, tutaj go tylko zapisujesz. Nie policzy się drugi raz jako odłożony.'}</small>
    <div class="obok"><button class="glowny">${przelewem ? 'Zapisz przelew' : 'Zmień termin'}</button>${przycisk('Zamknij', { akcja: 'przesun' })}</div></form></section>`;
}

/** Wszystko, czemu wybiera się termin. Najpierw to, co jeszcze czeka na wybór. */
function kartaWyboru({ lista, m }) {
  const pozycja = (tabela, x, kiedy, kwota, opis) => ({ tabela, id: x.id, nazwa: x.nazwa, h: x.h, priorytet: x.priorytet, kwota, opis, hint: podpowiedz(kiedy, dzien()) });
  const w = [...lista.map(x => pozycja(x.rodzaj === 'cel' ? 'CELE' : 'PLANOWANE', x, x.kiedy, x.kwota, `${x.rodzaj === 'cel' ? 'Cel' : 'Płatność'}, ${x.kiedy ? dataTxt(x.kiedy) : 'bez daty'}`)),
    ...m.konta.filter(({ k }) => k.oszczednosci).map(({ k, kwota }) => pozycja('KONTA', { ...k, h: k.horyzont || null }, null, kwota, 'Konto oszczędnościowe'))].sort((a, b) => !!a.h - !!b.h);
  const czeka = w.filter(x => !x.h).length;
  return `<section class="karta lista"><div class="naglowek"><h2>Terminy i priorytety</h2>${czeka ? `<span class="uwaga">do wyboru: ${czeka}</span>` : ''}</div>
    ${w.map(x => `<div class="operacja"><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc(x.opis)}${x.hint && x.hint !== x.h ? `, z daty wynika: ${HORYZONTY[x.hint].toLowerCase()}` : ''}</small></span><strong>${kwotaTxt(x.kwota)}</strong>
      <select data-zmiana="horyzont" data-pole="${x.tabela}" data-id="${esc(x.id)}" aria-label="Termin: ${esc(x.nazwa)}">${x.h ? '' : '<option value="">Wybierz</option>'}${Object.entries(HORYZONTY).map(([h, n]) => `<option value="${h}"${h === x.h ? ' selected' : ''}>${n}</option>`).join('')}</select>${x.priorytet ? `<select data-zmiana="priorytet" data-id="${esc(x.id)}" aria-label="Priorytet: ${esc(x.nazwa)}">${Object.entries(PRIORYTETY).map(([p, n]) => `<option value="${p}"${p === x.priorytet ? ' selected' : ''}>Priorytet: ${n.toLowerCase()}</option>`).join('')}</select>` : ''}</div>`).join('') || '<p class="pusto">Dodaj cel w <a href="#cele">Celach</a> albo wybierz kontu termin w <a href="#konta">Kontach</a>.</p>'}
    ${kto.admin && lista.some(x => x.rodzaj === 'cel') ? `<span class="etykieta">Jak dzielić wolne pieniądze na cele</span>${wybor(SPOSOBY, sposob(), { akcja: 'sposob' }, 'Jak dzielić wolne pieniądze na cele')}<small>${sposob() === 'wagi' ? 'Każdy cel z danego terminu coś dostaje: wysoki priorytet 3 części, zwykły 2, niski 1.' : 'Następny cel dostaje pieniądze dopiero wtedy, gdy uzbiera się na ważniejszy.'} Płatności z planu są przed celami.</small>` : ''}
    <p class="cichy stopka">Bieżące nie liczą się do oszczędności. Rodzaj konta zmienisz też w <a href="#konta">Kontach</a>. Termin monet wybierasz w Krypto, w zakładce OKX.</p></section>`;
}

function kartaMiejsc({ m, bezCeny }) {
  const pay = kontoPay(), monety = OKRESY.filter(h => m.monety[h]);
  return `<section class="karta lista"><div class="naglowek"><h2>Gdzie leżą</h2>${przesun ? '' : przycisk('Przesuń środki', { akcja: 'przesun' }, 'ciemny')}</div>
    ${m.konta.map(({ k, kwota }) => `<div class="rzad"><span class="opis"><b>${kropka(k)}${esc(k.nazwa)}</b><small>${k.oszczednosci ? HORYZONTY[k.horyzont] || 'Bez terminu' : 'Pieniądze na cele na zwykłym koncie'}</small></span><strong>${kwotaTxt(kwota)}</strong></div>`).join('')}
    ${monety.map(h => `<a class="rzad" href="#krypto"><span class="opis"><b>${pay ? 'Monety i OKX Pay' : 'Monety na giełdzie'}</b><small>${HORYZONTY[h]}, po ostatniej cenie</small></span><strong>${kwotaTxt(m.monety[h])}</strong>${ikona('prawo', 20)}</a>`).join('')}
    ${m.monetyBez ? `<a class="rzad" href="#krypto"><span class="opis"><b>Monety bez terminu</b><small class="uwaga">Wybierz go w Krypto, w zakładce OKX</small></span><strong>${kwotaTxt(m.monetyBez)}</strong>${ikona('prawo', 20)}</a>` : ''}
    ${m.konta.length || monety.length || m.monetyBez ? '' : '<p class="pusto">Nie ma jeszcze konta oszczędnościowego ani monet.</p>'}
    ${m.bezKursu.length ? `<p class="uwaga stopka">Bez kursu, poza sumą: ${esc(m.bezKursu.join(', '))}.</p>` : ''}${bezCeny ? '<p class="uwaga stopka">Część monet nie ma ceny i jest poza sumą. Odśwież ceny w Krypto.</p>' : ''}</section>`;
}

async function ustawKwote(kwota) {
  const { cofnij } = await zapiszUstawienie('odkladanie', kwota);
  komunikat(kwota ? `Co miesiąc najpierw odkładasz ${kwotaTxt(kwota)}` : 'Kwota do wydania nie odejmuje już oszczędności', cofnij);
}

export const ekran = {
  tytul: 'Oszczędności',
  render() {
    const s = policz(), czeka = s.lista.some(x => !x.h) || s.m.konta.some(({ k }) => k.oszczednosci && !k.horyzont); // najpierw wybór, bo bez niego sumy są puste
    return `<div class="duza"><span class="etykieta">Odłożone razem</span><strong>${kwotaTxt(s.m.razem)}</strong><small>Konta oszczędnościowe, pieniądze na cele i monety z wybranym terminem.${s.m.nieprzypisane ? ` Bez terminu, poza sumą: ${kwotaTxt(s.m.nieprzypisane)}.` : ''}</small></div>
    ${kartaPrzesun(s)}${kartaPrzenosin()}${kartaZbliza(s)}${czeka ? kartaWyboru(s) : ''}${kartaMiesiaca(s.plan)}
    <div class="siatka">${OKRESY.map(h => kartaHoryzontu(h, s)).join('')}</div>
    ${s.bezKursu.length ? `<p class="uwaga">Bez kursu, niepoliczone: ${esc(s.bezKursu.join(', '))}.</p>` : ''}
    <div class="siatka">${czeka ? '' : kartaWyboru(s)}${kartaMiejsc(s)}</div>`;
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
    async priorytet(el) {
      const { cofnij } = await zapisz([{ tabela: 'CELE', id: el.dataset.id, pola: { priorytet: el.value } }]);
      komunikat(`${znajdz('CELE', el.dataset.id).nazwa}: priorytet ${PRIORYTETY[el.value].toLowerCase()}`, cofnij);
    },
    async sposob(el) { await zapiszUstawienie('podzial_puli', el.dataset.wartosc); },
    async horyzont(el) {
      const { pole: tabela, id } = el.dataset, nowy = el.dataset.wartosc || el.value, s = policz(), x = tabela !== 'KONTA' && zebrane(s.plan).find(x => x.id === id);
      const p = x && OKRESY.includes(nowy) && doPrzeniesienia(x, nowy, s.m.naKontach);
      if (p?.kwota) przenosiny = { tabela, id, nowy, kwota: p.kwota, z: wybieralne(p.z || kontoNa(x.h)), na: kontoNa(nowy) };
      const { cofnij } = await zapisz([{ tabela, id, pola: tabela === 'KONTA' ? zmianaRodzaju(znajdz(tabela, id), nowy) : { horyzont: nowy } }]);
      komunikat(`${znajdz(tabela, id).nazwa}: ${HORYZONTY[nowy].toLowerCase()}${tabela === 'KONTA' && nowy === 'biezace' ? ', wlicza się do „bezpiecznie do wydania”' : ''}`, cofnij);
    },
    przesun() { przesun = przesun ? null : {}; if (przesun) scrollTo(0, 0); },
    polePrzesun(el) { przesun[el.dataset.pole] = el.value; },
    sposobPrzesun(el) { przesun.sprzedaj = !!el.dataset.wartosc; },
    async przesunZapisz(form) {
      const z = zrodla(policz()).find(x => x.klucz === przesun.co), pole = form.querySelector('#o-p-ile'), calosc = pole.value === pole.defaultValue, { h, na } = przesun, przelewem = z?.rodzaj === 'konto' || przesun.sprzedaj;
      const kwota = calosc && z ? z.kwota : grosze(pole.value); // cena mogła się zmienić po narysowaniu
      if (!z) throw new Error('Tych środków już tu nie ma. Wybierz jeszcze raz.');
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (kwota > z.kwota && !(przelewem && z.rodzaj === 'moneta')) throw new Error(`Jest tu tylko ${kwotaTxt(z.kwota)}.`);
      if (przelewem ? !na || na === z.konto_id : !h || h === z.h) throw new Error(przelewem ? 'Wybierz konto, na które idą pieniądze.' : 'Wybierz nowy termin.');
      const termin = (horyzont, pola) => ({ tabela: 'KRYPTO_OPERACJE', id: crypto.randomUUID(), pola: { rodzaj: 'termin', data: dzien(), konto_id: z.moneta_id ? z.konto_id : kontoOkx(), z_horyzontu: z.h, horyzont, ...pola, status: 'zapisana', dodano: new Date().toISOString() }, gdyCofniete: { status: 'anulowana' } });
      if (przelewem) {
        // Wydatki z Pay schodzą najpierw z bieżących, więc przelew z innego terminu najpierw je tam przepina.
        await dodajWpisy(przelew({ z: z.konto_id, na, kwota, data: dzien(), nazwa: 'Zmiana terminu: ' + z.nazwa }), z.rodzaj === 'pay' && z.h !== 'biezace' ? [termin('biezace', { kwota })] : []);
      } else {
        const ile = calosc || kwota === z.kwota ? z.ilosc : bezSzumu(z.ilosc * kwota / z.kwota);
        const { cofnij } = await zapisz([termin(h, z.moneta_id ? { moneta_id: z.moneta_id, ilosc: ile } : { kwota })]);
        komunikat(`${z.nazwa}, ${kwotaTxt(kwota)}: ${terminTxt(h)}`, cofnij);
      }
      form.reset();
      przesun = null;
    },
    kontoPrzenosin(el) { przenosiny[el.dataset.pole] = el.value; },
    bezPrzenosin() { przenosiny = null; },
    async przeloz(form) {
      const { tabela, id, z, na, kwota: cala } = przenosiny, kwota = grosze(form.elements[0].value);
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!z || !na) throw new Error('Wybierz konto, z którego i na które przekładasz.');
      const [wyplyw, wplyw] = przelew({ z, na, kwota, data: dzien(), nazwa: 'Zmiana terminu: ' + znajdz(tabela, id).nazwa });
      // Bez filaru: te pieniądze policzyły się już przy odkładaniu. Cel mówi tylko, czyje są.
      await dodajWpisy([{ ...wyplyw, ...(tabela === 'CELE' ? { cel_id: id } : {}) }, wplyw]);
      form.reset();
      przenosiny = kwota < cala ? { ...przenosiny, kwota: cala - kwota, z: '' } : null;
    },
  },
};
