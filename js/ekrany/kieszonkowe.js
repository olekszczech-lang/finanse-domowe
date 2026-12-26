// Kieszonkowe: seria w Planowanych, która przy wypłacie zasila też konto dziecka.
import { wiersze, znajdz, zapisz, kontaAktywne, saldoKonta, kto } from '../dane.js';
import { grosze, kwotaTxt, czyLiczySie, rozliczenie, zakupDziecka } from '../pieniadze.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { poKolei } from '../transakcje.js';
import { dodajWpisy, nazwaDnia, kontoDomyslne, wpis } from './wpisy.js';
import { edytuj } from './dodaj.js';
import { ekran as planowane, otwarte, platnosc, wplata, nowaPlanowana, formularzPlanowanej } from './planowane.js';

const WSKAZOWKI = [
  ['Zawsze ten sam dzień', 'Na przykład sobota rano. Nie dopłacaj przed terminem.'],
  ['Prawo do błędu', 'Jeśli dziecko wyda wszystko pierwszego dnia, czeka do następnej wypłaty.'],
  ['Bez kar i ocen', 'Kieszonkowe nie zależy od stopni ani zachowania. Zwykłe obowiązki domowe też nie są za pieniądze.'],
  ['Ustalcie zakres', 'Umówcie się, co dziecko kupuje samo. Jedzenie, szkoła i ubrania zostają po Twojej stronie.'],
  ['Trzy słoiki', 'Wydaję, oszczędzam, dzielę się. Na początek około połowy na wydatki, a kilka złotych na dzielenie się. Młodszemu dziecku dawaj monety do prawdziwych słoików.'],
  ['Odsetki od rodzica', 'Możesz co miesiąc dopisać na przykład 5% tego, co dziecko odłożyło, do ustalonej kwoty. Zobaczy, po co czekać.'],
];
let panel = null; // { co: 'ruch' | 'cel' | 'zakup' | 'oddane' | 'lista', id: konto dziecka, konto_id: wybrane konto rodzica } albo { co: 'dziecko' }
addEventListener('hashchange', () => { panel = null; });

export const kontoDziecka = o => kontaAktywne().find(k => k.wlasciciel_id === o.id);
export const kategoria = () => {
  const lista = wiersze('KATEGORIE').filter(k => !k.ukryta && k.grupa !== 'przychod' && /^kieszonkowe/i.test(k.nazwa));
  return (lista.find(k => k.rodzic_id) || lista[0])?.id || null;
};
const naTekst = g => g ? (g / 100).toFixed(2).replace('.', ',') : '';
/** Terminy kieszonkowego do wypłacenia dziś, razem z zaległymi. Bez konta: wszystkich dzieci. */
const doWyplacenia = konto_id => otwarte().filter(w => w.p.konto_dziecka_id && w.kiedy <= dzien() && (!konto_id || w.p.konto_dziecka_id === konto_id));
// shortcut: kieszonkowe tylko w walucie jednego konta naraz; suma po walutach, gdy ktoś wypłaca w dwóch.
const razem = lista => kwotaTxt(lista.reduce((s, w) => s + w.zostalo, 0), znajdz('KONTA', lista[0]?.p.konto_dziecka_id)?.waluta);

const waluta = k => k?.waluta || 'PLN';
const kontaRodzicow = k => kontaAktywne().filter(x => znajdz('OSOBY', x.wlasciciel_id)?.rola !== 'dziecko' && waluta(x) === waluta(k));
/** Zakupy dziecka z pieniędzy rodziców, od najnowszych, i ile dziecko ma jeszcze oddać. */
// shortcut: druga osoba nie widzi zakupów z kont, których nie widzi, więc jej kwota do oddania może być mniejsza; liczyć ze strony dziecka, gdy to przeszkodzi.
function zakupy(k) {
  const lista = wiersze('TRANSAKCJE').filter(t => t.osoba_id === k.wlasciciel_id && t.typ === 'pozyczka-udzielona' && czyLiczySie(t)).sort(poKolei);
  return { lista, doOddania: rozliczenie(k.wlasciciel_id, wiersze('TRANSAKCJE')).oddaje };
}
const zwrot = (k, kwota, konto_id) => ({ typ: 'splata-otrzymana', kwota, data: dzien(), konto_id, osoba_id: k.wlasciciel_id, nazwa: 'Oddane za zakupy: ' + (znajdz('OSOBY', k.wlasciciel_id)?.nazwa || k.nazwa) });

/** Jednym dotknięciem wszystkie należne terminy: dziecka z data-id albo wszystkich dzieci. data-potrac: od razu rozlicza zakupy z pieniędzy rodziców. */
export async function wyplac(el) {
  const lista = doWyplacenia(el.dataset.id);
  if (!lista.length) throw new Error('To kieszonkowe jest już wypłacone.');
  const wplaty = lista.map(w => wplata(w));
  const wpisy = wplaty.flatMap(w => w.wpisy), k = znajdz('KONTA', el.dataset.id), potracone = el.dataset.potrac ? doPotracenia(k, lista) : 0;
  if (potracone) wpisy.push(zwrot(k, potracone, wpisy[0].konto_id));
  await dodajWpisy(wpisy, wplaty.flatMap(w => w.wyjatki), `Wypłacono kieszonkowe: ${razem(lista)}${potracone ? `, w tym potrącone ${kwotaTxt(potracone, k.waluta)}` : ''}`);
}

const doPotracenia = (k, lista) => Math.min(zakupy(k).doOddania, lista.reduce((s, w) => s + w.zostalo, 0));

/** Na Start, tylko gdy jest co wypłacić. */
export function kartaKieszonkowego() {
  const lista = doWyplacenia();
  return lista.length ? `<section class="karta"><div class="naglowek"><h2>Pora na kieszonkowe</h2><a href="#kieszonkowe">Szczegóły</a></div>
    <small>${esc([...new Set(lista.map(w => w.p.konto_dziecka_id))].map(id => `${znajdz('OSOBY', znajdz('KONTA', id)?.wlasciciel_id)?.nazwa || 'Dziecko'} ${razem(lista.filter(w => w.p.konto_dziecka_id === id))}`).join(', '))}</small>${przycisk('Wypłać ' + razem(lista), { akcja: 'wyplac', id: '' }, 'glowny')}</section>` : '';
}

function cel(k, saldo, p) {
  if (!k.kwota_celu) return '';
  const brakuje = k.kwota_celu - saldo, tygodni = p?.powtarzanie === 'tydzien' && Math.ceil(brakuje / p.kwota) * (p.co_ile || 1);
  return `<div class="filar"><div class="naglowek"><b>${esc(k.cel_nazwa)}</b><span>${kwotaTxt(saldo, k.waluta)} z ${kwotaTxt(k.kwota_celu, k.waluta)}</span></div>
    <progress class="k-majatek" max="${k.kwota_celu}" value="${Math.max(0, saldo)}" aria-label="${esc(k.cel_nazwa)}"></progress>
    <small>${brakuje <= 0 ? 'Cel osiągnięty.' : `Brakuje ${kwotaTxt(brakuje, k.waluta)}.${tygodni ? ` Tygodni przy odkładaniu całego kieszonkowego: ${tygodni}.` : ''}`}</small></div>`;
}

/** Dziecko oddaje zwykle gotówką, także za zakup kartą, więc zwrot podpowiada portfel. */
const wybraneKonto = k => { const l = kontaRodzicow(k); return (l.find(x => x.id === panel.konto_id) || (panel.co === 'oddane' && l.find(x => /portfel|gotówk/i.test(x.nazwa) && x.wlasciciel_id === kto.osoba_id)) || l.find(x => x.id === kontoDomyslne()) || l[0])?.id; };
const wyborKonta = (k, napis) => `<label for="k-konto">${napis}</label><select id="k-konto" name="k_konto" data-zmiana="kontoRodzica">${kontaRodzicow(k).map(x => `<option value="${esc(x.id)}"${x.id === wybraneKonto(k) ? ' selected' : ''}>${esc(x.nazwa)}</option>`).join('')}</select>`;

/** Ile kupili rodzice i co jest jeszcze do oddania. */
function kupione(k, przyciskPanelu) {
  const { lista, doOddania } = zakupy(k), wMiesiacu = lista.filter(t => t.data.startsWith(dzien().slice(0, 7)));
  if (!lista.length) return '';
  return `<div class="filar"><div class="naglowek"><b>Z pieniędzy rodziców</b>${doOddania ? `<span class="uwaga">Do oddania ${kwotaTxt(doOddania, k.waluta)}</span>` : '<span>Rozliczone</span>'}</div>
    <small>Zakupy w tym miesiącu: ${wMiesiacu.length}, razem ${kwotaTxt(wMiesiacu.reduce((s, t) => s + t.kwota, 0), k.waluta)}. Od początku: ${lista.length}.</small>
    <div class="obok">${przyciskPanelu('lista', 'Pokaż zakupy')}${doOddania ? przyciskPanelu('oddane', 'Oddaje') : ''}</div></div>`;
}

const formularze = {
  ruch: k => `<form data-akcja="ruch" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa">
    <div><label for="k-ile">Kwota</label><input id="k-ile" name="k_ile" inputmode="decimal" placeholder="0,00"></div>
    <div><label for="k-co">Na co albo od kogo</label><input id="k-co" name="k_co" maxlength="120" placeholder="np. Naklejki"></div></div>
    <div class="obok"><button class="glowny">Wydane</button>${przycisk('Dostane', { akcja: 'dostane', id: k.id })}</div>
    <small>Nie wchodzi do budżetu domu.</small></form>`,
  zakup: k => `<form data-akcja="zakup" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa">
    <div><label for="k-ile">Kwota</label><input id="k-ile" name="k_ile" inputmode="decimal" placeholder="0,00"></div>
    <div><label for="k-co">Co kupione</label><input id="k-co" name="k_co" maxlength="120" placeholder="np. Lody"></div></div>
    ${wyborKonta(k, 'Zapłacone z konta')}<div class="obok"><button class="glowny">Zapisz zakup</button></div>
    <small>Obniża saldo dziecka i czeka na oddanie. Do budżetu nie wchodzi, bo policzyła się już wypłata kieszonkowego.</small></form>`,
  oddane: k => `<form data-akcja="oddane" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa">
    <div><label for="k-ile">Ile oddaje</label><input id="k-ile" name="k_ile" inputmode="decimal" value="${naTekst(zakupy(k).doOddania)}"></div>
    <div>${wyborKonta(k, 'Na które konto')}</div></div><div class="obok"><button class="glowny">Zapisz zwrot</button></div>
    <small>Gotówka trafia na wybrane konto, nawet jeśli zakup był z innego. Saldo dziecka się nie zmieni, bo zakup już je obniżył.</small></form>`,
  lista: k => `<div>${zakupy(k).lista.slice(0, 20).map(t => wpis(t, { akcja: 'edytuj' })).join('')}</div>`,
  cel: k => `<form data-akcja="zapiszCel" data-id="${esc(k.id)}" novalidate autocomplete="off"><div class="dwa">
    <div><label for="k-cel">Na co odkłada</label><input id="k-cel" name="k_cel" maxlength="60" placeholder="np. Hulajnoga" value="${esc(k.cel_nazwa)}"></div>
    <div><label for="k-kwota">Ile kosztuje</label><input id="k-kwota" name="k_kwota" inputmode="decimal" placeholder="0,00" value="${naTekst(k.kwota_celu)}"></div></div>
    <div class="obok"><button class="glowny">Zapisz cel</button>${k.kwota_celu ? przycisk('Usuń cel', { akcja: 'usunCel', id: k.id }) : ''}</div></form>`,
};

function dziecko(o) {
  const k = kontoDziecka(o);
  if (!k) return `<section class="karta"><h2>${esc(o.nazwa)}</h2><p class="cichy">Nie ma jeszcze konta, na którym widać kieszonkowe.</p>${przycisk('Załóż konto', { akcja: 'zalozKonto', id: o.id }, 'glowny')}</section>`;
  const saldo = saldoKonta(k), terminy = otwarte().filter(w => w.p.konto_dziecka_id === k.id), teraz = doWyplacenia(k.id), nastepna = terminy.find(w => w.kiedy > dzien()), p = nastepna?.p || teraz.at(-1)?.p, potracone = doPotracenia(k, teraz);
  const przyciskPanelu = (co, napis) => `<button type="button" class="ciemny" aria-expanded="${panel?.id === k.id && panel.co === co}" data-akcja="panel" data-co="${co}" data-id="${esc(k.id)}">${napis}</button>`;
  return `<section class="karta"><div class="naglowek"><h2>${esc(o.nazwa)}</h2><strong>${kwotaTxt(saldo, k.waluta)}</strong></div>
    ${cel(k, saldo, p)}
    ${teraz.length ? `<div>${teraz.map(platnosc).join('')}</div>${przycisk('Wypłać ' + razem(teraz), { akcja: 'wyplac', id: k.id }, 'glowny')}${potracone ? przycisk(`Potrąć ${kwotaTxt(potracone, k.waluta)}, do ręki ${kwotaTxt(teraz.reduce((s, w) => s + w.zostalo, 0) - potracone, k.waluta)}`, { akcja: 'wyplac', id: k.id, potrac: 1 }) : ''}` : ''}
    ${nastepna ? `<small>Następna wypłata: ${esc(nazwaDniaPrzyszlego(nastepna.kiedy))}, ${kwotaTxt(nastepna.zostalo, k.waluta)}</small>` : ''}
    <div class="obok">${p ? przycisk('Kwota i dzień', { akcja: 'zmien', id: p.id }) : przycisk('Ustaw kieszonkowe', { akcja: 'ustaw', id: o.id }, 'glowny')}${przyciskPanelu('zakup', 'Zapłacił rodzic')}${przyciskPanelu('ruch', 'Wydatek lub wpłata')}${przyciskPanelu('cel', k.kwota_celu ? 'Zmień cel' : 'Dodaj cel')}</div>
    ${kupione(k, przyciskPanelu)}
    ${panel?.id === k.id ? formularze[panel.co](k) : ''}</section>`;
}
const nazwaDniaPrzyszlego = d => d === dzien(1) ? 'jutro' : nazwaDnia(d);

const noweKonto = (osoba_id, nazwa) => ({ tabela: 'KONTA', pola: { nazwa: nazwa + ' kieszonkowe', waluta: 'PLN', saldo_startowe: 0, data_salda: dzien(-1), wlasciciel_id: osoba_id, do_wydania: false, ukryte: false, kolejnosc: wiersze('KONTA').length }, gdyCofniete: { ukryte: true } });

function kwotaZ(form) {
  const kwota = grosze(form.k_ile.value);
  if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
  return kwota;
}
async function ruch(form, typ) {
  const k = znajdz('KONTA', form.dataset.id), kwota = kwotaZ(form), nazwa = form.k_co.value.trim();
  await dodajWpisy([{ typ, kwota, data: dzien(), konto_id: k.id, kategoria_id: kategoria(), nazwa: nazwa || (typ === 'wydatek' ? 'Wydatek z kieszonkowego' : 'Wpłata dla dziecka') }]);
  panel = null;
}

export const ekran = {
  tytul: 'Kieszonkowe',
  render() {
    const dzieci = wiersze('OSOBY').filter(o => o.rola === 'dziecko'), wszystkie = doWyplacenia();
    return `${formularzPlanowanej()}
    ${new Set(wszystkie.map(w => w.p.konto_dziecka_id)).size > 1 ? przycisk('Wypłać wszystkim ' + razem(wszystkie), { akcja: 'wyplac', id: '' }, 'glowny') : ''}
    ${dzieci.length ? `<div class="siatka">${dzieci.map(dziecko).join('')}</div>` : `<section class="karta"><p class="pusto">${kto.admin ? 'Dodaj dziecko, a potem ustaw kwotę i dzień wypłaty.' : 'Dzieci dodaje właściciel aplikacji.'}</p></section>`}
    ${!kto.admin ? '' : panel?.co === 'dziecko' ? `<form class="karta waska" data-akcja="dodajDziecko" novalidate autocomplete="off"><h2>Nowe dziecko</h2><label for="k-imie">Imię</label><input id="k-imie" name="k_imie" maxlength="40"><div class="obok"><button class="glowny">Dodaj</button>${przycisk('Anuluj', { akcja: 'panel', co: 'dziecko' })}</div></form>`
      : `<div class="obok">${przycisk('Dodaj dziecko', { akcja: 'panel', co: 'dziecko' }, dzieci.length ? 'ciemny' : 'glowny')}</div>`}
    <section class="karta"><h2>Wskazówki</h2>${WSKAZOWKI.map(([t, o]) => `<p><b>${t}.</b> <span class="cichy">${o}</span></p>`).join('')}</section>`;
  },
  akcje: {
    ...planowane.akcje, // formularz serii i przyciski przy terminie
    wyplac,
    panel(el) { const { co, id } = el.dataset; panel = panel?.co === co && panel.id === id ? null : { co, id }; },
    ustaw(el) {
      const o = znajdz('OSOBY', el.dataset.id), k = kontoDziecka(o);
      nowaPlanowana({ nazwa: 'Kieszonkowe: ' + o.nazwa, termin: dzien((13 - new Date().getDay()) % 7), powtarzanie: 'tydzien:1', kategoria_id: kategoria() || '', konto_dziecka_id: k.id });
    },
    edytuj(el) { edytuj(el.dataset.id); },
    kontoRodzica(el) { panel.konto_id = el.value; },
    async zakup(form) {
      const k = znajdz('KONTA', form.dataset.id), kwota = kwotaZ(form), konto_id = form.k_konto.value;
      if (!konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      await dodajWpisy(zakupDziecka({ kwota, data: dzien(), nazwa: form.k_co.value.trim() || 'Zakup dla dziecka', konto_id, kategoria_id: kategoria() }, { osoba_id: k.wlasciciel_id, konto_dziecka_id: k.id }));
      panel = null;
    },
    async oddane(form) {
      const k = znajdz('KONTA', form.dataset.id), kwota = kwotaZ(form), { doOddania } = zakupy(k);
      if (kwota > doOddania) throw new Error(`Do oddania jest tylko ${kwotaTxt(doOddania, k.waluta)}.`);
      if (!form.k_konto.value) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      await dodajWpisy([zwrot(k, kwota, form.k_konto.value)]);
      panel = null;
    },
    async ruch(form) { await ruch(form, 'wydatek'); },
    async dostane(el) { await ruch(el.form, 'przychod'); },
    async zapiszCel(form) {
      const cel_nazwa = form.k_cel.value.trim(), kwota_celu = grosze(form.k_kwota.value);
      if (!cel_nazwa) throw new Error('Podaj, na co dziecko odkłada.');
      if (!(kwota_celu > 0)) throw new Error('Wpisz kwotę większą od zera.');
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: form.dataset.id, pola: { cel_nazwa, kwota_celu } }]);
      panel = null;
      komunikat('Zapisano cel: ' + cel_nazwa, cofnij);
    },
    async usunCel(el) {
      const { cofnij } = await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { cel_nazwa: null, kwota_celu: null } }]);
      panel = null;
      komunikat('Usunięto cel', cofnij);
    },
    async zalozKonto(el) {
      const { cofnij } = await zapisz([noweKonto(el.dataset.id, znajdz('OSOBY', el.dataset.id).nazwa)]);
      komunikat('Założono konto', cofnij);
    },
    async dodajDziecko(form) {
      const nazwa = form.k_imie.value.trim(), id = crypto.randomUUID();
      if (!nazwa) throw new Error('Podaj imię.');
      const { cofnij } = await zapisz([{ tabela: 'OSOBY', id, pola: { nazwa, rola: 'dziecko' }, gdyCofniete: { rola: null } }, noweKonto(id, nazwa)]);
      panel = null;
      komunikat('Dodano: ' + nazwa, cofnij);
    },
  },
};
