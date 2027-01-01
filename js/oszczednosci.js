// Oszczędności w trzech horyzontach, które wybiera użytkownik: na co, ile już jest i ile dokładać co miesiąc. Bez DOM i bez bazy. Kwoty w groszach PLN.
import { filar, wZlotych } from './pieniadze.js';
import { dziecka, naZlote } from './budzet.js';
import { stanCelu } from './cele.js';
import { gdzieCel } from './majatek.js';
import { nrMiesiaca, okres } from './odkladanie.js';
import { czyWplyw } from './planowane.js';

export const OKRESY = ['krotko', 'srednio', 'dlugo'];
const zera = () => Object.fromEntries(OKRESY.map(h => [h, 0]));

/** Rodzaj konta: 'biezace', jeden z OKRESY albo '', gdy konto jest oszczędnościowe, ale nikt nie wybrał terminu. */
export const rodzajKonta = k => !k.oszczednosci ? 'biezace' : OKRESY.includes(k.horyzont) ? k.horyzont : '';
/** Pola konta po wyborze rodzaju. Oszczędności wychodzą z kwoty do wydania, a bieżące do niej wracają; potem można to przełączyć osobno. */
export const zmianaRodzaju = (k, h) => ({ horyzont: h, oszczednosci: h !== 'biezace', ...(!!k.oszczednosci === (h === 'biezace') ? { do_wydania: h === 'biezace' } : {}) });

/** Tylko podpowiedź przy wyborze, nigdy sama niczego nie przypisuje: do 12 miesięcy krótko, do 30 średnio. Bez daty null. */
export function podpowiedz(kiedy, dzis) {
  const n = kiedy && nrMiesiaca(kiedy) - nrMiesiaca(dzis);
  return !kiedy ? null : n <= 12 ? 'krotko' : n <= 30 ? 'srednio' : 'dlugo';
}

/** Pozycje, którym do daty zostało mniej, niż mówi wybrany termin: [{ …, nowy, miesiecy }], od najbliższej. Ujemne `miesiecy` to data, która minęła. */
export const zblizaSie = (lista, dzis) => lista.map(x => ({ ...x, nowy: podpowiedz(x.kiedy, dzis), miesiecy: x.kiedy && (x.kiedy < dzis ? -1 : nrMiesiaca(x.kiedy) - nrMiesiaca(dzis)) }))
  .filter(x => x.nowy && OKRESY.includes(x.h) && OKRESY.indexOf(x.nowy) < OKRESY.indexOf(x.h)).sort((a, b) => a.kiedy < b.kiedy ? -1 : 1);

/**
 * Ile zebranych pieniędzy trzeba przełożyć, gdy pozycja x (z plan()) zmienia termin na `nowy`: { kwota, z }, z: konto, na którym leży najwięcej.
 * Z kont na cel liczy się tylko to, co leży przy innym terminie. Zwykłe konto nie ma terminu, więc z niego nic nie trzeba przenosić.
 */
export function doPrzeniesienia(x, nowy, naKontach) {
  const leza = (naKontach.get(x.id) || []).filter(l => l.ile && l.h && l.h !== nowy).sort((a, b) => b.ile - a.ile);
  return { kwota: leza.reduce((s, l) => s + l.ile, x.zWolnych || 0), z: leza[0]?.konto_id };
}

/** Płatność z planu, na którą warto zbierać: rzadka, z konta dorosłego. Z celem nie, bo jej kwota jest już w celu. */
export const doZbierania = (p, { kategorie, konta, osoby }) => !!okres(p) && !czyWplyw(p.typ) && !p.typ.startsWith('przelew') && !p.konto_do_id && !p.konto_dziecka_id && !p.cel_id
  && !dziecka(p, konta, osoby) && filar({ ...p, planowana_id: p.id }, kategorie) !== 'majatek';

/**
 * Na co zbierać: [{ rodzaj: 'cel' | 'plan', id, nazwa, kiedy, h, kwota, odlozone, fundusz? }]. h: wybrany horyzont, 'biezace' albo null, gdy jeszcze nikt nie wybrał.
 * otwarte: niezapłacone terminy serii z doZbierania(). Z serii liczy się tylko najbliższy termin, a płatności do dnia `koniec` (przed wypłatą) odejmuje już Start.
 * zFunduszu: Map(klucz terminu → { odlozone, miesiecznie }) z fundusz(), gdy jest włączony. To wyliczenie, ile powinno czekać na zwykłym koncie, a nie odłożone pieniądze.
 */
export function pozycje({ cele, otwarte, transakcje, zFunduszu, koniec, dane }) {
  const lista = cele.filter(c => c.status !== 'anulowana').map(c => ({ rodzaj: 'cel', id: c.id, nazwa: c.nazwa, ikona: c.ikona, kiedy: c.termin || null, h: c.horyzont || null, priorytet: c.priorytet || 'zwykly', kwota: c.kwota_celu, odlozone: Math.max(0, stanCelu(c, transakcje, dane).odlozone) }));
  const serie = new Set(), bezKursu = [];
  for (const w of [...otwarte].sort((a, b) => a.kiedy < b.kiedy ? -1 : 1)) {
    if (w.kiedy <= koniec || serie.has(w.p.id)) continue;
    serie.add(w.p.id);
    const kwota = naZlote(w.zostalo, w.p, dane.konta, dane.kursy), f = zFunduszu.get(w.klucz);
    if (kwota === null) bezKursu.push(w.p.nazwa);
    else lista.push({ rodzaj: 'plan', id: w.p.id, nazwa: w.p.nazwa, kategoria_id: w.p.kategoria_id, kiedy: w.kiedy, h: w.p.horyzont || null, kwota, odlozone: 0, ...(f ? { fundusz: f } : {}) });
  }
  return { lista, bezKursu };
}

/**
 * Gdzie leżą oszczędności. naCele: odłożone na konkretny cel, wolne: reszta kont oszczędnościowych i monet, obie według horyzontu.
 * konta: [{ …, saldo }] bez ukrytych. gieldy: Set kont, których saldo pomijamy, bo te same pieniądze są w monetach.
 * naKontach: Map(cel → [{ konto_id, h: termin konta, ile }]); giełda jest na długi termin.
 * monety: [{ horyzont, kwota }] z giełd. Bez wybranego horyzontu wszystko idzie do nieprzypisane, a bieżące nie są oszczędnościami.
 */
export function gdzie({ konta, gieldy, monety, cele, transakcje, dane }) {
  const w = { naCele: zera(), wolne: zera(), monety: zera(), konta: [], monetyBez: 0, nieprzypisane: 0, bezKursu: [], naKontach: new Map() }, tu = new Map(), zGieldy = zera();
  const dopisz = (pole, h, ile) => { if (!h) w.nieprzypisane += ile; else if (h !== 'biezace') w[pole][h] += ile; };
  const lezy = (cel, konto_id, h, ile) => w.naKontach.set(cel, [...w.naKontach.get(cel) || [], { konto_id, h, ile }]);
  const moje = new Set(konta.filter(k => !k.splata_z && !dziecka({ konto_id: k.id }, dane.konta, dane.osoby)).map(k => k.id));
  for (const c of cele) {
    if (c.status === 'anulowana') continue;
    for (const [id, ile] of gdzieCel(c, transakcje, dane, moje)) {
      if (gieldy.has(id)) { lezy(c.id, id, 'dlugo', ile); if (OKRESY.includes(c.horyzont)) zGieldy[c.horyzont] += ile; continue; }
      tu.set(id, [...tu.get(id) || [], { id: c.id, h: c.horyzont, ile }]);
    }
  }
  for (const k of konta) {
    if (!moje.has(k.id) || gieldy.has(k.id) || (!k.oszczednosci && !tu.has(k.id))) continue;
    const zl = wZlotych(k.saldo, k.waluta, dane.kursy);
    if (zl === null) { w.bezKursu.push(k.nazwa); continue; }
    let zostaje = Math.max(0, zl);
    for (const { id, h, ile } of tu.get(k.id) || []) { const x = Math.min(zostaje, ile); dopisz('naCele', h, x); lezy(id, k.id, k.oszczednosci ? k.horyzont : null, x); zostaje -= x; }
    if (k.oszczednosci) dopisz('wolne', k.horyzont, zostaje);
    w.konta.push({ k, kwota: k.oszczednosci ? Math.max(0, zl) : Math.max(0, zl) - zostaje });
  }
  for (const m of monety) {
    dopisz('monety', m.horyzont, m.kwota);
    if (!m.horyzont) w.monetyBez += m.kwota;
  }
  // Pieniądze na cel wysłane na giełdę to już te monety: najpierw z horyzontu celu, potem z pozostałych.
  const zostalo = { ...w.monety };
  for (const h of OKRESY) for (const z of [h, ...OKRESY.filter(x => x !== h)]) {
    const x = Math.min(zGieldy[h], zostalo[z]);
    zGieldy[h] -= x; zostalo[z] -= x; w.naCele[z] += x;
  }
  for (const h of OKRESY) w.wolne[h] += zostalo[h];
  return { ...w, razem: OKRESY.reduce((s, h) => s + w.naCele[h] + w.wolne[h], 0) };
}

export const PRIORYTETY = { wysoki: 'Wysoki', zwykly: 'Zwykły', niski: 'Niski' };
const WAGI = { wysoki: 3, zwykly: 2, niski: 1 };

/** Dzieli pulę według wag, najwyżej do brakującej kwoty. Co zostanie z pełnych celów, idzie do pozostałych. cele: [{ brak, waga }] → [kwota] */
export function wedlugWag(pula, cele) {
  const w = cele.map(() => 0);
  while (pula > 0) {
    const czynne = cele.map((c, i) => i).filter(i => cele[i].brak > w[i]), waga = czynne.reduce((s, i) => s + cele[i].waga, 0), doPodzialu = pula;
    if (!czynne.length) break;
    // Co najmniej grosz, żeby końcówka po zaokrągleniu też trafiła do celu.
    for (const i of czynne) { const x = Math.min(pula, cele[i].brak - w[i], Math.max(1, Math.floor(doPodzialu * cele[i].waga / waga))); w[i] += x; pula -= x; }
  }
  return w;
}

/**
 * Wolne oszczędności pokrywają potrzeby ze swojego horyzontu: najpierw płatności z planu, od najbliższej, bo te trzeba zapłacić, potem cele.
 * sposob: 'wagi' (każdy cel dostaje część według priorytetu) albo 'kolejno' (następny dopiero po uzbieraniu ważniejszego). Resztę rozkłada na miesiące do terminu.
 * { krotko: { lista: [{ …, zWolnych, brakuje, miesiecznie, udzial }], zFunduszu, brakuje, miesiecznie, nadwyzka }, …, miesiecznie } — `zFunduszu`: pozycje, na które zbiera fundusz, poza wszystkimi sumami; `udzial` to część puli tego horyzontu (0–1).
 */
export function plan(lista, wolne, dzis, sposob = 'wagi') {
  const w = { miesiecznie: 0 };
  for (const h of OKRESY) {
    let zostaje = wolne[h];
    const kolej = x => x.rodzaj === 'plan' ? 0 : 4 - WAGI[x.priorytet], brakuje = x => Math.max(0, x.kwota - x.odlozone);
    const poKolei = lista.filter(x => x.h === h && !x.fundusz).sort((a, b) => kolej(a) - kolej(b) || (a.kiedy || '9999').localeCompare(b.kiedy || '9999'));
    const przydzial = new Map(), daj = (x, ile) => { przydzial.set(x, ile); zostaje -= ile; };
    const cele = poKolei.filter(x => x.rodzaj === 'cel');
    for (const x of sposob === 'kolejno' ? poKolei : poKolei.filter(x => x.rodzaj === 'plan')) daj(x, Math.min(zostaje, brakuje(x)));
    if (sposob !== 'kolejno') wedlugWag(zostaje, cele.map(x => ({ brak: brakuje(x), waga: WAGI[x.priorytet] }))).forEach((ile, i) => daj(cele[i], ile));
    const pula = poKolei.reduce((s, x) => s + x.odlozone + (przydzial.get(x) || 0), zostaje);
    const tu = poKolei.map(x => {
      const zWolnych = przydzial.get(x) || 0, brakuje = Math.max(0, x.kwota - x.odlozone - zWolnych);
      return { ...x, zWolnych, brakuje, udzial: pula ? (x.odlozone + zWolnych) / pula : 0, miesiecznie: !brakuje ? 0 : x.kiedy ? Math.ceil(brakuje / Math.max(1, nrMiesiaca(x.kiedy) - nrMiesiaca(dzis))) : 0 };
    });
    const suma = pole => tu.reduce((s, x) => s + x[pole], 0);
    w[h] = { lista: tu, zFunduszu: lista.filter(x => x.h === h && x.fundusz), brakuje: suma('brakuje'), miesiecznie: suma('miesiecznie'), nadwyzka: zostaje };
    w.miesiecznie += w[h].miesiecznie;
  }
  return w;
}

/** Miesięczna kwota na horyzonty: najpierw to, co najbliżej. Nadwyżka idzie na cel bez terminu, a gdy go nie ma, na długi. */
export function podzial(kwota, p) {
  const w = zera();
  for (const h of OKRESY) { w[h] = Math.min(kwota, p[h].miesiecznie); kwota -= w[h]; }
  w[OKRESY.find(h => p[h].lista.some(x => !x.kiedy && x.brakuje)) || 'dlugo'] += kwota;
  return w;
}
