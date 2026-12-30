// Oszczędności krótko-, średnio- i długoterminowe: na co, ile jest i ile dokładać. Cele i plan bierze z ich ekranów, a horyzont monet z zakładki OKX.
import { wiersze, znajdz, mapa, zapisz, zapiszUstawienie, ustawienie, kontaAktywne, saldoKonta, kursy, kto } from '../dane.js';
import { grosze, kwotaTxt, wZlotych } from '../pieniadze.js';
import { kontaZMonetami } from '../majatek.js';
import { HORYZONTY, partie, wPay } from '../okx.js';
import { OKRESY, PRIORYTETY, podpowiedz, doZbierania, pozycje, gdzie, plan, podzial } from '../oszczednosci.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { ikona } from '../ikony.js';
import { kropka } from './wpisy.js';
import { cenyMonet } from './krypto.js';
import { kontoOkx, kontoPay } from './okx.js';
import { akcjePlatnosci, dataTxt, doOdlozenia, otwarte, terminyFunduszu, doKonca } from './planowane.js';

const DALEKO_DNI = 366 * 30, RESZTKA = 100; // monety warte mniej niż złotówkę to zaokrąglenia po wymianie
const naTekst = g => g ? (g / 100).toFixed(2).replace('.', ',') : '';

const sposob = () => ustawienie('podzial_puli', 'wagi');
const SPOSOBY = [['wagi', 'Wszystkie naraz'], ['kolejno', 'Najpierw najważniejsze']];

function policz() {
  const dane = { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() }, cele = wiersze('CELE'), transakcje = wiersze('TRANSAKCJE'), dzis = dzien();
  const operacje = wiersze('KRYPTO_OPERACJE'), gieldy = kontaZMonetami(operacje), ceny = cenyMonet();
  const okx = kontoOkx(), pay = kontoPay();
  if (okx) gieldy.add(okx);
  const wycenione = [...gieldy].flatMap(id => partie(operacje, id)).map(x => ({ horyzont: x.horyzont, kwota: ceny.has(x.moneta_id) ? Math.round(x.ilosc * ceny.get(x.moneta_id) * 100) : null }));
  const monety = wycenione.filter(x => x.kwota >= RESZTKA), bezCeny = wycenione.filter(x => x.kwota === null).length;
  if (pay) {
    gieldy.add(pay.id); // saldo Pay dzielą zasilenia z wybranym terminem, a reszta to bieżące
    for (const [horyzont, kwota] of Object.entries(wPay(operacje, okx, wZlotych(saldoKonta(pay), pay.waluta, dane.kursy) ?? 0))) monety.push({ horyzont, kwota });
  }
  const serie = wiersze('PLANOWANE').filter(p => p.status !== 'anulowana' && doZbierania(p, dane));
  const p = pozycje({ cele, otwarte: otwarte(dzien(DALEKO_DNI), serie), transakcje, zFunduszu: terminyFunduszu(), koniec: doKonca(), dane });
  const m = gdzie({ konta: kontaAktywne().map(k => ({ ...k, saldo: saldoKonta(k) })), gieldy, monety, cele, transakcje, dane });
  return { m, bezCeny, lista: p.lista, bezKursu: p.bezKursu, plan: plan(p.lista, m.wolne, dzis, sposob()) };
}

function kartaMiesiaca(p) {
  const { cel, odlozone, zostalo } = doOdlozenia(), c = podzial(cel || p.miesiecznie, p), jest = cel || p.miesiecznie, brakuje = p.miesiecznie - cel;
  return `<section class="karta"><div class="naglowek"><h2>Najpierw odłóż</h2>${cel ? `<strong>${kwotaTxt(cel)} <small>miesięcznie</small></strong>` : ''}</div>
    <p class="cichy">${!cel ? 'Wpisz, ile chcesz odkładać co miesiąc. Zniknie z kwoty do wydania od razu, a nie dopiero, gdy coś zostanie.' : zostalo ? `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Pozostałe ${kwotaTxt(zostalo)} jest odjęte od kwoty do wydania.` : `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Plan wykonany.`}</p>
    ${cel ? `<progress class="k-majatek" max="${cel}" value="${Math.max(0, Math.min(cel, odlozone))}" aria-label="Odłożone w tym miesiącu"></progress>` : ''}
    ${jest ? `<span class="etykieta">Jak to podzielić</span><div class="kafelki">${OKRESY.map(h => `<div><small>${HORYZONTY[h]}</small><strong>${kwotaTxt(c[h])}</strong></div>`).join('')}</div>` : ''}
    ${brakuje > 0 ? `<small${cel ? ' class="uwaga"' : ''}>Żeby zdążyć ze wszystkim, co ma datę i wybrany termin, trzeba odkładać ${kwotaTxt(p.miesiecznie)} miesięcznie${cel ? `, o ${kwotaTxt(brakuje)} więcej niż teraz` : ''}.</small>` : cel && p.miesiecznie ? '<small>Ta kwota wystarcza na wszystko, co ma datę i wybrany termin.</small>' : ''}
    <div class="obok">${kto.admin && brakuje > 0 ? przycisk('Ustaw ' + kwotaTxt(p.miesiecznie), { akcja: 'ustaw', kwota: p.miesiecznie }, 'glowny') : ''}<a class="ciemny" href="#nowy-przelew">Zapisz przelew</a></div>
    ${kto.admin ? `<form data-akcja="najpierw" novalidate autocomplete="off"><label for="o-najpierw">Kwota na miesiąc</label><div class="obok"><input id="o-najpierw" name="o_najpierw" inputmode="decimal" placeholder="puste: nie odejmuj" value="${naTekst(cel)}"><button class="ciemny">Zapisz</button></div></form>` : ''}</section>`;
}

function wiersz(x) {
  const cel = x.rodzaj === 'cel', k = znajdz('KATEGORIE', x.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k, jest = x.kwota - x.brakuje;
  const opis = [x.kiedy ? 'do ' + dataTxt(x.kiedy) : 'bez daty', !x.brakuje ? 'gotowe' : `brakuje ${kwotaTxt(x.brakuje)}${x.miesiecznie ? `, po ${kwotaTxt(x.miesiecznie)} miesięcznie` : ''}`, x.fundusz && 'zbiera fundusz na rzadkie wydatki'].filter(Boolean).join(', ');
  const tresc = `<span class="znak k-${cel ? 'majatek' : esc(glowna?.grupa)}">${ikona(cel ? x.ikona : glowna?.ikona || 'kalendarz')}</span><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc(opis)}</small><progress class="k-majatek" max="${x.kwota || 1}" value="${jest}" aria-label="${esc(x.nazwa)}: zebrane"></progress>${jest ? `<small>Zebrane ${kwotaTxt(jest)}, ${Math.round(x.udzial * 100)}% puli${cel && x.priorytet !== 'zwykly' ? `, priorytet ${PRIORYTETY[x.priorytet].toLowerCase()}` : ''}</small>` : ''}</span><strong>${kwotaTxt(x.kwota)}</strong>${ikona('prawo', 20)}`;
  return cel ? `<a class="rzad" href="#cele">${tresc}</a>` : `<button type="button" class="rzad" data-akcja="zmien" data-id="${esc(x.id)}">${tresc}</button>`;
}

function kartaHoryzontu(h, { m, plan: p }) {
  const { lista, brakuje, miesiecznie, nadwyzka } = p[h];
  return `<section class="karta lista"><div class="naglowek"><h2>${HORYZONTY[h]}</h2></div>
    <div class="kafelki stopka"><div><small>Masz</small><strong>${kwotaTxt(m.naCele[h] + m.wolne[h])}</strong></div><div><small>Brakuje</small><strong>${kwotaTxt(brakuje)}</strong></div><div><small>Miesięcznie</small><strong>${kwotaTxt(miesiecznie)}</strong></div></div>
    ${lista.map(wiersz).join('') || '<p class="pusto">Nic tu jeszcze nie przypisano.</p>'}
    ${nadwyzka ? `<p class="cichy stopka">Wolne, bez przeznaczenia: ${kwotaTxt(nadwyzka)}.</p>` : ''}</section>`;
}

/** Wszystko, czemu wybiera się termin. Najpierw to, co jeszcze czeka na wybór. */
function kartaWyboru({ lista, m }) {
  const pozycja = (tabela, x, kiedy, kwota, opis) => ({ tabela, id: x.id, nazwa: x.nazwa, h: x.h, priorytet: x.priorytet, kwota, opis, hint: podpowiedz(kiedy, dzien()) });
  const w = [...lista.map(x => pozycja(x.rodzaj === 'cel' ? 'CELE' : 'PLANOWANE', x, x.kiedy, x.kwota, `${x.rodzaj === 'cel' ? 'Cel' : 'Płatność'}, ${x.kiedy ? dataTxt(x.kiedy) : 'bez daty'}`)),
    ...m.konta.filter(({ k }) => k.oszczednosci).map(({ k, kwota }) => pozycja('KONTA', { ...k, h: k.horyzont || null }, null, kwota, 'Konto oszczędnościowe'))].sort((a, b) => !!a.h - !!b.h);
  const czeka = w.filter(x => !x.h).length;
  return `<section class="karta lista"><div class="naglowek"><h2>Terminy i priorytety</h2>${czeka ? `<span class="uwaga">do wyboru: ${czeka}</span>` : ''}</div>
    ${w.map(x => `<div class="operacja"><span class="opis"><b>${esc(x.nazwa)}</b><small>${esc(x.opis)}${x.hint && x.hint !== x.h ? `, z daty wynika: ${HORYZONTY[x.hint].toLowerCase()}` : ''}</small></span><strong>${kwotaTxt(x.kwota)}</strong>
      <select data-zmiana="horyzont" data-pole="${x.tabela}" data-id="${esc(x.id)}" aria-label="Termin: ${esc(x.nazwa)}">${x.h ? '' : '<option value="">Wybierz</option>'}${Object.entries(HORYZONTY).map(([h, n]) => `<option value="${h}"${h === x.h ? ' selected' : ''}>${n}</option>`).join('')}</select>${x.priorytet ? `<select data-zmiana="priorytet" data-id="${esc(x.id)}" aria-label="Priorytet: ${esc(x.nazwa)}">${Object.entries(PRIORYTETY).map(([p, n]) => `<option value="${p}"${p === x.priorytet ? ' selected' : ''}>Priorytet: ${n.toLowerCase()}</option>`).join('')}</select>` : ''}</div>`).join('') || '<p class="pusto">Dodaj cel w <a href="#cele">Celach</a> albo oznacz konto oszczędnościowe w <a href="#konta">Kontach</a>.</p>'}
    ${kto.admin && lista.some(x => x.rodzaj === 'cel') ? `<span class="etykieta">Jak dzielić wolne pieniądze na cele</span>${wybor(SPOSOBY, sposob(), { akcja: 'sposob' }, 'Jak dzielić wolne pieniądze na cele')}<small>${sposob() === 'wagi' ? 'Każdy cel z danego terminu coś dostaje: wysoki priorytet 3 części, zwykły 2, niski 1.' : 'Następny cel dostaje pieniądze dopiero wtedy, gdy uzbiera się na ważniejszy.'} Płatności z planu są przed celami.</small>` : ''}
    <p class="cichy stopka">Bieżące nie liczą się do oszczędności. Termin monet wybierasz w Krypto, w zakładce OKX.</p></section>`;
}

function kartaMiejsc({ m, bezCeny }) {
  const pay = kontoPay(), monety = OKRESY.filter(h => m.monety[h]);
  return `<section class="karta lista"><div class="naglowek"><h2>Gdzie leżą</h2></div>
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
    ${czeka ? kartaWyboru(s) : ''}${kartaMiesiaca(s.plan)}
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
      const { cofnij } = await zapisz([{ tabela: el.dataset.pole, id: el.dataset.id, pola: { horyzont: el.value } }]);
      komunikat(`${znajdz(el.dataset.pole, el.dataset.id).nazwa}: ${HORYZONTY[el.value].toLowerCase()}`, cofnij);
    },
  },
};
