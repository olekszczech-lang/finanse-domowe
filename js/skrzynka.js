// Paragony i rozliczenie z mamą z panelu oraz podział jednej płatności na części. Bez DOM i bazy.
import { kierunek, czyLiczySie, kwotaTxt, zakupDziecka, TYPY, FILARY } from './pieniadze.js';
import { ileDni } from './planowane.js';
import { podpowiedz, uprosc, poKolei, kaucja, tagZNazwy, TAG_KAUCJI } from './transakcje.js';
import { rodzajWpisu } from './wyciagi.js';
import { splataZakupu } from './odroczone.js';

// Kategorie pozycji i budżetu z panelu → id z pliku startowego. Czego tu nie ma, zgadujemy po nazwie sklepu.
const Z_PANELU = {
  veg: 'kat-spozywcze', bread: 'kat-spozywcze', dairy: 'kat-spozywcze', meat: 'kat-spozywcze', bake: 'kat-spozywcze', dry: 'kat-spozywcze', drink: 'kat-spozywcze', frozen: 'kat-spozywcze', jedzenie: 'kat-spozywcze',
  sweet: 'kat-jedzenie-na-miescie-i-przekaski-slodycze-i-przekaski', home: 'kat-chemia-i-kosmetyki', dom: 'kat-chemia-i-kosmetyki',
  health: 'kat-zdrowie-apteka-i-suplementy', zdrowie: 'kat-zdrowie', kids: 'kat-dzieci-i-edukacja', dzieci: 'kat-dzieci-i-edukacja',
  clothes: 'kat-odziez-i-obuwie', ubrania: 'kat-odziez-i-obuwie', elec: 'kat-zakupy-osobiste-i-hobby-elektronika',
  gift: 'kat-prezenty-i-uroczystosci-prezenty', prezenty: 'kat-prezenty-i-uroczystosci-prezenty',
  auto: 'kat-auto-i-transport', rachunki: 'kat-mieszkanie-i-rachunki', rozrywka: 'kat-rozrywka-sport-subskrypcje',
};
const zlaKwota = k => !Number.isSafeInteger(k) || k < 0;
const zlaData = d => !/^\d{4}-\d\d-\d\d$/.test(d);

/** Sprawdza plik z panelu, zanim cokolwiek z niego trafi do aplikacji. */
export function wczytajMost(tekst) {
  let m;
  try { m = JSON.parse(tekst); } catch { m = null; }
  if (m?.format !== 'finanse-domowe-most' || m.wersja !== 1 || !Array.isArray(m.paragony) || !Array.isArray(m.mama)) throw new Error('Plik z panelu ma nieznany format.');
  for (const p of m.paragony) if (typeof p.id !== 'string' || zlaData(p.data) || zlaKwota(p.kwota) || !Array.isArray(p.czesci) || p.czesci.some(c => zlaKwota(c.kwota))) throw new Error('Plik z panelu ma nieprawidłowy paragon.');
  for (const r of m.mama) if (!/^\d{4}-\d\d$/.test(r.miesiac) || zlaKwota(r.vat) || zlaKwota(r.zakupy) || !Array.isArray(r.raty) || r.raty.some(x => zlaKwota(x.kwota) || typeof x.nazwa !== 'string')) throw new Error('Plik z panelu ma nieprawidłowe rozliczenie.');
  for (const p of m.paragony) if (p.pliki !== undefined && (!Array.isArray(p.pliki) || p.pliki.some(id => typeof id !== 'string'))) delete p.pliki; // bez zdjęć paragon nadal jest ważny
  m.wpisy ??= []; // starszy panel ich nie wysyła
  if (!Array.isArray(m.wpisy) || m.wpisy.some(w => typeof w.id !== 'string' || typeof w.nazwa !== 'string' || zlaData(w.data) || zlaKwota(w.kwota) || !w.kwota || !TYPY.includes(w.typ) || w.typ.startsWith('przelew'))) throw new Error('Plik z panelu ma nieprawidłowy wpis.');
  m.serie ??= [];
  const liczba = (n, max) => n === undefined || (Number.isInteger(n) && n > 0 && n <= max);
  if (!Array.isArray(m.serie) || m.serie.some(p => typeof p.id !== 'string' || typeof p.nazwa !== 'string' || zlaData(p.termin) || zlaKwota(p.kwota) || !p.kwota || !['wydatek', 'przychod'].includes(p.typ)
    || ![undefined, 'tydzien', 'miesiac', 'rok'].includes(p.powtarzanie) || !liczba(p.co_ile, 99) || !liczba(p.liczba_rat, 999) || (p.koniec !== undefined && zlaData(p.koniec)))) throw new Error('Plik z panelu ma nieprawidłową planowaną płatność.');
  m.dowody = Array.isArray(m.dowody) ? m.dowody.filter(d => !zlaData(d?.data) && typeof d.symbol === 'string') : []; // screeny z giełdy, tylko podpowiedź
  m.stale = Array.isArray(m.stale) ? m.stale.filter(x => typeof x?.nazwa === 'string' && typeof x.kat === 'string' && !zlaKwota(x.kwota) && x.kwota) : []; // koszty stałych zakupów, tylko podpowiedź
  m.plan ??= [];
  if (!Array.isArray(m.plan) || m.plan.some(g => !/^[\w:.-]{1,70}$/.test(g.id) || typeof g.nazwa !== 'string' || zlaData(g.termin) || zlaKwota(g.kwota) || !g.kwota)) throw new Error('Plik z panelu ma nieprawidłowy koszt auta.');
  if (!/^https:\/\/claude\.ai\//.test(m.panel)) m.panel = null;
  return m;
}

/** Stałe zakupy z panelu w tej kategorii albo podkategorii (razem z podkategoriami): { kwota na miesiąc, nazwy }. */
export function staleZakupy(most, kategoria_id, kategorie) {
  const w = (most?.stale || []).filter(x => { const id = Z_PANELU[x.kat]; return id && (id === kategoria_id || kategorie.get(id)?.rodzic_id === kategoria_id); });
  return { kwota: w.reduce((s, x) => s + x.kwota, 0), nazwy: w.map(x => x.nazwa) };
}

/** Auto i czynność z id kosztu, np. filtr oleju w danym aucie. Dokumenty (OC, przegląd) mają na końcu id zamiast daty i nie zastępują się nawzajem. */
const czynnosc = id => /^(.+):(\d{4}-\d\d-\d\d|x)$/.exec(id)?.[1];
/**
 * Koszty auta z Garażu do zatwierdzenia: nowe oraz te, które zmieniły się w Garażu po zatwierdzeniu (`w` = termin z planu).
 * Id z Garażu kończy się datą ostatniej wymiany, więc po zakupie i po montażu jest inne. Otwarty termin tej samej czynności przechodzi na nowe id (`w`), a drugi otwarty to `podwojny`.
 * `garaz_stan` pamięta ostatnio uzgodnione „kwota|termin”: różnica po stronie aplikacji wraca do Garażu, różnica z Garażu czeka tutaj.
 */
export function kosztyAuta(most, { planowane, terminy, pominiete }) {
  return (most?.plan || []).flatMap(g => {
    const poz = { klucz: 'garaz:' + g.id, rodzaj: 'garaz', nazwa: g.nazwa.slice(0, 120), kwota: g.kwota, termin: g.termin, garaz: g };
    const inny = czynnosc(g.id) && terminy.find(x => x.otwarte && !x.zaplacono && x.p.garaz_id !== g.id && czynnosc(x.p.garaz_id) === czynnosc(g.id));
    if (!planowane.some(p => p.garaz_id === g.id)) return pominiete.has(poz.klucz) ? [] : [inny ? { ...poz, w: inny } : poz];
    const w = terminy.find(x => x.p.garaz_id === g.id && x.otwarte);
    if (!w) return [];
    if (inny) return [{ ...poz, w, podwojny: inny }];
    const [kwota, termin] = String(w.p.garaz_stan || '').split('|');
    // Data liczona z przebiegu przesuwa się sama, więc nie jest zmianą.
    const inna = (g.kwota !== Number(kwota) && g.kwota !== w.kwota) || (!g.szacunek && g.termin !== termin && g.termin !== w.kiedy);
    return inna ? [{ ...poz, w, termin: g.szacunek ? w.kiedy : g.termin }] : [];
  });
}
/** Planowane płatności dodane ręcznie w panelu, których nie ma jeszcze w planie. `pola` to gotowa seria bez konta. */
export function serieZPanelu(most, { planowane, kategorie, pominiete }) {
  const gotowe = new Set(planowane.map(p => p.panel_id));
  return (most?.serie || []).filter(p => !gotowe.has(p.id) && !pominiete.has('seria:' + p.id)).map(p => {
    const tekst = k => typeof p[k] === 'string' && p[k].trim().slice(0, 200), wydatek = p.typ === 'wydatek', nazwa = p.nazwa.trim().slice(0, 120) || 'Płatność z panelu';
    return { klucz: 'seria:' + p.id, nazwa, konto_id: tekst('konto') || null, pola: { nazwa, typ: p.typ, kwota: p.kwota, termin: p.termin, kategoria_id: kategorie.has(p.kategoria_id) ? p.kategoria_id : null, osoba_id: null,
      powtarzanie: p.powtarzanie || null, co_ile: p.powtarzanie ? p.co_ile || 1 : null, liczba_rat: p.powtarzanie && p.liczba_rat || null, koniec: p.powtarzanie && p.koniec || null, panel_id: p.id,
      ...(p.subskrypcja === true && { subskrypcja: true }), ...(wydatek && Object.hasOwn(FILARY, p.filar) && { filar: p.filar }), ...(wydatek && tekst('cel_id') && { cel_id: tekst('cel_id') }), ...(tekst('tagi') && { tagi: tekst('tagi') }), ...(tekst('notatka') && { opis: tekst('notatka') }) } };
  });
}
export const stanGarazu = g => g.kwota + '|' + g.termin;
/** Ten sam koszt dwa razy w planie: starszy znika, a jego termin oszczędności przechodzi na nowy, jeśli ten go nie ma. */
export const zostawJeden = ({ w, podwojny }) => [
  { tabela: 'PLANOWANE', id: podwojny.p.id, pola: { status: 'anulowana' } },
  ...(podwojny.p.horyzont && !w.p.horyzont ? [{ tabela: 'PLANOWANE', id: w.p.id, pola: { horyzont: podwojny.p.horyzont } }] : []),
];
/** Przyjęcie zmiany z Garażu. Przełożony albo częściowo zapłacony termin zmienia się w wyjątku, żeby nie zgubić wpłat. */
export function przyjmijZmiane({ garaz, w, kwota, termin }) {
  const zmiany = [{ tabela: 'PLANOWANE', id: w.p.id, pola: { garaz_id: garaz.id, garaz_stan: stanGarazu(garaz), kwota, ...(w.ruszone ? {} : { termin }) } }];
  if (w.ruszone) zmiany.push({ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: w.p.id, termin: w.termin, konto_id: w.p.konto_id, przelozono_na: termin, kwota } });
  return zmiany;
}
/** Zaplanowany koszt, który zamyka ten wpis z Garażu. Wpis sprzed terminu, od którego liczy się plan, dotyczy poprzedniego wykonania. */
function planAuta(plan, data, otwarte) {
  return otwarte.find(w => {
    if (!plan || !w.p.garaz_id?.startsWith(plan + ':')) return false;
    const od = w.p.garaz_id.slice(plan.length + 1);
    return /^\d{4}-\d\d-\d\d$/.test(od) ? data > od : Math.abs(ileDni(w.kiedy, data)) <= 60;
  });
}

export const sumaCzesci = czesci => czesci.reduce((s, c) => s + c.znak * c.kwota, 0);

/** Części z tym samym przeznaczeniem razem. Różnica do kwoty paragonu trafia do największego własnego wydatku, żeby nie zmieniać długu mamy. */
function polacz(czesci, kwota) {
  const m = new Map();
  for (const c of czesci) {
    const klucz = c.znak + c.co + (c.pola?.tagi || ''), byla = m.get(klucz);
    if (byla) { byla.kwota += c.kwota; byla.opis = [byla.opis, c.opis].filter(Boolean).join(', '); } else m.set(klucz, { ...c });
  }
  const lista = [...m.values()].filter(c => c.kwota).sort((a, b) => b.kwota - a.kwota), roznica = kwota + sumaCzesci(lista);
  if (!roznica) return lista;
  const cel = lista.find(c => c.znak < 0 && !c.co.startsWith('osoba:')) || lista.find(c => c.znak < 0);
  if (!cel || cel.kwota + roznica <= 0) return [{ co: cel?.co ?? '', znak: -1, kwota, opis: '' }];
  cel.kwota += roznica;
  return lista;
}

/**
 * Pozycje do zatwierdzenia: { klucz, rodzaj, nazwa, data, kwota (ze znakiem), czesci, brak }.
 * Część: { co, znak, kwota, opis }, gdzie `co` znaczy to samo co w imporcie. Wpis ręczny ma też `pola` (typ, tagi, filar, cel_id) i ewentualnie `nowaOsoba`. Klucz trafia do `platnosc_id`, więc zatwierdzona pozycja znika sama.
 */
/** Rata podzielona na dwa konta: terminy z jednego dnia, które razem dają jej kwotę. */
function podzielona(terminy, kwota) {
  return [...new Set(terminy.map(w => w.kiedy))].map(d => terminy.filter(w => w.kiedy === d)).find(l => l.reduce((s, w) => s + w.zostalo, 0) === kwota) || [];
}
export function doZatwierdzenia(most, { transakcje, kategorie, osoby, pominiete, otwarte }) {
  if (!most) return [];
  const gotowe = new Set(transakcje.filter(czyLiczySie).map(t => t.platnosc_id).filter(Boolean)), nowe = k => !gotowe.has(k) && !pominiete.has(k);
  const mama = osoby.find(o => o.rola === 'rozliczenia' && uprosc(o.nazwa) === 'mama');
  const czekajace = most.paragony.filter(p => p.kwota && nowe('paragon:' + p.id)), wybrane = new Map(czekajace.filter(p => p.transakcja).map(p => [p.transakcja, 'paragon:' + p.id]));
  const paragony = czekajace.map(p => {
    const zgadnij = opis => podpowiedz(p.sklep, 'wydatek', transakcje, kategorie) || podpowiedz(opis, 'wydatek', [], kategorie) || '';
    const zKaucja = c => c.kat === 'kaucja' && c.co !== 'dziecko';
    const co = c => zKaucja(c) ? kaucja(c.zwrot ? 1 : -1, kategorie) || '' : planAuta(c.plan, p.data, otwarte) ? 'plan:' + planAuta(c.plan, p.data, otwarte).klucz : c.co === 'dziecko' ? (osoby.some(o => o.id === c.kat && o.rola === 'dziecko') ? 'osoba:' + c.kat : '') : c.co === 'mama' && mama ? 'osoba:' + mama.id : kategorie.has(Z_PANELU[c.co === 'auto' ? 'auto' : c.kat]) ? Z_PANELU[c.co === 'auto' ? 'auto' : c.kat] : zgadnij(c.opis);
    return { klucz: 'paragon:' + p.id, rodzaj: 'paragon', nazwa: p.sklep || 'Paragon', data: p.data, konto_id: typeof p.konto === 'string' ? p.konto : null, kwota: -p.kwota,
      czesci: polacz(p.czesci.map(c => ({ co: co(c), znak: c.zwrot === true ? 1 : -1, kwota: c.kwota, opis: String(c.opis || ''), ...(zKaucja(c) && { pola: { tagi: TAG_KAUCJI } }) })), p.kwota) };
  });
  const wpisy = most.wpisy.filter(w => nowe('wpis:' + w.id)).map(w => {
    const znak = kierunek(w.typ), zwykly = w.typ === 'wydatek' || w.typ === 'przychod', tekst = k => typeof w[k] === 'string' ? w[k].trim().slice(0, 200) : '';
    // Tylko to, czego nie mówi samo `co`.
    const pola = { typ: w.typ, ...(w.typ === 'pozyczka-udzielona' && kategorie.has(w.kategoria_id) && { kategoria_id: w.kategoria_id }), ...((tekst('tagi') || zwykly && tagZNazwy(w.nazwa)) && { tagi: tekst('tagi') || tagZNazwy(w.nazwa) }), ...(w.typ === 'wydatek' && Object.hasOwn(FILARY, w.filar) && { filar: w.filar }), ...(w.typ === 'wydatek' && tekst('cel_id') && { cel_id: tekst('cel_id') }) };
    let co = '', nowaOsoba;
    if (zwykly) co = kategorie.has(w.kategoria_id) ? w.kategoria_id : podpowiedz(w.nazwa, w.typ, transakcje, kategorie) || '';
    else {
      const imie = tekst('osoba'), osoba = osoby.find(o => o.id === w.osoba_id) || (imie && osoby.find(o => o.rola === 'rozliczenia' && uprosc(o.nazwa) === uprosc(imie)));
      // Stałe id: dwa wpisy z tą samą nową osobą nie założą jej dwa razy.
      if (osoba) co = 'osoba:' + osoba.id; else if (imie) { nowaOsoba = imie; co = 'osoba:osoba-z-panelu-' + uprosc(imie).replace(/\s+/g, '-'); }
    }
    return { klucz: 'wpis:' + w.id, rodzaj: 'wpis', nazwa: w.nazwa.slice(0, 120) || 'Wpis z panelu', data: w.data, konto_id: tekst('konto') || null, kwota: znak * w.kwota, czesci: [{ co, znak, kwota: w.kwota, opis: tekst('notatka'), pola, nowaOsoba }] };
  });
  const rozliczenia = most.mama.filter(r => nowe('mama:' + r.miesiac)).map(r => {
    const zajete = new Set(), brak = [], czesci = [];
    // Rozliczenie nie sięga po raty z późniejszych miesięcy: te z tego okresu mogą być już zapłacone w Planowanych.
    const rataZ = (x, rata) => kierunek(x.p.typ) < 0 && x.termin.slice(0, 7) <= r.miesiac && uprosc(x.p.nazwa).includes(uprosc(rata.nazwa));
    let kategoria = '', konto_id = null;
    for (const rata of r.raty) for (let i = 0; i < (rata.ile || 1); i++) {
      if (!rata.kwota) continue;
      const w = otwarte.find(x => !zajete.has(x.klucz) && x.zostalo === rata.kwota && rataZ(x, rata));
      const znalezione = w ? [w] : podzielona(otwarte.filter(x => !zajete.has(x.klucz) && rataZ(x, rata)), rata.kwota);
      if (!znalezione.length) { brak.push(rata.nazwa); continue; }
      for (const x of znalezione) {
        zajete.add(x.klucz);
        kategoria ||= x.p.kategoria_id || '';
        konto_id ||= x.p.konto_id;
        czesci.push({ co: 'plan:' + x.klucz, znak: -1, kwota: x.zostalo, opis: '' });
      }
    }
    // Bez niezapłaconych rat kategoria i konto są takie, jak przy ostatnio zapłaconych.
    const zaplacone = brak.length ? transakcje.filter(t => czyLiczySie(t) && t.planowana_id && kierunek(t.typ) < 0 && r.raty.some(n => uprosc(t.nazwa).includes(uprosc(n.nazwa)))).sort(poKolei) : [];
    kategoria ||= zaplacone.find(t => t.kategoria_id)?.kategoria_id || '';
    konto_id ||= zaplacone[0]?.konto_id || null;
    // Zwrot VAT zmniejsza koszt rat, więc ma ich kategorię.
    if (r.vat) czesci.push({ co: kategoria, znak: 1, kwota: r.vat, opis: 'VAT z faktur' });
    if (r.zakupy) czesci.push({ co: mama ? 'osoba:' + mama.id : '', znak: 1, kwota: r.zakupy, opis: 'Zakupy dla mamy' });
    // Miesiąc zamknięty w panelu nie czeka już na zwrot. Termin to rata z tego miesiąca, a bez niej jego koniec.
    const vat = r.stan === 'rozliczone' ? 0 : r.vat || 0, termin = otwarte.find(x => x.termin.startsWith(r.miesiac) && r.raty.some(n => uprosc(x.p.nazwa).includes(uprosc(n.nazwa))))?.kiedy || r.miesiac + '-28';
    return { klucz: 'mama:' + r.miesiac, rodzaj: 'mama', nazwa: 'Rozliczenie z mamą', miesiac: r.miesiac, wToku: r.stan === 'otwarte', vat, termin, data: null, konto_id, kwota: sumaCzesci(czesci), czesci, brak };
  });
  // Każda pozycja zna wszystkie połączenia, żeby nie zabrać płatności wybranej dla innego paragonu.
  return [...rozliczenia, ...[...wpisy, ...paragony].sort((a, b) => b.data.localeCompare(a.data))].map(p => ({ ...p, wybrane }));
}

const wolna = t => czyLiczySie(t) && !t.platnosc_id && !t.planowana_id && !t.id_pary && !t.typ.startsWith('przelew');
/** Zapisane już płatności, które mogą być tą pozycją: ta sama kwota, blisko w czasie, najpierw połączona w panelu (`wybrane`: id transakcji → klucz paragonu), potem konto rozpoznane na paragonie, potem podobna nazwa. */
export function pasujacePlatnosci(p, transakcje, dzis) {
  const wPanelu = t => p.wybrane?.get(t.id), blisko = t => p.data ? Math.abs(ileDni(p.data, t.data)) <= 3 || splataZakupu(t, p.data) : ileDni(t.data, dzis) <= 45;
  const slowo = uprosc(p.nazwa).split(' ')[0], dalej = t => (wPanelu(t) ? -1000 : 0) + (p.konto_id && t.konto_id !== p.konto_id ? 100 : 0) + (uprosc(t.nazwa).includes(slowo) ? 0 : 10) + (p.data ? Math.abs(ileDni(p.data, t.data)) : 0);
  return transakcje.filter(t => wolna(t) && kierunek(t.typ) * t.kwota === p.kwota && (wPanelu(t) ? wPanelu(t) === p.klucz : blisko(t)))
    .sort((a, b) => dalej(a) - dalej(b) || poKolei(a, b));
}

/** Płatności z wyciągu o trochę innej kwocie, np. przez kaucję: ten sam sklep, do 1 dnia i do 10%, jak w imporcie. Tylko do potwierdzenia, najpierw wybrana w panelu, potem najbliższa kwotą. */
export function podobnePlatnosci(p, transakcje) {
  if (p.rodzaj !== 'paragon') return [];
  const slowo = t => uprosc(t.nazwa).split(/\s+/)[0], roznica = t => Math.abs(t.kwota + p.kwota), wPanelu = t => p.wybrane?.get(t.id);
  return transakcje.filter(t => wolna(t) && t.odcisk && kierunek(t.typ) < 0 && roznica(t) && roznica(t) <= t.kwota / 10 && Math.abs(ileDni(p.data, t.data)) <= 1
    && (wPanelu(t) ? wPanelu(t) === p.klucz : slowo(p).length > 2 && slowo(t) === slowo(p)))
    .sort((a, b) => !!wPanelu(b) - !!wPanelu(a) || roznica(a) - roznica(b) || poKolei(a, b));
}
/** Części z sumą równą kwocie z banku. Wielokrotność 50 gr wygląda na kaucję. Inną różnicę bierze największy własny wydatek, a dopiero bez niego cudzy. */
export function doKwotyBanku(czesci, kwota, kategorie) {
  const roznica = kwota + sumaCzesci(czesci), obca = c => c.co.startsWith('osoba:'), znak = -Math.sign(roznica), co = roznica % 50 === 0 && kaucja(znak, kategorie);
  if (co) return [...czesci, { co, znak, kwota: Math.abs(roznica), opis: 'Kaucja, różnica z bankiem', pola: { tagi: TAG_KAUCJI } }];
  const cel = czesci.filter(c => c.znak < 0 && c.kwota + roznica > 0).sort((a, b) => obca(a) - obca(b) || b.kwota - a.kwota)[0];
  return czesci.map(c => c === cel ? { ...c, kwota: c.kwota + roznica, opis: [`różnica z bankiem ${kwotaTxt(Math.abs(roznica))}`, c.opis].filter(Boolean).join(', ') } : c);
}

/** Spłaty Allegro Pay z wyciągu większe niż ten zakup, bo jedna spłata może zamykać kilka zakupów. */
export const wiekszeSplaty = (p, transakcje) => p.rodzaj !== 'paragon' ? [] : transakcje.filter(t => czyLiczySie(t) && t.typ === 'wydatek' && t.odcisk && !t.platnosc_id && !t.planowana_id && t.kwota > -p.kwota && splataZakupu(t, p.data)).sort(poKolei);

/**
 * Zakup spłacony razem z innymi: dostaje własne wpisy z dnia spłaty, a wpis z banku maleje i czeka na resztę paragonów.
 * Wspólny `odcisk` pilnuje, żeby ponowny import niczego nie dodał.
 */
export function zeSplaty(p, splata, otwarte, dzieci) {
  const { odcisk, import_id, konto_id, data } = splata;
  return [{ tabela: 'TRANSAKCJE', id: splata.id, pola: { kwota: splata.kwota + sumaCzesci(p.czesci) } },
    ...rozpisz(p, { konto_id, data }, otwarte, dzieci).map(z => z.tabela === 'TRANSAKCJE' && z.pola.platnosc_id ? { ...z, pola: { ...z.pola, odcisk, ...(import_id ? { import_id } : {}) }, gdyCofniete: { ...z.gdyCofniete, odcisk: null } } : z)];
}

/**
 * Zmiany dla dane.zapisz(). Z `wpis` dzieli istniejącą płatność: pierwsza część zostaje w jej wierszu, reszta dostaje ten sam `odcisk`,
 * więc suma na koncie się nie zmienia, a ponowny import jej nie powtórzy.
 * dzieci: osoba_id → { konto_dziecka_id, kategoria_id }. Zakup dziecka dostaje drugi wpis na jego koncie.
 */
export function rozpisz({ klucz, nazwa, czesci }, { wpis, konto_id, data }, otwarte, dzieci = new Map()) {
  const zmiany = [], teraz = Date.now(), kwota = sumaCzesci(czesci);
  if (wpis && kwota !== kierunek(wpis.typ) * wpis.kwota) throw new Error('Suma części nie zgadza się z kwotą płatności.');
  // Wiersz z banku zostaje przy części o jego znaku.
  const kolejno = wpis ? [...czesci].sort((a, b) => (b.znak === kierunek(wpis.typ)) - (a.znak === kierunek(wpis.typ))) : czesci;
  kolejno.forEach((c, i) => {
    const { pola, inne } = rodzajWpisu(c.co, c.znak, otwarte);
    // Koszt auta w planie to szacunek: rachunek zamyka go w całości.
    const auto = otwarte.find(w => 'plan:' + w.klucz === c.co && w.p.garaz_id);
    if (auto) inne[0].pola.kwota = auto.zaplacono + c.kwota;
    const wspolne = { nazwa, kategoria_id: null, osoba_id: null, ...pola, ...c.pola, kwota: c.kwota, platnosc_id: wpis?.platnosc_id || klucz, opis: [c.opis, wpis?.opis].filter(Boolean).join(' · ').slice(0, 200) };
    const dziecko = wspolne.typ === 'pozyczka-udzielona' && dzieci.get(pola.osoba_id), dodano = new Date(teraz - i).toISOString();
    if (dziecko) {
      const [rodzic, zakup] = zakupDziecka({ kwota: c.kwota, data: wpis?.data || data, nazwa: c.opis?.slice(0, 120) || nazwa, konto_id: wpis?.konto_id || konto_id, kategoria_id: dziecko.kategoria_id }, { osoba_id: pola.osoba_id, konto_dziecka_id: dziecko.konto_dziecka_id });
      wspolne.id_pary = rodzic.id_pary;
      zmiany.push({ tabela: 'TRANSAKCJE', pola: { ...zakup, status: 'zapisana', dodano }, gdyCofniete: { status: 'anulowana' } });
    }
    if (wpis && !i) zmiany.push({ tabela: 'TRANSAKCJE', id: wpis.id, pola: wspolne });
    else zmiany.push({ tabela: 'TRANSAKCJE', pola: { status: 'zapisana', dodano, konto_id: wpis?.konto_id || konto_id, data: wpis?.data || data, ...wspolne,
      ...(wpis?.odcisk ? { odcisk: wpis.odcisk } : {}), ...(wpis?.import_id ? { import_id: wpis.import_id } : {}), ...(wpis?.splata_id ? { splata_id: wpis.splata_id } : {}) }, gdyCofniete: { status: 'anulowana', odcisk: null } });
    if (c.nowaOsoba) zmiany.push({ tabela: 'OSOBY', id: pola.osoba_id, pola: { nazwa: c.nowaOsoba, rola: 'rozliczenia' } });
    zmiany.push(...inne);
  });
  return zmiany;
}

/**
 * Jedna pozycja zapłacona z kilku kont, np. kartą i gotówką. cele: [{ kwota (ze znakiem), wpis, konto_id, data }], razem na kwotę pozycji.
 * Części wypełniają kolejne płatności, a na granicy dzielą się na dwie. Zwraca zmiany osobno dla każdej płatności.
 */
export function rozpiszNaKonta(p, cele, otwarte, dzieci) {
  if (cele.reduce((s, c) => s + c.kwota, 0) !== sumaCzesci(p.czesci)) throw new Error('Suma płatności nie zgadza się z kwotą paragonu.');
  const znak = Math.sign(sumaCzesci(p.czesci)), zostalo = p.czesci.filter(c => c.znak === znak).map(c => ({ ...c })), odwrotne = p.czesci.filter(c => c.znak !== znak);
  const wynik = cele.map(({ kwota, ...cel }, i) => {
    const czesci = i ? [] : [...odwrotne];
    for (let brak = Math.abs(kwota) + czesci.reduce((s, c) => s + c.kwota, 0); brak > 0;) {
      const c = zostalo[0], ile = Math.min(brak, c.kwota);
      czesci.push({ ...c, kwota: ile });
      brak -= ile;
      if (!(c.kwota -= ile)) zostalo.shift();
    }
    const zmiany = rozpisz({ ...p, czesci }, cel, otwarte, dzieci);
    // Druga płatność tego samego kosztu z planu dolicza się do pierwszej.
    otwarte = otwarte.map(w => ({ ...w, zaplacono: w.zaplacono + czesci.filter(c => c.co === 'plan:' + w.klucz).reduce((s, c) => s + c.kwota, 0) }));
    return zmiany;
  });
  // Termin z planu zmienia się raz, z kwotą po ostatniej płatności.
  const ostatnia = new Map(wynik.flat().filter(z => z.tabela === 'PLANOWANE_WYJATKI').map(z => [z.id, z]));
  return wynik.map(l => l.filter(z => z.tabela !== 'PLANOWANE_WYJATKI' || ostatnia.get(z.id) === z));
}
