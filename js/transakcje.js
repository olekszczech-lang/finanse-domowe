// Rozpoznawanie wpisu i porządek na liście. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
import { czyLiczySie, kierunek } from './pieniadze.js';
import { ileDni, dodajDni } from './planowane.js';

export const uprosc = t => String(t ?? '').toLowerCase().replaceAll('ł', 'l').normalize('NFD').replace(/\p{M}/gu, '').trim();
const slowa = t => uprosc(t).split(/[^a-z0-9]+/).filter(Boolean);

/** Podkategorie na kaucję za butelki, zapłaconą i oddaną. Zakłada je `zalozKaucje`, a zwrotu szuka po nazwie, bo można go założyć samemu. */
export const KAUCJE = [{ id: 'kat-spozywcze-kaucje', rodzic_id: 'kat-spozywcze', nazwa: 'Kaucje' }, { id: 'kat-inny-dochod-zwrot-za-zakupy', rodzic_id: 'kat-inny-dochod', nazwa: 'Zwrot za zakupy' }];
export const TAG_KAUCJI = 'kaucja';
/** Kategoria zwrotów: najpierw dokładna nazwa, potem np. „Zwrot za zakupy/pożyczki”. */
export const kategoriaZwrotu = lista => {
  const nazwa = uprosc(KAUCJE[1].nazwa);
  return lista.find(k => uprosc(k.nazwa) === nazwa) || lista.find(k => uprosc(k.nazwa).startsWith(nazwa));
};
/** Wpis z kaucją. Kategoria „Zwrot za kaucje” jest z wersji przed 0.58.3. */
export const czyKaucja = t => [KAUCJE[0].id, 'kat-inny-dochod-zwrot-za-kaucje'].includes(t.kategoria_id) || !!t.tagi?.split(',').includes(TAG_KAUCJI) || t.typ === 'przychod' && !!tagZNazwy(t.nazwa);
// id kategorii z pliku startowego → początki słów. Krótkie słowa (do 4 liter) muszą pasować w całości.
const SLOWNIK = {
  [KAUCJE[0].id]: 'kaucj',
  [KAUCJE[1].id]: 'kaucj butelkomat',
  'kat-spozywcze': 'biedron lidl zabka auchan kaufland carrefour netto dino aldi lewiatan stokrotk intermarche piekarni warzywniak spozywcz transgourmet zakupy',
  'kat-auto-i-transport': 'paliw orlen shell circle moya benzyn parking myjni mechanik wulkaniz autostrad amic mobilet bp carpark',
  'kat-auto-i-transport-komunikacja-miejska': 'bilet mpk ztm uber bolt taxi jakdojade tramwaj autobus',
  'kat-zdrowie-apteka-i-suplementy': 'aptek leki suplement gemini',
  'kat-zdrowie-lekarze-i-zabiegi': 'lekarz dentyst stomatolog badani wizyta szpital',
  'kat-dzieci-i-edukacja': 'przedszkol szkola szkoly podreczni stolowk smyk',
  'kat-chemia-i-kosmetyki': 'rossmann hebe pepco drogeri',
  'kat-odziez-i-obuwie': 'buty ubrani ubrania odziez spodnie kurtk reserved zalando ccc sinsay mohito primark eobuwie modivo',
  'kat-zwierzeta': 'karma weteryna',
  'kat-mieszkanie-i-rachunki-prad': 'prad tauron enea energa',
  'kat-mieszkanie-i-rachunki-czynsz': 'czynsz',
  'kat-mieszkanie-i-rachunki-internet-i-telefon': 'internet telefon orange play plus',
  'kat-jedzenie-na-miescie-i-przekaski': 'kawa kawiarni restaurac pizza pizzeri kebab obiad lody kfc sushi burger mcdonald cukierni glovo',
  'kat-rozrywka-sport-subskrypcje': 'kino teatr koncert basen silowni',
  'kat-rozrywka-sport-subskrypcje-oprogramowanie-i-subskrypcje': 'netflix spotify youtube disney google icloud storytel anthropic claude openai',
  'kat-zakupy-osobiste-i-hobby': 'allegro amazon temu aliexpress vinted empik',
  'kat-dom-i-wyposazenie': 'ikea castorama leroy jysk obi action tedi',
  'kat-podroze': 'hotel booking airbnb nocleg',
  'kat-prezenty-i-uroczystosci': 'prezent urodzin kwiaty kwiaciarni',
  'kat-wynagrodzenie': 'wyplat wynagrodz pensja premia',
  'kat-swiadczenia': '800 zasilek swiadczen',
};
const pasuje = (slowo, wzor) => wzor.length < 5 ? slowo === wzor : slowo.startsWith(wzor);

/** Kategoria, którą można dziś wybrać: ukryta podkategoria ustępuje głównej, a ukryta główna i zły kierunek dają null. */
function widoczna(id, rodzaj, kategorie) {
  const k = kategorie.get(id), r = k?.rodzic_id ? kategorie.get(k.rodzic_id) : k;
  if (!r || r.ukryta || (r.grupa === 'przychod') !== (rodzaj === 'przychod')) return null;
  return k.ukryta ? r.id : k.id;
}
/** Kategorie używane dotąd z tą nazwą, od ostatnio wybranej. Kaucja to dodatek do zakupów, więc nie jest kategorią sklepu. */
export function wczesniejszeKategorie(nazwa, rodzaj, transakcje, kategorie) {
  const cel = uprosc(nazwa);
  return !cel ? [] : [...new Set(transakcje.filter(t => t.kategoria_id && !czyKaucja(t) && czyLiczySie(t) && uprosc(t.nazwa) === cel).sort(poKolei).map(t => widoczna(t.kategoria_id, rodzaj, kategorie)).filter(Boolean))];
}

/** Id kategorii dla nazwy albo null. Najpierw to, co ostatnio wybrano dla tej nazwy, potem słownik i nazwy kategorii. */
export function podpowiedz(nazwa, rodzaj, transakcje, kategorie) {
  const mozna = id => widoczna(id, rodzaj, kategorie), sl = slowa(nazwa);
  if (!sl.length) return null;
  const [ostatnia] = wczesniejszeKategorie(nazwa, rodzaj, transakcje, kategorie);
  if (ostatnia) return ostatnia;
  for (const [klucz, wzory] of Object.entries(SLOWNIK)) {
    if (!wzory.split(' ').some(w => sl.some(s => pasuje(s, w)))) continue;
    const id = klucz === KAUCJE[1].id ? kategoriaZwrotu([...kategorie.values()].filter(k => mozna(k.id) === k.id))?.id : klucz;
    if (mozna(id)) return mozna(id);
  }
  for (const k of kategorie.values())
    if (mozna(k.id) && slowa(k.nazwa).some(w => w.length > 3 && sl.includes(w))) return mozna(k.id);
  return null;
}

/** "Wakacje, #praca, wakacje" → "wakacje,praca"; null, gdy nie ma żadnego. */
export const czytajTagi = tekst => [...new Set(String(tekst ?? '').toLowerCase().split(',').map(t => t.trim().replace(/^#+\s*/, '').replace(/\s+/g, ' ')).filter(Boolean))].join(',') || null;
/** Używane tagi, od najczęstszego. */
export function uzywaneTagi(transakcje, ile = 10) {
  const m = new Map();
  for (const t of transakcje) if (t.tagi && czyLiczySie(t)) for (const n of t.tagi.split(',')) m.set(n, (m.get(n) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).slice(0, ile).map(([n]) => n);
}

/** Od najnowszych. `dodano` rozstrzyga kolejność w obrębie dnia. */
export const poKolei = (a, b) => (b.data || '').localeCompare(a.data || '') || (b.dodano || '').localeCompare(a.dodano || '');

/** Wpis „Korekta salda” na różnicę między prawdziwym saldem a obecnym. Typ przelewu bez pary zostawia go poza budżetem, a `korekta` odróżnia od przelewu. */
export const korektaSalda = (konto_id, roznica, data) => ({ typ: roznica < 0 ? 'przelew-wyplyw' : 'przelew-wplyw', korekta: true, konto_id, kwota: Math.abs(roznica), data, nazwa: 'Korekta salda' });

/** Przelew, kieszonkowe i zakup dziecka to dwa wiersze. Na liście zostaje strona rodzica, a druga tylko wtedy, gdy pierwszej na niej nie ma. */
export function bezDrugiejStrony(lista) {
  const ranga = t => kierunek(t.typ) > 0 ? 2 : t.typ === 'wydatek' ? 1 : 0, pierwsza = new Map();
  for (const t of lista) if (t.id_pary) pierwsza.set(t.id_pary, Math.min(ranga(t), pierwsza.get(t.id_pary) ?? 2));
  return lista.filter(t => !t.id_pary || ranga(t) === pierwsza.get(t.id_pary));
}

const NA_POCZATEK = ['Biedronka', 'Paliwo', 'Kawa', 'Apteka', 'Allegro'];
/** Najczęstsze zakupy od dnia `od`: [{ nazwa, kategoria_id, konto_id }]. Dopóki jest ich mało, dopełniają je przykłady. */
export function czeste(transakcje, od, ile = 8) {
  const m = new Map();
  for (const t of [...transakcje].sort(poKolei)) {
    if (t.typ !== 'wydatek' || !czyLiczySie(t) || t.planowana_id || !t.nazwa || t.data < od) continue;
    const k = uprosc(t.nazwa), w = m.get(k);
    if (w) w.razy++; else m.set(k, { razy: 1, nazwa: t.nazwa, kategoria_id: t.kategoria_id, konto_id: t.konto_id });
  }
  for (const nazwa of NA_POCZATEK) if (m.size < NA_POCZATEK.length && !m.has(uprosc(nazwa))) m.set(uprosc(nazwa), { razy: 0, nazwa });
  return [...m.values()].sort((a, b) => b.razy - a.razy).slice(0, ile);
}

/** Nazwy z przeszłych wpisów podanych typów, w których fraza zaczyna nazwę albo któreś słowo: [{ nazwa, konto_id }]. Najpierw początek nazwy, potem najczęstsze. */
export function podpowiedziNazw(fraza, typy, transakcje, ile = 8) {
  const f = uprosc(fraza), m = new Map();
  if (!f) return [];
  for (const t of transakcje) {
    if (!t.nazwa || !typy.includes(t.typ) || !czyLiczySie(t)) continue;
    const k = uprosc(t.nazwa), w = m.get(k);
    if (w) { w.razy++; if (poKolei(t, w.t) < 0) w.t = t; }
    else if (k.startsWith(f) || slowa(k).some(s => s.startsWith(f))) m.set(k, { razy: 1, od: k.startsWith(f) ? 0 : 1, t });
  }
  return [...m.values()].sort((a, b) => a.od - b.od || b.razy - a.razy || poKolei(a.t, b.t)).slice(0, ile).map(({ t }) => ({ nazwa: t.nazwa, konto_id: t.konto_id }));
}

const KWOTA = /(?<![\p{L}\d.,])(\+?)\s*(\d{1,3}(?:[ .\u00a0]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*(?:zł|zl|pln))?(?![\p{L}\d]|[.,]\d)/giu;
/** Wspólne słowo należy do konta, z którego idą wydatki: nie do oszczędności, a z pary główne i subkonto do tego, które jest do wydania (w OKX to Pay). */
export const ustepuje = (i, k) => i.nadrzedne_id === k.id ? k.do_wydania : i.id === k.nadrzedne_id ? !i.do_wydania : i.oszczednosci && !k.oszczednosci;
/**
 * "biedronka 84,20 revolut" → { kwota: tekst, rodzaj, nazwa, konto_id, osoba_id }.
 * Kwotą jest ostatnia liczba, plus przed nią oznacza przychód, "dla mamy" osobę z rozliczeń.
 */
export function rozbierz(tekst, konta, osoby) {
  const m = [...tekst.matchAll(KWOTA)].at(-1);
  let reszta = m ? tekst.slice(0, m.index) + ' ' + tekst.slice(m.index + m[0].length) : tekst;
  const dla = slowa(reszta.match(/(?:^|\s)dla\s+(\S+)/i)?.[1])[0];
  const osoba = dla && osoby.find(o => o.rola === 'rozliczenia' && uprosc(o.nazwa).length > 2 && dla.startsWith(uprosc(o.nazwa).slice(0, 3)));
  // Konto rozpoznajemy po słowie, które ma tylko ono. Imiona pomijamy, bo prezent dla kogoś to nie zakup z jego portfela.
  const pomin = new Set(['karta', 'konto', 'portfel', ...osoby.flatMap(o => slowa(o.nazwa))]);
  const wlasne = k => slowa(k.nazwa).filter(s => s.length > 2 && !pomin.has(s) && !konta.some(i => i !== k && !ustepuje(i, k) && slowa(i.nazwa).includes(s)));
  const konto = konta.find(k => wlasne(k).some(s => slowa(reszta).includes(s)));
  if (konto) reszta = reszta.split(/\s+/).filter(s => !wlasne(konto).includes(slowa(s)[0])).join(' ');
  const nazwa = reszta.replace(/\s+/g, ' ').replace(/^[\s,;+-]+|[\s,;+-]+$/g, '');
  return { kwota: m?.[2] ?? '', rodzaj: m?.[1] ? 'przychod' : 'wydatek', nazwa: nazwa && nazwa[0].toUpperCase() + nazwa.slice(1), konto_id: konto?.id ?? null, osoba_id: osoba?.id ?? null };
}

/** "84" znajduje 84,00 i 84,20, a "84,2" tylko 84,20–84,29. */
export function pasujeKwota(tekst, kwota) {
  const t = String(tekst).replace(/\s|zł/gi, '').replace('.', ','), k = (kwota / 100).toFixed(2).replace('.', ',');
  return /^\d+(,\d{0,2})?$/.test(t) && (t.includes(',') ? k.startsWith(t) : k.split(',')[0] === t);
}

/** Zapisany już wpis z tą samą kwotą, typem i kontem, najwyżej 2 dni wcześniej albo później. */
export const powtorka = (nowy, transakcje) => transakcje.find(t => czyLiczySie(t) && t.kwota === nowy.kwota && t.konto_id === nowy.konto_id && t.typ === nowy.typ && Math.abs(ileDni(t.data, nowy.data)) <= 2);

/** Lista do Excela: średnik, przecinek dziesiętny i znak przy kwocie. nazwa(tabela, id) → tekst; para(t) → druga strona przelewu. */
export function transakcjeCsv(lista, { nazwa, waluta, para, rodzaj }) {
  const pole = p => { const t = String(p ?? ''); return `"${(/^[=+@\t\r]|^-(?![\d,]+$)/.test(t) ? "'" + t : t).replaceAll('"', '""')}"`; }; // Excel uruchomiłby tekst zaczynający się od =
  const wiersze = lista.map(t => [t.data, rodzaj(t), t.nazwa, (kierunek(t.typ) * t.kwota / 100).toFixed(2).replace('.', ','), waluta(t), nazwa('KONTA', t.konto_id), nazwa('KONTA', para(t)?.konto_id), nazwa('KATEGORIE', t.kategoria_id), nazwa('OSOBY', t.osoba_id), t.tagi, t.opis]);
  return '\ufeff' + [['Data', 'Rodzaj', 'Nazwa', 'Kwota', 'Waluta', 'Konto', 'Drugie konto', 'Kategoria', 'Osoba', 'Tagi', 'Notatka'], ...wiersze].map(w => w.map(pole).join(';')).join('\r\n');
}

/** Wpisy z tej samej płatności, razem z `t`. Bank pokazuje je jako jedną operację, więc import porównuje ich sumę. */
export const czesciPlatnosci = (t, transakcje) => t.platnosc_id && czyLiczySie(t) ? transakcje.filter(x => x.platnosc_id === t.platnosc_id && x.konto_id === t.konto_id && czyLiczySie(x)) : [];

/** Pary [wpis, pola] dla pozostałych części: idą za kontem i datą, bo inaczej ich suma nie zgodziłaby się z bankiem i import dodałby ją drugi raz. */
export function resztaPlatnosci(t, { konto_id, data }, transakcje) {
  if (t.splata_id) return []; // zakup odroczony ma własną spłatę w planie
  return czesciPlatnosci(t, transakcje).filter(x => x.id !== t.id)
    .flatMap(x => [[x, { konto_id, data }], ...transakcje.filter(d => x.id_pary && d.id_pary === x.id_pary && d.id !== x.id).map(d => [d, { data }])]);
}

/** Czy wczytany wyciąg obejmuje dzień wpisu z paragonu, a mimo to nie ma w nim takiej operacji. Bank księguje do 3 dni później, więc wyciąg musi sięgać dalej. */
export function pozaWyciagiem(t, transakcje) {
  if (!t.platnosc_id?.startsWith('paragon:') || t.odcisk || !czyLiczySie(t)) return false;
  const jest = (od, do_) => transakcje.some(x => x.odcisk && x.konto_id === t.konto_id && x.data >= dodajDni(t.data, od) && x.data <= dodajDni(t.data, do_));
  return jest(-7, 0) && jest(3, 10);
}

/** Kategoria kaucji: zapłacona to koszt, oddana w sklepie to wpływ. */
export const kaucja = (znak, kategorie) => podpowiedz('kaucja', znak < 0 ? 'wydatek' : 'przychod', [], kategorie);
/** Tag wpisu o nazwie „Kaucja” albo „Butelkomat”, a dla innych null. */
export const tagZNazwy = nazwa => slowa(nazwa).some(s => SLOWNIK[KAUCJE[1].id].split(' ').some(w => pasuje(s, w))) ? TAG_KAUCJI : null;
