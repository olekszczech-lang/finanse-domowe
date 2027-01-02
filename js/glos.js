// Zdanie powiedziane przy dodawaniu transakcji → pola formularza. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
// Głosówka źle zrozumiana? Dopisz ją do tests/glos.test.js, popraw tutaj, a nowy sposób mówienia opisz w js/instrukcje.js (glos).
import { grosze, czyLiczySie } from './pieniadze.js';
import { dodajDni, ileDni } from './planowane.js';
import { uprosc, podpowiedz, poKolei, ustepuje } from './transakcje.js';

/** Co telefon słyszy zamiast nazwy. */
const PRZESLYSZENIA = [
  [/\b(?:ok(?:ej|ay)? ?x|o k x|o ?ka ?(?:iks|x)|okej iks)(?![\p{L}\d])/giu, 'OKX'],
  [/\b(?:baj ?bit|by bit|bay ?bit)/giu, 'Bybit'],
  [/\brewolut/giu, 'Revolut'],
  [/\ballegro ?p(?:ej|ay)(?![\p{L}\d])/giu, 'Allegro Pay'],
];
const LICZBY = { jeden: 1, jedna: 1, jedno: 1, dwa: 2, dwie: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, siedem: 7, osiem: 8, dziewiec: 9, dziesiec: 10, jedenascie: 11, dwanascie: 12, trzynascie: 13, czternascie: 14, pietnascie: 15, szesnascie: 16, siedemnascie: 17, osiemnascie: 18, dziewietnascie: 19, dwadziescia: 20, trzydziesci: 30, czterdziesci: 40, piecdziesiat: 50, szescdziesiat: 60, siedemdziesiat: 70, osiemdziesiat: 80, dziewiecdziesiat: 90, sto: 100, dwiescie: 200, trzysta: 300, czterysta: 400, piecset: 500, szescset: 600, siedemset: 700, osiemset: 800, dziewiecset: 900 };
const PIENIADZ = /^(zl|zlot|gr$|grosz|tys|pln|euro?$|dolar)/;
/** „trzynaście dwadzieścia siedem” → „13 27”. Jedna mała liczba bez „złotych” zostaje, bo bywa częścią nazwy. */
function cyframi(tekst) {
  const slowa = tekst.split(/\s+/), wynik = [];
  for (let i = 0; i < slowa.length;) {
    const liczby = [];
    let j = i, tysiac = false;
    for (; j < slowa.length; j++) {
      const u = uprosc(slowa[j]), n = LICZBY[u], obecna = liczby.at(-1);
      if (/^tysi(ac|ace|ecy)$/.test(u) && !tysiac && (liczby.length || !/\d$/.test(slowa[j - 1] ?? ''))) { if (liczby.length) liczby[liczby.length - 1] *= 1000; else liczby.push(1000); tysiac = true; continue; }
      if (!n) break;
      if (obecna && obecna % (n < 10 ? 10 : n < 100 ? 100 : 1000) === 0 && !(n < 10 && obecna % 100 === 10)) liczby[liczby.length - 1] += n;
      else liczby.push(n);
    }
    if (j > i && (j - i > 1 || liczby[0] >= 10 || PIENIADZ.test(uprosc(slowa[j])))) wynik.push(...liczby.map((n, k) => k && n < 10 ? '0' + n : n));
    else { j = i + 1; wynik.push(slowa[i]); }
    i = j;
  }
  return wynik.join(' ');
}

/** Rdzeń do porównywania odmienionych słów: Olek = Olka, Żabka = Żabce, Revolut = Revolucie. */
export function rdzen(slowo) {
  const s = uprosc(slowo).replace(/[^a-z0-9]/g, '');
  const r = s.length < 4 ? s : s.replace(/cie$/, 't').replace(/([^z])ce$/, '$1k').replace(/(iego|ego|owi|iem|em|ami|ach|ie|ia|ja|ji|je|a|e|i|o|u|y)$/, '').replace(/ek$/, 'k');
  return r.length < 2 ? s : r;
}
const rdzenie = tekst => uprosc(tekst).split(/[^a-z0-9]+/).filter(Boolean).map(rdzen);

const MIESIACE = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'wrzesnia', 'pazdziernika', 'listopada', 'grudnia'];
const DNI = ['niedziele', 'poniedzialek', 'wtorek', 'srode', 'czwartek', 'piatek', 'sobote'];
const WZGLEDNE = { dzis: 0, dzisiaj: 0, wczoraj: -1, przedwczoraj: -2, jutro: 1, pojutrze: 2 };
/** Dzień i miesiąc bez roku to najbliższy taki dzień, „w piątek” to ostatni piątek. */
function dataZ([, wzgledny, dzienTygodnia, d, m, rok], dzis) {
  if (wzgledny) return dodajDni(dzis, WZGLEDNE[wzgledny]);
  if (dzienTygodnia) return dodajDni(dzis, -((new Date(dzis + 'T12:00').getDay() - DNI.indexOf(dzienTygodnia) + 7) % 7));
  const wRoku = r => `${r}-${String(MIESIACE.indexOf(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`, r = Number(dzis.slice(0, 4));
  const daty = (rok ? [Number(rok)] : [r - 1, r, r + 1]).map(wRoku).filter(x => dodajDni(x, 0) === x); // 31 lutego nie istnieje
  return daty.sort((a, b) => Math.abs(ileDni(a, dzis)) - Math.abs(ileDni(b, dzis)))[0] || null;
}
const DATA = new RegExp(`(?<![a-z0-9])(?:(${Object.keys(WZGLEDNE).join('|')})|we? (?:ostatni[aey]? )?(${DNI.join('|')})|(?:dnia )?(\\d{1,2}) (${MIESIACE.join('|')})(?: (20\\d\\d)(?: roku?)?)?)(?![a-z0-9])`);

const ZLOTE = /(?<![a-z0-9.,])(\d{1,3}(?:[ .]\d{3})+|\d+)(?:[.,:](\d{1,2}))? ?(zl|zlot[a-z]*|pln|euro?|dolar[a-z]*|usd)(?![a-z])(?:,? (?:i )?(?:(\d{1,2}) ?gr[a-z]*|(\d\d)(?![\d.,:]|[a-z])))?/;
const GROSZE = /(?<![a-z0-9.,])(\d{1,2}) ?gr(?:osz[a-z]*)?(?![a-z])/;
const LICZBA = /(?<![a-z0-9.,:])(?:(\d{1,3}(?:[ .]\d{3})+|\d+)[.,:](\d{1,2})|(\d{1,3}(?: \d{3})+)|(\d+) (\d\d)|(\d+))(?![a-z0-9]|[.,:]\d)/g;

const RODZAJE = [
  ['przelew', /^(przelew|przelej|przela[lc]|przeksiegu|przeksiegow|przenies|przenios|przesun|przerzu|zasil)/],
  ['pozyczka', /^pozycz/],
  ['oddaje', /^(oddal[ae]?m$|zwrocil[ae]?m$|oddaj|oddac)/],
  ['oddane', /^(oddal|zwrocil)/],
  ['wydatek', /^(wydatek|wydatki|wydal|kupil|zaplaci|platnosc|koszt|zakup$)/],
  ['przychod', /^(przychod|wplyw|dostal|otrzymal|zarobil)/],
];
const PRZED_KONTEM = new Set(['konto', 'konta', 'kontem', 'koncie', 'karta', 'karty', 'karte', 'portfel', 'portfela', 'moje', 'mojego', 'swoje', 'swojego']);
const BEZ_TRESCI = new Set([...PRZED_KONTEM, 'za', 'w', 'we', 'na', 'z', 'ze', 'do', 'i', 'a', 'o', 'od', 'kwota', 'kwote', 'kwocie', 'kwoty', 'mi', 'sobie', 'ode', 'mnie', 'to', 'dodaj', 'zapisz']);
const OGOLNE = new Set(['karta', 'konto', 'portfel'].map(rdzen));

/**
 * Zwraca { rodzaj, tryb, kwota: tekst, nazwa, data, konto_id, na_id, kategoria_id, osoba_id, uwagi: [] }. Czego nie ma w zdaniu, to null albo pusty tekst.
 * dane: { konta, osoby, transakcje, kategorie: Map, dzis }.
 */
export function rozpoznaj(tekst, { konta, osoby, transakcje, kategorie, dzis }) {
  const uwagi = [], w = { rodzaj: 'wydatek', tryb: 'domyslny', kwota: '', nazwa: '', data: null, konto_id: null, na_id: null, kategoria_id: null, osoba_id: null, uwagi };
  let t = tekst.normalize('NFC').replace(/\s+/g, ' ').trim();
  for (const [zle, dobrze] of PRZESLYSZENIA) t = t.replace(zle, dobrze);
  t = cyframi(t);
  // uprosc zachowuje długość, więc miejsce znalezione bez polskich znaków jest tym samym miejscem w oryginale. „|” nie pozwala połączyć słów z obu stron wycięcia.
  const wytnij = m => { t = t.slice(0, m.index) + ' | ' + t.slice(m.index + m[0].length); };

  const d = DATA.exec(uprosc(t));
  if (d) {
    wytnij(d);
    w.data = dataZ(d, dzis);
    if (!w.data) uwagi.push('Nie ma takiego dnia w kalendarzu.');
  }

  t = t.replace(/(\d+)(?:[.,](\d))? ?ty[sś][\p{L}.]*(?: (\d{1,3})(?![\d.,:]))?/giu, (_, a, b, c) => Number(a) * 1000 + Number(b || 0) * 100 + Number(c || 0));
  const zl = ZLOTE.exec(uprosc(t)), gr = !zl && GROSZE.exec(uprosc(t));
  let obca = null;
  if (zl) {
    wytnij(zl);
    const reszta = zl[2] ?? (zl[4]?.padStart(2, '0') || zl[5]);
    w.kwota = zl[1].replace(/[ .]/g, '') + (reszta ? ',' + reszta : '');
    obca = /^eur/.test(zl[3]) ? 'EUR' : /^(dolar|usd)/.test(zl[3]) ? 'USD' : 'PLN';
  } else if (gr) { wytnij(gr); w.kwota = '0,' + gr[1].padStart(2, '0'); }
  else {
    const liczby = [...uprosc(t).matchAll(LICZBA)];
    if (liczby.length > 1) uwagi.push(`Słychać kilka liczb: ${liczby.map(m => m[0]).join(' i ')}. Powiedz „złotych” po właściwej.`);
    else if (liczby.length) {
      const [[, a, b, tysiace, c, e, sama]] = liczby;
      wytnij(liczby[0]);
      w.kwota = (a || tysiace || c || sama).replace(/[ .]/g, '') + (b || e ? ',' + (b || e) : '');
    }
  }
  if (w.kwota && !(grosze(w.kwota) > 0)) w.kwota = '';

  const slowa = t.split(' ').map(o => o === '|' ? { u: '|', uzyte: true } : { o: o.replace(/^[^\p{L}\d]+|[^\p{L}\d]+$/gu, ''), u: uprosc(o).replace(/[^a-z0-9]/g, ''), r: rdzen(o) }).filter(s => s.u);
  const wolne = (od, ile) => { const l = slowa.slice(od, od + ile); return l.length === ile && l.every(s => !s.uzyte) ? l : null; };

  // Kategoria: najdłuższy ciąg słów po „kategoria”, którego wszystkie słowa są w nazwie jednej kategorii.
  const listaKat = [...kategorie.values()].filter(k => !k.ukryta && !kategorie.get(k.rodzic_id)?.ukryta).map(k => ({ k, r: rdzenie(k.nazwa) }));
  for (const [i, s] of slowa.entries()) {
    if (!/^(pod)?kategori/.test(s.u)) continue;
    s.uzyte = true;
    for (let ile = 6; ile; ile--) {
      const l = wolne(i + 1, ile);
      if (!l || (ile > 1 && BEZ_TRESCI.has(l.at(-1).u))) continue;
      const pasuje = listaKat.filter(x => l.every(y => x.r.includes(y.r)) && !l.every(y => BEZ_TRESCI.has(y.u))).sort((a, b) => a.r.length - b.r.length || !!a.k.rodzic_id - !!b.k.rodzic_id)[0];
      if (!pasuje) continue;
      w.kategoria_id = pasuje.k.id;
      for (const y of l) y.uzyte = true;
      break;
    }
    if (!w.kategoria_id) uwagi.push(`Nie ma takiej kategorii${slowa[i + 1]?.o ? `: ${slowa[i + 1].o}` : ''}.`);
  }
  const grupa = k => (k?.rodzic_id ? kategorie.get(k.rodzic_id) : k)?.grupa;

  let rodzaj = null;
  for (const s of slowa) {
    if (s.uzyte) continue;
    rodzaj = RODZAJE.find(([, wzor]) => wzor.test(s.u))?.[0];
    if (rodzaj) { s.uzyte = true; break; }
  }

  // Konta. Samo „kartą” albo samo imię osoby to jeszcze nie konto, chyba że mowa o przelewie albo przed imieniem jest „konto” lub „portfel”.
  const znaneKonta = konta.map(k => ({ k, r: rdzenie(k.nazwa) })), imiona = new Set(osoby.flatMap(o => rdzenie(o.nazwa)));
  const trafione = [];
  for (let i = 0; i < slowa.length; i++) {
    let kandydaci = [], ile = 0;
    for (const x of znaneKonta) {
      const zostalo = [...x.r];
      let n = 0;
      for (; slowa[i + n] && !slowa[i + n].uzyte && zostalo.includes(slowa[i + n].r); n++) zostalo.splice(zostalo.indexOf(slowa[i + n].r), 1);
      if (n && n >= ile) { if (n > ile) kandydaci = []; ile = n; kandydaci.push({ ...x, cale: !zostalo.length }); }
    }
    if (!ile) continue;
    let od = i;
    while (od && !slowa[od - 1].uzyte && PRZED_KONTEM.has(slowa[od - 1].u)) od--;
    const przyimek = od && !slowa[od - 1].uzyte ? slowa[od - 1].u : '', rola = /^(z|ze|od|spod)$/.test(przyimek) ? 'z' : /^(na|do)$/.test(przyimek) ? 'na' : '';
    const ciag = slowa.slice(i, i + ile), jedyne = kandydaci.length === 1 && kandydaci[0].cale;
    if (!jedyne && ciag.every(s => OGOLNE.has(s.r))) continue;
    if (od === i && ciag.every(s => OGOLNE.has(s.r) || imiona.has(s.r)) && !ciag.some(s => OGOLNE.has(s.r)) && !(rodzaj === 'przelew' && rola)) continue;
    kandydaci = kandydaci.filter(x => !kandydaci.some(y => y !== x && ustepuje(x.k, y.k)));
    if (kandydaci.length > 1 && kandydaci.some(x => x.cale)) kandydaci = kandydaci.filter(x => x.cale);
    for (const s of slowa.slice(rola ? od - 1 : od, i + ile)) s.uzyte = true;
    trafione.push({ rola, id: kandydaci.length === 1 ? kandydaci[0].k.id : null });
    if (kandydaci.length > 1) uwagi.push(`Pasuje kilka kont: ${kandydaci.map(x => x.k.nazwa).join(', ')}.`);
    i += ile - 1;
  }
  if (!rodzaj && trafione.some(x => x.rola === 'z') && trafione.some(x => x.rola === 'na')) rodzaj = 'przelew';

  if (rodzaj === 'przelew') {
    w.rodzaj = 'przelew';
    const z = trafione.find(x => x.rola === 'z') || trafione.find(x => !x.rola), na = trafione.find(x => x !== z && x.rola === 'na') || trafione.find(x => x !== z && !x.rola);
    w.konto_id = z?.id ?? null;
    w.na_id = na?.id ?? null;
    if (w.na_id && w.na_id === w.konto_id) { w.na_id = null; uwagi.push('Oba konta przelewu są takie same.'); }
    w.kategoria_id = null;
    for (const s of slowa) if (/^wlasn/.test(s.u)) s.uzyte = true;
  } else w.konto_id = trafione[0]?.id ?? null;

  // Pożyczki: osoba z rozliczeń w dowolnej odmianie. Bez słowa o pożyczaniu wystarczy „dla” przed imieniem.
  if (rodzaj !== 'przelew') {
    const pozycza = ['pozyczka', 'oddaje', 'oddane'].includes(rodzaj);
    for (const [i, s] of slowa.entries()) {
      const o = !s.uzyte && (pozycza || (slowa[i - 1]?.u === 'dla' && rodzaj !== 'przychod')) && osoby.find(x => x.rola === 'rozliczenia' && rdzenie(x.nazwa)[0] === s.r);
      if (!o) continue;
      w.osoba_id = o.id;
      if (pozycza) { s.uzyte = true; s.od = /^(od|ode)$/.test(slowa[i - 1]?.u ?? ''); if (/^(od|ode|dla)$/.test(slowa[i - 1]?.u ?? '')) slowa[i - 1].uzyte = true; }
      break;
    }
    const mi = slowa.some(s => s.u === 'mi');
    if (rodzaj === 'pozyczka') [w.tryb, w.rodzaj] = mi || slowa.some(s => s.od) ? ['winien', 'przychod'] : ['pozyczyl', 'wydatek'];
    else if (pozycza) [w.tryb, w.rodzaj] = rodzaj === 'oddane' || mi ? ['pozyczyl', 'przychod'] : ['winien', 'wydatek'];
    else if (w.osoba_id) w.tryb = 'pozyczyl';
    else if (rodzaj) w.rodzaj = rodzaj;
    else if (w.kategoria_id) w.rodzaj = grupa(kategorie.get(w.kategoria_id)) === 'przychod' ? 'przychod' : 'wydatek';
  }

  const nazwa = slowa.filter(s => !s.uzyte);
  while (nazwa.length && BEZ_TRESCI.has(nazwa[0].u)) nazwa.shift();
  while (nazwa.length && BEZ_TRESCI.has(nazwa.at(-1).u)) nazwa.pop();
  const powiedziana = nazwa.map(s => s.o).join(' '), klucz = rdzenie(powiedziana).join(' ');
  // „w Żabce” zapisujemy tak, jak nazywa się ten sklep w dotychczasowych wpisach.
  const znana = klucz && transakcje.filter(x => x.nazwa && czyLiczySie(x) && rdzenie(x.nazwa).join(' ') === klucz).sort(poKolei)[0];
  w.nazwa = znana?.nazwa || (powiedziana && powiedziana[0].toUpperCase() + powiedziana.slice(1));

  if (!rodzaj && !w.osoba_id && !w.kategoria_id && !podpowiedz(w.nazwa, 'wydatek', transakcje, kategorie) && podpowiedz(w.nazwa, 'przychod', transakcje, kategorie)) w.rodzaj = 'przychod';
  if (w.kategoria_id && w.rodzaj !== 'przelew' && (grupa(kategorie.get(w.kategoria_id)) === 'przychod') !== (w.rodzaj === 'przychod')) {
    uwagi.push(`Kategoria ${kategorie.get(w.kategoria_id).nazwa} nie pasuje do ${w.rodzaj === 'przychod' ? 'przychodu' : 'wydatku'}.`);
    w.kategoria_id = null;
  }
  // Przyszły wydatek albo wpływ trafia do planu, tak jak po wybraniu „Nadchodzące”.
  if (w.data > dzis && w.rodzaj !== 'przelew' && w.tryb === 'domyslny') w.tryb = 'nadchodzace';
  w.waluta = obca;
  return w;
}
