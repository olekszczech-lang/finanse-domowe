// Serie z PLANOWANE: odstęp, koniec, zmiana w trakcie i zakres dat. Bez DOM i bez bazy.
import { grosze } from './pieniadze.js';
import { wystapienia, terminy, dodajDni } from './planowane.js';

/** Najdłuższy odstęp to 10 lat, więc w tym zasięgu zawsze widać następny termin. */
export const DALEKO = 3700;
const NAJWIECEJ = { tydzien: 99, miesiac: 99, rok: 10 };
const MIARY = { tydzien: ['tydzień', 'tygodnie', 'tygodni'], miesiac: ['miesiąc', 'miesiące', 'miesięcy'], rok: ['rok', 'lata', 'lat'] };
export const odmien = (co, n) => MIARY[co][n === 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 1 : 2];
/** [['tydzien', 'tygodnie'], …] odmienione do liczby, dla listy wyboru. */
export const miary = n => Object.keys(MIARY).map(co => [co, odmien(co, n)]);
export function odstepTxt({ powtarzanie: co, co_ile }) {
  const n = co_ile || 1;
  return !co ? 'Jednorazowo' : co === 'miesiac' && n === 3 ? 'Co kwartał' : co === 'miesiac' && n === 6 ? 'Co pół roku' : `Co ${n === 1 ? '' : n + ' '}${odmien(co, n)}`;
}
/** Seria, która miała koniec i nie ma już przed sobą żadnego terminu. */
export const skonczona = (p, dzis) => !!p.koniec && !terminy(p, p.koniec).some(t => t >= dzis);

const naTekst = g => (g / 100).toFixed(2).replace('.', ',');
/** Plan serii → teksty pól formularza. harmonogram() działa w drugą stronę. */
export const doPol = ({ kwota, termin, powtarzanie, co_ile, liczba_rat, koniec }) => ({ kwota: naTekst(kwota), data: termin, powtarzanie: powtarzanie || 'miesiac', co_ile: String(co_ile || 1),
  konczy: koniec ? 'dnia' : liczba_rat ? 'razy' : '', razy: String(liczba_rat || ''), koniec: koniec || '' });
/** Teksty z formularza → plan serii. Błąd, gdy coś jest wpisane źle. Puste `powtarzanie` to płatność jednorazowa. */
export function harmonogram({ kwota: tekst, data, powtarzanie, co_ile, konczy, razy, koniec }) {
  const kwota = grosze(tekst), n = Number(co_ile), ile = Number(razy);
  if (!(kwota > 0)) throw new Error('Wpisz kwotę większą od zera.');
  if (!/^\d{4}-\d\d-\d\d$/.test(data) || data < '2000') throw new Error('Wybierz termin.');
  if (!powtarzanie) return { kwota, termin: data, powtarzanie: null, co_ile: null, liczba_rat: null, koniec: null };
  if (!(Number.isInteger(n) && n > 0 && n <= NAJWIECEJ[powtarzanie])) throw new Error(`Odstęp to liczba od 1 do ${NAJWIECEJ[powtarzanie]}.`);
  if (konczy === 'razy' && !(Number.isInteger(ile) && ile > 0 && ile < 1000)) throw new Error('Liczba powtórzeń to liczba od 1 do 999.');
  if (konczy === 'dnia' && !(/^\d{4}-\d\d-\d\d$/.test(koniec) && koniec >= data)) throw new Error('Ostatni dzień nie może być wcześniejszy niż termin.');
  return { kwota, termin: data, powtarzanie, co_ile: n, liczba_rat: konczy === 'razy' ? ile : null, koniec: konczy === 'dnia' ? koniec : null };
}

/**
 * Co wolno zmienić. jak: 'cala' (nic nie zapłacono), 'dalej' (od terminu `w`, wcześniejsze zostają),
 * 'termin' (ruszona płatność jednorazowa `w`), 'opis' (nie ma już kolejnych terminów). nastepny: pierwszy termin od dziś.
 */
export function stanSerii(p, { wyjatki, transakcje, dzis }) {
  const lista = wystapienia([p], wyjatki, transakcje, dodajDni(dzis, DALEKO)).sort((a, b) => a.numer - b.numer), ruszony = lista.findLastIndex(w => w.ruszone);
  const nastepny = lista.find((w, i) => i > ruszony && w.termin >= dzis);
  if (ruszony < 0) return { jak: 'cala', nastepny };
  if (nastepny) return { jak: 'dalej', w: nastepny, nastepny };
  return !p.powtarzanie && lista[0].otwarte ? { jak: 'termin', w: lista[0] } : { jak: 'opis' };
}
/** Plan w postaci, w jakiej pokazuje go formularz. */
export const planSerii = (p, { jak, w }) => ({ kwota: jak === 'termin' ? w.kwota : p.kwota, termin: jak === 'termin' ? w.kiedy : jak === 'dalej' ? w.termin : p.termin, powtarzanie: p.powtarzanie || null, co_ile: p.powtarzanie ? p.co_ile || 1 : null,
  liczba_rat: p.powtarzanie && p.liczba_rat && !p.koniec ? p.liczba_rat - (jak === 'dalej' ? w.numer - 1 : 0) : null, koniec: p.koniec || null });

/** Pola, które muszą przejść do nowej serii, gdy zmiana dzieli starą. */
const POWIAZANIA = ['seria_id', 'konto_dziecka_id', 'konto_do_id', 'data_zakupu', 'splata_id', 'kredyt_id', 'subskrypcja', 'filar', 'cel_id', 'horyzont', 'tagi', 'opis', 'garaz_id', 'garaz_stan'];
export const nowaSeriaDoZapisu = pola => ({ tabela: 'PLANOWANE', pola: { ...pola, status: 'aktywna' }, gdyCofniete: { status: 'anulowana' } });
/** Zmiany dla dane.zapisz(). opis: nazwa, konto, kategoria itd. plan: z harmonogram() albo null. */
export function zmianySerii(p, opis, plan, dane) {
  const stan = stanSerii(p, dane), { jak, w } = stan, bylo = planSerii(p, stan), inny = plan && Object.keys(plan).some(k => plan[k] !== bylo[k]);
  if (inny && jak === 'dalej') {
    if (plan.termin < dane.dzis) throw new Error('Następny termin nie może być w przeszłości.');
    // Zapłacone i zaległe zostają w starej serii, a zmiana zaczyna nową.
    const powiazane = Object.fromEntries(POWIAZANIA.filter(k => p[k] != null).map(k => [k, p[k]]));
    return [{ tabela: 'PLANOWANE', id: p.id, pola: { koniec: dodajDni(w.termin, -1) } }, nowaSeriaDoZapisu({ ...powiazane, ...opis, ...plan, seria_id: p.seria_id || p.id })];
  }
  const zmiany = [{ tabela: 'PLANOWANE', id: p.id, pola: { ...opis, ...(jak === 'cala' ? plan : inny && jak === 'termin' ? { kwota: plan.kwota } : {}) } }];
  if (opis.konto_id !== p.konto_id) for (const x of dane.wyjatki) if (x.planowana_id === p.id && !(inny && x.termin === w?.termin)) zmiany.push({ tabela: 'PLANOWANE_WYJATKI', id: x.id, pola: { konto_id: opis.konto_id } });
  // Termin serii zostaje, bo po nim rozpoznaje się wpłaty.
  if (inny && jak === 'termin') zmiany.push({ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: p.id, termin: w.termin, konto_id: opis.konto_id, kwota: plan.kwota, przelozono_na: plan.termin === w.termin ? null : plan.termin }, gdyCofniete: { kwota: null, przelozono_na: null } });
  return zmiany;
}

/**
 * Część płatności idzie z drugiego konta. caly: od najbliższego terminu, którego nikt jeszcze nie ruszył; inaczej tylko termin `w`.
 * Druga część to osobna seria z tym samym `seria_id`, więc każdą płaci się i przekłada osobno.
 */
export function podzialNaKonta(w, { kwota, konto_id, caly }, dane) {
  const { p } = w, razem = caly ? p.kwota : w.zostalo;
  if (!(kwota > 0)) throw new Error('Wpisz, ile idzie z drugiego konta.');
  if (kwota >= razem) throw new Error('Ta część musi być mniejsza niż cała kwota.');
  if (!konto_id || konto_id === p.konto_id) throw new Error('Wybierz drugie konto.');
  const wspolne = Object.fromEntries(['nazwa', 'typ', 'kategoria_id', 'osoba_id', 'kredyt_id', 'subskrypcja', 'filar', 'cel_id', 'horyzont', 'tagi', 'opis'].filter(k => p[k] != null).map(k => [k, p[k]]));
  const druga = plan => nowaSeriaDoZapisu({ ...wspolne, ...plan, kwota, konto_id, seria_id: p.seria_id || p.id });
  if (!caly) return [{ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: p.id, termin: w.termin, konto_id: p.konto_id, kwota: w.kwota - kwota }, gdyCofniete: { kwota: null } }, druga({ termin: w.kiedy, powtarzanie: null, co_ile: null, liczba_rat: null, koniec: null })];
  const plan = planSerii(p, stanSerii(p, dane));
  return [...zmianySerii(p, { nazwa: p.nazwa, typ: p.typ, konto_id: p.konto_id, kategoria_id: p.kategoria_id ?? null, osoba_id: p.osoba_id ?? null }, { ...plan, kwota: p.kwota - kwota }, dane), druga(plan)];
}

/** Szybkie zakresy dat w Planowanych → { od, doDnia }. */
export function zakresPlanu(rodzaj, dzis) {
  const [r, m] = dzis.split('-').map(Number), pierwszy = n => new Date(Date.UTC(r, m - 1 + n, 1)).toISOString().slice(0, 10);
  const doKwartalu = 3 - (m - 1) % 3, [od, ile] = { miesiac: [0, 1], dwa: [0, 2], kwartal: [doKwartalu, 3] }[rodzaj];
  return { od: pierwszy(od), doDnia: dodajDni(pierwszy(od + ile), -1) };
}
