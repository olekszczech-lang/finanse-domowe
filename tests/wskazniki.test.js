import test from 'node:test';
import assert from 'node:assert/strict';
import { zCen, rsi, altcoiny, fundingRoczny, ruchKodu, oceny, poziomy, probaHistorii } from '../js/wskazniki.js';
import { serwer } from './arkusz-na-niby.js';

const DZIEN = 864e5, blisko = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} ≠ ${b}`);

test('RSI Wildera: przykład policzony ręcznie, sam wzrost i brak zmian', () => {
  // zmiany +2, −1, +3: start (1; 0,5), potem (1·½+3·½; 0,5·½) = (2; 0,25)
  blisko(rsi([10, 12, 11, 14], 2), 100 - 100 / 9);
  assert.equal(rsi([1, 2, 3, 4], 2), 100);
  assert.equal(rsi([5, 5, 5, 5], 2), 50);
});

test('wskaźniki z cen: średnie, spadek od szczytu, tydzień kończy się w niedzielę', () => {
  const start = Date.UTC(2020, 0, 6); // poniedziałek
  const dni = Array.from({ length: 1407 }, (_, i) => [start + i * DZIEN, i === 700 ? 400 : 100]);
  dni.at(-1)[1] = 200;
  const c = zCen(dni);
  blisko(c.s200d.srednia, 100.5);
  blisko(c.s200t.srednia, 100.5); // 201 pełnych tygodni, tylko ostatnia niedziela inna
  blisko(c.pas[0], 105);
  assert.deepEqual([c.szczyt.cena, c.szczyt.spadek, c.korytarz.length], [400, -0.5, 182]);
  assert.ok(c.korytarz.every(k => k.dol < k.srednia && k.srednia < k.gora));
  assert.equal(zCen(dni.slice(0, 1000)), null);
});

test('altcoiny: bez stablecoinów i opakowań BTC; funding i ruch w kodzie', () => {
  const m = (id, cena, z30) => ({ id, cena, z30 });
  assert.deepEqual(altcoiny([m('bitcoin', 50000, -5), m('eth', 3000, 2), m('sol', 100, -9), m('usdt', 1, 0.1), m('wbtc', 49990, -5), m('nowa', 2, null)]), { lepsze: 1, razem: 2 });
  assert.equal(altcoiny([]), null);
  blisko(fundingRoczny([0.0001, 0.0003]), 21.9);
  assert.equal(fundingRoczny([]), null);
  assert.deepEqual(ruchKodu([...Array(48).fill(10), 5, 5, 5, 5]), { teraz: 20, rok: 500, wobecRoku: 20 / (500 / 13) - 1 });
  assert.equal(ruchKodu(Array(52).fill(0)).wobecRoku, null);
});

test('oceny: dwa sygnały przesądzają o wycenie, brak danych to null', () => {
  const c = { cena: 50, wKorytarzu: 0.2, s200t: { roznica: -0.1 }, s200d: { srednia: 60 }, pas: [55, 58], zmiennosc: { teraz: 0.9, rok: 0.5 } };
  assert.deepEqual(oceny(c, {}, 19), { wycena: 'niska', trend: 'spadkowy', nastroje: 'Skrajny strach', wahania: 'Duże' });
  assert.equal(oceny({ ...c, wKorytarzu: 0.5 }, {}, 50).wycena, 'przecietna');
  assert.deepEqual(oceny(null, {}, undefined), { wycena: null, trend: null, nastroje: null, wahania: null });
});

test('serwer: jedno zepsute źródło nie zabiera reszty, a dane z limitem są pamiętane', () => {
  const s = serwer(), pytania = [];
  let psuj = false;
  s.siec.odpowiedz = url => {
    pytania.push(url);
    if (url.includes('history-candles')) return { code: '0', data: url.endsWith('after=' + Math.ceil(Date.now() / DZIEN) * DZIEN) ? [['172800000', '', '', '', '7'], ['86400000', '', '', '', '5']] : [] };
    if (url.includes('funding')) return { code: '51001', msg: 'awaria' };
    if (url.includes('alternative.me')) return { data: [{ value: '19' }] };
    if (psuj) return { kod: 429 };
    if (url.includes('hodl-waves-supply?day=')) return [{ d: '2026-01-01', age_0d_1d: '1', age_3m_6m: '2', age_6m_1y: '3', age_10y: '4' }];
    if (url.includes('hodl-waves')) return { d: '2026-04-01', age_0d_1d: '1', age_6m_1y: '9' };
    if (url.includes('mvrv')) return { d: '2026-03-25', mvrvZscore: 0 };
    if (url.includes('bitcoin-data')) return { d: '2026-03-25', realizedPrice: 10, sthRealizedPrice: '12.5' };
    if (url.includes('api.coingecko.com')) return { links: { repos_url: { github: url.includes('moneta') ? ['https://github.com/a/b'] : [] } } };
    if (url.includes('participation')) return { all: Array(52).fill(1) };
    if (url.includes('/commits')) return [{ author: { login: 'x' } }, { author: { login: 'x' } }, { author: null, commit: { author: { email: 'y' } } }];
  };
  const pobierz = () => s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'analiza', monety: ['moneta', 'bez-kodu'] });
  const r = pobierz();
  assert.equal(r.ok, true, r.blad);
  assert.deepEqual(r.dni, [[864e5, 5], [1728e5, 7]]);
  assert.deepEqual([r.funding, r.strach, r.bledy.length], [[], [19], 1]);
  assert.deepEqual(r.lancuch, { realized: { dzien: '2026-03-25', wartosc: 10 }, sth: { dzien: '2026-03-25', wartosc: 12.5 }, zscore: { dzien: '2026-03-25', wartosc: 0 }, wiek: { dzien: '2026-04-01', wartosc: { stare: 9, razem: 10 } }, wiekDawniej: { dzien: '2026-01-01', wartosc: { stare: 7, razem: 10 } } });
  assert.deepEqual(r.kod, { moneta: { repo: 'a/b', tygodnie: Array(52).fill(1), osoby: 2, pelne: true }, 'bez-kodu': { repo: null } });
  const limitowane = () => pytania.filter(u => /bitcoin-data|github/.test(u)).length, ile = limitowane();
  pobierz();
  assert.equal(limitowane(), ile);
  // Minęła doba, a źródło odmawia: zostaje stara wartość ze swoją datą.
  for (const k of ['KRYPTO_LANCUCH', 'KRYPTO_KOD']) s.wlasc.set(k, s.wlasc.get(k).replace(/"proba":\d+/g, '"proba":1'));
  psuj = true;
  const p = pobierz();
  assert.deepEqual([p.lancuch, p.kod], [r.lancuch, r.kod]);
  assert.equal(p.bledy.length, 8);
});

test('krótki termin: poziomy tylko z zamkniętych świec, próba liczy stop, cel i prowizję', () => {
  const s = Array.from({ length: 100 }, (_, i) => { const c = i % 2 ? 101 : 99; return [i, c, c, c, c]; });
  const p = poziomy([...s, [100, 90, 90, 90, 90]]).at(-1);
  assert.deepEqual([p.cena, p.srodek, p.wejscie, p.wyjscie, p.stop], [90, 100, 98, 102, 96]);
  assert.equal(poziomy(s.slice(0, 99)), null);

  const w = (o, max, min) => ({ swieca: [0, o, max, min, o], cena: o, wejscie: 98, wyjscie: 102, stop: 96 });
  const h = probaHistorii([w(100, 101, 99), w(99, 99, 97), w(99, 103, 98), w(99, 99, 97), w(97, 103, 95), w(99, 99, 97)], 0);
  assert.deepEqual([h.ile, h.zyskowne], [2, 1]);
  blisko(h.srednio, (102 / 98 + 96 / 98) / 2 - 1);
  blisko(h.najgorszy, 96 / 98 - 1);
  blisko(probaHistorii([w(98, 98, 97), w(98, 102, 98)], 0.01).srednio, 102 * 0.99 / (98 * 1.01) - 1);
  assert.equal(probaHistorii([w(100, 101, 99)], 0).srednio, null);
});

test('serwer: świece z pięciu stron bez powtórek, nieznana para i złe pytanie', () => {
  const s = serwer(), pytaj = (symbol, interwal) => s.wywolaj(s.tokeny.wlasciciel, 'krypto', { co: 'swiece', symbol, interwal });
  s.siec.odpowiedz = url => url.includes('ZLA-') ? { code: '51001', msg: "Instrument ID doesn't exist." } : { code: '0', data: url.includes('/candles') ? [['3', '1', '2', '0.5', '1.5', '9'], ['2', '1', '1', '1', '1']] : [['2', '1', '1', '1', '1'], ['1', '1', '1', '1', '1']] };
  assert.deepEqual(pytaj('BTC', '1H').swiece, [[1, 1, 1, 1, 1], [2, 1, 1, 1, 1], [3, 1, 2, 0.5, 1.5]]);
  assert.match(pytaj('ZLA', '1H').blad, /nie ma pary ZLA\/EUR/);
  assert.equal(pytaj('BTC', '1D').ok, false);
  assert.equal(pytaj('B&x=1', '1H').ok, false);
});
