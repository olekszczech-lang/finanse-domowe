// Allegro Pay i podobne w Pożyczkach: dług, nadchodzące spłaty, zamiana wybranych zakupów na raty i konto spłaty.
import { wiersze, znajdz, zapisz, kontaAktywne, saldoKonta, kto } from '../dane.js';
import { grosze, kwotaTxt } from '../pieniadze.js';
import { rozloz, pierwszaRata } from '../odroczone.js';
import { esc, dzien, komunikat, przycisk } from '../util.js';
import { ikona } from '../ikony.js';
import { kontoDomyslne } from './wpisy.js';
import { splatyOdroczone, wszystkieTerminy, dataTxt } from './planowane.js';
import { postep } from '../pozyczki.js';
import { kartaDlugu } from './dlug.js';

const RATY = [1, 2, 3, 5, 10, 20, 30];
let otwarte = null; // rozwinięte konto
let s = null; // { konto_id, wybrane: Set(splata_id), raty, razem, termin, z } albo { nowe: true, nazwa, z }
const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
const opcje = (lista, wybrana) => lista.map(([w, n]) => `<option value="${esc(w)}"${String(w) === String(wybrana) ? ' selected' : ''}>${esc(n)}</option>`).join('');
/** Konta, z których można płacić raty. */
export const kontaSplaty = () => kontaAktywne().filter(k => !k.splata_z && (k.waluta || 'PLN') === 'PLN' && znajdz('OSOBY', k.wlasciciel_id)?.rola !== 'dziecko').map(k => [k.id, k.nazwa]);
const domyslne = () => { const l = kontaSplaty(); return (l.find(([id]) => id === kontoDomyslne()) || l[0])?.[0] || ''; };
const suma = l => l.reduce((x, w) => x + w.zostalo, 0);

/** Terminy zebrane w spłaty: jedna spłata to jeden zakup albo kilka rozłożonych razem. */
function splaty(konto_id) {
  const m = new Map();
  for (const w of splatyOdroczone(konto_id)) { const k = w.p.splata_id || w.p.id; m.set(k, [...(m.get(k) || []), w]); }
  return m;
}
const wybraneTerminy = () => [...splaty(s.konto_id)].filter(([k]) => s.wybrane.has(k)).flatMap(([, l]) => l);
function przelicz() {
  const l = wybraneTerminy();
  s.razem = l.length ? naTekst(suma(l)) : '';
  if (l.length) s.termin = s.raty > 1 ? pierwszaRata(l.map(w => w.p.data_zakupu || dzien()).sort().at(-1), dzien()) : l.map(w => w.kiedy).sort().find(d => d >= dzien()) || dzien();
  for (const [id, v] of [['o-razem', s.razem], ['o-termin', s.termin]]) { const e = document.getElementById(id); if (e) e.value = v; } // inaczej wróciłby tekst sprzed zmiany
}

function karta(k) {
  const m = splaty(k.id), wPlanie = suma([...m.values()].flat()), dlug = -saldoKonta(k), wybieram = s?.konto_id === k.id;
  const terminy = [...m.values()].flat(), serie = new Set(terminy.map(w => w.p)), [t] = terminy;
  const tresc = () => `${Math.abs(dlug - wPlanie) > 20 ? `<p class="uwaga">Niespłacone zakupy to ${kwotaTxt(dlug)}, a w planie spłat jest ${kwotaTxt(wPlanie)}. Sprawdź, czy nie brakuje zakupu, zwrotu albo spłaty.</p>` : ''}
    ${[...m].map(([id, l]) => {
      const on = wybieram && s.wybrane.has(id), [w] = l;
      return `<button type="button" class="rzad wpis"${wybieram ? ` aria-pressed="${on}"` : ''} data-akcja="odroczonyWybor" data-konto="${esc(k.id)}" data-id="${esc(id)}"><span class="znak">${ikona(on ? 'ptaszek' : 'przelew')}</span>
        <span class="opis"><b>${esc(w.p.nazwa)}</b><small>${l.length > 1 ? `Zostało rat: ${l.length}, najbliższa ${kwotaTxt(w.zostalo)}, ` : ''}${dataTxt(w.kiedy)}, z konta ${esc(znajdz('KONTA', w.p.konto_id)?.nazwa || 'nieznane')}${w.kiedy < dzien() ? '<br><span class="uwaga">Po terminie</span>' : ''}</small></span><strong>${kwotaTxt(suma(l))}</strong></button>`;
    }).join('') || '<p class="pusto">Wszystko spłacone. Przy następnym zakupie wybierz to konto, a spłata sama trafi do Planowanych.</p>'}
    ${m.size && !wybieram ? '<p class="cichy">Dotknij zakupów, żeby rozłożyć je na raty albo zmienić termin lub konto spłaty.</p>' : ''}
    ${wybieram ? formularz() : ''}
    <label for="o-konto-${esc(k.id)}">Kolejne zakupy spłacam z konta</label><select id="o-konto-${esc(k.id)}" name="o_domyslne_${esc(k.id)}" data-zmiana="odroczoneKonto" data-id="${esc(k.id)}">${opcje(kontaSplaty(), k.splata_z)}</select>`;
  const zostalo = Math.max(0, dlug);
  return { strona: 'oddajesz', zostalo, html: kartaDlugu({ akcja: 'odroczoneOtworz', id: k.id, on: otwarte === k.id, znak: 'torba', nazwa: k.nazwa, strona: 'oddajesz', zostalo,
    opis: t ? `Najbliższa spłata ${kwotaTxt(t.zostalo)}, ${dataTxt(t.kiedy)}` : 'Wszystko spłacone', razem: Math.max(zostalo, postep(wszystkieTerminy([...serie]), dzien()).razem), tresc }) };
}
const formularz = () => `<form id="odroczone" class="szczegoly" data-akcja="odroczoneZapisz" novalidate autocomplete="off"><b>Nowa spłata wybranych: ${kwotaTxt(suma(wybraneTerminy()))}</b>
    <div class="dwa"><div><label for="o-raty">Spłata</label><select id="o-raty" name="o_raty" data-zmiana="odroczoneRaty">${opcje(RATY.map(n => [n, n === 1 ? 'Jednorazowo' : 'Raty: ' + n]), s.raty)}</select></div>
    <div><label for="o-termin">${s.raty > 1 ? 'Pierwsza rata' : 'Termin'}</label><input id="o-termin" name="o_termin" type="date" value="${esc(s.termin)}"></div>
    ${s.raty > 1 ? `<div><label for="o-razem">Razem do spłaty</label><input id="o-razem" name="o_razem" inputmode="decimal" value="${esc(s.razem)}"></div>` : ''}
    <div><label for="o-z">Z konta</label><select id="o-z" name="o_z">${opcje(kontaSplaty(), s.z)}</select></div></div>
    ${s.raty > 1 ? '<small>Przepisz z Allegro kwotę razem z prowizją i odsetkami. To, co ponad cenę zakupów, zapisze się dziś jako wydatek „Koszt rat”.</small>' : ''}
    <div class="obok"><button class="glowny">Zapisz spłatę</button>${przycisk('Zamknij', { akcja: 'odroczoneZamknij' })}</div></form>`;

export const kartyOdroczonych = () => kontaAktywne().filter(k => k.splata_z).map(karta);
export const dodajOdroczone = () => s?.nowe ? `<form id="odroczone" class="karta waska" data-akcja="odroczoneNowe" novalidate autocomplete="off"><h2>Allegro Pay</h2>
    <p>Zakup z tego konta będzie wydatkiem od razu, a jego spłata trafi do Planowanych na 30 dni później.</p>
    <label for="o-nazwa">Nazwa</label><input id="o-nazwa" name="o_nazwa" maxlength="60" value="${esc(s.nazwa)}">
    <label for="o-z">Spłacam z konta</label><select id="o-z" name="o_z">${opcje(kontaSplaty(), s.z)}</select>
    <small>Dodaj potem zakupy, których jeszcze nie spłacasz według planu. Spłaty, które masz już w Planowanych, zostaw bez zmian.</small>
    <div class="obok"><button class="glowny">Dodaj</button>${przycisk('Zamknij', { akcja: 'odroczoneZamknij' })}</div></form>`
  : kontaAktywne().some(k => k.splata_z) ? '' : przycisk('Dodaj Allegro Pay', { akcja: 'odroczoneDodaj' });

document.addEventListener('input', z => { if (s && z.target.closest('#odroczone') && z.target.name) s[z.target.name.slice(2)] = z.target.value; });
addEventListener('hashchange', () => { s = null; });

export const akcjeOdroczonych = {
  odroczoneOtworz(el) { otwarte = otwarte === el.dataset.id ? null : el.dataset.id; s = null; },
  odroczoneDodaj() { s = { nowe: true, nazwa: 'Allegro Pay', z: domyslne() }; },
  odroczoneZamknij() { s = null; },
  async odroczoneNowe() {
    const nazwa = s.nazwa.trim();
    if (!nazwa) throw new Error('Podaj nazwę konta.');
    if (!s.z) throw new Error('Najpierw dodaj zwykłe konto w zakładce Konta.');
    // Bez data_salda, żeby liczyły się też zakupy sprzed dodania konta.
    const { cofnij } = await zapisz([{ tabela: 'KONTA', pola: { nazwa, waluta: 'PLN', saldo_startowe: 0, wlasciciel_id: znajdz('KONTA', s.z).wlasciciel_id || kto.osoba_id, do_wydania: false, ukryte: false, splata_z: s.z, kolejnosc: wiersze('KONTA').length }, gdyCofniete: { ukryte: true } }]);
    s = null;
    komunikat(`Dodano ${nazwa}. Wybierz to konto przy zakupie.`, cofnij);
  },
  odroczonyWybor(el) {
    const { id, konto } = el.dataset;
    if (s?.konto_id !== konto) s = { konto_id: konto, wybrane: new Set(), raty: 1, razem: '', termin: dzien(), z: znajdz('KONTA', konto).splata_z };
    if (!s.wybrane.delete(id)) s.wybrane.add(id);
    if (s.wybrane.size) przelicz(); else s = null;
  },
  odroczoneRaty() { s.raty = Number(s.raty); przelicz(); },
  async odroczoneKonto(el) {
    const { cofnij } = await zapisz([{ tabela: 'KONTA', id: el.dataset.id, pola: { splata_z: el.value } }]);
    komunikat('Kolejne zakupy: spłata z konta ' + znajdz('KONTA', el.value).nazwa, cofnij);
  },
  async odroczoneZapisz() {
    const terminy = wybraneTerminy(), razem = s.raty > 1 ? grosze(s.razem) : suma(terminy);
    if (!terminy.length) { s = null; throw new Error('Te zakupy są już spłacone.'); }
    if (!(razem > 0)) throw new Error('Wpisz, ile razem jest do spłaty.');
    if (!s.termin || s.termin < dzien()) throw new Error('Wybierz dzisiejszą albo późniejszą datę.');
    const { cofnij } = await zapisz(rozloz({ terminy, transakcje: wiersze('TRANSAKCJE'), razem, raty: s.raty, termin: s.termin, konto_id: s.z, dzis: dzien() }));
    komunikat(s.raty > 1 ? `Raty: ${s.raty}, pierwsza ${dataTxt(s.termin)}` : `Spłata ${dataTxt(s.termin)}`, cofnij);
    s = null;
  },
};
