// Wydatki i plan w wybranym okresie, podzielone na słupki wykresu. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
import { czyLiczySie, ruch } from './pieniadze.js';
import { zalicz, sasiedni, dziecka, naZlote } from './budzet.js';
import { dodajDni, ileDni, czyWplyw } from './planowane.js';
import { uprosc } from './transakcje.js';

const nrMiesiaca = d => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1;
const zaMiesiac = (d, o) => sasiedni(d.slice(0, 7), o) + '-01';

/** Taki sam okres wcześniej: 1–26 grudnia → 1–26 listopada. miesiace: o ile się cofnąć, gdy nie o długość okresu. */
export function poprzedni({ od, doDnia }, miesiace = nrMiesiaca(doDnia) - nrMiesiaca(od) + 1) {
  if (!od.endsWith('-01')) return { od: dodajDni(od, -ileDni(od, doDnia) - 1), doDnia: dodajDni(od, -1) };
  const koniec = zaMiesiac(doDnia, -miesiace), ostatni = dodajDni(zaMiesiac(koniec, 1), -1), tenDzien = koniec.slice(0, 7) + doDnia.slice(7);
  return { od: zaMiesiac(od, -miesiace), doDnia: dodajDni(doDnia, 1).endsWith('-01') || tenDzien > ostatni ? ostatni : tenDzien };
}

const KROKI = {
  dzien: [d => d, d => dodajDni(d, 1)],
  tydzien: [d => dodajDni(d, -(new Date(d).getUTCDay() + 6) % 7), d => dodajDni(d, 7)],
  miesiac: [d => zaMiesiac(d, 0), d => zaMiesiac(d, 1)],
  kwartal: [d => zaMiesiac(d, -(nrMiesiaca(d) % 3)), d => zaMiesiac(d, 3)],
};
/** Dni do miesiąca, tygodnie do kwartału, miesiące do dwóch lat, dalej kwartały. */
export function dobierzKrok({ od, doDnia }) {
  const dni = ileDni(od, doDnia) + 1;
  return dni <= 31 ? 'dzien' : dni <= 92 ? 'tydzien' : dni <= 731 ? 'miesiac' : 'kwartal';
}
/** Kolejne odcinki okresu: [{ od, doDnia }]. Pierwszy i ostatni są przycięte do okresu. */
export function odcinki({ od, doDnia }, krok) {
  const [poczatek, nastepny] = KROKI[krok], lista = [];
  for (let d = poczatek(od); d <= doDnia; d = nastepny(d)) {
    const koniec = dodajDni(nastepny(d), -1);
    lista.push({ od: d < od ? od : d, doDnia: koniec > doDnia ? doDnia : koniec });
  }
  return lista;
}

const POZYCZKI = /^(pozyczka|splata)/;
/**
 * Przepływy okresu według tych samych zasad co budżet. dane: { transakcje, kategorie, konta, osoby, kursy }. Wpływ liczy się w dniu, w którym przyszedł, także gdy budżet liczy go na następny miesiąc.
 * strony.wydatki i strony.wplywy: { kategorie: Map(id → { kwota, slupki: [kwota], pod: Map(id podkategorii | '' → kwota), wpisy }), nazwy }.
 * pozyczki: oddane i pożyczone Tobie minus Twoje pożyczki i spłaty (bez rat z planu, bo te są w wydatkach). wynik: o ile przybyło po wszystkim.
 */
export function analiza(okres, { transakcje, ...reszta }, krok = dobierzKrok(okres)) {
  const strona = () => ({ kategorie: new Map(), nazwy: new Map() });
  const w = { krok, wydatki: 0, wplywy: 0, odlozone: 0, pozyczki: 0, dlaInnych: 0, inneWaluty: 0, strony: { wydatki: strona(), wplywy: strona() },
    slupki: odcinki(okres, krok).map(o => ({ ...o, wplywy: 0, wydatki: 0, potrzeby: 0, zachcianki: 0, bez: 0, odlozone: 0, pozyczki: 0 })) };
  for (const t of transakcje) {
    if (t.data < okres.od || t.data > okres.doDnia) continue;
    const p = zalicz(t, reszta), i = w.slupki.findIndex(s => t.data <= s.doDnia), s = w.slupki[i], dodaj = (pole, kwota) => { w[pole] += kwota; s[pole] += kwota; };
    if (!p) {
      if (!POZYCZKI.test(t.typ) || !czyLiczySie(t) || dziecka(t, reszta.konta, reszta.osoby)) continue;
      const kwota = naZlote(ruch(t), t, reszta.konta, reszta.kursy);
      if (kwota === null) { w.inneWaluty++; continue; }
      dodaj('pozyczki', kwota);
      if (t.typ === 'pozyczka-udzielona') w.dlaInnych -= kwota;
    } else if (p.co === 'waluta') w.inneWaluty++;
    else if (p.co === 'majatek') dodaj('odlozone', p.kwota);
    else {
      const pole = p.co === 'wplyw' ? 'wplywy' : 'wydatki', { kategorie, nazwy } = w.strony[pole];
      dodaj(pole, p.kwota);
      if (pole === 'wydatki') s[p.co] += p.kwota;
      const k = kategorie.get(p.id) || { kwota: 0, slupki: w.slupki.map(() => 0), pod: new Map(), wpisy: [] };
      const pod = reszta.kategorie.get(t.kategoria_id)?.rodzic_id ? t.kategoria_id : '';
      k.kwota += p.kwota; k.slupki[i] += p.kwota; k.pod.set(pod, (k.pod.get(pod) || 0) + p.kwota); k.wpisy.push(t);
      kategorie.set(p.id, k);
      const n = nazwy.get(uprosc(t.nazwa)) || { nazwa: t.nazwa || 'Bez nazwy', kwota: 0, razy: 0 };
      n.kwota += p.kwota; n.razy += p.kwota > 0 ? 1 : 0;
      nazwy.set(uprosc(t.nazwa), n);
    }
  }
  const wynik = x => x.wplywy - x.wydatki - x.odlozone + x.pozyczki;
  let narastajaco = 0;
  for (const s of w.slupki) { s.wynik = wynik(s); s.narastajaco = narastajaco += s.wynik; }
  w.wynik = wynik(w);
  return w;
}

/** Kategoria główna płatności z planu. Spłata Allegro Pay to przelew, więc zamiast kategorii ma 'odroczone'. */
export function idKategoriiPlanu(p, kategorie) {
  const k = kategorie.get(p.kategoria_id);
  return p.typ.startsWith('splata') ? 'raty' : p.konto_do_id ? 'odroczone' : k?.rodzic_id || k?.id || 'bez';
}

/**
 * Niezapłacone terminy od dziś do `doDnia`. Zaległe płatności liczą się na dziś, a spóźnione wpływy tylko w `spoznione`.
 * naKontach: pieniądze do wydania dziś; stan: [{ data, kwota, co }] dzień po dniu, tylko z kont do wydania.
 * kategorie: Map(id kategorii głównej | 'raty' | 'odroczone' | 'bez' → { kwota, terminy }). konta: zobacz potrzebyKont.
 */
export function analizaPlanu(otwarte, { dzis, doDnia, naKontach, kategorie, konta, osoby, kursy }) {
  const krok = ileDni(dzis, doDnia) > 92 ? 'miesiac' : 'tydzien', zmiany = new Map();
  const w = { krok, wydatki: 0, wplywy: 0, zalegle: 0, spoznione: 0, inneWaluty: 0, kategorie: new Map(), stan: [],
    slupki: odcinki({ od: dzis, doDnia }, krok).map(o => ({ ...o, wplywy: 0, wydatki: 0 })) };
  for (const o of otwarte) {
    const { p, kiedy } = o, zostalo = naZlote(o.zostalo, p, konta, kursy);
    if (kiedy > doDnia || dziecka(p, konta, osoby)) continue;
    if (zostalo === null) { w.inneWaluty++; continue; }
    const wplyw = czyWplyw(p.typ), data = kiedy < dzis ? dzis : kiedy, co = wplyw ? 'wplywy' : 'wydatki';
    if (wplyw && kiedy < dzis) { w.spoznione += zostalo; continue; }
    if (kiedy < dzis) w.zalegle += zostalo;
    w[co] += zostalo;
    w.slupki.find(s => data <= s.doDnia)[co] += zostalo;
    if (!wplyw) {
      const id = idKategoriiPlanu(p, kategorie), x = w.kategorie.get(id) || { kwota: 0, terminy: [] };
      x.kwota += zostalo; x.terminy.push(o);
      w.kategorie.set(id, x);
    }
    const konto = konta.get(p.konto_id);
    if (konto && (!konto.do_wydania || (konto.waluta || 'PLN') !== 'PLN')) continue;
    const z = zmiany.get(data) || { kwota: 0, co: [] };
    z.kwota += wplyw ? zostalo : -zostalo; z.co.push(p.nazwa);
    zmiany.set(data, z);
  }
  let kwota = naKontach;
  for (let data = dzis; data <= doDnia; data = dodajDni(data, 1)) {
    kwota += zmiany.get(data)?.kwota || 0;
    w.stan.push({ data, kwota, co: zmiany.get(data)?.co || [] });
  }
  return w;
}

/**
 * Ile pieniędzy musi być na każdym koncie, z którego plan coś płaci: [{ id, zaplata, wplywy, jest, brakuje, wolne, kiedyBrak, terminy }].
 * saldo(konto_id) → grosze albo null, gdy konta nie widać. brakuje: tyle dołożyć, żeby starczyło w każdym dniu; wolne: tyle można zabrać i nadal starczy; kwoty w walucie konta.
 * Tego samego dnia najpierw schodzą płatności, bo wpływ może przyjść później.
 */
export function potrzebyKont(otwarte, { dzis, doDnia, saldo, konta, osoby }) {
  const w = new Map();
  for (const o of otwarte) {
    const wplyw = czyWplyw(o.p.typ);
    if (o.kiedy > doDnia || (wplyw && o.kiedy < dzis) || dziecka(o.p, konta, osoby)) continue;
    const id = konta.has(o.p.konto_id) ? o.p.konto_id : '', k = w.get(id) || { id, zaplata: 0, wplywy: 0, jest: id ? saldo(id) : null, brakuje: 0, kiedyBrak: null, terminy: [] };
    k[wplyw ? 'wplywy' : 'zaplata'] += o.zostalo;
    k.terminy.push(o);
    w.set(id, k);
  }
  const wynik = [...w.values()].filter(k => k.zaplata).sort((a, b) => b.zaplata - a.zaplata);
  for (const k of wynik) {
    k.terminy.sort((a, b) => a.kiedy.localeCompare(b.kiedy) || czyWplyw(a.p.typ) - czyWplyw(b.p.typ));
    if (k.jest == null) continue;
    let stan = k.jest;
    k.wolne = Math.max(0, stan);
    for (const o of k.terminy) {
      stan += czyWplyw(o.p.typ) ? o.zostalo : -o.zostalo;
      k.wolne = Math.max(0, Math.min(k.wolne, stan));
      if (stan >= 0) continue;
      k.kiedyBrak ||= o.kiedy < dzis ? dzis : o.kiedy;
      k.brakuje = Math.max(k.brakuje, -stan);
    }
  }
  return wynik;
}

/**
 * Skąd przelać na konta, na których zabraknie: Map(id → { z: [{ id, kwota }], brakuje }), brakuje: tego nie ma skąd wziąć.
 * konta: [{ id, waluta, wolne, brakuje }]. Najpierw konto, na którym zostaje najwięcej, i tylko w tej samej walucie.
 */
export function skadPrzelac(konta) {
  const wolne = new Map(konta.map(k => [k.id, k.wolne])), w = new Map();
  for (const k of konta.filter(k => k.brakuje)) {
    const z = [];
    let brakuje = k.brakuje;
    for (const x of konta.filter(x => x.id !== k.id && x.waluta === k.waluta).sort((a, b) => wolne.get(b.id) - wolne.get(a.id))) {
      const kwota = Math.min(brakuje, wolne.get(x.id));
      if (!kwota) break;
      z.push({ id: x.id, kwota });
      wolne.set(x.id, wolne.get(x.id) - kwota);
      brakuje -= kwota;
    }
    w.set(k.id, { z, brakuje });
  }
  return w;
}

/**
 * Niezapłacone terminy z okresu i wszystkie zaległe do jego końca: Map(konto_id → { zaplata: [], wplywy: [] }).
 * Terminy z kont spoza `idy` trafiają razem pod klucz ''.
 */
export function planKont(otwarte, { od = '', doDnia }, dzis, idy) {
  const w = new Map(idy.map(id => [id, { zaplata: [], wplywy: [] }]));
  for (const o of otwarte) {
    const wplyw = czyWplyw(o.p.typ);
    if (o.kiedy > doDnia || (o.kiedy < od && o.kiedy >= dzis)) continue;
    const id = w.has(o.p.konto_id) ? o.p.konto_id : '';
    if (!w.has(id)) w.set(id, { zaplata: [], wplywy: [] });
    w.get(id)[wplyw ? 'wplywy' : 'zaplata'].push(o);
  }
  return w;
}

/** Sumy planu do podsumowania; `ile(w)` daje grosze w jednej walucie albo null, gdy nie ma kursu. */
export function bilansPlanu(lista, dzis, ile) {
  const s = { zaplata: 0, zaplataPo: 0, zLimitow: 0, wplywy: 0, wplywyPo: 0, bezKursu: 0 };
  for (const w of lista) {
    const kwota = ile(w), strona = czyWplyw(w.p.typ) ? 'wplywy' : 'zaplata';
    if (kwota === null) { s.bezKursu++; continue; }
    s[strona] += kwota;
    if (w.limit) s.zLimitow += kwota;
    if (w.kiedy < dzis) s[strona + 'Po'] += kwota;
  }
  return { ...s, bilans: s.wplywy - s.zaplata };
}

/** "2027-01" → { puste, dni }: ile pól zostawić przed pierwszym dniem (tydzień od poniedziałku) i wszystkie dni miesiąca. */
export function kartkaMiesiaca(miesiac) {
  const [r, m] = miesiac.split('-').map(Number), ile = new Date(Date.UTC(r, m, 0)).getUTCDate();
  return { puste: (new Date(Date.UTC(r, m - 1, 1)).getUTCDay() + 6) % 7, dni: Array.from({ length: ile }, (_, i) => `${miesiac}-${String(i + 1).padStart(2, '0')}`) };
}

/** Okrągłe wartości osi od co najwyżej `min` do co najmniej `max`, zawsze z zerem, w najwyżej 5 krokach. */
export function podzialka(min, max) {
  const surowy = Math.max(max - min, 100) / 4, rzad = 10 ** Math.floor(Math.log10(surowy)), krok = [1, 2, 5, 10].find(x => x * rzad >= surowy) * rzad, wynik = [];
  for (let x = Math.floor(min / krok); x <= Math.max(1, Math.ceil(max / krok)); x++) wynik.push(x * krok);
  return wynik;
}
