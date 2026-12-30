// Oszczędności w trzech horyzontach: na co, ile już jest i ile dokładać co miesiąc. Bez DOM i bez bazy. Kwoty w groszach PLN.
import { filar, wZlotych } from './pieniadze.js';
import { dziecka, naZlote } from './budzet.js';
import { stanCelu } from './cele.js';
import { gdzieCel } from './majatek.js';
import { nrMiesiaca, okres } from './odkladanie.js';
import { czyWplyw } from './planowane.js';

export const OKRESY = ['krotko', 'srednio', 'dlugo'];
/** Do ilu miesięcy sięga horyzont krótki i średni. */
export const GRANICE = { krotko: 12, srednio: 60 };
const zera = () => Object.fromEntries(OKRESY.map(h => [h, 0]));

/** Bez terminu: krótko, bo pieniądze, które mogą być potrzebne w każdej chwili, nie powinny ryzykować spadku. */
export function horyzont(kiedy, dzis, granice = GRANICE) {
  const n = kiedy ? nrMiesiaca(kiedy) - nrMiesiaca(dzis) : 0;
  return n <= granice.krotko ? 'krotko' : n <= granice.srednio ? 'srednio' : 'dlugo';
}
export const horyzontCelu = (c, dzis, granice) => c.horyzont || horyzont(c.termin, dzis, granice);

/** Płatność z planu, na którą warto zbierać: rzadka, z konta dorosłego. Z celem nie, bo jej kwota jest już w celu. */
export const doZbierania = (p, { kategorie, konta, osoby }) => !!okres(p) && !czyWplyw(p.typ) && !p.typ.startsWith('przelew') && !p.konto_do_id && !p.konto_dziecka_id && !p.cel_id
  && !dziecka(p, konta, osoby) && filar({ ...p, planowana_id: p.id }, kategorie) !== 'majatek';

/**
 * Na co zbierać: [{ rodzaj: 'cel' | 'plan', id, nazwa, kiedy, h, kwota, odlozone, fundusz? }].
 * otwarte: niezapłacone terminy serii z doZbierania(). Z serii liczy się tylko najbliższy termin, a płatności do dnia `koniec` (przed wypłatą) odejmuje już Start.
 * zFunduszu: Map(klucz terminu → { odlozone, miesiecznie }) z fundusz(), gdy jest włączony; te pieniądze czekają na zwykłym koncie.
 */
export function pozycje({ cele, otwarte, transakcje, zFunduszu, koniec, dzis, granice, dane }) {
  const lista = cele.filter(c => c.status !== 'anulowana').map(c => ({ rodzaj: 'cel', id: c.id, nazwa: c.nazwa, ikona: c.ikona, kiedy: c.termin || null, h: horyzontCelu(c, dzis, granice), kwota: c.kwota_celu, odlozone: Math.max(0, stanCelu(c, transakcje, dane).odlozone) }));
  const serie = new Set(), bezKursu = [];
  for (const w of [...otwarte].sort((a, b) => a.kiedy < b.kiedy ? -1 : 1)) {
    if (w.kiedy <= koniec || serie.has(w.p.id)) continue;
    serie.add(w.p.id);
    const kwota = naZlote(w.zostalo, w.p, dane.konta, dane.kursy), f = zFunduszu.get(w.klucz);
    if (kwota === null) bezKursu.push(w.p.nazwa);
    else lista.push({ rodzaj: 'plan', id: w.p.id, nazwa: w.p.nazwa, kategoria_id: w.p.kategoria_id, kiedy: w.kiedy, h: horyzont(w.kiedy, dzis, granice), kwota, odlozone: f?.odlozone || 0, ...(f ? { fundusz: f } : {}) });
  }
  return { lista, bezKursu };
}

/**
 * Gdzie leżą oszczędności. naCele: odłożone na konkretny cel, wolne: reszta kont oszczędnościowych i monet, obie według horyzontu.
 * konta: [{ …, saldo }] bez ukrytych. gieldy: Set kont, których saldo pomijamy, bo te same pieniądze są w monetach.
 * monety: [{ horyzont, kwota }] z giełd; bez horyzontu idą do bezCelu, a bieżące nie są oszczędnościami.
 */
export function gdzie({ konta, gieldy, monety, cele, transakcje, dzis, granice, dane }) {
  const w = { naCele: zera(), wolne: zera(), monety: zera(), konta: [], bezCelu: 0, bezKursu: [] }, tu = new Map(), zGieldy = zera();
  const moje = new Set(konta.filter(k => !k.splata_z && !dziecka({ konto_id: k.id }, dane.konta, dane.osoby)).map(k => k.id));
  for (const c of cele) {
    if (c.status === 'anulowana') continue;
    const h = horyzontCelu(c, dzis, granice);
    for (const [id, ile] of gdzieCel(c, transakcje, dane, moje)) {
      if (gieldy.has(id)) { zGieldy[h] += ile; continue; }
      if (!tu.has(id)) tu.set(id, zera());
      tu.get(id)[h] += ile;
    }
  }
  for (const k of konta) {
    if (!moje.has(k.id) || gieldy.has(k.id) || (!k.oszczednosci && !tu.has(k.id))) continue;
    const zl = wZlotych(k.saldo, k.waluta, dane.kursy);
    if (zl === null) { w.bezKursu.push(k.nazwa); continue; }
    let zostaje = Math.max(0, zl);
    for (const h of OKRESY) { const x = Math.min(zostaje, tu.get(k.id)?.[h] || 0); w.naCele[h] += x; zostaje -= x; }
    if (k.oszczednosci) w.wolne[k.horyzont || 'krotko'] += zostaje;
    w.konta.push({ k, kwota: k.oszczednosci ? Math.max(0, zl) : Math.max(0, zl) - zostaje });
  }
  for (const m of monety) {
    if (!m.horyzont) w.bezCelu += m.kwota;
    else if (m.horyzont !== 'biezace') w.monety[m.horyzont] += m.kwota;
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

/**
 * Wolne oszczędności pokrywają potrzeby ze swojego horyzontu, od najbliższej. Resztę rozkłada na miesiące do terminu.
 * { krotko: { lista: [{ …, zWolnych, brakuje, miesiecznie }], brakuje, miesiecznie, nadwyzka }, …, miesiecznie } — `miesiecznie` bez kwot, które odkłada fundusz.
 */
export function plan(lista, wolne, dzis) {
  const w = { miesiecznie: 0 };
  for (const h of OKRESY) {
    let zostaje = wolne[h];
    const tu = lista.filter(x => x.h === h).sort((a, b) => (a.kiedy || '9999') < (b.kiedy || '9999') ? -1 : 1).map(x => {
      const brak = Math.max(0, x.kwota - x.odlozone), zWolnych = x.fundusz ? 0 : Math.min(zostaje, brak), brakuje = brak - zWolnych;
      zostaje -= zWolnych;
      return { ...x, zWolnych, brakuje, miesiecznie: !brakuje ? 0 : x.fundusz ? x.fundusz.miesiecznie : x.kiedy ? Math.ceil(brakuje / Math.max(1, nrMiesiaca(x.kiedy) - nrMiesiaca(dzis))) : 0 };
    });
    const suma = (pole, l = tu) => l.reduce((s, x) => s + x[pole], 0);
    w[h] = { lista: tu, brakuje: suma('brakuje'), miesiecznie: suma('miesiecznie', tu.filter(x => !x.fundusz)), nadwyzka: zostaje };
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
