import { wiersze, znajdz, zapisz } from '../dane.js';
import { czyLiczySie } from '../pieniadze.js';
import { uprosc, poKolei, bezDrugiejStrony, pasujeKwota, transakcjeCsv } from '../transakcje.js';
import { dodajDni } from '../planowane.js';
import { esc, dzien, komunikat, przycisk, wybor } from '../util.js';
import { wpis, tagiTxt, opcjeKategorii, kategorieDla, nazwaDnia, ustawStatus, druga } from './wpisy.js';
import { edytuj } from './dodaj.js';

const RODZAJE = {
  wszystko: ['Wszystko', () => true],
  wydatki: ['Wydatki', t => t.typ === 'wydatek'],
  przychody: ['Przychody', t => t.typ === 'przychod'],
  przelewy: ['Przelewy', t => t.typ.startsWith('przelew')],
  pozyczki: ['Pożyczki', t => /^(pozyczka|splata)/.test(t.typ)],
  bez: ['Bez kategorii', t => !t.kategoria_id && ['wydatek', 'przychod'].includes(t.typ)],
  anulowane: ['Anulowane', () => true],
};
const bezFiltrow = () => ({ rodzaj: 'wszystko', szukaj: '', miesiac: '', konto: '', kategoria: '', okres: null });
let f = bezFiltrow(), ile = 100, zaznaczone = null; // Set w trybie zaznaczania

/** Otwiera listę z filtrami, np. { miesiac, kategoria } albo { okres: { od, doDnia } }. */
export function pokaz(filtry) {
  f = { ...bezFiltrow(), ...filtry };
  ile = 100;
  zaznaczone = null;
  location.hash = '#transakcje';
}

function znalezione() {
  const szukaj = uprosc(f.szukaj);
  const wKategorii = t => t.kategoria_id === f.kategoria || znajdz('KATEGORIE', t.kategoria_id)?.rodzic_id === f.kategoria;
  return bezDrugiejStrony(wiersze('TRANSAKCJE').filter(t => czyLiczySie(t) === (f.rodzaj !== 'anulowane') && RODZAJE[f.rodzaj][1](t)
    && (!f.konto || t.konto_id === f.konto) && (!f.miesiac || t.data.startsWith(f.miesiac)) && (!f.okres || (t.data >= f.okres.od && t.data <= f.okres.doDnia)) && (!f.kategoria || wKategorii(t))
    && (!szukaj || uprosc(`${t.nazwa} ${t.opis || ''} ${tagiTxt(t)}`).includes(szukaj) || pasujeKwota(f.szukaj, t.kwota)))).sort(poKolei);
}

function lista() {
  const wszystkie = znalezione(), dni = new Map();
  for (const t of wszystkie.slice(0, ile)) dni.set(t.data, [...(dni.get(t.data) || []), t]);
  if (!wszystkie.length) return Object.values({ ...f, rodzaj: f.rodzaj === 'wszystko' ? '' : 1 }).some(Boolean)
    ? `<section class="karta"><p class="pusto">Nic nie pasuje do tych filtrów.</p>${przycisk('Wyczyść filtry', { akcja: 'wyczysc' })}</section>`
    : '<section class="karta"><p class="pusto">Nie masz jeszcze żadnych wpisów. <a href="#dodaj">Dodaj pierwszy</a>.</p></section>';
  return `${[...dni].map(([d, w]) => `<section class="karta lista"><div class="naglowek"><h2>${esc(nazwaDnia(d))}</h2></div>${w.map(t => wpis(t, { akcja: zaznaczone ? 'zaznacz' : 'edytuj' }, zaznaczone?.has(t.id))).join('')}</section>`).join('')}
    ${wszystkie.length > ile ? przycisk(`Pokaż starsze (${wszystkie.length - ile})`, { akcja: 'starsze' }) : ''}`;
}

const listaFiltru = (nazwa, opis, opcje) => `<select data-zmiana="filtr" data-pole="${nazwa}" aria-label="${opis}"><option value="">${opis}</option>${opcje}</select>`;
const opcja = (w, n, wybrana) => `<option value="${esc(w)}"${w === wybrana ? ' selected' : ''}>${esc(n)}</option>`;
export const nazwaMiesiaca = m => new Date(m + '-01T12:00').toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' });
/** "grudzień 2026" dla pełnego miesiąca, inaczej "1–26 gru 2026". */
export const zakresTxt = ({ od, doDnia }) => od.endsWith('-01') && od.slice(0, 7) === doDnia.slice(0, 7) && dodajDni(doDnia, 1).endsWith('-01') ? nazwaMiesiaca(od.slice(0, 7))
  : new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(new Date(od + 'T12:00'), new Date(doDnia + 'T12:00'));

// Pisanie odświeża samą listę, żeby klawiatura telefonu nie znikała.
document.addEventListener('input', z => {
  if (z.target.name !== 'szukaj_tx') return;
  f.szukaj = z.target.value;
  ile = 100;
  document.getElementById('lista-tx').innerHTML = lista();
});

export const ekran = {
  tytul: 'Transakcje',
  render() {
    const miesiace = [...new Set(wiersze('TRANSAKCJE').map(t => t.data.slice(0, 7)))].sort().reverse();
    const obie = [...kategorieDla('wydatek'), ...kategorieDla('przychod')];
    return `<div class="filtry"><input name="szukaj_tx" type="search" aria-label="Szukaj" placeholder="Szukaj po nazwie albo kwocie" value="${esc(f.szukaj)}">
      ${listaFiltru('miesiac', 'Wszystkie miesiące', miesiace.map(m => opcja(m, nazwaMiesiaca(m), f.miesiac)).join(''))}
      ${listaFiltru('konto', 'Wszystkie konta', wiersze('KONTA').map(k => opcja(k.id, k.nazwa, f.konto)).join(''))}
      ${listaFiltru('kategoria', 'Wszystkie kategorie', opcjeKategorii(obie, f.kategoria))}</div>
    ${f.okres ? `<div class="obok">${przycisk(`Okres: ${zakresTxt(f.okres)} ✕`, { akcja: 'bezOkresu' })}</div>` : ''}
    <div class="pasek" id="tx-rodzaje">${wybor(Object.entries(RODZAJE).map(([id, [n]]) => [id, n]), f.rodzaj, { akcja: 'rodzaj' }, 'Rodzaj wpisów')}</div>
    ${zaznaczone ? `<section class="karta hurt"><div class="naglowek"><h2 role="status">Zaznaczone: ${zaznaczone.size}</h2>${przycisk('Zakończ', { akcja: 'tryb' })}</div>
      <div class="obok"><select data-zmiana="hurtKategoria" aria-label="Zmień kategorię zaznaczonych"${zaznaczone.size ? '' : ' disabled'}><option value="">Zmień kategorię na…</option>${opcjeKategorii(obie)}</select>
      ${przycisk('Zaznacz widoczne', { akcja: 'wszystkie' })}${zaznaczone.size && f.rodzaj !== 'anulowane' ? przycisk('Anuluj wpisy', { akcja: 'hurtAnuluj' }) : ''}</div></section>`
    : wiersze('TRANSAKCJE').length ? `<div class="obok">${przycisk('Zaznacz kilka', { akcja: 'tryb' })}${przycisk('Pobierz do Excela', { akcja: 'csv' })}</div>` : ''}
    <div id="lista-tx">${lista()}</div>`;
  },
  akcje: {
    edytuj(el) { edytuj(el.dataset.id); },
    filtr(el) { f[el.dataset.pole] = el.value; if (el.dataset.pole === 'miesiac') f.okres = null; ile = 100; zaznaczone &&= new Set(); },
    rodzaj(el) { f.rodzaj = el.dataset.wartosc; ile = 100; zaznaczone &&= new Set(); },
    bezOkresu() { f.okres = null; ile = 100; zaznaczone &&= new Set(); },
    wyczysc() { f = bezFiltrow(); document.getElementsByName('szukaj_tx')[0].value = ''; },
    starsze() { ile += 200; },
    csv() {
      const lista = znalezione();
      if (!lista.length) throw new Error('Nic nie pasuje do tych filtrów.');
      const TYPY = { wydatek: 'Wydatek', przychod: 'Przychód', 'przelew-wyplyw': 'Przelew', 'przelew-wplyw': 'Przelew', 'pozyczka-udzielona': 'Pożyczka', 'pozyczka-otrzymana': 'Pożyczka od kogoś', 'splata-otrzymana': 'Zwrot dla mnie', 'splata-oddana': 'Oddane' };
      const tresc = transakcjeCsv(lista, { nazwa: (tabela, id) => znajdz(tabela, id)?.nazwa, waluta: t => znajdz('KONTA', t.konto_id)?.waluta || 'PLN', para: t => t.id_pary && druga(t), rodzaj: t => TYPY[t.typ] });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([tresc], { type: 'text/csv' }));
      a.download = `transakcje-${dzien()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      komunikat('Pobrano wpisy: ' + lista.length);
    },
    tryb() { zaznaczone = zaznaczone ? null : new Set(); },
    zaznacz(el) { if (!zaznaczone.delete(el.dataset.id)) zaznaczone.add(el.dataset.id); },
    wszystkie() { zaznaczone = new Set(znalezione().slice(0, ile).map(t => t.id)); },
    async hurtAnuluj() { await ustawStatus([...zaznaczone], 'anulowana'); zaznaczone = null; },
    async hurtKategoria(el) {
      const k = znajdz('KATEGORIE', el.value);
      if (!k) return;
      const przychod = (k.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k).grupa === 'przychod';
      // Kategoria wydatku nie pasuje do przychodu, a przelew nie ma jej wcale.
      const pasuja = [...zaznaczone].filter(id => (przychod ? ['przychod'] : ['wydatek', 'pozyczka-udzielona']).includes(znajdz('TRANSAKCJE', id).typ));
      if (!pasuja.length) throw new Error(`Kategoria „${k.nazwa}” nie pasuje do żadnego z zaznaczonych wpisów.`);
      const pominiete = zaznaczone.size - pasuja.length;
      const { cofnij } = await zapisz(pasuja.map(id => ({ tabela: 'TRANSAKCJE', id, pola: { kategoria_id: k.id } })));
      komunikat(`${k.nazwa}: zmienione wpisy: ${pasuja.length}${pominiete ? `, pominięte, bo nie pasują: ${pominiete}` : ''}`, cofnij);
      zaznaczone = null;
    },
  },
};
