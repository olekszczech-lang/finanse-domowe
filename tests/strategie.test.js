import test from 'node:test';
import assert from 'node:assert/strict';
import { stanStrategii, wolneZakupy, propozycja } from '../js/strategie.js';
import { serwer } from './arkusz-na-niby.js';

const DZIEN = 864e5, s = { id: 's', moneta_id: 'btc', kwota: 100000 };
const kupno = (id, kwota, pola) => ({ id, rodzaj: 'kupno', moneta_id: 'btc', data: '2026-01-01', ilosc: 0.1, kwota, status: 'zapisana', ...pola });

test('strategia: liczą się tylko zaliczone i ważne zakupy, z prowizją', () => {
  const op = [kupno('a', 39000, { strategia_id: 's', kwota_prowizji: 1000 }), kupno('b', 5000, { strategia_id: 's', status: 'anulowana' }), kupno('c', 7000, { data: '2026-02-01' }), kupno('d', 7000), kupno('e', 1, { moneta_id: 'eth' }), kupno('f', 1, { strategia_id: 'inna' })];
  const x = stanStrategii(s, op, 5000);
  assert.deepEqual([x.wydane, x.zostalo, x.ponad, x.srednia, x.wartosc], [40000, 60000, 0, 400000, 50000]);
  assert.deepEqual(wolneZakupy(s, op).map(o => o.id), ['c', 'd']);
  assert.deepEqual([stanStrategii({ ...s, kwota: 30000 }, op, null)].map(y => [y.zostalo, y.ponad, y.wartosc]), [[0, 10000, null]]);
  assert.equal(stanStrategii(s, [], 1).srednia, null);
});

test('przykładowe sygnały dają razem całą resztę, a termin mieści się w miesiącu', () => {
  const p = propozycja(100001, 50000, '2026-08-31');
  assert.deepEqual(p.map(x => x.kwota), [33300, 33300, 33401, null]);
  assert.deepEqual([p[0].prog, p[1].prog, p[3].termin], [42500, 35000, '2027-02-28']);
  assert.equal(propozycja(300, 1, '2026-12-31')[3].termin, '2027-06-30');
});

test('serwer: spadek, trend i termin wysyłają się raz, a awaria trendu nie zatrzymuje ceny', () => {
  const srv = serwer(), dzis = Math.floor(Date.now() / DZIEN);
  srv.wlasc.set('TELEGRAM_CZAT', '1'); srv.wlasc.set('TELEGRAM_TOKEN', 't');
  let nad = 20, psuj = true, cena = 100;
  srv.siec.odpowiedz = url => {
    if (!url.includes('history-candles')) return [{ id: 'bitcoin', symbol: 'btc', name: 'Bitcoin', current_price: cena }];
    if (psuj) return { code: '1', msg: 'awaria' };
    const po = Number(url.split('after=')[1]) / DZIEN;
    // dzisiejsza, niezamknięta świeca jest wysoko i nie może się liczyć
    return { code: '0', data: Array.from({ length: 300 }, (_, i) => po - 1 - i).map(d => [String(d * DZIEN), '', '', '', d === dzis ? '900' : dzis - d <= nad ? '110' : '100']) };
  };
  const zapisz = (tabela, id, pola) => assert.deepEqual(srv.wywolaj(srv.tokeny.wlasciciel, 'zapisz', { zmiany: [{ tabela, id, pola }] }).bledy, []);
  const status = id => srv.g.karta_('KRYPTO_ALERTY').poId[id].status, wspolne = { strategia_id: 'st', moneta_id: 'bitcoin', status: 'aktywny' };
  zapisz('STRATEGIE', 'st', { nazwa: 'Plan', kwota: 1000 });
  zapisz('KRYPTO_ALERTY', 'cena', { ...wspolne, rodzaj: 'ponizej', prog: 90, kwota: 60000 });
  zapisz('KRYPTO_ALERTY', 'trend', { ...wspolne, rodzaj: 'trend', tygodnie: 3, kwota: null });
  zapisz('KRYPTO_ALERTY', 'termin', { ...wspolne, rodzaj: 'termin', termin: '2999-01-01' });
  srv.g.sprawdzKrypto();
  assert.equal(srv.telegram.wyslane.length, 0);
  cena = 89;
  srv.g.sprawdzKrypto();
  assert.match(srv.telegram.wyslane[0].text, /^🎯 Plan: BTC 89,00 \$, próg 90,00 \$\. W planie zakup za 600,00 zł\./);
  assert.match(JSON.parse(srv.wlasc.get('KRYPTO_STAN')).blad, /awaria/);
  psuj = false;
  srv.g.sprawdzKrypto();
  assert.deepEqual([srv.g.trend_().nad, status('cena'), status('trend'), srv.telegram.wyslane.length], [20, 'wyslany', 'aktywny', 1]);
  nad = 21;
  srv.wlasc.delete('KRYPTO_TREND');
  zapisz('KRYPTO_ALERTY', 'termin', { termin: '2020-01-01' });
  srv.g.sprawdzKrypto();
  srv.g.sprawdzKrypto();
  assert.equal(srv.telegram.wyslane.length, 2);
  assert.match(srv.telegram.wyslane[1].text, /Plan: bitcoin od 21 dni.*całą resztę\.\n🎯 Plan: minął termin/);
  assert.deepEqual([status('trend'), status('termin')], ['wyslany', 'wyslany']);
});
