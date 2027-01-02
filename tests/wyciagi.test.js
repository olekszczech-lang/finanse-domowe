import test from 'node:test';
import assert from 'node:assert/strict';
import { csv, wczytajWyciag, dopasuj, doZapisu, poprawKonto } from '../js/wyciagi.js';
import { saldo } from '../js/pieniadze.js';

// Zmyślone wyciągi w układzie prawdziwych plików.
const naglowek = ile => `2026-01-31,01-01-2026,'00 0000,JAN PRZYKŁAD UL. DŁUGA 1,PLN,"1,00","2,00",${ile},`;
const karta = (co, kwota, sklep) => `DOP. MC 111111******1111 ${co} KARTĄ ${kwota} PLN ${sklep}`;
const wierszeErste = [
  `21-01-2026,19-01-2026,${karta('PŁATNOŚĆ', '10.00', 'LIDL 22 KASA 2 WARSZAWA')},,,"-10,00","1435,00",1,`,
  `20-01-2026,20-01-2026,wynagrodzenie za 01/2026,FIRMA PRÓBNA SP. Z O.O. UL. KRÓTKA 2,00 11,"1000,00","1445,00",2,`,
  `12-01-2026,11-01-2026,${karta('PRZELEW', '50.00', 'Revolut**0000* Dublin')},,,"-50,00","445,00",3,`,
  `11-01-2026,11-01-2026,"Czynsz, styczeń",WSPÓLNOTA,00 22,"-500,00","495,00",4,`,
  `10-01-2026,10-01-2026,${karta('ZWROT PŁATNOŚCI', '20.00', 'LIDL 1 WARSZAWA')},,,"20,00","995,00",5,`,
  `10-01-2026,09-01-2026,${karta('PŁATNOŚĆ', '25.00', 'ZABKA Z1 K.1 WARSZAWA')},,,"-25,00","975,00",6,`,
];
const erste = (w = wierszeErste) => wczytajWyciag([naglowek(w.length), ...w].join('\n'));
const rev = (w, razem) => ['Rachunki bieżące Podsumowania,,', 'Konto osobiste (PLN),,', ',,', 'Dane rachunku bieżącego,,', '---------,,', 'Rachunki bieżące Wyciągi transakcyjne,,', 'Konto osobiste (PLN),,', ',,', 'Wyciąg z transakcjami,,', 'Data,Opis,Kategoria,Przelew,Saldo', ...w, `Razem,,,"${razem} PLN",`, 'Telefon (PLN),,', '11 wrz 2026,Wypłata z rachunku Pockets,Inne,"-5,00 PLN","0,00 PLN"'].join('\n');
const revolut = () => wczytajWyciag(rev(['5 Mar 2026,Żabka,Usługodawca,"-5,00 PLN","1 095,00 PLN"', '6 paź 2026,Wypłata z rachunku Pockets,Inne,"5,00 PLN","1 100,00 PLN"', '7 paź 2026,Wymiana na EUR,Wymień,"-100,00 PLN","1 000,00 PLN"'], '-100,00'));

const konta = [{ id: 'e', nazwa: 'Erste', data_salda: '2026-01-20', saldo_startowe: 144500 }, { id: 'r', nazwa: 'Revolut' }, { id: 'g', nazwa: 'Portfel', wlasciciel_id: 'osoba-1' }];
const kategorie = new Map([['kat-spozywcze', { id: 'kat-spozywcze', grupa: 'potrzeby' }], ['kat-wynagrodzenie', { id: 'kat-wynagrodzenie', grupa: 'przychod' }], ['inna', { id: 'inna', grupa: 'zachcianki' }]]);
const dane = (transakcje = [], otwarte = []) => ({ transakcje, konta, osoby: [{ id: 'osoba-1', nazwa: 'Jan', rola: 'domownik' }], kategorie, otwarte, kto: 'osoba-1' });
const zapisane = zmiany => zmiany.filter(z => z.tabela === 'TRANSAKCJE').map((z, i) => ({ id: z.id || 'n' + i, ...z.pola }));

test('CSV z cudzysłowami, przecinkami i nową linią w polu', () => {
  assert.deepEqual(csv('a,"b, ""c""\nd",\r\n\r\ne'), [['a', 'b, "c"\nd', ''], ['e']]);
});

test('Erste: nazwy, znaki i saldo mimo błędnego nagłówka', () => {
  const w = erste();
  assert.deepEqual([w.bank, w.doDnia, w.saldo], ['Erste', '2026-01-21', 143500]);
  assert.deepEqual(w.wiersze.map(x => [x.nazwa, x.kwota]), [['Lidl', -1000], ['Firma Próbna', 100000], ['Revolut', -5000], ['Wspólnota', -50000], ['Lidl', 2000], ['Zabka', -2500]]);
  assert.ok(!w.wiersze.some(x => /111111/.test(x.opis)), 'bez numeru karty');
});

test('plik niepełny, obcy albo z niezrozumiałą kwotą nie przechodzi', () => {
  assert.throws(() => wczytajWyciag([naglowek(7), ...wierszeErste].join('\n')), /niepełny/);
  assert.throws(() => wczytajWyciag('Date,Amount\n1,2'), /Nie rozpoznaję/);
  assert.throws(() => erste([wierszeErste[0].replace('"-10,00"', 'x')]), /Nie rozumiem kwoty/);
  assert.throws(() => wczytajWyciag(rev(['5 mar 2026,A,Usługodawca,"-5,00 PLN","1,00 PLN"'], '-6,00')), /Razem/);
  assert.throws(() => wczytajWyciag(rev(['5 May 2026,A,Usługodawca,"-5,00 PLN","1,00 PLN"'], '-5,00')), /daty/);
});

test('Revolut: tylko konto główne w PLN, bez przekładania do kieszeni', () => {
  const w = revolut();
  assert.deepEqual([w.doDnia, w.saldo], ['2026-10-07', 100000]);
  assert.deepEqual(w.wiersze.map(x => [x.data, x.nazwa, x.wlasny]), [['2026-10-07', 'Wymiana na EUR', true], ['2026-03-05', 'Żabka', false]]);
});

test('propozycje: przelew, zwrot, pensja, plan i data po dniu salda', () => {
  const otwarte = [{ klucz: 'p:2026-01-10', termin: '2026-01-10', kiedy: '2026-01-10', kwota: 60000, zostalo: 50000, p: { id: 'p', nazwa: 'Czynsz', typ: 'wydatek', konto_id: 'e', kategoria_id: 'inna' } }];
  const { pozycje } = dopasuj(erste(), konta[0], dane([], otwarte));
  assert.deepEqual(pozycje.map(p => p.co), ['kat-spozywcze', 'kat-wynagrodzenie', 'konto:r', 'plan:p:2026-01-10', 'kat-spozywcze', 'kat-spozywcze']);
  assert.equal(pozycje[0].data, '2026-01-21', 'zakup sprzed dnia salda, zaksięgowany po nim');
  const zmiany = doZapisu(pozycje, 'e', otwarte), t = zapisane(zmiany);
  assert.equal(saldo(konta[0], t), 143500);
  assert.deepEqual(t.filter(x => x.id_pary).map(x => [x.konto_id, x.typ, !!x.odcisk]), [['e', 'przelew-wyplyw', true], ['r', 'przelew-wplyw', false]]);
  assert.deepEqual(t.filter(x => x.planowana_id).map(x => [x.nazwa, x.kategoria_id, x.planowany_termin, x.kwota]), [['Czynsz', 'inna', '2026-01-10', 50000]]);
  assert.equal(zmiany.find(z => z.tabela === 'PLANOWANE_WYJATKI').pola.kwota, 60000);
  assert.deepEqual([t.at(-2).typ, t.at(-2).kategoria_id], ['przychod', 'kat-spozywcze']);
});

test('nic nie dodaje się drugi raz', () => {
  const pierwszy = zapisane(doZapisu(dopasuj(erste(), konta[0], dane()).pozycje, 'e', []));
  assert.deepEqual([dopasuj(erste(), konta[0], dane(pierwszy)).pozycje.length, dopasuj(erste(), konta[0], dane(pierwszy)).juz], [0, 6]);
  assert.equal(dopasuj(erste(), konta[0], dane(pierwszy.map(t => ({ ...t, status: 'anulowana' })))).pozycje.length, 0, 'anulowany ręcznie nie wraca');
  // Dwa ręczne wpisy: jeden pasuje, drugi ma inną kwotę.
  const reczne = [{ id: 'a', typ: 'wydatek', konto_id: 'e', kwota: 2500, data: '2026-01-11', nazwa: 'Żabka' }, { id: 'b', typ: 'wydatek', konto_id: 'e', kwota: 2501, data: '2026-01-09', nazwa: 'Żabka' }];
  const { pozycje } = dopasuj(erste(), konta[0], dane(reczne));
  assert.deepEqual(pozycje.filter(p => p.co.startsWith('wpis')).map(p => p.co), ['wpis:a']);
  assert.deepEqual(doZapisu(pozycje, 'e', []).find(z => z.id === 'a').pola, { odcisk: pozycje.at(-1).odcisk });
});

test('dwie jednakowe operacje to dwa wpisy, a jedna ręczna zajmuje tylko jedną', () => {
  const w = [1, 2].map(i => `10-01-2026,09-01-2026,${karta('PŁATNOŚĆ', '25.00', 'ZABKA Z1 WARSZAWA')},,,"-25,00","${i === 1 ? '50' : '75'},00",${i},`);
  const reczny = { id: 'a', typ: 'wydatek', konto_id: 'e', kwota: 2500, data: '2026-01-09', nazwa: 'Kawa' };
  assert.deepEqual(dopasuj(erste(w), konta[0], dane([reczny])).pozycje.map(p => p.co).sort(), ['kat-spozywcze', 'wpis:a']);
  const te_same = erste([w[0], w[0]]);
  assert.equal(new Set(te_same.wiersze.map(x => x.odcisk)).size, 2);
});

test('druga strona przelewu łączy się w parę, historia z Cashew wyprzedza wyciąg', () => {
  const strona = { id: 'x', typ: 'przelew-wplyw', konto_id: 'r', kwota: 5000, data: '2026-01-12', nazwa: 'Zasilenie', odcisk: 'revolut|1' };
  const { pozycje } = dopasuj(erste(), konta[0], dane([strona]));
  assert.equal(pozycje[2].co, 'para:x');
  const z = doZapisu(pozycje, 'e', []), pary = z.filter(y => y.pola.id_pary);
  assert.equal(pary.length, 2);
  assert.equal(pary[0].pola.id_pary, pary[1].pola.id_pary);
  const cashew = { id: 'c', typ: 'wydatek', konto_id: 'e', kwota: 1, data: '2026-01-11', nazwa: 'x', import_id: 'cashew' };
  const d = dopasuj(erste(), konta[0], dane([cashew]));
  assert.deepEqual([d.pozycje.length, d.historia], [2, 4]);
});

test('pamięta wybór z poprzedniego importu', () => {
  const t = [{ id: '1', typ: 'przelew-wyplyw', id_pary: 'q', konto_id: 'r', kwota: 7, data: '2026-02-01', nazwa: 'Wymiana na EUR', odcisk: 'o' }, { id: '2', typ: 'przelew-wplyw', id_pary: 'q', konto_id: 'g', kwota: 7, data: '2026-02-01', nazwa: 'Wymiana na EUR' },
    { id: '3', typ: 'wydatek', konto_id: 'r', kwota: 7, data: '2026-02-01', nazwa: 'żabka', odcisk: 'p', kategoria_id: 'inna' }];
  assert.deepEqual(dopasuj(revolut(), konta[1], dane(t)).pozycje.map(p => p.co), ['konto:g', 'inna']);
});

/** Zmyślony PDF w układzie pliku OKX: dwie strony, a operacja przechodzi z jednej na drugą. */
async function pdfOkx(spend = '-7.00') {
  const { deflateSync } = await import('node:zlib');
  const f = (n, t) => `BT\n1 0 0 1 42 700 Tm\n/F${n} 9 Tf\n${t.map(x => `(${x})Tj`).join('\n')}\nET\n`, l = (...t) => t.map(x => f(1, [x])).join('');
  const strumien = (nr, t, d = deflateSync(Buffer.from(t, 'latin1'))) => `${nr} 0 obj\n<</Filter/FlateDecode/Length ${d.length}>>stream\n${d.toString('latin1')}\nendstream\nendobj\n`;
  const naglowek = l('DATE', 'TRANSACTION ID', 'DESCRIPTION', 'AMOUNT');
  return new Uint8Array(Buffer.from('%PDF-1.5\n'
    + strumien(5, l('OKX Card Statement', 'December 15, 2025 - January 14, 2026', 'TRANSACTIONS') + naglowek + l('Dec 31', '100000000000000000000001') + f(3, ['\0\x01\0\\)\0\x03']) + l('-10.00 EUR', '-43.00 PLN', 'Jan 2', '100000000000000000000002', 'SKLEP \\(TEST\\) 12', '+3.00 EUR'))
    + strumien(6, naglowek + l('+1,012.90 PLN', 'PERIOD SUMMARY', 'Total spend', `${spend} EUR`, 'Total refund', '+0.00 EUR', 'Total fees', '+0.00 EUR'))
    + '7 0 obj\n<</Type/Page/Resources<</Font<</F1 2 0 R/F3 4 0 R>>>>>>\nendobj\n4 0 obj\n<</Type/Font/Encoding/Identity-H/ToUnicode 9 0 R>>\nendobj\n'
    + strumien(9, 'beginbfrange\n<0001><0001><017b>\n<0029><0029><0141>\n<0003><0003><0061>\nendbfrange'), 'latin1'));
}
test('karta OKX: PDF z polskimi znakami, przełom stron i roku, zwrot', async () => {
  const { liniePdf } = await import('../js/pdf.js');
  const w = wczytajWyciag((await liniePdf(await pdfOkx())).join('\n'));
  assert.deepEqual([w.bank, w.odDnia, w.doDnia, w.saldo], ['OKX', '2025-12-15', '2026-01-14', null]);
  assert.deepEqual(w.wiersze.map(x => [x.data, x.nazwa, x.kwota, x.zwrot, x.odcisk]), [['2026-01-02', 'Sklep (test)', 101290, true, 'okx|100000000000000000000002'], ['2025-12-31', 'ŻŁa', -4300, false, 'okx|100000000000000000000001']]);
  await assert.rejects(async () => wczytajWyciag((await liniePdf(await pdfOkx('-8.00'))).join('\n')), /podsumowaniem/);
  assert.throws(() => wczytajWyciag('OKX Card Statement\nMay 1, 2026 - May 31, 2026\nTRANSACTIONS\nMay 2\n1000000000\nSKLEP\n-1.00 EUR\nPERIOD SUMMARY'), /Nie rozumiem operacji/);
});

test('Revolut, wyciąg z konta: te same odciski co w skonsolidowanym, podwójne kodowanie, operacja nierozliczona', () => {
  const plik = (...w) => ['Rodzaj,Produkt,Data rozpoczęcia,Data zrealizowania,Opis,Kwota,Opłata,Waluta,State,Saldo', ...w].join('\n');
  const w = plik('Wymiana,Bieżące,2026-01-02 9:00:00,2026-01-02 9:00:00,Wymiana na EUR,11.5,0,EUR,ZAKOŃCZONO,11.5',
    'Przelew,Bieżące,2026-01-02 8:00:00,2026-01-02 8:00:01,Przelew od: JAN PRZYKŁAD,1000,0,PLN,ZAKOŃCZONO,1000',
    'Płatność kartą,Bieżące,2026-01-03 19:00:00,2026-01-04 6:00:00,Żabka,-7.5,0,PLN,ZAKOŃCZONO,992.5',
    'Płatność kartą,Bieżące,2026-01-05 19:00:00,,Allegro,-20,0,PLN,OCZEKUJE,',
    'OTP_PAYMENT_REFUND,Bieżące,2026-01-05 9:00:00,2026-01-05 9:00:00,sklep.pl,10,0,PLN,ZAKOŃCZONO,1002.5',
    'Wymiana,Bieżące,2026-01-06 9:00:00,2026-01-06 9:00:00,Wymiana na EUR,-50,0.5,PLN,ZAKOŃCZONO,952');
  const x = wczytajWyciag(w);
  assert.deepEqual([x.bank, x.doDnia, x.saldo, x.nierozliczone], ['Revolut', '2026-01-06', 95200, 1]);
  assert.deepEqual(x.wiersze.map(r => [r.data, r.nazwa, r.kwota, r.wlasny, r.zwrot, r.sklep]), [['2026-01-06', 'Wymiana na EUR', -5050, true, false, false],
    ['2026-01-05', 'sklep.pl', 1000, false, true, true], ['2026-01-03', 'Żabka', -750, false, false, true], ['2026-01-02', 'Jan Przykład', 100000, false, false, false]]);
  assert.equal(x.wiersze[2].odcisk, 'revolut|2026-01-04|-750|99250', 'dzień zrealizowania, jak w skonsolidowanym');
  // Tak wygląda prawdziwy plik: polskie znaki zakodowane dwa razy, a „ą” na końcu pola ucięte.
  assert.deepEqual(wczytajWyciag(Buffer.from(w).toString('latin1').replaceAll('\x85,', ',')), x);
  assert.throws(() => wczytajWyciag(w.replace('-7.5,', '-8.5,')), /Suma operacji/);
});

test('możliwy duplikat: zakup z innego konta i paragon bez kaucji czekają na decyzję', () => {
  const w = [wierszeErste[0], wierszeErste[5]], reczny = r => ({ typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', ...r });
  const t = [reczny({ id: 'a', konto_id: 'r', kwota: 2500, data: '2026-01-09', nazwa: 'Sklep osiedlowy' }),
    reczny({ id: 'b', konto_id: 'e', kwota: 700, data: '2026-01-19', nazwa: 'Lidl', platnosc_id: 'paragon:1' }), reczny({ id: 'c', konto_id: 'e', kwota: 250, data: '2026-01-19', nazwa: 'Lidl', platnosc_id: 'paragon:1' })];
  const { pozycje } = dopasuj(erste(w), konta[0], dane(t)), mapa = new Map(t.map(x => [x.id, x]));
  assert.deepEqual(pozycje.map(p => [p.co, p.podobny.id, p.propozycja]), [['pytaj', 'b', 'inna'], ['pytaj', 'a', 'kat-spozywcze']]);
  assert.equal(doZapisu(pozycje, 'e', [], mapa).length, 0, 'bez decyzji nic się nie zapisuje');
  const zmiany = doZapisu(pozycje.map(p => ({ ...p, co: 'zamien:' + p.podobny.id })), 'e', [], mapa);
  for (const z of zmiany) Object.assign(mapa.get(z.id), z.pola);
  assert.deepEqual([...mapa.values()].map(x => [x.konto_id, x.kwota]), [['e', 2500], ['e', 750], ['e', 250]]);
  assert.equal(dopasuj(erste(w), konta[0], dane([...mapa.values()])).juz, 2);
  assert.equal(dopasuj(erste(w), konta[0], dane(t.map(x => ({ ...x, odcisk: 'z-banku', konto_id: 'r' })))).pozycje.filter(p => p.co === 'pytaj').length, 0, 'operacja z innego wyciągu to nie duplikat');
});

test('pożyczka z kategorią, podział na części i nauka kierunku długu', () => {
  const [p] = dopasuj(erste([wierszeErste[0]]), konta[0], dane()).pozycje;
  const zmiany = doZapisu([{ ...p, czesci: [{ co: 'inna', kwota: 300 }, { co: 'osoba:f', kategoria_id: 'kat-spozywcze', kwota: 700 }] }], 'e', []).map(z => ({ id: z.id, ...z.pola }));
  assert.deepEqual(zmiany.map(t => [t.typ, t.kwota, t.kategoria_id, t.osoba_id, t.platnosc_id === 'podzial:' + zmiany[0].id, t.odcisk]),
    [['wydatek', 300, 'inna', undefined, true, p.odcisk], ['pozyczka-udzielona', 700, 'kat-spozywcze', 'f', true, p.odcisk]]);
  assert.equal(dopasuj(erste([wierszeErste[0]]), konta[0], dane(zmiany)).juz, 1, 'części nie wchodzą drugi raz');
  for (const [co, typ] of [['osoba:f', 'pozyczka-udzielona'], ['winien:f', 'splata-oddana']]) {
    const [{ id, pola }] = doZapisu([{ ...p, co, kategoria_id: 'inna' }], 'e', []);
    assert.equal(pola.typ, typ);
    const [n] = dopasuj(erste([wierszeErste[0]]), konta[0], dane([{ id, ...pola, odcisk: 'dawny', data: '2025-12-01' }])).pozycje;
    assert.deepEqual([n.co, n.kategoria_id], [co, pola.kategoria_id || null]);
  }
});

test('wyciąg karty OKX nie dubluje zakupów dodanych wcześniej ze screenów', () => {
  const op = (nr, kwota, data) => ({ data, kwota, opis: 'ŻABKA Z1, -1.00 EUR', nazwa: 'Żabka Z1', odcisk: 'okx|' + nr, sklep: true, zwrot: false });
  const ze = (id, kwota, data) => ({ id, konto_id: 'e', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', nazwa: 'Żabka', kwota, data, platnosc_id: 'paragon:' + id });
  const wyciag = { bank: 'OKX', waluta: 'PLN', doDnia: '2026-02-28', saldo: null, wiersze: [op(3, -1050, '2026-02-10'), op(2, -1000, '2026-02-10'), op(1, -2000, '2026-02-09')] };
  const { pozycje } = dopasuj(wyciag, konta[0], dane([ze('a', 1002, '2026-02-10'), ze('b', 1052, '2026-02-10'), ze('c', 2000, '2026-02-09')]));
  assert.deepEqual(pozycje.map(p => p.podobny?.id || p.co), ['b', 'a', 'wpis:c'], 'przeliczona kwota: najbliższa, dokładna: bez pytania');
});

test('podzielony zakup to jedna operacja z banku, także przy innych nazwach części i osobnych wpisach', () => {
  const op = (nr, kwota, nazwa = 'Żabka Z1') => ({ data: '2026-02-10', kwota, opis: nazwa, nazwa, odcisk: 'okx|' + nr, sklep: true, zwrot: false });
  const w = (id, kwota, r) => ({ id, konto_id: 'e', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', nazwa: 'Żabka', kwota, data: '2026-02-10', ...r });
  const wyciag = { bank: 'OKX', waluta: 'PLN', doDnia: '2026-02-28', saldo: null, wiersze: [op(1, -3000), op(2, -5000), op(3, -700, 'Lidl')] };
  const t = [w('a', 2000, { platnosc_id: 'paragon:1', nazwa: 'Obiad' }), w('b', 1010, { platnosc_id: 'paragon:1' }), // przeliczone z euro
    w('c', 4000, { platnosc_id: 'podzial:c', typ: 'pozyczka-udzielona', osoba_id: 'o', nazwa: 'Felek' }), w('d', 1000, { platnosc_id: 'podzial:c' }),
    w('e', 500, { nazwa: 'Lidl' }), w('f', 200, { nazwa: 'Lidl' })];
  const { pozycje } = dopasuj(wyciag, konta[0], dane(t)), mapa = new Map(t.map(x => [x.id, { ...x }]));
  assert.deepEqual(pozycje.map(p => [p.co, p.podobny?.wpisy || p.wpisy]), [['pytaj', ['a', 'b']], ['wpis:c', ['c', 'd']], ['pytaj', ['e', 'f']]]);
  const zmiany = doZapisu(pozycje.map(p => p.podobny ? { ...p, co: 'zamien:' + p.podobny.id } : p), 'e', [], mapa);
  assert.equal(zmiany.filter(x => x.pola.typ).length, 0, 'nic nowego');
  for (const x of zmiany) Object.assign(mapa.get(x.id), x.pola);
  assert.deepEqual([...mapa.values()].map(x => x.kwota), [1990, 1010, 4000, 1000, 500, 200]);
  assert.equal(dopasuj(wyciag, konta[0], dane([...mapa.values()])).juz, 3);
});

test('wpis drugiej osoby na innym koncie i bez kaucji to możliwy duplikat, a zakup o innej kwocie lub z innego dnia nie', () => {
  const wyciag = { bank: 'Erste', waluta: 'PLN', doDnia: '2026-02-28', saldo: null, wiersze: [{ data: '2026-02-10', kwota: -10050, opis: 'Lidl Testowo', nazwa: 'Lidl Testowo', odcisk: 'erste|1', sklep: true }] };
  const w = r => ({ id: 'a', konto_id: 'r', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', nazwa: 'Zakupy Lidl', kwota: 10000, data: '2026-02-10', ...r });
  const { pozycje } = dopasuj(wyciag, konta[0], dane([w()]));
  assert.deepEqual([pozycje[0].co, pozycje[0].podobny.id], ['pytaj', 'a']);
  assert.deepEqual(doZapisu([{ ...pozycje[0], co: 'zamien:a' }], 'e', [], new Map([['a', w()]])).map(z => [z.id, z.pola]), [['a', { odcisk: 'erste|1', konto_id: 'e', kwota: 10050 }]], 'jeden wpis z kontem i kwotą z banku');
  for (const r of [{ kwota: 8000 }, { data: '2026-02-07' }, { nazwa: 'Biedronka' }]) assert.equal(dopasuj(wyciag, konta[0], dane([w(r)])).pozycje[0].podobny, undefined);
});

test('paragon z panelu na złym koncie: każda kolejność kończy się jednym podzielonym wpisem na koncie z banku', () => {
  const op = (bank, r) => ({ kwota: -10050, data: '2026-02-10', opis: 'Lidl Testowo', nazwa: 'Lidl Testowo', odcisk: bank + '|1', sklep: true, ...r });
  const plik = (bank, ...wiersze) => ({ bank, waluta: 'PLN', doDnia: '2026-02-28', saldo: null, wiersze });
  const tu = plik('erste', op('erste')), zly = plik('revolut', op('revolut', { kwota: -900, data: '2026-02-12', nazwa: 'Kiosk' }));
  const czesc = (id, kwota, r) => ({ id, konto_id: 'r', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', nazwa: 'Lidl', kwota, data: '2026-02-10', platnosc_id: 'paragon:1', ...r });
  const paragon = [czesc('a', 7000), czesc('b', 2000, { typ: 'pozyczka-udzielona', osoba_id: 'o', kategoria_id: 'kat-spozywcze' }), czesc('c', 1000, { id_pary: 'para' })];
  const dziecko = czesc('d', 1000, { konto_id: 'g', platnosc_id: undefined, id_pary: 'para' });
  const baza = lista => new Map([...lista, dziecko].map(t => [t.id, { ...t }]));
  const wpisz = (m, zmiany) => zmiany.forEach((z, i) => { const id = z.id || 'n' + m.size + i; m.set(id, { ...m.get(id), id, ...z.pola }); });
  const wczytaj = (m, p, konto) => {
    const d = dopasuj(p, konto, dane([...m.values()]));
    wpisz(m, [...doZapisu(d.pozycje.map(x => x.podobny ? { ...x, co: 'zamien:' + x.podobny.id } : x), konto.id, [], m), ...d.pomylki.flatMap(x => poprawKonto(x, m))]);
    return d;
  };
  const dobrze = (m, opis) => {
    const l = [...m.values()].filter(t => t.status !== 'anulowana' && t.nazwa.startsWith('Lidl') && t.id !== 'd');
    assert.deepEqual(l.map(t => [t.id, t.konto_id, t.kwota, t.kategoria_id, t.platnosc_id, t.odcisk]), [['a', 'e', 7050, 'inna', 'paragon:1', 'erste|1'], ['b', 'e', 2000, 'kat-spozywcze', 'paragon:1', 'erste|1'], ['c', 'e', 1000, 'inna', 'paragon:1', 'erste|1']], opis);
    assert.deepEqual([m.get('d').konto_id, m.get('d').kwota], ['g', 1000], 'strona dziecka bez zmian');
    for (const [p, k] of [[tu, konta[0]], [zly, konta[1]]]) { const d = dopasuj(p, k, dane([...m.values()])); assert.deepEqual([d.pozycje.length, d.pomylki.length], [0, 0], opis); }
  };
  let m = baza(paragon); wczytaj(m, tu, konta[0]); wczytaj(m, zly, konta[1]); dobrze(m, 'najpierw właściwe konto');
  m = baza(paragon); assert.equal(wczytaj(m, zly, konta[1]).pomylki.length, 0); wczytaj(m, tu, konta[0]); dobrze(m, 'najpierw złe konto');
  for (const [p, k] of [[zly, konta[1]], [tu, konta[0]]]) { // paragon zatwierdzony po wczytaniu obu wyciągów
    m = baza([]); wczytaj(m, tu, konta[0]); wczytaj(m, zly, konta[1]);
    for (const t of paragon) m.set(t.id, { ...t });
    assert.equal(wczytaj(m, p, k).pomylki.length, 1); dobrze(m, 'paragon na końcu, wyciąg ' + k.nazwa);
  }
});

test('kaucja: różnica z bankiem to osobna część, a przeliczenie z euro i zwykła różnica nie', () => {
  const [K, Z] = ['kat-spozywcze-kaucje', 'zwrot'], kat = new Map([...kategorie, ['kat-inny-dochod', { id: 'kat-inny-dochod', grupa: 'przychod' }], [K, { id: K, rodzic_id: 'kat-spozywcze' }], [Z, { id: Z, rodzic_id: 'kat-inny-dochod', nazwa: 'Zwrot za zakupy' }]]);
  const wyciag = kwota => ({ bank: 'Erste', waluta: 'PLN', doDnia: '2026-02-28', saldo: null, wiersze: [{ data: '2026-02-10', kwota: -kwota, opis: 'Lidl', nazwa: 'Lidl', odcisk: 'erste|1', sklep: true }] });
  const po = (kwota, r) => {
    const t = { id: 'a', konto_id: 'r', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna', nazwa: 'Lidl', kwota: 10000, data: '2026-02-10', ...r }, m = new Map([['a', { ...t }]]);
    const { pozycje: [p] } = dopasuj(wyciag(kwota), konta[0], { ...dane([t]), kategorie: kat });
    doZapisu([{ ...p, co: 'zamien:a' }], 'e', [], m, kat).forEach(z => m.set(z.id, { ...m.get(z.id), id: z.id, ...z.pola }));
    const l = [...m.values()];
    assert.equal(dopasuj(wyciag(kwota), konta[0], dane(l)).juz, 1);
    assert.equal(new Set(l.map(x => x.platnosc_id + x.odcisk + x.konto_id)).size, 1);
    return l.map(x => [x.typ, x.kategoria_id, x.kwota, ...(x.tagi ? [x.tagi] : [])]);
  };
  assert.deepEqual(po(10050), [['wydatek', 'inna', 10000], ['wydatek', K, 50, 'kaucja']]);
  assert.deepEqual(po(9900, { platnosc_id: 'paragon:1' }), [['wydatek', 'inna', 10000], ['przychod', Z, 100, 'kaucja']]);
  assert.deepEqual(po(10033), [['wydatek', 'inna', 10033]]);
  assert.deepEqual(po(10050, { platnosc_id: 'paragon:okx-1' }), [['wydatek', 'inna', 10050]]);
});

test('wyciąg wczytany na nowe konto główne nie powtarza operacji, które zostały na subkoncie', () => {
  const pierwszy = zapisane(doZapisu(dopasuj(erste(), konta[0], dane()).pozycje, 'e', []));
  const d = dopasuj(erste(), { id: 'nowe', nazwa: 'Erste główne' }, dane(pierwszy));
  assert.deepEqual([d.pozycje.length, d.juz], [0, 6]);
  assert.equal(dopasuj(erste(), konta[1], dane(pierwszy.map(t => ({ ...t, status: 'anulowana' })))).pozycje.length, 6, 'po pomyłce w wyborze konta można anulować i wczytać na właściwe');
});

test('zakup ze screena z końca miesiąca nie powtarza się w wyciągu za następny miesiąc, także księgowany później', () => {
  const t = [['a', 'Kaufland', 8000, '2026-01-31'], ['b', 'Lidl', 17000, '2026-01-31'], ['c', 'Żabka', 1500, '2026-02-01']].map(([id, nazwa, kwota, data]) => ({ id, nazwa, kwota, data, konto_id: 'e', typ: 'wydatek', status: 'zapisana', kategoria_id: 'inna' }));
  const wyciag = dni => ({ bank: 'OKX', waluta: 'PLN', odDnia: '2026-02-01', doDnia: '2026-02-28', saldo: null, wiersze: t.map(x => ({ data: new Date(Date.parse(x.data) + dni * 864e5).toISOString().slice(0, 10), kwota: -x.kwota, nazwa: x.nazwa + ' 01', opis: '', odcisk: 'okx|' + x.id, sklep: true })) });
  const co = dni => dopasuj(wyciag(dni), { id: 'e', nazwa: 'OKX Pay' }, dane(t)).pozycje.map(p => p.podobny ? 'pytaj:' + p.podobny.id : p.co);
  for (const dni of [0, 1, 2, 3]) assert.deepEqual(co(dni), ['wpis:a', 'wpis:b', 'wpis:c'], 'dni: ' + dni);
  for (const dni of [4, 7, 10]) assert.deepEqual(co(dni), ['pytaj:a', 'pytaj:b', 'pytaj:c'], 'dni: ' + dni);
  assert.equal(co(11).filter(x => x.startsWith('pytaj')).length, 0);
});
