// Ruchy z OKX: co to było, ile kosztowało i na co są te pieniądze. Bez DOM i bazy. Kwoty EUR w centach, PLN w groszach.
import { czyLiczySie } from './pieniadze.js';
import { wazne, bezSzumu, UBYWA } from './krypto.js';

const WALUTY = ['EUR', 'PLN', 'USD'], STABLE = ['USDG', 'USDC', 'USDT', 'EURC', 'EURI', 'RLUSD', 'PYUSD', 'DAI'];
/** Kody z „Asset bills history” w dokumentacji OKX (30.12.2026). Zakup i zapłata to dwa osobne wiersze. */
const HANDEL = [116, 117, 200, 272, 273];
const RODZAJ = Object.fromEntries(Object.entries({
  wplata: [1], wyplata: [2], handlowe: [130, 131],
  earn: [75, 80, 137, 304, 329, 339, 348, 509], zearn: [76, 82, 305, 306, 340, 341, 342, 349, 511],
  nagroda: [28, 48, 49, 83, 89, 139, 151, 229, 232, 300, 307, 308, 309, 343, 344, 350, 354, 400, 408, 516, 523],
}).flatMap(([co, kody]) => kody.map(k => [k, co])));
/** Opisane w dokumentacji, ale tu nieużywane. Pokazują się jako nierozpoznane i niczego nie zapisują. */
const INNE = new Set([13, 20, 21, 22, 23, 47, 68, 72, 73, 74, 77, 78, 84, 118, 124, 132, 133, 134, 135, 138, 146, 150, 152, 160, 161, 162, 163, 172, 173, 174, 175, 176, 177, 178, 179, 180, 181, 185, 187, 189, 195, 196, 197, 198, 199,
  202, 203, 204, 205, 207, 208, 209, 210, 212, 215, 217, 218, 220, 221, 222, 223, 225, 226, 227, 228, 233, 240, 241, 242, 243, 249, 250, 251, 252, 263, 265, 266, 270, 271, 284, 285, 286, 287, 288, 289, 299, 303, 311, 313, 314, 315, 328, 330, 331, 332, 333, 345, 346, 347, 351, 361, 372, 373, 476, 477, 518]);

const ms = r => Date.parse(r.czas), zblizone = (a, b) => Math.abs(a - b) <= Math.max(a, b) * 1e-3;

/** Zlecenie zrealizowane po kawałku ma wiele wierszy konta handlowego → jeden na każdą walutę. Przelewy (typ 1) odpadają wcześniej. */
function zlecenia(handel) {
  const razem = new Map();
  for (const r of handel) {
    const klucz = r.zlecenie ? r.zlecenie + r.symbol : r.id, jest = razem.get(klucz);
    if (jest) jest.ilosc = bezSzumu(jest.ilosc + r.ilosc);
    else razem.set(klucz, { ...r, id: r.zlecenie ? 'zlecenie:' + r.zlecenie : r.id });
  }
  return [...razem.values()];
}

/**
 * Wiersze OKX_RUCHY → [{ id, co, data, czas, kurs, symbol, ilosc, symbol_za?, ilosc_za?, typ_okx? }] od najstarszego, ilości dodatnie.
 * co: wplata, wyplata, zakup (każda wymiana), pay, zpay, earn, zearn, nagroda, handlowe, bezceny (zakup bez drugiej strony), inne.
 * Przelew do OKX Pay ma kod, którego dokumentacja nie podaje (w praktyce 325), więc Pay to stablecoin z nieopisanym kodem.
 */
export function zdarzenia(ruchy) {
  const lista = [...ruchy].sort((a, b) => ms(a) - ms(b)), zamiany = lista.filter(r => r.zrodlo === 'zamiana'), kasa = [...lista.filter(r => r.zrodlo === 'kasa'), ...zlecenia(lista.filter(r => r.zrodlo === 'handel' && r.typ_okx !== 1))];
  const nieznany = r => r.zrodlo === 'kasa' && !RODZAJ[r.typ_okx] && !INNE.has(r.typ_okx) && !HANDEL.includes(r.typ_okx);
  const para = (a, b) => a.zrodlo === b.zrodlo && a.symbol !== b.symbol && (a.zrodlo === 'handel' ? (a.zlecenie || null) === (b.zlecenie || null) && (a.zlecenie || Math.abs(ms(a) - ms(b)) <= 120000) : Math.abs(ms(a) - ms(b)) <= 120000
    && (HANDEL.includes(a.typ_okx) && HANDEL.includes(b.typ_okx) || nieznany(a) && nieznany(b) && (WALUTY.includes(a.symbol) || WALUTY.includes(b.symbol))));
  const uzyte = new Set(), wynik = zamiany.map(({ zrodlo, ...z }) => ({ ...z, co: 'zakup' }));
  const pary = kasa.filter(r => r.ilosc > 0).flatMap(plus => kasa.filter(r => r.ilosc < 0 && para(plus, r)).map(minus => ({ plus, minus, ile: Math.abs(ms(plus) - ms(minus)) }))).sort((a, b) => a.ile - b.ile);
  for (const { plus, minus } of pary) {
    if (uzyte.has(plus) || uzyte.has(minus)) continue;
    uzyte.add(plus).add(minus);
    // Tę samą wymianę OKX może pokazać i w historii konta, i w historii wymian.
    if (zamiany.some(z => z.symbol === plus.symbol && z.symbol_za === minus.symbol && zblizone(z.ilosc, plus.ilosc) && Math.abs(ms(z) - ms(plus)) <= 600000)) continue;
    const { id, data, czas, kurs, symbol, ilosc } = plus;
    wynik.push({ id, data, czas, kurs, symbol, ilosc, symbol_za: minus.symbol, ilosc_za: -minus.ilosc, co: 'zakup' });
  }
  for (const r of kasa) {
    if (uzyte.has(r)) continue;
    const co = r.zrodlo === 'kasa' && (RODZAJ[r.typ_okx] || (HANDEL.includes(r.typ_okx) && r.ilosc > 0 && !WALUTY.includes(r.symbol) && 'bezceny')) || (nieznany(r) && STABLE.includes(r.symbol) ? (r.ilosc < 0 ? 'pay' : 'zpay') : 'inne');
    wynik.push({ id: r.id, data: r.data, czas: r.czas, kurs: r.kurs, symbol: r.symbol, ilosc: Math.abs(r.ilosc), minus: r.ilosc < 0, typ_okx: r.typ_okx, co });
  }
  return wynik.sort((a, b) => ms(a) - ms(b));
}

/** Zdarzenie → pola operacji w Portfelu albo null, gdy niczego w nim nie zmienia. cena(symbol): cena giełdowa w EUR z tej minuty albo null. */
export function doOperacji(z, konto_id, idMonety, cena) {
  if (!['zakup', 'pay', 'zpay', 'nagroda'].includes(z.co)) return null;
  const wEur = (symbol, ile) => symbol === 'EUR' ? ile : cena(symbol) ? ile * cena(symbol) : null, grosze = eur => Math.round(eur * z.kurs * 100);
  const wspolne = { konto_id, data: z.data, dodano: z.czas, status: 'zapisana' }, dostane = wEur(z.symbol, z.ilosc);
  if (z.co === 'nagroda') return { ...wspolne, rodzaj: 'nagroda', moneta_id: idMonety(z.symbol), ilosc: z.ilosc };
  if (!z.kurs) throw new Error('brak kursu NBP');
  if (z.co !== 'zakup') {
    if (dostane === null) throw new Error(`brak ceny ${z.symbol}`);
    return { ...wspolne, rodzaj: z.co, moneta_id: idMonety(z.symbol), ilosc: z.ilosc, kwota: grosze(dostane), waluta: 'EUR', kurs: z.kurs };
  }
  const obca = [z.symbol, z.symbol_za].find(s => WALUTY.includes(s) && s !== 'EUR');
  if (obca) throw new Error(`wymiana z ${obca}, dopisz ją ręcznie`);
  const oddane = wEur(z.symbol_za, z.ilosc_za), koszt = dostane === null || oddane === null ? {} : { kwota_eur_oddana: Math.round(oddane * 100), kwota_eur_dostana: Math.round(dostane * 100) };
  if (z.symbol_za === 'EUR') return { ...wspolne, rodzaj: 'kupno', moneta_id: idMonety(z.symbol), ilosc: z.ilosc, kwota: grosze(z.ilosc_za), kwota_prowizji: 0, waluta: 'EUR', kurs: z.kurs, ...koszt };
  if (z.symbol === 'EUR') return { ...wspolne, rodzaj: 'sprzedaz', moneta_id: idMonety(z.symbol_za), ilosc: z.ilosc_za, kwota: grosze(z.ilosc), kwota_prowizji: 0, waluta: 'EUR', kurs: z.kurs, ...koszt };
  return { ...wspolne, rodzaj: 'zamiana', moneta_id: idMonety(z.symbol), ilosc: z.ilosc, moneta_za_id: idMonety(z.symbol_za), ilosc_za: z.ilosc_za, kurs: z.kurs, ...koszt };
}

/** Ile kosztowała wymiana na giełdzie: { oddane, koszt } w groszach. null, gdy nie wiadomo. Koszt ujemny to zysk na kursie. */
export function kosztWymiany(o) {
  if (o.kwota_eur_oddana != null) return { oddane: Math.round(o.kwota_eur_oddana * o.kurs), koszt: Math.round((o.kwota_eur_oddana - o.kwota_eur_dostana) * o.kurs) };
  return ['kupno', 'sprzedaz'].includes(o.rodzaj) && o.kwota_prowizji ? { oddane: o.kwota, koszt: o.kwota_prowizji } : null;
}

/**
 * Wpłata EUR na OKX → przelew, którym złotówki wymieniono na EUR w banku. Koszt liczony wobec średniego kursu NBP.
 * konta: Set kont OKX. Zwraca Map(id wpłaty → { oddane, koszt }).
 */
// shortcut: jedna wymiana na jedną wpłatę; łączenie kilku, gdy ktoś zacznie dzielić jedną wymianę na kilka przelewów.
export function wymianyWBanku(wplaty, transakcje, konta) {
  const strony = new Map(transakcje.filter(t => t.typ === 'przelew-wplyw' && t.id_pary && czyLiczySie(t)).map(t => [t.id_pary, t.konto_id])), wynik = new Map();
  const wolne = new Set(transakcje.filter(t => t.typ === 'przelew-wyplyw' && czyLiczySie(t) && !konta.has(t.konto_id) && (konta.has(strony.get(t.id_pary)) || /\bEUR\b/i.test(t.nazwa || ''))));
  for (const w of wplaty) {
    if (w.symbol !== 'EUR' || !w.kurs) continue;
    const warte = Math.round(w.ilosc * w.kurs * 100), dni = t => (Date.parse(w.data) - Date.parse(t.data)) / 864e5;
    const t = [...wolne].filter(t => dni(t) >= 0 && dni(t) <= 5 && Math.abs(t.kwota - warte) <= warte * 0.04).sort((a, b) => dni(a) - dni(b) || Math.abs(a.kwota - warte) - Math.abs(b.kwota - warte))[0];
    if (!t) continue;
    wolne.delete(t);
    wynik.set(w.id, { oddane: t.kwota, koszt: t.kwota - warte });
  }
  return wynik;
}

/** Na co jest zakup. Wybiera człowiek przy każdym zakupie (pole `horyzont` operacji). */
export const HORYZONTY = { biezace: 'Bieżące', krotko: 'Krótkoterminowe', srednio: 'Średnioterminowe', dlugo: 'Długoterminowe' };

/**
 * Ile z każdego zakupu zostało na koncie: [{ id, data, moneta_id, ilosc, horyzont }], horyzont null = jeszcze niewybrany.
 * Ubywa najpierw z horyzontu wybranego przy tym ruchu, potem z bieżących i niewybranych, na końcu od najkrótszego.
 * Operacja `termin` przepina `ilosc` monet z `z_horyzontu` na `horyzont`; od tej chwili to osobna partia z id tej operacji.
 */
export function partie(operacje, konto_id) {
  const lista = [], kolejnosc = ['biezace', null, 'krotko', 'srednio', 'dlugo'];
  const zdejmij = (moneta_id, ile, najpierw) => {
    const miejsce = p => najpierw !== undefined && p.horyzont === najpierw ? -1 : kolejnosc.indexOf(p.horyzont);
    for (const p of lista.filter(p => p.moneta_id === moneta_id).sort((a, b) => miejsce(a) - miejsce(b))) {
      const x = Math.min(ile, p.ilosc);
      p.ilosc = bezSzumu(p.ilosc - x);
      ile = bezSzumu(ile - x);
    }
  };
  const zTerminu = (moneta_id, h) => lista.filter(p => p.moneta_id === moneta_id && p.horyzont === h).reduce((s, p) => bezSzumu(s + p.ilosc), 0);
  for (const o of wazne(operacje)) {
    if (o.rodzaj === 'przeniesienie' && o.konto_za_id === konto_id) zdejmij(o.moneta_id, o.ilosc_za);
    if (o.konto_id !== konto_id || o.rodzaj === 'koszty') continue;
    if (o.rodzaj === 'termin') {
      // Nie więcej, niż w tym terminie jest, bo starszy ruch mógł dojść z OKX później.
      const ile = o.moneta_id ? Math.min(o.ilosc, zTerminu(o.moneta_id, o.z_horyzontu || null)) : 0;
      if (ile) { zdejmij(o.moneta_id, ile, o.z_horyzontu || null); lista.push({ id: o.id, data: o.data, moneta_id: o.moneta_id, ilosc: ile, horyzont: o.horyzont || null }); }
      continue;
    }
    if (UBYWA.includes(o.rodzaj)) { zdejmij(o.moneta_id, o.ilosc, o.horyzont || undefined); continue; }
    if (o.rodzaj === 'zamiana') zdejmij(o.moneta_za_id, o.ilosc_za, o.z_horyzontu || undefined);
    // Odsetki z Earn dołączają do największej partii tej monety, żeby nie pytać o każdy grosz.
    const najwieksza = o.rodzaj === 'nagroda' && !o.horyzont && lista.filter(p => p.moneta_id === o.moneta_id && p.ilosc).sort((a, b) => b.ilosc - a.ilosc)[0];
    if (najwieksza) najwieksza.ilosc = bezSzumu(najwieksza.ilosc + o.ilosc);
    else lista.push({ id: o.id, data: o.data, moneta_id: o.moneta_id, ilosc: o.ilosc, horyzont: o.horyzont || null });
  }
  return lista.filter(p => p.ilosc > 0);
}

/**
 * Podział salda Pay w groszach: { biezace, krotko, srednio, dlugo }, suma to saldo. Zasilenie bez wyboru jest bieżące.
 * Wydatki kartą zjadają najpierw bieżące, potem od najkrótszego horyzontu. Operacja `termin` bez monety przepina kwotę w Pay.
 */
export function wPay(operacje, konto_id, saldo) {
  const wynik = {}, moje = wazne(operacje).filter(o => o.konto_id === konto_id), suma = l => l.reduce((s, o) => s + o.kwota, 0), przepiete = moje.filter(o => o.rodzaj === 'termin' && !o.moneta_id);
  let reszta = saldo;
  for (const h of ['dlugo', 'srednio', 'krotko']) {
    const naTermin = suma([...moje.filter(o => o.rodzaj === 'pay'), ...przepiete].filter(o => o.horyzont === h)) - suma(przepiete.filter(o => o.z_horyzontu === h));
    wynik[h] = Math.min(Math.max(0, naTermin), Math.max(0, reszta));
    reszta -= wynik[h];
  }
  return { biezace: reszta, ...wynik };
}

export const stablecoin = symbol => STABLE.includes(symbol);
