import { wiersze, znajdz, kontaAktywne, kto } from '../dane.js';
import { grosze, kwotaTxt, rozliczenie } from '../pieniadze.js';
import { wystapienia } from '../planowane.js';
import { esc, dzien, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { osobyRozliczen, kontoDomyslne, dodajWpisy } from './wpisy.js';
import { dataTxt } from './planowane.js';

const RODZAJE = { 'pozyczka-udzielona': 'Pożyczasz komuś', 'splata-otrzymana': 'Ktoś oddaje Tobie', 'pozyczka-otrzymana': 'Ktoś pożycza Tobie', 'splata-oddana': 'Oddajesz komuś' };
let s = null; // otwarty formularz

// shortcut: tylko złotówki; inne waluty dojdą razem z kursami.
const wZlotowkach = t => (znajdz('KONTA', t.konto_id)?.waluta || 'PLN') === 'PLN';

/** Zaplanowane spłaty: ile zostało, gdy znamy liczbę rat, i ile z tego zalega. */
function zPlanu(osoba_id) {
  const plan = wiersze('PLANOWANE').filter(p => p.osoba_id === osoba_id && p.typ === 'splata-oddana' && p.status !== 'anulowana' && wZlotowkach(p));
  const suma = l => l.reduce((x, w) => x + w.zostalo, 0), policz = (l, doDnia) => wystapienia(l, wiersze('PLANOWANE_WYJATKI'), wiersze('TRANSAKCJE'), doDnia).filter(w => w.otwarte);
  const skonczone = p => !p.powtarzanie || p.liczba_rat || p.koniec;
  const razem = policz(plan.filter(skonczone), '9999-12-31'), stale = plan.filter(p => !skonczone(p));
  return { zostalo: suma(razem), zalega: suma(policz(plan, dzien(-1))), ostatnia: stale.length ? null : razem.at(-1)?.kiedy, stale };
}

function osoba(o) {
  const r = rozliczenie(o.id, wiersze('TRANSAKCJE').filter(wZlotowkach)), plan = zPlanu(o.id), oddajesz = Math.max(r.oddajesz, plan.zostalo);
  const opis = [plan.zalega && 'zaległe ' + kwotaTxt(plan.zalega), plan.ostatnia && 'ostatnia rata ' + dataTxt(plan.ostatnia), ...plan.stale.map(p => `${p.nazwa}: ${kwotaTxt(p.kwota)}, bez podanej liczby rat`)].filter(Boolean).join(', ');
  return { oddaje: r.oddaje && wiersz(o, r.oddaje, '', 'splata-otrzymana'), oddajesz: (oddajesz || plan.stale.length || plan.zalega) && wiersz(o, oddajesz, opis, r.oddajesz ? 'splata-oddana' : '') };
}
const wiersz = (o, kwota, opis, zwrot) => `<div class="rzad"><span class="opis"><b>${esc(o.nazwa)}</b>${opis ? `<small>${esc(opis)}</small>` : ''}</span>${kwota ? `<strong>${kwotaTxt(kwota)}</strong>` : ''}${zwrot ? przycisk('Zapisz zwrot', { akcja: 'zwrot', id: o.id, typ: zwrot, kwota }) : ''}</div>`;

const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`).join('');
const formularz = () => `<form id="pozyczka" class="karta waska" data-akcja="zapisz" novalidate autocomplete="off"><h2>Pożyczka albo zwrot</h2>
    <label for="z-typ">Co się dzieje</label><select id="z-typ" name="z_typ">${opcje(Object.entries(RODZAJE), s.typ)}</select>
    <label for="z-osoba">Kto</label><select id="z-osoba" name="z_osoba_id" data-zmiana="odswiez">${opcje([...osobyRozliczen().map(o => [o.id, o.nazwa]), ...(kto.admin ? [['', 'Nowa osoba…']] : [])], s.osoba_id)}</select>
    ${s.osoba_id ? '' : `<label for="z-nowa">Imię lub nazwa</label><input id="z-nowa" name="z_nowa" maxlength="40" value="${esc(s.nowa)}">`}
    <div class="dwa"><div><label for="z-kwota">Kwota</label><input id="z-kwota" name="z_kwota" inputmode="decimal" placeholder="0,00" value="${esc(s.kwota)}"></div>
    <div><label for="z-data">Kiedy</label><input id="z-data" name="z_data" type="date" max="${dzien()}" value="${esc(s.data)}"></div></div>
    <label for="z-konto">Konto</label><select id="z-konto" name="z_konto_id">${opcje(kontaAktywne().filter(k => (k.waluta || 'PLN') === 'PLN').map(k => [k.id, k.nazwa]), s.konto_id)}</select>
    <small>Pożyczki i zwroty są poza budżetem 50/30/20. Raty z terminami dodasz w <a href="#planowane">Planowanych</a>.</small>
    <div class="obok"><button class="glowny">Zapisz</button>${przycisk('Zamknij', { akcja: 'zamknij' })}</div></form>`;
document.addEventListener('input', z => { if (s && z.target.closest('#pozyczka') && z.target.name) s[z.target.name.slice(2)] = z.target.value; });
addEventListener('hashchange', () => { s = null; });
const nowy = () => ({ typ: 'pozyczka-udzielona', osoba_id: osobyRozliczen()[0]?.id || '', nowa: '', kwota: '', data: dzien(), konto_id: kontaAktywne().find(k => k.id === kontoDomyslne() && (k.waluta || 'PLN') === 'PLN')?.id || kontaAktywne().find(k => (k.waluta || 'PLN') === 'PLN')?.id });

export const ekran = {
  tytul: 'Pożyczki',
  render() {
    const osoby = osobyRozliczen().map(osoba), lista = (tytul, w, pusto) => `<section class="karta lista"><div class="naglowek"><h2>${tytul}</h2></div>${w.filter(Boolean).join('') || `<p class="pusto">${pusto}</p>`}</section>`;
    return `${s ? formularz() : przycisk('Dodaj pożyczkę albo zwrot', { akcja: 'nowa' }, 'glowny')}
    <div class="siatka">${lista('Inni oddają Tobie', osoby.map(o => o.oddaje), 'Nikt nie jest Ci nic winien.')}${lista('Ty oddajesz', osoby.map(o => o.oddajesz), 'Nie masz pożyczek do oddania.')}</div>`;
  },
  akcje: {
    odswiez() {},
    nowa() { s = nowy(); },
    zamknij() { s = null; },
    zwrot(el) { s = { ...nowy(), typ: el.dataset.typ, osoba_id: el.dataset.id, kwota: (el.dataset.kwota / 100).toFixed(2).replace('.', ',') }; scrollTo(0, 0); },
    async zapisz() {
      const kwota = grosze(s.kwota), nowa = s.nowa.trim(), osoba_id = s.osoba_id || crypto.randomUUID();
      if (!s.osoba_id && !nowa) throw new Error('Podaj, kto pożycza albo oddaje.');
      if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
      if (!s.data || s.data > dzien()) throw new Error('Wybierz dzisiejszą albo wcześniejszą datę.');
      if (!s.konto_id) throw new Error('Najpierw dodaj konto w zakładce Konta.');
      const imie = s.osoba_id ? znajdz('OSOBY', s.osoba_id).nazwa : nowa;
      await dodajWpisy([{ typ: s.typ, kwota, data: s.data, konto_id: s.konto_id, osoba_id, nazwa: (s.typ.startsWith('pozyczka') ? 'Pożyczka: ' : 'Zwrot: ') + imie }],
        s.osoba_id ? [] : [{ tabela: 'OSOBY', id: osoba_id, pola: { nazwa: nowa, rola: 'rozliczenia' } }]);
      s = null;
    },
  },
};
