import test from 'node:test';
import assert from 'node:assert/strict';
import { zdarzenia, doOperacji, kosztWymiany, wymianyWBanku, partie, wPay } from '../js/okx.js';
import { portfel, stanKonta, podatek } from '../js/krypto.js';
import { serwer } from './arkusz-na-niby.js';

const kasa = (id, minuta, symbol, ilosc, typ_okx) => ({ id, zrodlo: 'kasa', data: '2026-03-02', czas: `2026-03-02T10:${String(minuta).padStart(2, '0')}:00.000Z`, kurs: 4, symbol, ilosc, typ_okx });
const DROGA = [kasa('1', 0, 'EUR', 200, 1), kasa('2', 5, 'EUR', -100, 272), kasa('3', 5, 'USDG', 104, 272), kasa('4', 6, 'EUR', -100, 272), kasa('5', 6, 'BTC', 0.002, 272), kasa('6', 9, 'USDG', -104, 999), kasa('7', 10, 'BTC', -0.002, 75)];

test('OKX: wpłata, dwa zakupy, Pay i Earn z historii konta', () => {
  assert.deepEqual(zdarzenia(DROGA).map(z => [z.id, z.co, z.symbol, z.ilosc, z.symbol_za, z.ilosc_za]), [
    ['1', 'wplata', 'EUR', 200, undefined, undefined], ['3', 'zakup', 'USDG', 104, 'EUR', 100], ['5', 'zakup', 'BTC', 0.002, 'EUR', 100],
    ['6', 'pay', 'USDG', 104, undefined, undefined], ['7', 'earn', 'BTC', 0.002, undefined, undefined]]);
});

test('OKX: ta sama wymiana z dwóch źródeł liczy się raz, a nieznany lub nieużywany ruch niczego nie zapisuje', () => {
  const zamiana = { id: 'z', zrodlo: 'zamiana', data: '2026-03-02', czas: '2026-03-02T10:05:20.000Z', kurs: 4, symbol: 'USDG', ilosc: 104, symbol_za: 'EUR', ilosc_za: 100 };
  assert.deepEqual(zdarzenia([...DROGA, zamiana]).filter(z => z.co === 'zakup').map(z => z.id), ['z', '5']);
  assert.deepEqual(zdarzenia([kasa('a', 0, 'BTC', -1, 999), kasa('b', 1, 'USDG', -5, 160), kasa('c', 2, 'USDG', 5, 200)]).map(z => z.co), ['inne', 'inne', 'bezceny']);
});

test('OKX: zakupy na koncie handlowym, zlecenie w kawałkach to jeden zakup, a wymiana z dwóch źródeł liczy się raz', () => {
  const h = (id, minuta, symbol, ilosc, typ_okx, zlecenie) => ({ ...kasa(id, minuta, symbol, ilosc, typ_okx), zrodlo: 'handel', zlecenie });
  const ruchy = [kasa('1', 0, 'EUR', 300, 1), kasa('2', 0, 'EUR', -300, 131), h('h1', 0, 'EUR', 300, 1), h('h2', 5, 'EUR', -100, 30), h('h3', 5, 'USDG', 104, 30), h('h4', 6, 'USDG', -104, 1), kasa('3', 6, 'USDG', 104, 130), kasa('4', 6, 'USDG', -104, 325),
    h('h5', 7, 'EUR', -50, 2, 'z'), h('h6', 7, 'BTC', 0.001, 2, 'z'), h('h7', 20, 'EUR', -150, 2, 'z'), h('h8', 20, 'BTC', 0.003, 2, 'z'), kasa('5', 21, 'BTC', 0.004, 130), kasa('6', 21, 'BTC', -0.004, 75)];
  const zakupy = l => zdarzenia(l).filter(z => z.co === 'zakup').map(z => [z.id, z.symbol, z.ilosc, z.symbol_za, z.ilosc_za]);
  assert.deepEqual(zakupy(ruchy), [['h3', 'USDG', 104, 'EUR', 100], ['zlecenie:z', 'BTC', 0.004, 'EUR', 200]]);
  assert.deepEqual(zdarzenia(ruchy).map(z => z.co), ['wplata', 'handlowe', 'zakup', 'handlowe', 'pay', 'zakup', 'handlowe', 'earn']);
  const zamiana = { ...kasa('z1', 5, 'USDG', 104.01), zrodlo: 'zamiana', symbol_za: 'EUR', ilosc_za: 100 };
  assert.deepEqual(zakupy([...ruchy, zamiana]).map(z => z[0]), ['z1', 'zlecenie:z']);
});

test('OKX: koszt wobec ceny giełdowej, Pay wychodzi z portfela bez zysku i bez PIT', () => {
  const ceny = { USDG: 0.95, BTC: 49000 }, op = zdarzenia(DROGA).map(z => doOperacji(z, 'okx', s => s.toLowerCase(), s => ceny[s])).filter(Boolean);
  assert.deepEqual(op.map(o => [o.rodzaj, o.kwota]), [['kupno', 40000], ['kupno', 40000], ['pay', 39520]]);
  assert.deepEqual(op.map(kosztWymiany), [{ oddane: 40000, koszt: 480 }, { oddane: 40000, koszt: 800 }, null]);
  const usdg = portfel(op, new Map()).monety.find(m => m.id === 'usdg');
  assert.deepEqual([usdg.ilosc, usdg.koszt, usdg.zrealizowany, usdg.brakuje], [0, 0, 0, 0]);
  assert.equal(stanKonta(op, 'okx').get('usdg'), 0);
  assert.deepEqual([podatek(op)[0].przychod, podatek(op)[0].koszty], [0, 80000]);
});

test('OKX: bez ceny giełdowej zakup się zapisuje, tylko koszt jest nieznany, a przelew do Pay czeka', () => {
  const [, zakup, , pay] = zdarzenia(DROGA), bez = z => doOperacji(z, 'okx', s => s, () => null);
  assert.equal(kosztWymiany(bez(zakup)), null);
  assert.throws(() => bez(pay), /brak ceny USDG/);
  assert.throws(() => doOperacji({ ...zakup, symbol_za: 'PLN' }, 'okx', s => s, () => 1), /PLN/);
});

test('wymiana PLN na EUR w banku: ta sama kwota, do 5 dni wcześniej, każda raz', () => {
  const t = (id, data, kwota, nazwa = 'Wymiana na EUR') => ({ id, typ: 'przelew-wyplyw', konto_id: 'bank', data, kwota, nazwa });
  const w = (id, data, ilosc) => ({ id, symbol: 'EUR', data, ilosc, kurs: 4 });
  const m = wymianyWBanku([w('a', '2026-03-05', 100), w('b', '2026-03-05', 100), w('c', '2026-03-20', 50)], [t('1', '2026-03-04', 40400), t('2', '2026-03-05', 40000, 'Na wakacje'), t('3', '2026-03-10', 20000)], new Set(['okx']));
  assert.deepEqual([...m], [['a', { oddane: 40400, koszt: 400 }]]);
});

test('cel zakupu: Pay schodzi z bieżących i niewybranych, sprzedaż od najkrótszego horyzontu, odsetki idą do największej partii', () => {
  let n = 0;
  const o = (rodzaj, moneta_id, ilosc, pola) => ({ id: String(++n), rodzaj, data: `2026-03-0${n}`, konto_id: 'okx', moneta_id, ilosc, status: 'zapisana', ...pola });
  const op = [o('kupno', 'usdg', 100, { horyzont: 'srednio' }), o('kupno', 'usdg', 50), o('kupno', 'btc', 2, { horyzont: 'dlugo' }), o('kupno', 'btc', 1, { horyzont: 'krotko' }), o('pay', 'usdg', 50), o('nagroda', 'btc', 0.5), o('sprzedaz', 'btc', 1.5)];
  assert.deepEqual(partie(op, 'okx').map(p => [p.id, p.ilosc, p.horyzont]), [['1', 100, 'srednio'], ['3', 2, 'dlugo']]);
  assert.deepEqual(partie([...op, o('zamiana', 'btc', 1, { moneta_za_id: 'usdg', ilosc_za: 60 })], 'okx').map(p => [p.id, p.ilosc, p.horyzont]), [['1', 40, 'srednio'], ['3', 2, 'dlugo'], ['8', 1, null]]);
  assert.deepEqual(partie(op, 'inne'), []);
  const doPay = op.map(x => x.rodzaj === 'pay' ? { ...x, horyzont: 'srednio' } : x);
  assert.deepEqual(partie(doPay, 'okx').filter(p => p.moneta_id === 'usdg').map(p => [p.id, p.ilosc]), [['1', 50], ['2', 50]]);
});

test('zmiana terminu przepina część zakupu, a ilość, koszt i PIT zostają', () => {
  const o = (id, rodzaj, pola) => ({ id, rodzaj, konto_id: 'okx', data: '2026-03-01', dodano: id, moneta_id: 'btc', ...pola });
  const op = [o('1', 'kupno', { ilosc: 2, kwota: 1000, horyzont: 'dlugo' }), o('2', 'kupno', { ilosc: 1, kwota: 800, horyzont: 'krotko' })], termin = o('3', 'termin', { ilosc: 0.5, z_horyzontu: 'dlugo', horyzont: 'krotko' });
  const czesci = l => partie(l, 'okx').map(p => [p.id, p.ilosc, p.horyzont]);
  assert.deepEqual(czesci([...op, termin]), [['1', 1.5, 'dlugo'], ['2', 1, 'krotko'], ['3', 0.5, 'krotko']]);
  assert.deepEqual(czesci([...op, { ...termin, ilosc: 9 }]), [['2', 1, 'krotko'], ['3', 2, 'krotko']]);
  assert.deepEqual(czesci([...op, { ...termin, z_horyzontu: 'srednio' }]), czesci(op));
  for (const f of [l => portfel(l, new Map([['btc', 10]])), l => [...stanKonta(l, 'okx')], podatek]) assert.deepEqual(f([...op, termin, { ...termin, id: '4', data: '2027-01-05', moneta_id: undefined, ilosc: undefined, kwota: 700 }]), f(op));
  assert.deepEqual(czesci([...op, termin, o('5', 'sprzedaz', { ilosc: 1, kwota: 900, horyzont: 'dlugo' })]), [['1', 0.5, 'dlugo'], ['2', 1, 'krotko'], ['3', 0.5, 'krotko']]);
  assert.deepEqual(czesci([...op, o('6', 'zamiana', { moneta_id: 'usdg', ilosc: 50, moneta_za_id: 'btc', ilosc_za: 1, z_horyzontu: 'dlugo' })]), [['1', 1, 'dlugo'], ['2', 1, 'krotko'], ['6', 50, null]]);
});

test('Pay: część salda można przepiąć na inny termin i z powrotem', () => {
  const t = (kwota, z_horyzontu, horyzont) => ({ rodzaj: 'termin', konto_id: 'okx', data: '2026-03-02', kwota, z_horyzontu, horyzont }), pay = { rodzaj: 'pay', konto_id: 'okx', data: '2026-03-01', kwota: 1000 };
  assert.deepEqual(wPay([pay, t(400, 'biezace', 'krotko')], 'okx', 900), { biezace: 500, dlugo: 0, srednio: 0, krotko: 400 });
  assert.deepEqual(wPay([pay, t(400, 'biezace', 'krotko'), t(150, 'krotko', 'biezace')], 'okx', 900), { biezace: 650, dlugo: 0, srednio: 0, krotko: 250 });
});

test('Pay: zasilenie jest bieżące, dopóki nie wybrano inaczej, a wydatki zjadają najpierw bieżące', () => {
  const p = (kwota, horyzont) => ({ rodzaj: 'pay', konto_id: 'okx', data: '2026-03-01', kwota, horyzont }), op = [p(100), p(300, 'dlugo'), p(200, 'krotko'), { ...p(900, 'dlugo'), status: 'anulowana' }];
  assert.deepEqual(wPay(op, 'okx', 700), { biezace: 200, dlugo: 300, srednio: 0, krotko: 200 });
  assert.deepEqual(wPay(op, 'okx', 350), { biezace: 0, dlugo: 300, srednio: 0, krotko: 50 });
  assert.deepEqual(wPay(op, 'okx', -10), { biezace: -10, dlugo: 0, srednio: 0, krotko: 0 });
});

test('serwer OKX: historia, wymiany i Earn, a niedziałające źródło nie zabiera reszty', () => {
  const s = serwer(), ts = String(Date.parse('2026-03-01T23:30:00Z'));
  for (const k of ['OKX_KLUCZ', 'OKX_SEKRET', 'OKX_HASLO']) s.wlasc.set(k, 'x');
  s.siec.odpowiedz = url => {
    if (url.includes('nbp')) return { rates: [{ mid: 4.2 }] };
    if (url.includes('history-candles')) return url.includes('XYZ') ? { code: '51001', data: [] } : { code: '0', data: [['1', '1', '1', '1', '0.94']] };
    if (url.includes('bills-history')) return { code: '0', data: [{ billId: '9', ccy: 'EUR', balChg: '-100', bal: '0', type: '272', ts }, { billId: '8', ccy: 'EUR', balChg: '100', bal: '100', type: '1', ts: '1000' }] };
    if (url.includes('convert/history')) return { code: '0', data: [{ tradeId: 't', state: 'fullyFilled', side: 'sell', baseCcy: 'USDG', quoteCcy: 'EUR', fillBaseSz: '10', fillQuoteSz: '9', ts }, { tradeId: 'u', state: 'rejected', ts }] };
    if (url.includes('savings/balance')) return { code: '0', data: [{ ccy: 'BTC', amt: '0.5' }] };
    if (url.includes('orders-active')) return { code: '50030', msg: 'brak uprawnień', data: [] };
    return { code: '0', data: [] };
  };
  const r = s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'okx', od: 2000 });
  assert.deepEqual(r.ruchy.map(x => [x.id, x.data, x.symbol, x.ilosc, x.symbol_za, x.kurs]), [['kasa:9', '2026-03-02', 'EUR', -100, undefined, 4.2], ['zamiana:t', '2026-03-02', 'EUR', 9, 'USDG', 4.2]]);
  assert.deepEqual(r.earn, [{ symbol: 'BTC', ilosc: 0.5 }]);
  assert.deepEqual(r.bledy, ['Staking: OKX: brak uprawnień (50030)']);
  const pytanie = (kto, pytania) => s.wywolaj(s.tokeny[kto], 'krypto', { co: 'cenyOkx', pytania });
  assert.deepEqual(pytanie('wlasciciel', [{ symbol: 'USDG', czas: 60001 }, { symbol: 'XYZ', czas: 1 }]).ceny, [0.94, null]);
  for (const zle of ['x', [{ symbol: 'A&b', czas: 1 }], [{ symbol: 'A', czas: 'x' }]]) assert.equal(pytanie('wlasciciel', zle).ok, false);
});
