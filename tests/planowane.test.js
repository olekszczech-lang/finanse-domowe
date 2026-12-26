import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { terminy, wystapienia, doWyplaty, bezpiecznie } from '../js/planowane.js';
import { rozliczenie } from '../js/pieniadze.js';
import { wklejony } from '../apps-script/wklej-planowane.js';
import { serwer } from './arkusz-na-niby.js';

const rata = { id: 'r', nazwa: 'Rata', typ: 'wydatek', kwota: 10000, konto_id: 'k', termin: '2026-01-31', powtarzanie: 'miesiac', co_ile: 1 };
const wplata = (kwota, planowany_termin, reszta) => ({ planowana_id: 'r', planowany_termin, kwota, ...reszta });
const otwarte = (p, w, t, d) => wystapienia(p, w, t, d).filter(x => x.otwarte);

test('terminy: koniec miesiąca wraca na 31, a koniec i liczba rat zatrzymują', () => {
  assert.deepEqual(terminy(rata, '2026-04-30'), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.deepEqual(terminy({ ...rata, liczba_rat: 2 }, '2027-01-01'), ['2026-01-31', '2026-02-28']);
  assert.deepEqual(terminy({ ...rata, koniec: '2026-02-27' }, '2027-01-01'), ['2026-01-31']);
  assert.deepEqual(terminy({ ...rata, powtarzanie: null }, '2027-01-01'), ['2026-01-31']);
  assert.deepEqual(terminy({ ...rata, termin: '2026-03-28', powtarzanie: 'tydzien', co_ile: 2 }, '2026-04-12'), ['2026-03-28', '2026-04-11']);
  assert.deepEqual(terminy({ ...rata, termin: '2028-02-29', powtarzanie: 'rok' }, '2029-12-31'), ['2028-02-29', '2029-02-28']);
});

test('każdy termin zalega osobno, wpłata zamyka tylko swój', () => {
  assert.deepEqual(otwarte([rata], [], [], '2026-03-01').map(w => w.zostalo), [10000, 10000]);
  const l = otwarte([rata], [], [wplata(10000, '2026-02-28'), wplata(4000, '2026-01-31')], '2026-03-01');
  assert.deepEqual(l.map(w => [w.termin, w.zostalo]), [['2026-01-31', 6000]]);
  assert.equal(otwarte([rata], [], [wplata(10000, '2026-01-31', { status: 'anulowana' })], '2026-01-31').length, 1, 'anulowana wpłata przywraca zaległość');
  assert.equal(otwarte([{ ...rata, status: 'anulowana' }], [], [], '2026-03-01').length, 0);
});

test('wyjątki: przełożenie, pominięcie i kwota zapamiętana przy wpłacie', () => {
  const wyj = pola => [{ planowana_id: 'r', termin: '2026-01-31', ...pola }];
  assert.deepEqual(otwarte([rata], wyj({ przelozono_na: '2026-03-10' }), [], '2026-02-28').map(w => w.termin), ['2026-02-28']);
  assert.deepEqual(otwarte([rata], wyj({ przelozono_na: '2026-03-10' }), [], '2026-03-10').map(w => [w.termin, w.kiedy]), [['2026-02-28', '2026-02-28'], ['2026-01-31', '2026-03-10']]);
  assert.equal(otwarte([rata], wyj({ przelozono_na: '2026-01-10' }), [], '2026-01-15').length, 1, 'termin przesunięty wcześniej też jest widoczny');
  assert.equal(otwarte([rata], wyj({ status: 'pominieta' }), [], '2026-01-31').length, 0);
  assert.equal(otwarte([{ ...rata, kwota: 12000 }], wyj({ kwota: 10000 }), [wplata(10000, '2026-01-31')], '2026-01-31').length, 0, 'podwyżka nie rusza zapłaconych');
});

test('bezpiecznie do wydania odejmuje zaległe i rachunki przed wypłatą', () => {
  const p = (id, kwota, termin, reszta) => ({ id, typ: 'wydatek', kwota, termin, konto_id: 'k', ...reszta });
  const konta = new Map([['k', { do_wydania: true }], ['odlozone', { do_wydania: false }], ['eur', { do_wydania: true, waluta: 'EUR' }]]);
  const plan = [p('a', 100, '2026-01-01'), p('b', 200, '2026-01-15'), p('c', 400, '2026-01-20'), p('d', 800, '2026-01-21'),
    p('e', 1600, '2026-01-16', { konto_id: 'odlozone' }), p('f', 3200, '2026-01-16', { konto_id: 'eur' }),
    p('zasilek', 1000, '2026-01-17', { typ: 'przychod' }), p('wyplata', 9000, '2026-01-21', { typ: 'przychod' }), p('druga', 5000, '2026-01-30', { typ: 'przychod' })];
  const o = otwarte(plan, [], [], '2026-03-01');
  assert.deepEqual(bezpiecznie(6700, o, konta, '2026-01-15'), { kwota: 6000, odjete: 700, wyplata: '2026-01-21', koniec: '2026-01-20', dziennie: 1000 });
  assert.equal(doWyplaty(o, '2026-01-22').wyplata, '2026-01-30');
  assert.deepEqual(doWyplaty([], '2026-01-15'), { wyplata: null, koniec: '2026-02-14' });
  assert.equal(doWyplaty(o, '2026-01-21').koniec, '2026-01-21', 'w dniu wypłaty liczą się rachunki na dziś');
  assert.equal(bezpiecznie(0, o, konta, '2026-01-15').dziennie, 0);
});

test('pożyczki liczą się w obie strony, a raty bez pożyczki nie odwracają długu', () => {
  const t = (typ, kwota, r) => ({ osoba_id: 'm', typ, kwota, ...r });
  assert.deepEqual(rozliczenie('m', [t('pozyczka-udzielona', 500), t('splata-otrzymana', 200), t('splata-oddana', 900), t('pozyczka-udzielona', 50, { status: 'anulowana' }), t('pozyczka-udzielona', 7, { osoba_id: 'x' })]), { oddaje: 300, oddajesz: 0 });
});

test('Kod.gs ma aktualną kopię js/planowane.js', () => {
  assert.equal(readFileSync(new URL('../apps-script/Kod.gs', import.meta.url), 'utf8'), wklejony(), 'uruchom: node apps-script/wklej-planowane.js');
});

test('Telegram: połączenie i treść przypomnienia', () => {
  const s = serwer(), A = s.tokeny.wlasciciel, z = (tabela, id, pola) => ({ tabela, id, pola });
  assert.throws(() => s.g.polaczTelegram(), /TELEGRAM_TOKEN/);
  s.wlasc.set('TELEGRAM_TOKEN', 'x');
  assert.throws(() => s.g.polaczTelegram(), /start/);
  s.telegram.nowe = [{ message: { chat: { id: 7, type: 'private', first_name: 'A' } } }];
  s.g.polaczTelegram();
  s.g.polaczTelegram();
  assert.equal(s.wyzwalacze.filter(w => w.getHandlerFunction() === 'wyslijPrzypomnienia').length, 1);
  assert.equal(s.telegram.wyslane[0].chat_id, '7');
  assert.equal(s.g.trescPrzypomnienia_('2026-02-28'), '', 'bez płatności cisza');
  const { nazwa, typ, kwota, konto_id, termin, powtarzanie, co_ile } = rata;
  assert.deepEqual(s.wywolaj(A, 'zapisz', { zmiany: [
    z('PLANOWANE', 'r', { nazwa, typ, kwota: 123456, konto_id, termin, powtarzanie, co_ile }), z('PLANOWANE', 'w', { nazwa: 'Wypłata', typ: 'przychod', kwota: 1, termin: '2026-02-01' }),
    z('PLANOWANE', 'b', { nazwa: 'Prąd', typ: 'wydatek', kwota: 500, termin: '2026-03-03' }),
    z('TRANSAKCJE', 't', wplata(23456, '2026-01-31')),
  ] }).bledy, []);
  assert.equal(s.g.trescPrzypomnienia_('2026-02-28'), 'Zaległe:\n• Rata, 1 000,00 zł (31.01)\n\nDo zapłaty dziś:\n• Rata, 1 234,56 zł (28.02)\n\nZa 3 dni:\n• Prąd, 5,00 zł (03.03)\n\nMiało wpłynąć. Jeśli już jest, oznacz „Wpłynęło” w Planowanych:\n• Wypłata, 0,01 zł (01.02)');
  assert.doesNotMatch(s.g.trescPrzypomnienia_('2026-02-01'), /Miało wpłynąć/, 'w dniu wypłaty jeszcze nie przypomina');
  assert.match(s.g.trescPrzypomnienia_('2026-03-01'), /W tym tygodniu:\n• Prąd/);
  s.wywolaj(A, 'zapisz', { zmiany: [z('USTAWIENIA', 'przypomnienia', { wartosc: '{"zalegle":false,"wplywy":false}' })] });
  assert.equal(s.g.trescPrzypomnienia_('2026-02-05'), '');
});
