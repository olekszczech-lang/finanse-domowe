// Wydatki i plan w wybranym okresie, podzielone na słupki wykresu. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
import { czyLiczySie } from './pieniadze.js';
import { zalicz, sasiedni, dziecka, wZlotowkach } from './budzet.js';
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

/**
 * Wydatki okresu według tych samych zasad co budżet. dane: { transakcje, kategorie, konta, osoby }.
 * kategorie: Map(id → { kwota, filar, slupki: [kwota], pod: Map(id podkategorii | '' → kwota) }).
 */
export function analiza(okres, { transakcje, ...reszta }, krok = dobierzKrok(okres)) {
  const w = { krok, wydatki: 0, wplywy: 0, odlozone: 0, dlaInnych: 0, inneWaluty: 0, kategorie: new Map(), nazwy: new Map(),
    slupki: odcinki(okres, krok).map(o => ({ ...o, wplywy: 0, wydatki: 0, potrzeby: 0, zachcianki: 0, bez: 0 })) };
  for (const t of transakcje) {
    if (t.data < okres.od || t.data > okres.doDnia) continue;
    if (t.typ === 'pozyczka-udzielona' && czyLiczySie(t) && wZlotowkach(t, reszta.konta)) w.dlaInnych += t.kwota;
    const p = zalicz(t, reszta);
    if (!p) continue;
    const i = w.slupki.findIndex(s => t.data <= s.doDnia), s = w.slupki[i];
    if (p.co === 'waluta') w.inneWaluty++;
    else if (p.co === 'wplyw') { w.wplywy += p.kwota; s.wplywy += p.kwota; }
    else if (p.co === 'majatek') w.odlozone += p.kwota;
    else {
      w.wydatki += p.kwota; s.wydatki += p.kwota; s[p.co] += p.kwota;
      const k = w.kategorie.get(p.id) || { kwota: 0, filar: p.co, slupki: w.slupki.map(() => 0), pod: new Map() };
      const pod = reszta.kategorie.get(t.kategoria_id)?.rodzic_id ? t.kategoria_id : '';
      k.kwota += p.kwota; k.slupki[i] += p.kwota; k.pod.set(pod, (k.pod.get(pod) || 0) + p.kwota);
      w.kategorie.set(p.id, k);
      const n = w.nazwy.get(uprosc(t.nazwa)) || { nazwa: t.nazwa || 'Bez nazwy', kwota: 0, razy: 0 };
      n.kwota += p.kwota; n.razy += p.kwota > 0 ? 1 : 0;
      w.nazwy.set(uprosc(t.nazwa), n);
    }
  }
  return w;
}

/**
 * Niezapłacone terminy od dziś do `doDnia`. Zaległe płatności liczą się na dziś, a spóźnione wpływy tylko w `spoznione`.
 * naKontach: pieniądze do wydania dziś; stan: [{ data, kwota, co }] dzień po dniu, tylko z kont do wydania.
 */
export function analizaPlanu(otwarte, { dzis, doDnia, naKontach, konta, osoby }) {
  const krok = ileDni(dzis, doDnia) > 92 ? 'miesiac' : 'tydzien', zmiany = new Map();
  const w = { krok, wydatki: 0, wplywy: 0, zalegle: 0, spoznione: 0, inneWaluty: 0, pozycje: new Map(), stan: [],
    slupki: odcinki({ od: dzis, doDnia }, krok).map(o => ({ ...o, wplywy: 0, wydatki: 0 })) };
  for (const { p, kiedy, zostalo } of otwarte) {
    if (kiedy > doDnia || dziecka(p, konta, osoby)) continue;
    if (!wZlotowkach(p, konta)) { w.inneWaluty++; continue; }
    const wplyw = czyWplyw(p.typ), data = kiedy < dzis ? dzis : kiedy, co = wplyw ? 'wplywy' : 'wydatki';
    if (wplyw && kiedy < dzis) { w.spoznione += zostalo; continue; }
    if (kiedy < dzis) w.zalegle += zostalo;
    w[co] += zostalo;
    w.slupki.find(s => data <= s.doDnia)[co] += zostalo;
    if (!wplyw) {
      const k = uprosc(p.nazwa), x = w.pozycje.get(k) || { p, kwota: 0, razy: 0 };
      x.kwota += zostalo; x.razy++;
      w.pozycje.set(k, x);
    }
    const konto = konta.get(p.konto_id);
    if (konto && !konto.do_wydania) continue;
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

/** Okrągłe wartości osi od co najwyżej `min` do co najmniej `max`, zawsze z zerem, w najwyżej 5 krokach. */
export function podzialka(min, max) {
  const surowy = Math.max(max - min, 100) / 4, rzad = 10 ** Math.floor(Math.log10(surowy)), krok = [1, 2, 5, 10].find(x => x * rzad >= surowy) * rzad, wynik = [];
  for (let x = Math.floor(min / krok); x <= Math.max(1, Math.ceil(max / krok)); x++) wynik.push(x * krok);
  return wynik;
}
