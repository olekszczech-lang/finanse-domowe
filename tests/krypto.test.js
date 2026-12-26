import test from 'node:test';
import assert from 'node:assert/strict';
import { liczba, portfel, stanKonta, podatek, zKarty, zOkx, dziennikCsv, braki, rozdzielWplate } from '../js/krypto.js';
import { serwer } from './arkusz-na-niby.js';

const o = (rodzaj, data, pola) => ({ rodzaj, data, konto_id: 'k', status: 'zapisana', ...pola });

test('ilość monety: przecinek, wiele miejsc, bez zera i śmieci', () => {
  assert.deepEqual(['0,0125', '1 000.5', '0.00000001', '0', '-1', '1e5', 'abc', ''].map(liczba), [0.0125, 1000.5, 1e-8, null, null, null, null, null]);
});

test('portfel: średnia z prowizją, zamiana przenosi koszt, sprzedaż daje wynik po opłatach', () => {
  const op = [
    o('kupno', '2026-01-01', { moneta_id: 'usdc', ilosc: 100, kwota: 40000, kwota_prowizji: 400 }),
    o('zamiana', '2026-01-02', { moneta_id: 'btc', ilosc: 0.001, moneta_za_id: 'usdc', ilosc_za: 50 }),
    o('nagroda', '2026-01-03', { moneta_id: 'btc', ilosc: 0.001 }),
    o('sprzedaz', '2026-01-04', { moneta_id: 'btc', ilosc: 0.001, kwota: 30000, kwota_prowizji: 100 }),
    o('kupno', '2026-01-05', { moneta_id: 'btc', ilosc: 9, kwota: 1, status: 'anulowana' }),
  ];
  const p = portfel(op, new Map([['usdc', 4], ['btc', 300000]])), btc = p.monety.find(m => m.id === 'btc'), usdc = p.monety.find(m => m.id === 'usdc');
  assert.deepEqual([usdc.ilosc, usdc.koszt, usdc.srednia, usdc.wynik], [50, 20200, 4.04, -200]);
  assert.deepEqual([btc.ilosc, btc.koszt, btc.wartosc, btc.zrealizowany], [0.001, 10100, 30000, 30000 - 100 - 10100]);
  assert.deepEqual([p.wartosc, p.koszt, btc.udzial], [50000, 30300, 0.6]);
  assert.deepEqual([...stanKonta(op, 'k')], [['usdc', 50], ['btc', 0.001]]);
  assert.equal(portfel(op, new Map()).bezCeny, 2);
});

test('przeniesienie między giełdami: koszt zostaje, ubywa opłata sieciowa, PIT bez zmian', () => {
  const op = [
    o('kupno', '2026-01-01', { moneta_id: 'btc', ilosc: 1, kwota: 1000, konto_id: 'bybit' }),
    o('przeniesienie', '2026-01-02', { moneta_id: 'btc', ilosc: 0.9, ilosc_za: 1, konto_za_id: 'bybit', konto_id: 'okx' }),
  ];
  const [btc] = portfel(op, new Map()).monety;
  assert.deepEqual([btc.ilosc, btc.koszt, btc.zrealizowany, btc.brakuje], [0.9, 1000, 0, 0]);
  assert.deepEqual([stanKonta(op, 'bybit').get('btc'), stanKonta(op, 'okx').get('btc')], [0, 0.9]);
  assert.deepEqual(podatek(op), podatek(op.slice(0, 1)));
});

test('portfel mówi, że sprzedano więcej, niż kupiono', () => {
  assert.equal(portfel([o('kupno', '2026-01-01', { moneta_id: 'x', ilosc: 1, kwota: 100 }), o('sprzedaz', '2026-01-02', { moneta_id: 'x', ilosc: 3, kwota: 100 })], new Map()).monety[0].brakuje, 2);
});

test('PIT-38: koszty w roku zakupu, nadwyżka przechodzi dalej, zamiana i nagroda się nie liczą', () => {
  const lata = podatek([
    o('koszty', '2025-01-01', { kwota: 5000 }),
    o('kupno', '2025-05-01', { moneta_id: 'x', ilosc: 1, kwota: 100000, kwota_prowizji: 1000 }),
    o('platnosc', '2025-06-01', { moneta_id: 'x', ilosc: 0.1, kwota: 20000 }),
    o('zamiana', '2025-07-01', { moneta_id: 'y', ilosc: 1, moneta_za_id: 'x', ilosc_za: 0.1 }),
    o('sprzedaz', '2027-01-01', { moneta_id: 'x', ilosc: 0.5, kwota: 200000, kwota_prowizji: 500 }),
  ]);
  assert.deepEqual(lata.map(x => [x.rok, x.przychod, x.koszty, x.zPoprzednich, x.dochod, x.nadwyzka, x.podatek]),
    [[2025, 20000, 101000, 5000, 0, 86000, 0], [2027, 200000, 500, 86000, 113500, 0, 21600]]);
});

test('PIT-38: bilans z zeznania zastępuje wcześniejsze lata, także gdy wynosi zero', () => {
  const op = [o('kupno', '2024-05-01', { moneta_id: 'x', ilosc: 1, kwota: 100000 }), o('koszty', '2025-01-01', { kwota: 70000 }), o('platnosc', '2025-06-01', { moneta_id: 'x', ilosc: 0.1, kwota: 20000 })];
  assert.deepEqual(podatek(op).map(x => [x.rok, x.rozliczony, x.zPoprzednich, x.nadwyzka]), [[2024, true, 0, 100000], [2025, false, 70000, 50000]]);
  op[1].kwota = 0;
  assert.equal(podatek(op)[1].dochod, 20000);
});

test('zakupy kartą krypto: zwrot odejmuje, przelew i inne konta nie, ręczna płatność liczy się raz', () => {
  const t = (typ, data, kwota, pola) => ({ typ, data, kwota, konto_id: 'karta', status: 'zapisana', ...pola });
  const kategorie = new Map([['jedzenie', { grupa: 'potrzeby' }], ['chleb', { grupa: 'potrzeby', rodzic_id: 'jedzenie' }], ['pensja', { grupa: 'przychod' }]]);
  const lista = [t('wydatek', '2026-01-02', 1000), t('pozyczka-udzielona', '2026-01-03', 500), t('przychod', '2026-01-04', 200, { kategoria_id: 'chleb' }), t('wydatek', '2026-02-01', 700),
    t('przychod', '2026-01-05', 9, { kategoria_id: 'pensja' }), t('przychod', '2026-01-05', 9), t('przelew-wplyw', '2026-01-05', 9), t('wydatek', '2026-01-05', 9, { konto_id: 'bank' }), t('wydatek', '2026-01-05', 9, { status: 'anulowana' })];
  const op = [o('platnosc', '2026-01-31', { konto_id: 'karta', kwota: 700 }), o('platnosc', '2026-03-01', { konto_id: 'karta', kwota: 40 })];
  const { platnosci, bezPary } = zKarty(lista, new Set(['karta']), kategorie, op);
  assert.deepEqual(platnosci.map(p => p.kwota), [1000, 500, -200]);
  assert.deepEqual(bezPary.map(p => p.kwota), [40]);
  assert.equal(podatek([...op, ...platnosci])[0].przychod, 1000 + 500 - 200 + 700 + 40);
});

test('transakcje OKX: prowizja w monecie i w walucie', () => {
  const id = s => s.toLowerCase(), t = { data: '2026-01-02', czas: '2026-01-02T10:00:00Z' };
  const kupno = zOkx({ ...t, para: 'BTC-EUR', strona: 'buy', cena: 100, ilosc: 1, prowizja: -0.01, waluta_prowizji: 'BTC', kurs: 4 }, 'k', id);
  assert.deepEqual([kupno.rodzaj, kupno.ilosc, kupno.kwota, kupno.kwota_prowizji], ['kupno', 0.99, 40000, 0]);
  const sprzedaz = zOkx({ ...t, para: 'BTC-EUR', strona: 'sell', cena: 100, ilosc: 1, prowizja: -1, waluta_prowizji: 'EUR', kurs: 4 }, 'k', id);
  assert.deepEqual([sprzedaz.rodzaj, sprzedaz.ilosc, sprzedaz.kwota, sprzedaz.kwota_prowizji], ['sprzedaz', 1, 40000, 400]);
  const zamiana = zOkx({ ...t, para: 'BTC-USDC', strona: 'sell', cena: 100, ilosc: 1, prowizja: -1, waluta_prowizji: 'USDC', kurs: null }, 'k', id);
  assert.deepEqual([zamiana.moneta_id, zamiana.ilosc, zamiana.moneta_za_id, zamiana.ilosc_za], ['usdc', 99, 'btc', 1]);
  assert.throws(() => zOkx({ ...t, para: 'BTC-USDC', strona: 'buy', cena: 1, ilosc: 1, prowizja: -1, waluta_prowizji: 'OKB' }, 'k', id), /OKB/);
});

test('dziennik CSV: przecinek dziesiętny, małe ilości bez zapisu 1e-8', () => {
  const w = dziennikCsv([o('kupno', '2026-01-01', { moneta_id: 'x', ilosc: 1e-8, kwota: 1234 })], i => i ?? '').split('\r\n')[1];
  assert.match(w, /"0,00000001".*"12,34"/);
});

// ---------- serwer ----------

const moneta = (id, cena, z24 = 0, skok = 0.001) => ({ id, symbol: id.slice(0, 3), name: id, current_price: cena, price_change_percentage_1h_in_currency: 0, price_change_percentage_24h_in_currency: z24, sparkline_in_7d: { price: Array.from({ length: 168 }, (_, i) => 100 * (1 + skok * (i % 2))) } });
const zMonetami = monety => { const s = serwer(); s.wlasc.set('TELEGRAM_CZAT', '1'); s.wlasc.set('TELEGRAM_TOKEN', 't'); s.monety = monety; s.siec.odpowiedz = url => url.includes('/global') ? { data: { total_market_cap: { usd: 10, pln: 40 }, market_cap_change_percentage_24h_usd: 1, market_cap_percentage: { btc: 50 } } } : s.monety; return s; };
const zapisz = (s, tabela, id, pola) => assert.deepEqual(s.wywolaj(s.tokeny.wlasciciel, 'zapisz', { zmiany: [{ tabela, id, pola }] }).bledy, []);

test('rynek: kurs dolara, nietypowy ruch zależy od zwykłych wahań monety', () => {
  const s = zMonetami([moneta('spokojna', 1, 6), moneta('nerwowa', 1, 6, 0.05)]);
  const r = s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'rynek', monety: ['spokojna', 'nerwowa'] });
  assert.equal(r.usdpln, 4);
  assert.deepEqual(r.monety.map(m => m.nietypowe?.zmiana ?? null), [6, null]);
  for (const zle of [['a/../b'], 'bitcoin', [1]]) assert.equal(s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'rynek', monety: zle }).ok, false);
});

test('alert cenowy wysyła się raz, a nietypowy ruch raz na dobę', () => {
  const s = zMonetami([moneta('bitcoin', 90), moneta('spokojna', 1, 6)]);
  zapisz(s, 'KRYPTO_ALERTY', 'a1', { moneta_id: 'bitcoin', rodzaj: 'powyzej', prog: 100, status: 'aktywny' });
  zapisz(s, 'KRYPTO_MONETY', 'spokojna', { symbol: 'SPO', nazwa: 'Spokojna', obserwowana: true });
  s.g.wlaczAlertyKrypto();
  assert.equal(s.telegram.wyslane.length, 1);
  assert.match(s.telegram.wyslane[0].text, /^📈 SPO 1,00 \$: nietypowy ruch \+6,0% w 24 godziny/);
  s.monety[0].current_price = 1234.5;
  s.g.sprawdzKrypto();
  s.g.sprawdzKrypto();
  assert.equal(s.telegram.wyslane.length, 2);
  assert.match(s.telegram.wyslane[1].text, /^🔔 BIT 1 234,50 \$: powyżej 100,00 \$/);
  assert.equal(s.g.karta_('KRYPTO_ALERTY').poId.a1.status, 'wyslany');
});

test('awaria źródła cen nie gubi alertu i jest widoczna w aplikacji', () => {
  const s = zMonetami([moneta('bitcoin', 90)]);
  zapisz(s, 'KRYPTO_ALERTY', 'a1', { moneta_id: 'bitcoin', rodzaj: 'ponizej', prog: 95, status: 'aktywny' });
  s.monety = { kod: 429 };
  s.g.sprawdzKrypto();
  assert.match(JSON.parse(s.wlasc.get('KRYPTO_STAN')).blad, /klucza/);
  s.monety = [moneta('bitcoin', 90)];
  s.g.sprawdzKrypto();
  assert.equal(s.telegram.wyslane.length, 1);
  assert.equal(JSON.parse(s.wlasc.get('KRYPTO_STAN')).blad, '');
});

test('OKX: tylko odczyt, tylko właściciel, kurs NBP z dnia przed transakcją', () => {
  const s = serwer(), adresy = [];
  for (const k of ['OKX_KLUCZ', 'OKX_SEKRET', 'OKX_HASLO']) s.wlasc.set(k, 'x');
  s.siec.odpowiedz = (url, opcje) => {
    adresy.push(url);
    if (url.includes('nbp')) return { rates: [{ mid: 4.1 }, { mid: 4.2 }] };
    assert.ok(opcje.headers['OK-ACCESS-SIGN']);
    assert.equal(opcje.method, undefined, 'tylko GET');
    if (url.includes('account/balance')) return { code: '0', data: [{ details: [{ ccy: 'BTC', eq: '1' }] }] };
    if (url.includes('asset/balances')) return { code: '0', data: [{ ccy: 'BTC', bal: '0.5' }, { ccy: 'ETH', bal: '0' }] };
    return { code: '0', data: [{ billId: '7', instId: 'BTC-EUR', side: 'buy', fillPx: '10', fillSz: '2', fee: '-0.1', feeCcy: 'BTC', ts: String(Date.parse('2026-03-01T23:30:00Z')) }] };
  };
  const r = s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'okx' });
  assert.deepEqual([r.salda, r.transakcje[0].data, r.transakcje[0].kurs], [{ BTC: 1.5 }, '2026-03-02', 4.2]);
  assert.ok(adresy.some(a => a.endsWith('/eur/2026-02-20/2026-03-01/?format=json')));
  assert.equal(s.wywolaj(s.tokeny.partner, 'krypto', { co: 'okx' }).ok, false);
});

test('sprawdzGieldy: brak zgody przerywa próbę, a niedziałające źródło tylko ją opisuje', () => {
  const s = serwer();
  s.siec.odpowiedz = url => url.includes('bybit') ? { kod: 403 } : { rates: [{ mid: 4 }] };
  s.siec.brakZgody = true;
  assert.throws(() => s.g.sprawdzGieldy(), /Brak zgody/);
  s.siec.brakZgody = false;
  s.g.sprawdzGieldy();
  assert.deepEqual(s.log.slice(-4).map(l => / OK/.test(l)), [true, true, true, false]);
});

test('kontrola przed PIT-38: brak zakupu, brak historii na giełdzie i kwota bez kursu', () => {
  const op = [
    o('sprzedaz', '2026-01-01', { moneta_id: 'eth', ilosc: 2, kwota: 100 }),
    o('kupno', '2026-01-02', { moneta_id: 'btc', ilosc: 1, kwota: 100, waluta: 'EUR' }),
    o('przeniesienie', '2026-01-03', { moneta_id: 'btc', ilosc: 1, ilosc_za: 1, konto_za_id: 'bybit', konto_id: 'k' }),
  ];
  assert.deepEqual(braki(op).map(b => [b.co, b.moneta_id || b.operacja.moneta_id, b.konto_id]), [['zakup', 'eth', undefined], ['konto', 'btc', 'bybit'], ['kwota', 'btc', undefined]]);
  assert.deepEqual(braki([o('kupno', '2026-01-01', { moneta_id: 'btc', ilosc: 1, kwota: 100, waluta: 'EUR', kurs: 4.2 }), o('sprzedaz', '2026-01-02', { moneta_id: 'btc', ilosc: 1, kwota: 100 })]), []);
});

test('wpłata idzie do monet poniżej celu i zawsze daje całą kwotę', () => {
  assert.deepEqual(rozdzielWplate([{ id: 'btc', wartosc: 8000, cel: 50 }, { id: 'eth', wartosc: 1000, cel: 30 }, { id: 'sol', wartosc: 0, cel: 20 }], 1000), [{ id: 'eth', kwota: 500 }, { id: 'sol', kwota: 500 }]);
  const w = rozdzielWplate([{ id: 'a', wartosc: 0, cel: 33.3 }, { id: 'b', wartosc: 0, cel: 33.3 }, { id: 'c', wartosc: 0, cel: 33.4 }], 100);
  assert.equal(w.reduce((s, x) => s + x.kwota, 0), 100);
});
