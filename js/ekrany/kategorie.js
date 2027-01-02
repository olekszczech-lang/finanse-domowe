import { wiersze, znajdz, zapisz, ustawienie, kto } from '../dane.js';
import { KAUCJE, kategoriaZwrotu } from '../transakcje.js';
import { FILARY } from '../pieniadze.js';
import { esc, komunikat, przycisk, wybor, przelacznik } from '../util.js';
import { ikona } from '../ikony.js';
import { PODZIAL } from './ustawienia.js';

const GRUPY = { ...FILARY, przychod: 'Przychody' };
let otwarta = null, dodawanie = false, nowaGrupa = 'zachcianki';

const glowne = () => wiersze('KATEGORIE').filter(k => !k.rodzic_id);
const podkategorie = id => wiersze('KATEGORIE').filter(k => k.rodzic_id === id);

function kategoria(k) {
  const on = otwarta === k.id, pod = podkategorie(k.id), widoczne = pod.filter(p => !p.ukryta), schowane = pod.filter(p => p.ukryta);
  const opis = k.ukryta ? 'Ukryta przy dodawaniu' : widoczne.map(p => p.nazwa).join(', ') || 'Bez podkategorii';
  return `<div class="pozycja${k.ukryta ? ' przygaszona' : ''}"><button type="button" class="rzad" aria-expanded="${on}" data-akcja="otworz" data-id="${esc(k.id)}">
    <span class="znak k-${esc(k.grupa)}">${ikona(k.ikona)}</span><span class="opis"><b>${esc(k.nazwa)}</b><small>${esc(opis)}</small></span>${ikona('dol', 20)}</button>
  ${on ? `<div class="szczegoly">
    <form data-akcja="nazwa" data-id="${esc(k.id)}"><label for="kn">Nazwa</label><div class="obok"><input id="kn" name="nazwa" maxlength="60" required value="${esc(k.nazwa)}"><button class="ciemny">Zmień</button></div></form>
    <span class="etykieta">Podkategorie</span>
    ${widoczne.length ? `<div class="etykietki">${widoczne.map(p => `<span>${esc(p.nazwa)}<button type="button" class="kwadrat" aria-label="Usuń podkategorię ${esc(p.nazwa)}" data-akcja="podUkryj" data-id="${esc(p.id)}">${ikona('krzyzyk', 18)}</button></span>`).join('')}</div>` : ''}
    <form data-akcja="podDodaj" data-id="${esc(k.id)}"><div class="obok"><input name="podkategoria" maxlength="60" required aria-label="Nowa podkategoria: ${esc(k.nazwa)}" placeholder="Nowa podkategoria"><button class="ciemny">Dodaj</button></div></form>
    ${schowane.length ? `<span class="etykieta">Usunięte, dotknij, żeby przywrócić</span><div class="wybor">${schowane.map(p => przycisk(p.nazwa, { akcja: 'podPokaz', id: p.id }, '')).join('')}</div>` : ''}
    ${k.grupa === 'przychod' ? '' : `<span class="etykieta">Grupa w budżecie</span>${wybor(Object.entries(FILARY), k.grupa, { akcja: 'grupa', id: k.id }, 'Grupa w budżecie')}`}
    ${przelacznik('Pokazuj przy dodawaniu', !k.ukryta, { akcja: 'przelacz', id: k.id })}
  </div>` : ''}</div>`;
}

/** Podkategorie kaucji, gdy ich brakuje. Po synchronizacji, żeby nie nadpisać zmian z innego urządzenia. */
export async function zalozKaucje() {
  const brak = kto.admin ? KAUCJE.filter(k => znajdz('KATEGORIE', k.rodzic_id) && !znajdz('KATEGORIE', k.id) && !(k === KAUCJE[1] && kategoriaZwrotu(wiersze('KATEGORIE')))) : [];
  if (brak.length) await zapisz(brak.map(({ id, rodzic_id, nazwa }) => ({ tabela: 'KATEGORIE', id, pola: { nazwa, rodzic_id, ukryta: false, kolejnosc: podkategorie(rodzic_id).length } })));
}
const zmien = (id, pola) => zapisz([{ tabela: 'KATEGORIE', id, pola }]);

export const ekran = {
  tytul: 'Kategorie',
  render() {
    const podzial = ustawienie('podzial', PODZIAL), wszystkie = glowne();
    return `${dodawanie ? `<form class="karta waska" data-akcja="dodaj"><h2>Nowa kategoria</h2>
      <label for="nn">Nazwa</label><input id="nn" name="nowa_nazwa" maxlength="60" required placeholder="np. Zwierzęta">
      <span class="etykieta">Grupa</span>${wybor(Object.entries(GRUPY), nowaGrupa, { akcja: 'nowaGrupa' }, 'Grupa')}
      <div class="obok"><button class="glowny">Zapisz kategorię</button>${przycisk('Anuluj', { akcja: 'dodawanie' })}</div></form>`
    : przycisk('Dodaj kategorię', { akcja: 'dodawanie' }, 'glowny')}
    <div class="siatka">${Object.entries(GRUPY).map(([g, nazwa]) => `<section class="karta"><div class="naglowek"><h2 class="k-${g}">${nazwa}</h2>${g in FILARY ? `<b>${podzial[g]}%</b>` : ''}</div>
      ${wszystkie.filter(k => k.grupa === g).map(kategoria).join('') || '<p class="pusto">Brak kategorii w tej grupie.</p>'}</section>`).join('')}</div>`;
  },
  akcje: {
    otworz(el) { otwarta = otwarta === el.dataset.id ? null : el.dataset.id; },
    dodawanie() { dodawanie = !dodawanie; },
    nowaGrupa(el) { nowaGrupa = el.dataset.wartosc; },
    async dodaj(form) {
      const nazwa = form.nowa_nazwa.value.trim();
      if (!nazwa) throw new Error('Podaj nazwę kategorii.');
      if (glowne().some(k => k.nazwa.toLowerCase() === nazwa.toLowerCase())) throw new Error('Kategoria o tej nazwie już jest.');
      const { cofnij } = await zapisz([{ tabela: 'KATEGORIE', pola: { nazwa, grupa: nowaGrupa, ikona: 'metka', ukryta: false, kolejnosc: glowne().length }, gdyCofniete: { ukryta: true } }]);
      form.reset();
      dodawanie = false;
      komunikat('Dodano kategorię ' + nazwa, cofnij);
    },
    async nazwa(form) {
      const nazwa = form.nazwa.value.trim();
      if (!nazwa) throw new Error('Podaj nazwę kategorii.');
      komunikat('Nazwa zmieniona na ' + nazwa, (await zmien(form.dataset.id, { nazwa })).cofnij);
    },
    async podDodaj(form) {
      const nazwa = form.podkategoria.value.trim(), rodzic_id = form.dataset.id;
      const jest = podkategorie(rodzic_id).find(p => p.nazwa.toLowerCase() === nazwa.toLowerCase());
      if (!nazwa) throw new Error('Podaj nazwę podkategorii.');
      if (jest) await zmien(jest.id, { ukryta: false });
      else await zapisz([{ tabela: 'KATEGORIE', pola: { nazwa, rodzic_id, ukryta: false, kolejnosc: podkategorie(rodzic_id).length } }]);
      form.reset();
    },
    async podUkryj(el) { komunikat('Usunięto podkategorię ' + znajdz('KATEGORIE', el.dataset.id).nazwa, (await zmien(el.dataset.id, { ukryta: true })).cofnij); },
    async podPokaz(el) { await zmien(el.dataset.id, { ukryta: false }); },
    async grupa(el) {
      const { id, wartosc } = el.dataset, k = znajdz('KATEGORIE', id);
      if (k.grupa !== wartosc) komunikat(`${k.nazwa}: od teraz ${FILARY[wartosc]}, także we wcześniejszych wpisach`, (await zmien(id, { grupa: wartosc })).cofnij);
    },
    async przelacz(el) { await zmien(el.dataset.id, { ukryta: !znajdz('KATEGORIE', el.dataset.id).ukryta }); },
  },
};
