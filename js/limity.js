// Limity kategorii i podkategorii, ich miejsce w planie i porównanie planu z wydatkami. Bez DOM i bez bazy, żeby dało się to sprawdzić testem.
import { filar } from './pieniadze.js';
import { zalicz, miesiacBudzetu, dziecka, naZlote, sasiedni } from './budzet.js';
import { dodajDni, ileDni } from './planowane.js';

const koniecMiesiaca = m => dodajDni(sasiedni(m, 1) + '-01', -1);

/** Limit obowiązujący w miesiącu: { kwota, konto_id }. Zmiana działa od swojego miesiąca, więc zamknięte miesiące pamiętają stary limit. */
export function limitW(k, miesiac, limity) {
  const z = limity.filter(l => l.kategoria_id === k.id && l.status !== 'anulowana' && l.od <= miesiac).sort((a, b) => b.od.localeCompare(a.od))[0];
  return z ? { kwota: z.kwota || 0, konto_id: z.z_konta_id || null } : { kwota: k.kwota_limitu || 0, konto_id: null };
}

/**
 * Map(id → { wydane, plan, otwarte }); id: kategoria główna, podkategoria, 'raty', 'bez' albo 'inne' (wpisy z ręcznie zmienioną grupą, które nie obciążają swojej kategorii).
 * Kategoria główna ma w sobie podkategorie. plan: terminy z tego miesiąca, także zapłacone. otwarte: jeszcze niezapłacone, w bieżącym miesiącu razem z zaległymi.
 * terminy: wszystkie z planowane.wystapienia(). Suma `wydane` po głównych to „Wydatki” z budżetu.
 */
export function wezly(miesiac, { transakcje, terminy, kategorie, konta, osoby, kursy, dzis }) {
  const w = new Map(), teraz = dzis.slice(0, 7);
  const dodaj = (id, kategoria_id, co, pole, kwota) => {
    const k = kategorie.get(kategoria_id), swoja = !k || id === 'raty' || (k.rodzic_id ? kategorie.get(k.rodzic_id) : k)?.grupa === co;
    for (const x of !swoja ? ['inne'] : k?.rodzic_id && id !== 'raty' ? [id, k.id] : [id]) {
      if (!w.has(x)) w.set(x, { wydane: 0, plan: 0, otwarte: 0 });
      w.get(x)[pole] += kwota;
    }
  };
  for (const t of transakcje) {
    const p = miesiacBudzetu(t) === miesiac && zalicz(t, { kategorie, konta, osoby, kursy });
    if (p && ['potrzeby', 'zachcianki', 'bez'].includes(p.co)) dodaj(p.id, t.kategoria_id, p.co, 'wydane', p.kwota);
  }
  for (const { p, kiedy, zostalo, otwarte } of terminy) {
    const m = kiedy.slice(0, 7), zalegle = m < miesiac && miesiac === teraz, pominiety = !otwarte && zostalo > 0;
    if ((m !== miesiac && !zalegle) || pominiety || dziecka(p, konta, osoby)) continue;
    const f = filar({ ...p, planowana_id: p.id }, kategorie) || (p.typ === 'wydatek' ? 'bez' : null), k = kategorie.get(p.kategoria_id);
    if (!f || f === 'majatek') continue;
    const id = p.typ === 'splata-oddana' ? 'raty' : k?.rodzic_id || k?.id || 'bez';
    // Kwota z serii, bo termin po zapłaceniu pamięta już kwotę zapłaconą.
    if (!zalegle) dodaj(id, p.kategoria_id, f, 'plan', naZlote(p.kwota, p, konta, kursy) ?? 0);
    if (otwarte && miesiac >= teraz) dodaj(id, p.kategoria_id, f, 'otwarte', naZlote(zostalo, p, konta, kursy) ?? 0);
  }
  return w;
}
const PUSTY = { wydane: 0, plan: 0, otwarte: 0 };
const wydatkowe = kategorie => [...kategorie.values()].filter(k => !k.rodzic_id && ['potrzeby', 'zachcianki'].includes(k.grupa));
const podkategorie = (id, kategorie) => [...kategorie.values()].filter(k => k.rodzic_id === id);

/**
 * Ile zostało z limitów: [{ k, kwota, konto_id, wydane, otwarte, zostalo }]. zostalo: limit bez zakupów i bez płatności, które czekają w planie.
 * Limit całej kategorii obejmuje podkategorie, więc ich limity nie liczą się wtedy drugi raz.
 */
export function stanLimitow(miesiac, dane) {
  const w = wezly(miesiac, dane), { kategorie, limity } = dane;
  return wydatkowe(kategorie).flatMap(k => limitW(k, miesiac, limity).kwota ? [k] : podkategorie(k.id, kategorie)).flatMap(k => {
    const l = limitW(k, miesiac, limity), { wydane, otwarte } = w.get(k.id) || PUSTY;
    return l.kwota ? [{ k, ...l, wydane, otwarte, zostalo: Math.max(0, l.kwota - wydane - otwarte) }] : [];
  });
}

/**
 * Reszta limitów jako terminy, po jednym na miesiąc do dnia `doDnia`, w walucie konta limitu. Gdy okres kończy się w środku miesiąca, liczy się część za te dni.
 */
// shortcut: okres „Od–do”, który zaczyna się w środku miesiąca, bierze też dni sprzed niego; liczyć od jego początku, gdy to zacznie mylić.
export function terminyLimitow(doDnia, dane) {
  const { dzis, konta, kursy } = dane, lista = [];
  for (let m = dzis.slice(0, 7); m + '-01' <= doDnia; m = sasiedni(m, 1)) {
    const od = m === dzis.slice(0, 7) ? dzis : m + '-01', koniec = koniecMiesiaca(m), kiedy = koniec > doDnia ? doDnia : koniec;
    // Przyszłe miesiące nie mają jeszcze zakupów.
    for (const l of stanLimitow(m, od === dzis ? dane : { ...dane, transakcje: [] })) {
      const zl = Math.round(l.zostalo * (ileDni(od, kiedy) + 1) / (ileDni(od, koniec) + 1)), waluta = konta.get(l.konto_id)?.waluta || 'PLN';
      const kurs = waluta === 'PLN' ? 1 : kursy?.[waluta], konto_id = kurs ? l.konto_id : null;
      if (zl) lista.push({ klucz: `limit:${l.k.id}:${m}`, limit: l, miesiacLimitu: m, czesc: kiedy < koniec, kiedy, termin: kiedy, zostalo: Math.round(zl / (kurs || 1)),
        p: { typ: 'wydatek', nazwa: l.k.nazwa, kategoria_id: l.k.id, konto_id } });
    }
  }
  return lista;
}

/**
 * Plan i wydatki miesiąca: { plan, wydane, pozaPlanem, wiersze: [{ id, plan, wydane, limit, pod: [to samo] }] }.
 * Plan kategorii to jej limit, a bez niego limity podkategorii i płatności z Planowanych. pozaPlanem: wydane w kategoriach bez planu.
 */
export function raport(miesiac, dane) {
  const w = wezly(miesiac, dane), { kategorie, limity } = dane;
  const wiersz = (id, plan, limit, pod = []) => ({ id, plan, wydane: (w.get(id) || PUSTY).wydane, limit, pod });
  const glowne = wydatkowe(kategorie).map(k => {
    const limit = limitW(k, miesiac, limity).kwota;
    let reszta = (w.get(k.id) || PUSTY).plan;
    const pod = podkategorie(k.id, kategorie).map(s => {
      const l = limitW(s, miesiac, limity).kwota, { plan } = w.get(s.id) || PUSTY;
      if (l) reszta += l - plan;
      return wiersz(s.id, l || plan, !!l);
    }).filter(s => s.plan);
    return wiersz(k.id, limit || reszta, !!limit, pod);
  });
  const wiersze = [...glowne, ...['raty', 'bez', 'inne'].map(id => wiersz(id, (w.get(id) || PUSTY).plan, false))].filter(x => x.plan || x.wydane).sort((a, b) => b.plan - a.plan || b.wydane - a.wydane);
  const suma = (pole, lista = wiersze) => lista.reduce((s, x) => s + x[pole], 0);
  return { plan: suma('plan'), wydane: suma('wydane'), pozaPlanem: suma('wydane', wiersze.filter(x => !x.plan)), wiersze };
}
/** Kategorie i podkategorie, które wyszły ponad swój limit. */
export const ponadLimit = r => r.wiersze.flatMap(x => [x, ...x.pod]).filter(x => x.limit && x.wydane > x.plan);

/** Miesiąc pierwszego limitu albo null. Wcześniej nie było planu, więc nie ma czego porównywać. */
export const pierwszyMiesiac = limity => limity.filter(l => l.status !== 'anulowana' && l.kwota).map(l => l.od).sort()[0] || null;

/** Wydatki z trzech pełnych miesięcy przed `miesiac`, od najstarszego: [{ miesiac, wezly }]. Miesiące sprzed pierwszego wpisu odpadają. */
export function historia(miesiac, dane) {
  const pierwszy = dane.transakcje.reduce((m, t) => t.data.slice(0, 7) < m ? t.data.slice(0, 7) : m, miesiac);
  return [-3, -2, -1].map(o => sasiedni(miesiac, o)).filter(m => m >= pierwszy).map(m => ({ miesiac: m, wezly: wezly(m, { ...dane, terminy: [] }) }));
}
/** Średnia miesięczna w górę do 10 zł; 0, gdy nie ma wydatków. */
export const srednia = (id, h) => h.length ? Math.max(0, Math.ceil(h.reduce((s, x) => s + (x.wezly.get(id)?.wydane || 0), 0) / h.length / 1000) * 1000) : 0;

/**
 * Kategorie bez limitu, w których bywają zwykłe zakupy: [{ k, kwota }]. Zwykły zakup nie zamyka terminu z planu i nie należy do podkategorii, którą plan już opłaca.
 * Kategoria musi mieć takie zakupy w dwóch z ostatnich trzech miesięcy.
 */
export function propozycje(miesiac, dane, h) {
  const { kategorie, limity, transakcje, planowane } = dane, wPlanie = new Set(planowane.filter(p => p.status !== 'anulowana' && p.powtarzanie).map(p => p.kategoria_id)), kiedy = new Map(), miesiace = new Set(h.map(x => x.miesiac));
  for (const t of transakcje) {
    const k = kategorie.get(t.kategoria_id), m = miesiacBudzetu(t);
    if (!k || t.typ !== 'wydatek' || t.planowana_id || (k.rodzic_id && wPlanie.has(k.id)) || !miesiace.has(m) || !zalicz(t, dane)) continue;
    const id = k.rodzic_id || k.id;
    kiedy.set(id, (kiedy.get(id) || new Set()).add(m));
  }
  return wydatkowe(kategorie).filter(k => !k.ukryta && (kiedy.get(k.id)?.size || 0) >= Math.min(2, h.length) && h.length && ![k, ...podkategorie(k.id, kategorie)].some(x => limitW(x, miesiac, limity).kwota))
    .map(k => ({ k, kwota: srednia(k.id, h) })).filter(x => x.kwota).sort((a, b) => b.kwota - a.kwota);
}

/** Konto, z którego najczęściej płacono w tej kategorii od dnia `od`; tylko z Set `dozwolone`. */
export function czesteKonto(id, od, dozwolone, { transakcje, kategorie }) {
  const ile = new Map();
  for (const t of transakcje) if (t.typ === 'wydatek' && t.status !== 'anulowana' && t.data >= od && dozwolone.has(t.konto_id) && (t.kategoria_id === id || kategorie.get(t.kategoria_id)?.rodzic_id === id)) ile.set(t.konto_id, (ile.get(t.konto_id) || 0) + 1);
  return [...ile].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}
