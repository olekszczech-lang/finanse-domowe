// Wspólne dla ekranów, które pokazują albo zapisują transakcje.
import { wiersze, znajdz, mapa, zapisz, kontaAktywne, saldoKonta, ustawienie } from '../dane.js';
import { kwotaTxt, kierunek, czyLiczySie } from '../pieniadze.js';
import { esc, dzien, komunikat } from '../util.js';
import { ikona } from '../ikony.js';
import { zeSplatami, poStatusie } from '../odroczone.js';
import { powtorka, czesciPlatnosci, pozaWyciagiem, uprosc } from '../transakcje.js';
import { dodajDni } from '../planowane.js';
import { kluczKonta } from './ustawienia.js';

export const kontoDomyslne = () => { const k = kontaAktywne(), id = ustawienie(kluczKonta()); return (k.find(x => x.id === id) || k[0])?.id; };
export const osobyRozliczen = () => wiersze('OSOBY').filter(o => o.rola === 'rozliczenia');
/** Id osoby o tym imieniu i ewentualny nowy wiersz OSOBY. Imię, które już jest na liście, nie tworzy drugiej osoby. */
export function osobaZImienia(tekst) {
  const imie = tekst.trim(), jest = wiersze('OSOBY').find(o => uprosc(o.nazwa) === uprosc(imie));
  if (!imie) throw new Error('Podaj imię lub nazwę osoby.');
  if (jest && jest.rola !== 'rozliczenia') throw new Error(jest.rola === 'dziecko' ? 'Pożyczki dzieci dodasz w Kieszonkowem.' : `${jest.nazwa} to domownik. Podaj inną nazwę.`);
  const osoba_id = jest?.id || crypto.randomUUID();
  return { osoba_id, imie: jest?.nazwa || imie, inne: jest ? [] : [{ tabela: 'OSOBY', id: osoba_id, pola: { nazwa: imie, rola: 'rozliczenia' } }] };
}
export const dlaKogo = o => /^mama$/i.test(o.nazwa) ? 'Dla mamy' : 'Dla: ' + o.nazwa;
export const typWpisu = (rodzaj, osoba_id) => !osoba_id ? rodzaj : rodzaj === 'wydatek' ? 'pozyczka-udzielona' : 'splata-otrzymana';
export const kategorieDla = rodzaj => wiersze('KATEGORIE').filter(k => !k.rodzic_id && !k.ukryta && (k.grupa === 'przychod') === (rodzaj === 'przychod'));
export const podkategorie = id => wiersze('KATEGORIE').filter(k => k.rodzic_id === id && !k.ukryta);
export const druga = t => wiersze('TRANSAKCJE').find(x => x.id_pary === t.id_pary && x.id !== t.id);

/** „część z 48,95 zł” albo pusty tekst, gdy płatność nie jest podzielona. */
export function czescTxt(t) {
  const l = czesciPlatnosci(t, wiersze('TRANSAKCJE'));
  return l.length > 1 ? 'część z ' + kwotaTxt(Math.abs(l.reduce((s, x) => s + kierunek(x.typ) * x.kwota, 0)), znajdz('KONTA', t.konto_id)?.waluta) : '';
}

/** Uwaga przy paragonie, którego nie ma w wyciągu z jego konta, albo pusty tekst. */
export const uwagaWyciagu = t => pozaWyciagiem(t, wiersze('TRANSAKCJE')) ? `<p class="uwaga">Kwota pochodzi z paragonu albo faktury z panelu. W wyciągu z konta ${esc(znajdz('KONTA', t.konto_id)?.nazwa)} nie ma takiej płatności. Wybierz inne konto, a jeśli to nie Twój zakup, ${t.id ? 'anuluj wpis i pomiń go potem w Paragonach' : 'pomiń go'}.</p>` : '';

export const opcjeKategorii = (glowne, wybrana) => glowne.flatMap(k => [k, ...podkategorie(k.id)])
  .map(k => `<option value="${esc(k.id)}"${k.id === wybrana ? ' selected' : ''}>${k.rodzic_id ? '\u00a0\u00a0\u00a0' : ''}${esc(k.nazwa)}</option>`).join('');

/** Siatka ikon głównych kategorii. Dotknięcie wywołuje `akcja` z data-wartosc. */
export const kafle = (lista, wybrana, akcja) => `<div class="kafle" role="group" aria-label="Kategoria">${lista.map(k => `<button type="button" aria-pressed="${k.id === wybrana}" class="k-${esc(k.grupa)}" data-akcja="${akcja}" data-wartosc="${esc(k.id)}"><i>${ikona(k.ikona, 28)}</i><span>${esc(k.nazwa)}</span></button>`).join('')}</div>`;

/** Kolory kont: nazwa z pola `kolor` → napis. Barwy są w app.css jako .kol-<nazwa>. */
export const KOLORY = { czerwony: 'Czerwony', pomaranczowy: 'Pomarańczowy', zolty: 'Żółty', zielony: 'Zielony', turkusowy: 'Turkusowy', niebieski: 'Niebieski', fioletowy: 'Fioletowy', rozowy: 'Różowy', brazowy: 'Brązowy' };
/** Konto bez wybranego koloru dostaje stały z listy, co drugi, żeby sąsiednie konta się różniły. */
const automatyczny = k => Object.keys(KOLORY)[wiersze('KONTA').findIndex(x => x.id === k.id) * 2 % Object.keys(KOLORY).length] || 'czerwony';
export const klasaKonta = k => k ? 'kol kol-' + (Object.hasOwn(KOLORY, k.kolor ?? '') ? k.kolor : automatyczny(k)) : '';
/** Kropka w kolorze konta przed jego nazwą. */
export const kropka = k => klasaKonta(k) && `<i class="kropka ${klasaKonta(k)}" aria-hidden="true"></i>`;

/** Aktywne subkonta konta. */
export const subkonta = k => kontaAktywne().filter(x => x.nadrzedne_id === k.id);
/** Klasa wcięcia, gdy konto główne jest na tej samej liście. */
export const wciecie = k => kontaAktywne().some(x => x.id === k.nadrzedne_id) ? ' subkonto' : '';
/** „Razem z subkontem 120,00 zł” albo pusty tekst. Subkonto ma walutę konta głównego. */
export const razemZSubkontem = k => { const l = subkonta(k); return l.length ? `Razem z ${l.length > 1 ? 'subkontami' : 'subkontem'} ` + kwotaTxt([k, ...l].reduce((s, x) => s + saldoKonta(x), 0), k.waluta) : ''; };

export const tagiTxt = t => t.tagi ? t.tagi.split(',').map(n => '#' + n).join(' ') : '';

/** Wiersz listy. dane trafiają do akcji, wybrany: true/false w trybie zaznaczania. */
export function wpis(t, dane, wybrany) {
  const k = znajdz('KATEGORIE', t.kategoria_id), glowna = k?.rodzic_id ? znajdz('KATEGORIE', k.rodzic_id) : k;
  const konto = znajdz('KONTA', t.konto_id), nazwaKonta = konto?.nazwa || 'Nieznane konto';
  const para = t.id_pary && druga(t), osoba = znajdz('OSOBY', t.osoba_id), przelew = t.typ.startsWith('przelew') && !t.korekta, plus = kierunek(t.typ) > 0;
  const strony = [nazwaKonta, para ? znajdz('KONTA', para.konto_id)?.nazwa : 'inne konto'];
  const opis = przelew ? (plus ? strony.reverse() : strony).join(' → ')
    : t.korekta ? 'Poza budżetem' : { 'pozyczka-udzielona': 'Pożyczka', 'pozyczka-otrzymana': 'Pożyczka od', 'splata-otrzymana': 'Oddaje', 'splata-oddana': 'Oddane' }[t.typ]?.concat(' ', osoba?.nazwa || '').trim() || k?.nazwa;
  const czesc = czescTxt(t);
  const znak = przelew || t.korekta ? ['przelew', 'cichy'] : t.typ in { wydatek: 1, przychod: 1 } ? [glowna?.ikona, 'k-' + glowna?.grupa] : ['dlon', 'uwaga'];
  return `<button type="button" class="rzad wpis${czyLiczySie(t) ? '' : ' anulowany'}"${wybrany === undefined ? '' : ` aria-pressed="${wybrany}"`}${Object.entries({ ...dane, id: t.id }).map(([n, v]) => ` data-${n}="${esc(v)}"`).join('')}>
    <span class="znak ${esc(znak[1])}">${ikona(wybrany ? 'ptaszek' : znak[0])}</span>
    <span class="opis"><b>${esc(t.nazwa)}</b><small>${opis ? esc(opis) : '<span class="uwaga">Bez kategorii</span>'}${przelew ? '' : ', ' + kropka(konto) + esc(nazwaKonta)}${czesc && ', ' + esc(czesc)}${t.tagi ? ' ' + esc(tagiTxt(t)) : ''}</small></span>
    <strong${plus && !przelew ? ' class="k-majatek"' : ''}>${przelew ? '' : plus ? '+' : '−'}${kwotaTxt(t.kwota, konto?.waluta)}</strong></button>`;
}

/** Pyta tylko wtedy, gdy podobny wpis już jest. false: nie zapisuj. */
export function mimoPowtorki(nowy) {
  const t = powtorka(nowy, wiersze('TRANSAKCJE'));
  return !t || confirm(`Podobny wpis już jest: ${t.nazwa}, ${kwotaTxt(t.kwota, znajdz('KONTA', t.konto_id)?.waluta)}, ${nazwaDnia(t.data).toLowerCase()}, to samo konto. Zapisać jeszcze jeden?`);
}

/** Zapisuje nowe wpisy razem i pokazuje dymek z Cofnij. inne: zmiany w innych tabelach, zapisane i cofane razem z wpisem. tresc: własny napis w dymku. */
export async function dodajWpisy(pola, inne = [], tresc = '') {
  const dodano = new Date().toISOString();
  const zmiany = pola.map(({ id = crypto.randomUUID(), ...p }) => ({ tabela: 'TRANSAKCJE', id, pola: { ...p, status: 'zapisana', dodano }, gdyCofniete: { status: 'anulowana' } }));
  const { cofnij } = await zapisz(zeSplatami(zmiany, mapa('KONTA')).concat(inne));
  const [p] = pola, k = znajdz('KONTA', p.konto_id);
  komunikat(`${tresc || `Zapisano: ${p.nazwa}, ${kwotaTxt(p.kwota, k?.waluta)}`}${k?.data_salda && p.data <= k.data_salda ? '. Ten dzień jest już ujęty w saldzie konta, więc saldo się nie zmieni.' : ''}`, cofnij);
}

/** Anulowanie albo przywrócenie. Przelew i kieszonkowe zmieniają się zawsze po obu stronach. */
export async function ustawStatus(idy, status) {
  const wszystkie = new Set(idy);
  for (const id of idy) {
    const t = znajdz('TRANSAKCJE', id);
    if (!t.id_pary) continue;
    const d = druga(t);
    if (!d) throw new Error(`Wpis „${t.nazwa}” może zmienić tylko osoba, która widzi oba konta.`);
    wszystkie.add(d.id);
  }
  const { inne, uwaga } = poStatusie([...wszystkie].map(id => znajdz('TRANSAKCJE', id)), status, { transakcje: wiersze('TRANSAKCJE'), planowane: wiersze('PLANOWANE') });
  const { cofnij } = await zapisz([...[...wszystkie].map(id => ({ tabela: 'TRANSAKCJE', id, pola: { status } })), ...inne]);
  komunikat((status === 'anulowana' ? (idy.length > 1 ? 'Anulowano wpisy: ' + idy.length : 'Anulowano wpis') : 'Przywrócono wpis') + (uwaga && '. ' + uwaga), cofnij);
}

export function nazwaDnia(d) {
  if (d === dzien()) return 'Dziś';
  if (d === dzien(-1)) return 'Wczoraj';
  return new Date(d + 'T12:00').toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long', ...(d.slice(0, 4) === dzien().slice(0, 4) ? {} : { year: 'numeric' }) });
}
export const nazwaMiesiaca = m => new Date(m + '-01T12:00').toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' });
/** "grudzień 2026" dla pełnego miesiąca, inaczej "1–26 gru 2026". */
export const zakresTxt = ({ od, doDnia }) => od.endsWith('-01') && od.slice(0, 7) === doDnia.slice(0, 7) && dodajDni(doDnia, 1).endsWith('-01') ? nazwaMiesiaca(od.slice(0, 7))
  : new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(new Date(od + 'T12:00'), new Date(doDnia + 'T12:00'));
