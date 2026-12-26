// Reguły pieniężne. Bez DOM i bez bazy, żeby dało się je sprawdzić testem.
// Kwoty to liczby całkowite w groszach, zawsze dodatnie. Kierunek wynika z typu.

const ZNAK = {
  'wydatek': -1,
  'przychod': 1,
  'przelew-wyplyw': -1,
  'przelew-wplyw': 1,
  'pozyczka-udzielona': -1,
  'pozyczka-otrzymana': 1,
  'splata-otrzymana': 1,
  'splata-oddana': -1,
};
export const TYPY = Object.keys(ZNAK);
/** 1, gdy pieniądze wpływają na konto, -1, gdy wypływają. */
export const kierunek = typ => ZNAK[typ];
export const FILARY = { potrzeby: 'Potrzeby', zachcianki: 'Zachcianki', majatek: 'Majątek' };

/** "1 234,56", "1.234,56 zł", "-12.5" → grosze; null, gdy to nie kwota. */
export function grosze(tekst) {
  let t = String(tekst ?? '').replace(/zł|pln/gi, '').replace(/[\s\u00a0\u202f]/g, '').replace('−', '-');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '');
  const m = t.match(/^(-?)(\d{1,11})(?:[.,](\d{0,2}))?$/);
  if (!m) return null;
  const g = Number(m[2]) * 100 + Number((m[3] || '').padEnd(2, '0'));
  return m[1] && g ? -g : g;
}

export function kwotaTxt(g, waluta = 'PLN') {
  return new Intl.NumberFormat('pl-PL', { style: 'currency', currency: waluta, useGrouping: 'always' }).format(g / 100).replace('-', '−');
}

/** Grosze w innej walucie → grosze PLN; null, gdy nie ma kursu. kursy: { EUR: 4.25, … } */
export const wZlotych = (kwota, waluta, kursy) => (waluta || 'PLN') === 'PLN' ? kwota : kursy?.[waluta] ? Math.round(kwota * kursy[waluta]) : null;

export const czyLiczySie = t => t.status !== 'anulowana';

/** Zmiana salda konta wywołana transakcją, ze znakiem. */
export function ruch(t) {
  if (!czyLiczySie(t)) return 0;
  if (!(t.typ in ZNAK)) throw new Error('Nieznany typ transakcji: ' + t.typ);
  return ZNAK[t.typ] * t.kwota;
}

/** Saldo = saldo_startowe + ruchy PO dniu data_salda. Wcześniejsza historia już w nim jest. */
export function saldo(konto, transakcje) {
  let s = konto.saldo_startowe || 0;
  for (const t of transakcje)
    if (t.konto_id === konto.id && (!konto.data_salda || t.data > konto.data_salda)) s += ruch(t);
  return s;
}

/** Ile z pożyczki jest do oddania. `kwota_rozliczona` to część rozliczona poza aplikacją: zamyka dług bez wpływu na konto. */
export const doOddania = t => t.kwota - Math.min(t.kwota, t.kwota_rozliczona || 0);

/** Pożyczki z jedną osobą: ile ona oddaje Tobie i ile Ty jej. Raty bez zapisanej pożyczki nie robią z niej dłużnika. */
export function rozliczenie(osoba_id, transakcje) {
  const s = Object.fromEntries(TYPY.map(t => [t, 0]));
  for (const t of transakcje) if (t.osoba_id === osoba_id && czyLiczySie(t)) s[t.typ] += t.typ.startsWith('pozyczka') ? doOddania(t) : t.kwota;
  return { oddaje: Math.max(0, s['pozyczka-udzielona'] - s['splata-otrzymana']), oddajesz: Math.max(0, s['pozyczka-otrzymana'] - s['splata-oddana']) };
}

/**
 * Filar 50/30/20 albo null, gdy wpis jest poza budżetem (przelew, pożyczka, przychód).
 * Wyjątki: rata pożyczki z planu to potrzeba, a przelew oznaczony jako odłożony to majątek.
 */
export function filar(t, kategorie) {
  if (!czyLiczySie(t)) return null;
  if (t.typ === 'splata-oddana' && t.planowana_id) return 'potrzeby';
  if (t.typ === 'przelew-wyplyw') return t.filar === 'majatek' ? 'majatek' : null;
  if (t.typ !== 'wydatek') return null;
  if (t.filar in FILARY) return t.filar;
  let k = kategorie.get(t.kategoria_id);
  if (k?.rodzic_id) k = kategorie.get(k.rodzic_id);
  return k && k.grupa in FILARY ? k.grupa : null;
}

/** Wypłata kieszonkowego: wydatek rodzica i wpływ na konto dziecka, połączone jak przelew. Budżet liczy tylko wydatek. */
export function kieszonkowe(wydatek, konto_dziecka_id) {
  if (wydatek.konto_id === konto_dziecka_id) throw new Error('Kieszonkowe wypłacasz ze swojego konta, a nie z konta dziecka.');
  const { kwota, data, nazwa, kategoria_id } = wydatek, id_pary = crypto.randomUUID();
  return [{ ...wydatek, id_pary }, { typ: 'przychod', kwota, data, nazwa, kategoria_id, konto_id: konto_dziecka_id, id_pary }];
}

/**
 * Rodzic płaci za zakup dziecka: pożyczka z konta rodzica i wydatek na koncie dziecka.
 * W budżecie domu nie liczy się nic, bo te pieniądze policzyła już wypłata kieszonkowego.
 * Pozostałe pola wpisu, np. platnosc_id z paragonu, zostają tylko po stronie rodzica, bo tylko ją widzi bank.
 */
export function zakupDziecka(wpis, { osoba_id, konto_dziecka_id }) {
  const { kwota, data, nazwa, kategoria_id } = wpis, id_pary = crypto.randomUUID();
  if (wpis.konto_id === konto_dziecka_id) throw new Error('Wybierz konto rodzica, a nie dziecka.');
  return [{ ...wpis, typ: 'pozyczka-udzielona', kategoria_id: null, osoba_id, id_pary }, { typ: 'wydatek', kwota, data, nazwa, kategoria_id, konto_id: konto_dziecka_id, id_pary }];
}

/** Przelew własny (także zasilenie karty krypto): dwa wiersze ze wspólnym id_pary. */
export function przelew({ z, na, kwota, kwotaNa = kwota, data, nazwa = 'Przelew własny' }) {
  if (z === na) throw new Error('Wybierz dwa różne konta.');
  if (!(Number.isInteger(kwota) && Number.isInteger(kwotaNa) && kwota > 0 && kwotaNa > 0)) throw new Error('Kwota przelewu musi być większa od zera.');
  const wspolne = { id_pary: crypto.randomUUID(), data, nazwa, status: 'zapisana' };
  return [
    { id: crypto.randomUUID(), ...wspolne, typ: 'przelew-wyplyw', konto_id: z, kwota },
    { id: crypto.randomUUID(), ...wspolne, typ: 'przelew-wplyw', konto_id: na, kwota: kwotaNa },
  ];
}
