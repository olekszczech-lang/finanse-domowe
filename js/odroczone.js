// Zakupy z odroczoną płatnością (Allegro Pay). Bez DOM i bez bazy, żeby dało się je sprawdzić testem.
// Konto ze `splata_z` to dług: zakup jest wydatkiem z tego konta, a spłata przelewem na nie z konta `splata_z`.
import { kierunek, przelew, czyLiczySie } from './pieniadze.js';
import { dodajDni, ileDni } from './planowane.js';

/** Różnica z zaokrąglenia rat, która nie robi zaległości ani nadpłaty (w groszach). */
const ZAOKRAGLENIE = 20;
const bliskie = (a, b) => Math.abs(a - b) <= ZAOKRAGLENIE;
export const pasujeDoRaty = (w, kwota) => w.p.konto_do_id ? bliskie(w.zostalo, kwota) : w.zostalo === kwota;

/** Bez konta Allegro Pay spłata jest w wyciągu zwykłym wydatkiem u „AllegroPay”. Zakup był wcześniej: 30 dni odroczenia i zapas na spóźnienie. */
export const splataZakupu = (t, dataZakupu) => {
  const dni = ileDni(dataZakupu, t.data);
  return /allegro\s*pay/i.test(t.nazwa + ' ' + (t.opis || '')) && dni >= 0 && dni <= 45;
};

/** Allegro Pay: raty płaci się 10. dnia miesiąca, pierwszą nie wcześniej niż 30 dni po zakupie. */
export function pierwszaRata(dataZakupu, dzis) {
  const od = [dodajDni(dataZakupu, 30), dzis].sort()[1], [r, m, d] = od.split('-').map(Number);
  return new Date(Date.UTC(r, m - (d > 10 ? 0 : 1), 10)).toISOString().slice(0, 10);
}

const seria = pola => ({ tabela: 'PLANOWANE', pola: { typ: 'przelew-wyplyw', kategoria_id: null, osoba_id: null, status: 'aktywna', ...pola }, gdyCofniete: { status: 'anulowana' } });
const wyjatek = (w, pola) => ({ tabela: 'PLANOWANE_WYJATKI', id: w.klucz, pola: { planowana_id: w.p.id, termin: w.termin, konto_id: w.p.konto_id, ...pola }, gdyCofniete: Object.fromEntries(Object.keys(pola).map(k => [k, null])) });

/** Dokłada do nowych wpisów spłatę za 30 dni. Zmiany muszą mieć id. Wpisy z jednej płatności mają jedną spłatę. */
export function zeSplatami(zmiany, konta) {
  const grupy = new Map();
  for (const z of zmiany) {
    const { typ, konto_id, platnosc_id } = z.pola;
    if (z.tabela === 'TRANSAKCJE' && konta.get(konto_id)?.splata_z && kierunek(typ) < 0 && !typ.startsWith('przelew')) grupy.set(platnosc_id || z.id, [...(grupy.get(platnosc_id || z.id) || []), z]);
  }
  return zmiany.concat([...grupy.values()].map(lista => {
    const { konto_id, nazwa, data } = lista[0].pola, konto = konta.get(konto_id), splata_id = crypto.randomUUID();
    for (const z of lista) z.pola.splata_id = splata_id;
    return seria({ nazwa: `${konto.nazwa}: ${nazwa}`, kwota: lista.reduce((s, z) => s + z.pola.kwota, 0), konto_id: konto.splata_z, konto_do_id: konto_id, termin: dodajDni(data, 30), data_zakupu: data, splata_id });
  }));
}

/**
 * Przelew na konto odroczone zamyka terminy: ten o takiej samej kwocie, a gdy go nie ma, kolejno najstarsze. Nadwyżka to zwykły przelew.
 * Zmniejsza `zostalo` w podanych terminach, więc kilka spłat z jednego wyciągu nie trafi w ten sam termin.
 */
export function splata({ z, na, kwota, data, nazwa }, terminy) {
  const lista = terminy.filter(w => w.p.konto_do_id === na && w.zostalo > 0 && !(w.p.data_zakupu > data)).sort((a, b) => a.kiedy < b.kiedy ? -1 : a.kiedy > b.kiedy ? 1 : 0);
  const rowny = lista.filter(w => bliskie(w.zostalo, kwota)).sort((a, b) => Math.abs(a.zostalo - kwota) - Math.abs(b.zostalo - kwota))[0];
  const wpisy = [], inne = [], platnosc_id = 'splata:' + crypto.randomUUID();
  let reszta = kwota;
  for (const w of rowny ? [rowny] : lista) {
    if (!reszta) break;
    const calosc = bliskie(w.zostalo, reszta), ile = calosc ? reszta : Math.min(reszta, w.zostalo), [minus, plus] = przelew({ z, na, kwota: ile, data, nazwa: w.p.nazwa });
    wpisy.push([{ ...minus, planowana_id: w.p.id, planowany_termin: w.termin, platnosc_id }, plus]);
    inne.push(wyjatek(w, { kwota: calosc ? w.zaplacono + ile : w.kwota }));
    w.zaplacono += ile;
    w.zostalo = calosc ? 0 : w.zostalo - ile;
    reszta -= ile;
  }
  if (reszta) wpisy.push(przelew({ z, na, kwota: reszta, data, nazwa }).map((t, i) => i ? t : { ...t, platnosc_id }));
  return { wpisy: wpisy.flat(), inne };
}

/** Nowy rozkład spłaty wybranych terminów: jedna albo kilka rat, inna data albo konto. `razem` większe niż dług to koszt rat, czyli wydatek. */
export function rozloz({ terminy, transakcje, razem, raty, termin, konto_id, dzis }) {
  const dlug = terminy.reduce((s, w) => s + w.zostalo, 0), grupy = new Set(terminy.map(w => w.p.splata_id)), konto_do_id = terminy[0].p.konto_do_id;
  if (razem < dlug) throw new Error('Razem do spłaty nie może być mniej niż teraz zostało.');
  const splata_id = crypto.randomUUID(), id = crypto.randomUUID(), rata = Math.round(razem / raty), pierwsza = razem - rata * (raty - 1);
  if (rata < 1 || pierwsza < 1) throw new Error('Ta kwota jest za mała na tyle rat.');
  const zakupy = transakcje.filter(t => grupy.has(t.splata_id)), nazwy = [...new Set(terminy.map(w => w.p.nazwa))];
  const nazwa = nazwy[0] + (nazwy.length > 1 ? ` i ${nazwy.length - 1} więcej` : '');
  const nowa = seria({ nazwa, kwota: rata, konto_id, konto_do_id, termin, data_zakupu: terminy.map(w => w.p.data_zakupu || '').sort().at(-1), splata_id, ...(raty > 1 ? { powtarzanie: 'miesiac', co_ile: 1, liczba_rat: raty } : {}) });
  return [
    ...terminy.map(w => wyjatek(w, { status: 'pominieta' })),
    ...zakupy.map(t => ({ tabela: 'TRANSAKCJE', id: t.id, pola: { splata_id } })),
    { ...nowa, id },
    ...(pierwsza === rata ? [] : [wyjatek({ klucz: id + ':' + termin, termin, p: { id, konto_id } }, { kwota: pierwsza })]),
    ...(razem === dlug ? [] : [{ tabela: 'TRANSAKCJE', pola: { typ: 'wydatek', status: 'zapisana', dodano: new Date().toISOString(), data: dzis, kwota: razem - dlug, konto_id: konto_do_id, kategoria_id: zakupy.find(t => czyLiczySie(t) && t.kategoria_id)?.kategoria_id || null, nazwa: 'Koszt rat, ' + nazwa, splata_id }, gdyCofniete: { status: 'anulowana' } }]),
  ];
}

const SPRAWDZ = 'Sprawdź spłatę w Pożyczkach, bo zakup się zmienił.';
const rodzenstwo = (t, transakcje, bez) => transakcje.filter(x => x.splata_id === t.splata_id && !bez.has(x.id) && czyLiczySie(x));

/** Anulowany zakup zabiera swoją spłatę z planu, a przywrócony ją oddaje. */
export function poStatusie(wpisy, status, { transakcje, planowane }) {
  const bez = new Set(wpisy.map(t => t.id)), idy = new Set(), inne = [];
  let uwaga = '';
  for (const t of wpisy) if (t.splata_id && !idy.has(t.splata_id)) {
    idy.add(t.splata_id);
    if (rodzenstwo(t, transakcje, bez).length) uwaga = SPRAWDZ;
    else for (const p of planowane) if (p.splata_id === t.splata_id) inne.push({ tabela: 'PLANOWANE', id: p.id, pola: { status: status === 'anulowana' ? 'anulowana' : 'aktywna' } });
  }
  return { inne, uwaga };
}

/** Edycja zakupu: zmiany, które trzeba zapisać razem z nim. `pola` to nowe pola wpisu. */
export function poEdycji(t, pola, { transakcje, planowane, konta, otwarte }) {
  const serie = planowane.filter(p => t.splata_id && p.splata_id === t.splata_id && p.status !== 'anulowana'), odroczony = !!konta.get(pola.konto_id)?.splata_z && kierunek(pola.typ) < 0;
  if (!czyLiczySie(t)) return { pola, inne: [], uwaga: '' };
  if (t.splata_id && odroczony && pola.konto_id === t.konto_id) {
    const terminy = otwarte.filter(w => serie.includes(w.p)), roznica = pola.kwota - t.kwota, [w] = terminy;
    if (!roznica || !serie.length) return { pola, inne: [], uwaga: '' };
    if (terminy.length !== 1 || w.zostalo + roznica <= 0) return { pola, inne: [], uwaga: SPRAWDZ };
    return { pola, inne: [w.ruszone || w.p.powtarzanie ? wyjatek(w, { kwota: w.kwota + roznica }) : { tabela: 'PLANOWANE', id: w.p.id, pola: { kwota: w.kwota + roznica } }], uwaga: '' };
  }
  const wspolna = t.splata_id && rodzenstwo(t, transakcje, new Set([t.id])).length > 0;
  const inne = wspolna ? [] : serie.map(p => ({ tabela: 'PLANOWANE', id: p.id, pola: { status: 'anulowana' } }));
  const [{ pola: nowe }, ...plan] = zeSplatami([{ tabela: 'TRANSAKCJE', id: t.id, pola: { ...pola, ...(t.splata_id ? { splata_id: null } : {}) } }], konta);
  return { pola: nowe, inne: [...inne, ...plan], uwaga: wspolna ? SPRAWDZ : '' };
}
