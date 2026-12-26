// Cele oszczędnościowe: postęp, odkładanie i powiązane wpisy.
import { wiersze, znajdz, mapa, zapisz, zapiszUstawienie, kontaAktywne, kursy, kto } from '../dane.js';
import { grosze, kwotaTxt, przelew } from '../pieniadze.js';
import { stanCelu } from '../cele.js';
import { poKolei } from '../transakcje.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { dodajWpisy, kontoDomyslne, wpis } from './wpisy.js';
import { edytuj } from './dodaj.js';
import { dataTxt, doOdlozenia } from './planowane.js';

const IKONY = { cel: 'Cel', palma: 'Wakacje', dom: 'Dom', auto: 'Auto', dzieci: 'Dzieci', serce: 'Zdrowie', torba: 'Zakupy', portfel: 'Poduszka finansowa', wzrost: 'Inwestycje' };
let otwarty = null, wszystkie = false, formularz = null, odkladanie = null; // formularz: { id?, ikona }, odkladanie: { z, na }
addEventListener('hashchange', () => { otwarty = formularz = odkladanie = null; wszystkie = false; });

const naTekst = g => g ? (g / 100).toFixed(2).replace('.', ',') : '';
const aktywny = c => c.status !== 'anulowana';
/** Złotówkowe konta dorosłych. Konto z odroczoną płatnością to dług, a nie miejsce na oszczędności. */
const kontaDoOdkladania = () => kontaAktywne().filter(k => (k.waluta || 'PLN') === 'PLN' && !k.splata_z && znajdz('OSOBY', k.wlasciciel_id)?.rola !== 'dziecko');

function edycja() {
  const c = znajdz('CELE', formularz.id);
  return `<form class="karta waska" data-akcja="zapiszCel" novalidate autocomplete="off"><h2>${c ? 'Zmień cel' : 'Nowy cel'}</h2>
    <label for="c-nazwa">Na co odkładasz</label><input id="c-nazwa" name="c_nazwa" maxlength="60" placeholder="np. Wakacje" value="${esc(c?.nazwa)}">
    <div class="dwa"><div><label for="c-kwota">Ile potrzeba</label><input id="c-kwota" name="c_kwota" inputmode="decimal" placeholder="0,00" value="${naTekst(c?.kwota_celu)}"></div>
    <div><label for="c-termin">Do kiedy, niekonieczne</label><input id="c-termin" name="c_termin" type="date" value="${esc(c?.termin)}"></div></div>
    <span class="etykieta">Ikona</span><div class="wybor" role="group" aria-label="Ikona">${Object.entries(IKONY).map(([i, n]) => `<button type="button" class="kwadrat" aria-label="${n}" aria-pressed="${i === formularz.ikona}" data-akcja="ikona" data-wartosc="${i}">${ikona(i)}</button>`).join('')}</div>
    <div class="obok"><button class="glowny">Zapisz cel</button>${przycisk('Anuluj', { akcja: 'anuluj' })}</div></form>`;
}

function odloz(c) {
  const konta = kontaDoOdkladania();
  const lista = (pole, napis) => `<div><label for="c-${pole}">${napis}</label><select id="c-${pole}" data-zmiana="kontoOdkladania" data-pole="${pole}"><option value="">Wybierz konto</option>${konta.map(k => `<option value="${esc(k.id)}"${k.id === odkladanie[pole] ? ' selected' : ''}>${esc(k.nazwa)}</option>`).join('')}</select></div>`;
  return `<form data-akcja="odloz" data-id="${esc(c.id)}" novalidate autocomplete="off"><label for="c-ile">Ile odkładasz</label><input id="c-ile" name="c_ile" inputmode="decimal" placeholder="0,00">
    <div class="dwa">${lista('z', 'Z konta')}${lista('na', 'Na konto')}</div><div class="obok"><button class="glowny">Zapisz</button>${przycisk('Anuluj', { akcja: 'odkladanie' })}</div>
    <small>Zapisze się przelew między Twoimi kontami, a budżet policzy go raz, w Majątku.</small></form>`;
}

function karta(c, dane) {
  const s = stanCelu(c, wiersze('TRANSAKCJE'), dane), on = otwarty === c.id, id = esc(c.id), lista = on ? [...s.wpisy].sort(poKolei) : [];
  const poTerminie = c.termin && s.zostalo && c.termin < dzien();
  return `<section class="karta cel"><button type="button" class="cel-gora" aria-expanded="${on}" data-akcja="otworz" data-id="${id}">
      <span class="opis"><b>${esc(c.nazwa)}</b>${c.termin ? `<small${poTerminie ? ' class="uwaga"' : ''}>do ${esc(dataTxt(c.termin))}</small>` : ''}</span><span class="znak k-majatek">${ikona(c.ikona, 26)}</span></button>
    <div class="naglowek"><small>Transakcje: ${s.wpisy.length}</small><span>${s.zostalo ? `<strong>${kwotaTxt(s.zostalo)}</strong> <small>pozostało z ${kwotaTxt(c.kwota_celu)}</small>` : `<strong class="k-majatek">Cel osiągnięty</strong> <small>${kwotaTxt(c.kwota_celu)}</small>`}</span></div>
    <div class="cel-postep"><progress class="k-majatek" max="100" value="${s.procent}" aria-label="${esc(c.nazwa)}: postęp"></progress><b>${s.procent}%</b></div>
    ${on ? `<small>Odłożone: ${kwotaTxt(s.odlozone)}.${s.wydane ? ` Wydane na ten cel: ${kwotaTxt(s.wydane)}.` : ''}${s.inneWaluty ? ` Wpisy w walucie bez kursu, niepoliczone: ${s.inneWaluty}.` : ''}</small>
    ${odkladanie && aktywny(c) ? odloz(c) : `<div class="obok">${aktywny(c) ? przycisk('Odłóż', { akcja: 'odkladanie' }, 'glowny') + przycisk('Zmień', { akcja: 'zmien', id: c.id }) : ''}${przycisk(aktywny(c) ? 'Zakończ cel' : 'Przywróć cel', { akcja: 'status', id: c.id })}</div>`}
    <div>${lista.slice(0, wszystkie ? undefined : 20).map(t => wpis(t, { akcja: 'edytuj' })).join('') || '<p class="pusto">Nie ma jeszcze wpisów z tym celem.</p>'}</div>
    ${lista.length > 20 && !wszystkie ? przycisk(`Pokaż starsze (${lista.length - 20})`, { akcja: 'wszystkie' }) : ''}` : ''}</section>`;
}

/** Stała kwota na miesiąc, której Start nie pokazuje jako wolnej, dopóki nie zostanie odłożona. */
function najpierwOdloz() {
  const { cel, odlozone, zostalo } = doOdlozenia();
  if (!cel && !kto.admin) return '';
  return `<section class="karta waska"><h2>Najpierw odłóż</h2><p class="cichy">${!cel ? 'Wpisz, ile chcesz odkładać co miesiąc. Zniknie z kwoty do wydania od razu, a nie dopiero, gdy coś zostanie. Zacznij od poduszki finansowej na 3 miesiące wydatków.'
    : zostalo ? `W tym miesiącu odłożone ${kwotaTxt(odlozone)} z ${kwotaTxt(cel)}. Pozostałe ${kwotaTxt(zostalo)} jest odjęte od kwoty do wydania. Odłóż je przyciskiem przy celu.` : `W tym miesiącu odłożone ${kwotaTxt(odlozone)}. Plan ${kwotaTxt(cel)} wykonany.`}</p>
    ${cel ? `<progress class="k-majatek" max="${cel}" value="${Math.max(0, Math.min(cel, odlozone))}" aria-label="Odłożone w tym miesiącu"></progress>` : ''}
    ${kto.admin ? `<form data-akcja="najpierw" novalidate autocomplete="off"><label for="c-najpierw">Kwota na miesiąc</label><div class="obok"><input id="c-najpierw" name="c_najpierw" inputmode="decimal" placeholder="puste: nie odejmuj" value="${naTekst(cel)}"><button class="ciemny">Zapisz</button></div></form>` : ''}</section>`;
}

export const ekran = {
  tytul: 'Cele',
  render() {
    const dane = { kategorie: mapa('KATEGORIE'), konta: mapa('KONTA'), osoby: mapa('OSOBY'), kursy: kursy() }, cele = wiersze('CELE'), zakonczone = cele.filter(c => !aktywny(c));
    return `${formularz ? edycja() : ''}${najpierwOdloz()}
    <div class="siatka">${cele.filter(aktywny).map(c => karta(c, dane)).join('')}${formularz ? '' : `<button type="button" class="cel-nowy" data-akcja="nowy">${ikona('plus', 26)}<span>Dodaj cel</span></button>`}</div>
    ${zakonczone.length ? `<h2>Zakończone</h2><div class="siatka">${zakonczone.map(c => karta(c, dane)).join('')}</div>` : ''}`;
  },
  akcje: {
    async najpierw(form) {
      const tekst = form.c_najpierw.value.trim(), kwota = tekst ? grosze(tekst) : 0;
      if (kwota === null || kwota < 0) throw new Error('Wpisz kwotę, na przykład 500, albo zostaw puste pole.');
      const { cofnij } = await zapiszUstawienie('odkladanie', kwota);
      form.reset();
      komunikat(kwota ? `Co miesiąc najpierw odkładasz ${kwotaTxt(kwota)}` : 'Kwota do wydania nie odejmuje już oszczędności', cofnij);
    },
    otworz(el) { otwarty = otwarty === el.dataset.id ? null : el.dataset.id; odkladanie = null; wszystkie = false; },
    wszystkie() { wszystkie = true; },
    edytuj(el) { edytuj(el.dataset.id); },
    nowy() { formularz = { ikona: 'cel' }; },
    zmien(el) { formularz = { id: el.dataset.id, ikona: znajdz('CELE', el.dataset.id).ikona }; scrollTo(0, 0); },
    anuluj() { formularz = null; },
    ikona(el) { formularz.ikona = el.dataset.wartosc; },
    odkladanie() {
      if (odkladanie) { odkladanie = null; return; }
      const konta = kontaDoOdkladania(), z = konta.find(k => k.id === kontoDomyslne());
      odkladanie = { z: z?.id || '', na: konta.find(k => !k.do_wydania && k !== z)?.id || '' };
    },
    kontoOdkladania(el) { odkladanie[el.dataset.pole] = el.value; },
    async zapiszCel(form) {
      const nazwa = form.c_nazwa.value.trim(), kwota_celu = grosze(form.c_kwota.value), { id, ikona } = formularz;
      if (!nazwa) throw new Error('Podaj, na co odkładasz.');
      if (!(kwota_celu > 0)) throw new Error('Wpisz kwotę większą od zera.');
      const pola = { nazwa, kwota_celu, ikona, termin: form.c_termin.value || null };
      const { cofnij } = await zapisz([{ tabela: 'CELE', id, pola: id ? pola : { ...pola, status: 'aktywny' }, gdyCofniete: { status: 'anulowana' } }]);
      form.reset();
      formularz = null;
      komunikat('Zapisano cel: ' + nazwa, cofnij);
    },
    async status(el) {
      const c = znajdz('CELE', el.dataset.id), koniec = aktywny(c);
      const { cofnij } = await zapisz([{ tabela: 'CELE', id: c.id, pola: { status: koniec ? 'anulowana' : 'aktywny' } }]);
      odkladanie = null;
      komunikat((koniec ? 'Zakończono cel: ' : 'Przywrócono cel: ') + c.nazwa, cofnij);
    },
    async odloz(form) {
      const c = znajdz('CELE', form.dataset.id), kwota = grosze(form.c_ile.value), { z, na } = odkladanie;
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!z || !na) throw new Error('Wybierz konto, z którego i na które odkładasz.');
      const [wyplyw, wplyw] = przelew({ z, na, kwota, data: dzien(), nazwa: 'Na cel: ' + c.nazwa });
      // Cel i filar tylko na wypływie, żeby druga strona przelewu nie policzyła się jeszcze raz.
      await dodajWpisy([{ ...wyplyw, filar: 'majatek', cel_id: c.id }, wplyw]);
      form.reset();
      odkladanie = null;
    },
  },
};
