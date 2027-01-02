// Wyciągi z banków: odczyt pliku, rozpoznanie operacji i zmiany do zapisania. Bez DOM i bez bazy.
import { pasujeDoRaty, splata, splataZakupu } from './odroczone.js';
import { grosze, kierunek, czyLiczySie, przelew } from './pieniadze.js';
import { podpowiedz, uprosc, poKolei, czyKaucja, kaucja, TAG_KAUCJI } from './transakcje.js';
import { czyWplyw, ileDni, dodajDni } from './planowane.js';

export function csv(tekst) {
  const wiersze = [[]];
  let pole = '', wCudzyslowie = false;
  const koniecPola = () => { wiersze.at(-1).push(pole); pole = ''; };
  for (let i = 0; i < tekst.length; i++) {
    const z = tekst[i];
    if (wCudzyslowie) { if (z !== '"') pole += z; else if (tekst[i + 1] === '"') { pole += z; i++; } else wCudzyslowie = false; }
    else if (z === '"') wCudzyslowie = true;
    else if (z === ',') koniecPola();
    else if (z === '\n') { koniecPola(); wiersze.push([]); }
    else if (z !== '\r') pole += z;
  }
  koniecPola();
  return wiersze.filter(w => w.some(Boolean));
}

function kwotaZ(tekst, gdzie) {
  const g = grosze(tekst);
  if (g === null) throw new Error(`Nie rozumiem kwoty „${tekst}” (${gdzie}). Nic nie zostało zapisane.`);
  return g;
}

const zWielkiej = t => t === t.toUpperCase() ? t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, z => z.toUpperCase()) : t;
/** Nazwa bez numerów sklepów, adresu i formy prawnej. karta: ostatnie słowo to miasto. */
function krotko(tekst, karta) {
  let t = tekst.replace(/^(JMP S\.A\.|UniCreditPL\*)\s*|\*\*\S+/g, '').replace(/\s+(S\. ?A\.|SP\.? ?Z\b|SPÓŁKA|UL\.|ELIXIR|- ).*/i, '').trim();
  if (/^[\w-]+(\.[\w-]+)*\.(pl|com|eu)\s/i.test(t)) return t.split(/\s/)[0];
  const s = t.split(/\s+/).slice(0, karta && t.includes(' ') ? -1 : undefined), cyfra = s.findIndex(x => /\d/.test(x));
  const przed = s.slice(0, cyfra < 0 ? undefined : cyfra).join(' ');
  t = /\p{L}{3}$/u.test(przed) ? przed : s.filter(x => !/\d/.test(x)).join(' ') || t;
  return zWielkiej(t).slice(0, 80);
}

const zKresek = d => d.split('-').reverse().join('-');
function erste(w) {
  const [[, , , , waluta, , , ile], ...reszta] = w;
  if (Number(ile) !== reszta.length) throw new Error(`Plik jest niepełny: bank zapowiada operacji: ${ile}, a jest ich ${reszta.length}.`);
  const wiersze = reszta.map(r => {
    const gdzie = r[0] + ' ' + r[2], kwota = kwotaZ(r[5], gdzie), saldo = kwotaZ(r[6], gdzie);
    const opis = r[2].replace(/^-ID_TR=\S+ ELD:\S+ Zakupy mobilne /, '').replace(/^DOP\. \S+ \S+ /, '').replace(/\s*\d{6}\*+\d{4}/, '');
    const karta = opis.match(/^(.+?) KARTĄ [\d.]+ [A-Z]{3} (.+)$/), [, rodzaj, sklep] = karta || [];
    return { data: zKresek(r[1]), zaksiegowano: zKresek(r[0]), kwota, saldo, opis, nazwa: sklep ? krotko(sklep, true) : krotko(r[3] || opis),
      wlasny: rodzaj === 'PRZELEW', gotowka: /^(WYPŁATA Z BANKOMATU|WPŁATA WE WPŁATOMACIE)/.test(opis), zwrot: /^ZWROT/.test(rodzaj), sklep: /^(PŁATNOŚĆ|ZWROT|Zakup BLIK)/.test(opis) };
  });
  // Salda w nagłówku się nie zgadzają, a kolejność bywa przypadkowa. Ostatnie saldo to takie, od którego żadna operacja się nie zaczyna.
  const przed = new Set(wiersze.map(x => x.saldo - x.kwota)), ostatni = wiersze.map(x => x.zaksiegowano).sort().at(-1);
  const konce = wiersze.filter(x => x.zaksiegowano === ostatni && !przed.has(x.saldo));
  return { bank: 'Erste', waluta, doDnia: ostatni, saldo: konce.length === 1 ? konce[0].saldo : null, wiersze };
}

const MIESIACE = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
function zeSlow(tekst) {
  const [, d, m, r] = tekst.match(/^(\d{1,2}) (\p{L}{3})\p{L}* (\d{4})$/u) || [], nr = MIESIACE.indexOf(m?.toLowerCase());
  if (nr < 0) throw new Error(`Nie rozumiem daty „${tekst}”. Pobierz wyciąg po polsku.`);
  return `${r}-${String(nr + 1).padStart(2, '0')}-${d.padStart(2, '0')}`;
}
function wierszRevoluta(opis, reszta) {
  const nazwa = opis.replace(/^(To|Przelew (od|do):|Płatność od) /, ''), zKarty = /\{xPay\}|(Apple|Google) Pay/.test(opis);
  return { ...reszta, opis, nazwa: zKarty ? 'Zasilenie z karty' : nazwa !== opis ? krotko(nazwa) : nazwa.replace(/^https?:\/\//, ''), wlasny: reszta.wlasny || zKarty };
}
// Przekładanie do kieszeni i z powrotem zostaje w obrębie tego samego konta.
const bezKieszeni = wiersze => wiersze.filter(x => !/\{from\}|Pocket|kiesze[nń]/i.test(x.opis)).reverse();
/** Wyciąg z samego konta („account-statement”). Data zrealizowania i saldo są takie same jak w skonsolidowanym, więc odciski też. */
function revolutKonto([, ...w]) {
  const zlote = w.filter(r => r[1] === 'Bieżące' && r[7] === 'PLN'), wykonane = zlote.filter(r => r[9]);
  if (!wykonane.length) throw new Error('W tym wyciągu nie ma operacji konta osobistego w PLN.');
  const wszystkie = wykonane.map(([rodzaj, , start, koniec, opis, kwota, oplata, , , saldo]) => {
    const gdzie = start + ' ' + opis;
    if (![start, koniec].every(d => /^\d{4}-\d\d-\d\d /.test(d))) throw new Error(`Nie rozumiem daty operacji „${gdzie}”. Nic nie zostało zapisane.`);
    return wierszRevoluta(opis, { data: start.slice(0, 10), zaksiegowano: koniec.slice(0, 10), kwota: kwotaZ(kwota, gdzie) - kwotaZ(oplata, gdzie), saldo: kwotaZ(saldo, gdzie),
      wlasny: rodzaj === 'Wymiana', zwrot: /^Zwrot|_REFUND$/.test(rodzaj), sklep: /^(Płatność kartą|Zwrot|OTP_PAYMENT)/.test(rodzaj) });
  });
  const [pierwszy] = wszystkie, ostatni = wszystkie.at(-1);
  if (pierwszy.saldo - pierwszy.kwota + wszystkie.reduce((s, x) => s + x.kwota, 0) !== ostatni.saldo) throw new Error('Suma operacji nie zgadza się z saldem na końcu wyciągu. Pobierz wyciąg jeszcze raz.');
  return { bank: 'Revolut', waluta: 'PLN', doDnia: ostatni.zaksiegowano, saldo: ostatni.saldo, nierozliczone: zlote.length - wykonane.length, wiersze: bezKieszeni(wszystkie) };
}
// shortcut: tylko konto osobiste w PLN; EUR dojdzie, gdy powstanie na nie konto w aplikacji.
function revolut(w) {
  const start = w.findIndex((r, i) => r[0] === 'Konto osobiste (PLN)' && w[i + 1]?.[0] === 'Wyciąg z transakcjami');
  const koniec = w.findIndex((r, i) => i > start && r[0] === 'Razem');
  if (start < 0 || koniec < 0) throw new Error('W tym wyciągu nie ma operacji konta osobistego w PLN.');
  const wszystkie = w.slice(start + 3, koniec).map(([data, opis, rodzaj, kwota, saldo]) => {
    return wierszRevoluta(opis, { data: zeSlow(data), kwota: kwotaZ(kwota, data + ' ' + opis), saldo: kwotaZ(saldo, data + ' ' + opis),
      wlasny: rodzaj === 'Wymień', zwrot: rodzaj === 'Zwrot', sklep: rodzaj === 'Usługodawca' || rodzaj === 'Zwrot' });
  });
  if (wszystkie.reduce((s, x) => s + x.kwota, 0) !== kwotaZ(w[koniec][3], 'Razem')) throw new Error('Suma operacji nie zgadza się z wierszem „Razem”. Pobierz wyciąg jeszcze raz.');
  const ostatni = wszystkie.at(-1);
  return { bank: 'Revolut', waluta: 'PLN', doDnia: ostatni?.data, saldo: ostatni?.saldo ?? null, wiersze: bezKieszeni(wszystkie) };
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/** Miesięczny wyciąg karty OKX: linie z PDF. Każdy zakup to data, numer, sklep, kwota w EUR i kwota w PLN. */
function okx(linie) {
  const okres = linie.map(l => l.match(/^[A-Z][a-z]+ \d+, \d{4} - ([A-Z][a-z]+) (\d+), (\d{4})$/)).find(Boolean);
  const poczatek = okres?.[0].match(/^(\w+) (\d+), (\d{4})/), miesiac = okres ? MONTHS.indexOf(okres[1].toLowerCase()) : -1, dwie = n => String(n).padStart(2, '0');
  if (miesiac < 0) throw new Error('Nie widzę okresu w tym wyciągu OKX. Nic nie zostało zapisane.');
  const kwotaW = (l, waluta) => { const m = l?.match(/^([+-][\d,]+\.\d\d) ([A-Z]{3})$/); return m?.[2] === waluta ? grosze(m[1].replace(/[+,]/g, '')) : null; };
  const razem = n => kwotaW(linie[linie.indexOf(n) + 1], 'EUR');
  // Na przełomie stron między kwotą w EUR a kwotą w PLN stoi nagłówek tabeli.
  const tabela = linie.slice(linie.indexOf('TRANSACTIONS') + 1, linie.indexOf('PERIOD SUMMARY')).filter(l => !/^(DATE|TRANSACTION ID|DESCRIPTION|AMOUNT|Page \d+ of.*|\d)$/.test(l));
  const wiersze = [];
  let euro = 0;
  for (let i = 0; i < tabela.length; i += 5) {
    const [data, nr, opis, eur, pln] = tabela.slice(i, i + 5), [, m, d] = data.match(/^([A-Z][a-z]{2}) (\d{1,2})$/) || [];
    const mies = MONTHS.findIndex(x => m && x.startsWith(m.toLowerCase())), wEuro = kwotaW(eur, 'EUR'), kwota = kwotaW(pln, 'PLN');
    // shortcut: zakup bez kwoty w PLN zatrzymuje import; obsłużyć, gdy pojawi się pierwszy taki wyciąg.
    if (mies < 0 || !/^\d{10,}$/.test(nr) || wEuro === null || kwota === null) throw new Error(`Nie rozumiem operacji „${[data, opis, eur, pln].filter(Boolean).join(', ')}”. Nic nie zostało zapisane.`);
    euro += wEuro;
    wiersze.push({ data: `${okres[3] - (mies > miesiac)}-${dwie(mies + 1)}-${dwie(d)}`, kwota, opis: `${opis}, ${eur}`, nazwa: krotko(opis), odcisk: 'okx|' + nr, sklep: true, zwrot: kwota > 0 });
  }
  if (razem('Total fees') !== 0) throw new Error('W tym wyciągu są opłaty, których aplikacja jeszcze nie umie wczytać. Nic nie zostało zapisane.');
  if (razem('Total spend') === null || euro !== razem('Total spend') + razem('Total refund')) throw new Error('Suma operacji nie zgadza się z podsumowaniem wyciągu. Nic nie zostało zapisane.');
  return { bank: 'OKX', waluta: 'PLN', odDnia: `${poczatek[3]}-${dwie(MONTHS.indexOf(poczatek[1].toLowerCase()) + 1)}-${dwie(poczatek[2])}`, doDnia: `${okres[3]}-${dwie(miesiac + 1)}-${dwie(okres[2])}`, saldo: null, wiersze: wiersze.reverse() };
}

/** Tekst pliku (PDF jako linie) → { bank, waluta, doDnia, saldo, wiersze } od najnowszych. Rzuca błąd, gdy czegoś nie rozumie, żeby operacja nie zginęła po cichu. */
export function wczytajWyciag(tekst) {
  if (tekst.startsWith('OKX Card Statement')) return okx(tekst.split('\n'));
  // Revolut daje plik zakodowany w UTF-8 dwa razy. Z „ą” na końcu pola ucina przy tym drugi bajt, stąd zamiana.
  if (/[\x80-\x9f]/.test(tekst) && !/[^\0-\xff]/.test(tekst)) tekst = new TextDecoder().decode(Uint8Array.from(tekst, z => z.charCodeAt(0))).replaceAll('\ufffd', 'ą');
  const w = csv(tekst.replace(/^\ufeff/, '')), [n] = w;
  const wynik = /^\d{4}-\d\d-\d\d$/.test(n?.[0]) && /^\d\d-\d\d-\d{4}$/.test(n[1]) && n.length >= 8 ? erste(w)
    : n?.[0].startsWith('Rachunki bieżące') ? revolut(w)
    : n?.slice(0, 3).join() === 'Rodzaj,Produkt,Data rozpoczęcia' && n[9] === 'Saldo' ? revolutKonto(w) : null;
  if (!wynik) throw new Error('Nie rozpoznaję tego pliku. Teraz działają wyciągi CSV z Erste, wyciąg CSV z Revoluta po polsku (z konta albo skonsolidowany) i miesięczny wyciąg PDF karty OKX.');
  const ile = new Map();
  // Od najstarszych: gdy dwie operacje wyglądają tak samo, numer nie zmieni się w dłuższym wyciągu.
  for (const x of [...wynik.wiersze].reverse()) {
    const k = [wynik.bank.toLowerCase(), x.zaksiegowano || x.data, x.kwota, x.saldo].join('|');
    ile.set(k, (ile.get(k) || 0) + 1);
    x.odcisk = k + (ile.get(k) > 1 ? '#' + ile.get(k) : '');
  }
  return wynik;
}

/**
 * Co zrobić z każdą operacją. `co` to id kategorii albo:
 * '' bez kategorii, 'konto:<id>' przelew własny (bez id: konto spoza aplikacji), 'osoba:<id>' pożyczam tej osobie albo ona oddaje (pożyczka ma kategorię w `kategoria_id`),
 * 'winien:<id>' pożyczam od niej albo jej oddaję, 'plan:<klucz>' zaplanowana płatność,
 * 'wpis:<id>' jest już dodane ręcznie, 'para:<id>' druga strona zapisanego przelewu, 'pomin',
 * 'pytaj' może być duplikatem wpisu `podobny`: wybór to 'zamien:<id>' (ten sam zakup) albo `propozycja` (nowa płatność).
 * otwarte: niezapłacone terminy z planu. Zwraca też liczbę operacji już zaimportowanych i objętych historią z Cashew.
 */
export function dopasuj(wyciag, konto, { transakcje, konta, osoby, kategorie, otwarte, kto }) {
  const tuTaj = transakcje.filter(t => t.konto_id === konto.id), odciski = new Set(transakcje.filter(t => t.konto_id === konto.id || czyLiczySie(t)).map(t => t.odcisk).filter(Boolean)); // także z innych kont, bo historia mogła zostać na subkoncie
  const historiaDo = tuTaj.filter(t => t.import_id === 'cashew').map(t => t.data).sort().at(-1) || '';
  const zajete = new Set(), waluta = id => konta.find(k => k.id === id)?.waluta || 'PLN';
  const wolne = transakcje.filter(t => czyLiczySie(t) && !t.odcisk);
  // Wpisy z jednej płatności (`platnosc_id`) bank pokazuje jako jedną operację na ich sumę.
  const platnosci = (lista, czego = t => t.platnosc_id || t.id) => {
    const razem = new Map();
    for (const t of lista) if (t.import_id !== 'cashew') { const k = t.konto_id + '|' + czego(t); razem.set(k, [...(razem.get(k) || []), t]); }
    return [...razem.values()].map(l => ({ ...l[0], suma: l.reduce((s, t) => s + kierunek(t.typ) * t.kwota, 0), wpisy: l.map(t => t.id) }));
  };
  const reczne = platnosci(wolne.filter(t => t.konto_id === konto.id));
  const strony = transakcje.filter(t => czyLiczySie(t) && t.konto_id !== konto.id && t.typ.startsWith('przelew') && !t.korekta && !t.id_pary && waluta(t.konto_id) === waluta(konto.id));
  const domownicy = osoby.filter(o => o.rola === 'domownik').map(o => uprosc(o.nazwa)).filter(Boolean);
  const gotowka = konta.find(k => !k.ukryte && k.wlasciciel_id === kto && /portfel|gotowk/.test(uprosc(k.nazwa)));
  const klucz = (nazwa, znak) => uprosc(nazwa) + znak, nauka = new Map(), zHistorii = new Map();
  for (const t of [...transakcje].filter(czyLiczySie).sort(poKolei)) {
    const k = klucz(t.nazwa, kierunek(t.typ));
    if (t.odcisk && !nauka.has(k) && !t.planowana_id && !t.platnosc_id && !(t.id_pary && t.osoba_id)) nauka.set(k, t);
    if (!t.kategoria_id || czyKaucja(t)) continue;
    // Najczęstsza kategoria, bo jeden batonik nie robi z marketu sklepu ze słodyczami.
    const h = zHistorii.get(k) || zHistorii.set(k, { razy: new Map(), t }).get(k), razy = (h.razy.get(t.kategoria_id) || 0) + 1;
    h.razy.set(t.kategoria_id, razy);
    if (razy > (h.razy.get(h.t.kategoria_id) || 0)) h.t = t;
  }
  const wez = (lista, id, ok, dni, odleglosc) => {
    const [n] = lista.filter(x => !zajete.has(id(x)) && ok(x)).map(x => [x, odleglosc(x)]).filter(([, o]) => o <= dni).sort((a, b) => a[1] - b[1]);
    if (n) zajete.add(id(n[0]));
    return n?.[0];
  };

  const pozycje = [];
  let juz = 0, historia = 0;
  for (const r of wyciag.wiersze) {
    if (odciski.has(r.odcisk)) { juz++; continue; }
    if (r.data <= historiaDo) { historia++; continue; }
    const znak = Math.sign(r.kwota), kwota = Math.abs(r.kwota);
    if (!kwota) continue;
    // Zakup sprzed dnia salda, zaksięgowany po nim, nie jest jeszcze w saldzie konta.
    const data = r.zaksiegowano > konto.data_salda && r.data <= konto.data_salda ? r.zaksiegowano : r.data;
    const blisko = d => d ? Math.min(Math.abs(ileDni(d, r.data)), Math.abs(ileDni(d, data))) : Infinity;
    const p = { ...r, data, kupiono: r.data, kwota, znak };
    const kategoria = () => {
      const rodzaj = znak < 0 || r.zwrot ? 'wydatek' : 'przychod', z = zHistorii.get(klucz(r.nazwa, r.zwrot ? -1 : znak))?.t;
      // Te słowa z tytułów przelewów trafiałyby w kategorie telefonu, zakupów i hipoteki.
      const tekst = t => t.replace(/przelew na telefon|zwrot za zakupy|kredyt\p{L}*/giu, '');
      return podpowiedz(tekst(r.nazwa), rodzaj, z ? [z] : [], kategorie) || podpowiedz(tekst(r.opis), rodzaj, [], kategorie) || '';
    };
    const uczone = () => {
      const t = nauka.get(klucz(r.nazwa, znak));
      if (!t) return null;
      if (t.typ.startsWith('przelew')) {
        const id = transakcje.find(x => t.id_pary && x.id_pary === t.id_pary && x.id !== t.id)?.konto_id || '', glowne = konta.find(k => k.id === id)?.nadrzedne_id;
        // Euro wpływa na konto główne giełdy, a do Pay przechodzi osobnym przelewem (js/okx.js). Dawna nauka wskazywałaby Pay i liczyła je dwa razy.
        return 'konto:' + (/^wymiana na eur/i.test(r.nazwa) && glowne && glowne !== konto.id ? glowne : id);
      }
      if (t.osoba_id) {
        p.kategoria_id = t.kategoria_id || null;
        return (/^(pozyczka-otrzymana|splata-oddana)$/.test(t.typ) ? 'winien:' : 'osoba:') + t.osoba_id;
      }
      return t.kategoria_id && kategorie.get(t.kategoria_id) && !kategorie.get(t.kategoria_id).ukryta ? t.kategoria_id : null;
    };
    const wlasny = () => {
      if (r.gotowka) return 'konto:' + (gotowka?.id || '');
      const slowa = uprosc(r.nazwa).split(/\s+/);
      if (!r.wlasny && (r.sklep || !domownicy.some(o => slowa.includes(o)))) return null;
      return 'konto:' + (konta.find(k => k.id !== konto.id && !k.ukryte && waluta(k.id) === waluta(konto.id) && uprosc(r.opis).includes(uprosc(k.nazwa)))?.id || '');
    };
    // Spłata Allegro Pay nie jest wydatkiem, bo wydatkiem był zakup. Bez otwartego zakupu nie zgadujemy.
    const splaca = () => {
      const k = znak < 0 && konta.find(x => x.splata_z && (r.nazwa + r.opis).toLowerCase().replace(/\s/g, '').includes(x.nazwa.toLowerCase().replace(/\s/g, '')));
      return k && otwarte.some(w => w.p.konto_do_id === k.id && !(w.p.data_zakupu > data)) ? 'konto:' + k.id : null;
    };
    const pasuje = t => t.suma === znak * kwota, taSama = t => uprosc(t.nazwa) === uprosc(r.nazwa) ? 0 : 0.5;
    const wpis = wez(reczne, t => t.id, pasuje, 3.5, t => Math.min(blisko(t.data), blisko(t.planowany_termin)) + taSama(t));
    const para = !wpis && !r.sklep && wez(strony, t => t.id, t => t.kwota === kwota && kierunek(t.typ) === -znak, 3, t => blisko(t.data));
    const plan = !wpis && !para && wez(otwarte, w => w.klucz, w => w.p.konto_id === konto.id && pasujeDoRaty(w, kwota) && czyWplyw(w.p.typ) === znak > 0, 7, w => blisko(w.kiedy));
    p.co = wpis ? 'wpis:' + wpis.id : para ? 'para:' + para.id : plan ? 'plan:' + plan.klucz : splaca() ?? uczone() ?? wlasny() ?? kategoria();
    p.wpisy = wpis?.wpisy;
    pozycje.push(p);
  }
  // Paragon albo wpis ręczny, także drugiej osoby, mógł dostać złe konto i kwotę bez kaucji. Dopiero teraz, żeby nie zabrać wpisu operacji, do której pasuje dokładnie.
  const inne = platnosci(wolne.filter(t => !t.typ.startsWith('przelew') && !t.splata_id && (!t.id_pary || t.platnosc_id) && waluta(t.konto_id) === waluta(konto.id)));
  const wgId = new Map(transakcje.map(t => [t.id, t])), slowo = t => uprosc(t.nazwa).split(/\s+/)[0], tenSklep = (t, p) => slowo(p).length > 2 && t.wpisy.some(id => uprosc(wgId.get(id).nazwa).split(/\s+/).includes(slowo(p)));
  // Jeden zakup wpisany ręcznie w kilku osobnych wpisach: ten sam dzień, sklep i konto.
  const osobno = platnosci(inne.filter(t => t.konto_id === konto.id && !t.platnosc_id), t => t.data + '|' + slowo(t)).filter(t => t.wpisy.length > 1);
  for (const p of pozycje) {
    if (/^(wpis|para|plan|konto):/.test(p.co)) continue;
    const roznica = t => Math.abs(t.suma - p.znak * p.kwota), dni = t => Math.min(Math.abs(ileDni(t.data, p.kupiono)), Math.abs(ileDni(t.data, p.data)));
    const podobny = wez(inne, t => t.id, t => t.konto_id !== konto.id && !roznica(t) || tenSklep(t, p) && dni(t) <= 1 && roznica(t) <= p.kwota / 10, 3, t => dni(t) + (roznica(t) ? 1 + roznica(t) / p.kwota : 0) + (tenSklep(t, p) ? 0 : 0.5))
      || wez(osobno, t => t.id, t => !roznica(t) && tenSklep(t, p) && !t.wpisy.some(id => zajete.has(id)), 1, dni)
      || wez(inne, t => t.id, t => t.konto_id === konto.id && !roznica(t) && tenSklep(t, p), 10, dni) // bank zaksięgował dużo później, np. po świętach
      || wez(inne, t => t.id, t => t.platnosc_id?.startsWith('paragon:') && !roznica(t) && splataZakupu(p, t.data), 45, dni);
    if (podobny) Object.assign(p, { podobny, propozycja: p.co, co: 'pytaj' });
  }
  // Odwrotna kolejność: bank pokazał zakup na jednym koncie, a potem paragon albo ręczny wpis trafił na inne, więc żadna operacja z pliku go już nie szuka.
  // shortcut: pomija wpis z banku, który ma już podział, osobę albo plan; obsłużyć, gdy trzeba będzie łączyć dwa podziały.
  const uzyte = new Set(pozycje.flatMap(p => p.wpisy || p.podobny?.wpisy || [])), od = dodajDni(wyciag.wiersze.map(r => r.data).sort()[0] || wyciag.doDnia, -31);
  const zBanku = platnosci(transakcje.filter(t => czyLiczySie(t) && t.odcisk && !t.typ.startsWith('przelew') && !t.platnosc_id && !t.osoba_id && !t.planowana_id && !t.id_pary && !t.splata_id && waluta(t.konto_id) === waluta(konto.id)));
  const pomylki = [];
  for (const wpis of inne) {
    if (wpis.data < od || wpis.data > wyciag.doDnia || wpis.wpisy.some(id => uzyte.has(id))) continue;
    const roznica = b => Math.abs(wpis.suma - b.suma), dni = b => Math.abs(ileDni(wpis.data, b.data));
    const bank = wez(zBanku, b => b.id, b => b.konto_id !== wpis.konto_id && [b.konto_id, wpis.konto_id].includes(konto.id) && (tenSklep(wpis, b) ? !roznica(b) || dni(b) <= 1 && roznica(b) <= Math.abs(b.suma) / 10 : !roznica(b) && dni(b) <= 1), 3, b => dni(b) + (roznica(b) ? 1 + roznica(b) / Math.abs(b.suma) : 0) + (tenSklep(wpis, b) ? 0 : 0.5));
    if (bank) pomylki.push({ wpis, bank });
  }
  return { pozycje, juz, historia, historiaDo, pomylki };
}

/** Zostaje wpis z paragonu albo ręczny, z podziałem i kategoriami, ale na koncie i z kwotą z banku. Jego kopia z wyciągu znika. */
export const poprawKonto = ({ wpis, bank }, transakcje, kategorie) => [
  ...doZapisu([{ co: 'zamien:' + wpis.id, podobny: wpis, kwota: Math.abs(bank.suma), znak: Math.sign(bank.suma), odcisk: bank.odcisk }], bank.konto_id, [], transakcje, kategorie),
  ...bank.wpisy.map(id => ({ tabela: 'TRANSAKCJE', id, pola: { status: 'anulowana', odcisk: null } })),
];

/** Pola wpisu dla `co` z dopasuj(): kategoria, osoba albo zaplanowana płatność. kategoria_id: tylko przy pożyczce. inne: zmiany w innych tabelach. */
export function rodzajWpisu(co, znak, otwarte, kategoria_id) {
  const minus = znak < 0, rodzaj = co.slice(0, co.indexOf(':') + 1), id = co.slice(rodzaj.length);
  if (rodzaj === 'osoba:') return { pola: { typ: minus ? 'pozyczka-udzielona' : 'splata-otrzymana', osoba_id: id, ...(minus && kategoria_id ? { kategoria_id } : {}) }, inne: [] };
  if (rodzaj === 'winien:') return { pola: { typ: minus ? 'splata-oddana' : 'pozyczka-otrzymana', osoba_id: id }, inne: [] };
  if (rodzaj !== 'plan:') return { pola: { typ: minus ? 'wydatek' : 'przychod', kategoria_id: id || null }, inne: [] };
  const w = otwarte.find(x => x.klucz === id);
  if (!w) throw new Error('Ta zaplanowana płatność jest już załatwiona. Wybierz coś innego.');
  const { p, termin, kwota } = w;
  return { pola: { nazwa: p.nazwa, typ: p.typ, kategoria_id: p.kategoria_id || null, osoba_id: p.osoba_id || null, planowana_id: p.id, planowany_termin: termin },
    // Zapamiętana kwota terminu, tak samo jak przy „Zapłacone” w Planowanych.
    inne: [{ tabela: 'PLANOWANE_WYJATKI', id, pola: { planowana_id: p.id, termin, konto_id: p.konto_id, kwota }, gdyCofniete: { kwota: null } }] };
}

/** Zmiany dla dane.zapisz(). Po cofnięciu odcisk znika, więc ten sam plik można wczytać drugi raz. transakcje: Map po id.
 * Pozycja z `czesci` ([{ co, kategoria_id, kwota }], razem kwota operacji) to kilka wpisów ze wspólnym `platnosc_id`. */
export function doZapisu(pozycje, konto_id, otwarte, transakcje = new Map(), kategorie = new Map()) {
  const import_id = crypto.randomUUID(), teraz = Date.now(), zmiany = [];
  // Kopia, bo splata() odejmuje od terminów. Wskazane wprost nie są do wzięcia przez inne operacje.
  const wskazane = new Set(pozycje.map(p => p.co)), terminy = otwarte.map(w => ({ ...w })), wolne = terminy.filter(w => !wskazane.has('plan:' + w.klucz));
  const nowy = ({ id, ...pola }) => zmiany.push({ tabela: 'TRANSAKCJE', id, pola: { status: 'zapisana', import_id, ...pola }, gdyCofniete: { status: 'anulowana', odcisk: null } });
  const popraw = (id, pola) => zmiany.push({ tabela: 'TRANSAKCJE', id, pola });
  pozycje.forEach((p, i) => {
    if (p.co === 'pomin' || p.co === 'pytaj') return;
    const [rodzaj, id] = p.co.includes(':') ? [p.co.slice(0, p.co.indexOf(':')), p.co.slice(p.co.indexOf(':') + 1)] : ['kategoria', p.co];
    if (rodzaj === 'wpis') return (p.wpisy || [id]).forEach(w => popraw(w, { odcisk: p.odcisk }));
    if (rodzaj === 'zamien') {
      // Wielokrotność 50 gr to kaucja, tak jak w doKwotyBanku(). Zakup ze zrzutu z OKX ma kwotę przeliczoną z euro, więc tam różnica to kurs.
      // Inną różnicę dostaje największa część, reszta podziału zostaje. Zakup dziecka na końcu, bo ma drugi wpis z tą samą kwotą.
      const { wpisy, suma } = p.podobny, roznica = p.kwota - Math.abs(suma), czesci = wpisy.map(w => transakcje.get(w)).filter(t => kierunek(t.typ) === p.znak).sort((a, b) => !!a.id_pary - !!b.id_pary || b.kwota - a.kwota);
      const znak = -Math.sign(roznica), kategoria_id = p.znak < 0 && roznica && roznica % 50 === 0 && !p.podobny.platnosc_id?.startsWith('paragon:okx-') && kaucja(znak, kategorie);
      if (kategoria_id) {
        const { data, nazwa } = p.podobny, platnosc_id = p.podobny.platnosc_id || 'podzial:' + id;
        wpisy.forEach(w => popraw(w, { odcisk: p.odcisk, konto_id, platnosc_id }));
        return nowy({ id: crypto.randomUUID(), typ: znak < 0 ? 'wydatek' : 'przychod', kategoria_id, konto_id, data, nazwa, kwota: Math.abs(roznica), opis: 'Kaucja, różnica z bankiem', tagi: TAG_KAUCJI, platnosc_id, odcisk: p.odcisk, dodano: new Date(teraz - i).toISOString() });
      }
      return wpisy.forEach(w => popraw(w, { odcisk: p.odcisk, konto_id, ...(splataZakupu(p, p.podobny.data) ? { data: p.data } : {}), ...(roznica && w === czesci[0].id ? { kwota: czesci[0].kwota + roznica } : {}) }));
    }
    const { nazwa, opis, data, kwota, odcisk } = p, minus = p.znak < 0;
    const pola = { konto_id, data, kwota, nazwa, opis: opis.slice(0, 200), odcisk, dodano: new Date(teraz - i).toISOString() };
    if (p.czesci) {
      const pierwszy = crypto.randomUUID();
      return p.czesci.forEach((c, j) => nowy({ ...pola, ...rodzajWpisu(c.co, p.znak, otwarte, c.kategoria_id).pola, kwota: c.kwota, platnosc_id: 'podzial:' + pierwszy, id: j ? crypto.randomUUID() : pierwszy }));
    }
    const raty = !minus && rodzaj === 'konto' ? [] : rodzaj === 'konto' ? wolne.filter(w => w.p.konto_do_id === id) : rodzaj === 'plan' ? terminy.filter(w => w.klucz === id && w.p.konto_do_id) : [];
    if (raty.length) {
      const s = splata({ z: konto_id, na: raty[0].p.konto_do_id, kwota, data, nazwa }, raty);
      // Nazwa z banku zostaje w opisie, a odcisk ma tylko strona, którą widać w wyciągu.
      for (const t of s.wpisy) nowy(t.konto_id === konto_id ? { ...pola, ...t, opis: `${nazwa}, ${opis}`.slice(0, 200) } : { ...t, dodano: pola.dodano });
      zmiany.push(...s.inne);
    } else if (rodzaj === 'konto' && id) {
      const para = przelew({ z: minus ? konto_id : id, na: minus ? id : konto_id, kwota, data, nazwa });
      for (const s of para) nowy(s.konto_id === konto_id ? { ...s, ...pola } : { ...s, dodano: pola.dodano });
    } else if (rodzaj === 'konto') nowy({ ...pola, typ: minus ? 'przelew-wyplyw' : 'przelew-wplyw' });
    else if (rodzaj === 'para') {
      const id_pary = crypto.randomUUID();
      popraw(id, { id_pary });
      nowy({ ...pola, typ: minus ? 'przelew-wyplyw' : 'przelew-wplyw', id_pary });
    } else {
      const { pola: rodzaju, inne } = rodzajWpisu(p.co, p.znak, otwarte, p.kategoria_id);
      nowy({ ...pola, ...rodzaju });
      zmiany.push(...inne);
    }
  });
  return zmiany;
}
