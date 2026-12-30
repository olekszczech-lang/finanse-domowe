/**
 * Rynek krypto, alerty na Telegramie i odczyt konta OKX. Drugi plik tego samego projektu co Kod.gs.
 * Instrukcja: apps-script/WDROZENIE.md, część 7. Kluczy nie ma w kodzie: są we właściwościach skryptu.
 * Moduł tylko czyta. Nie składa zleceń i niczego nie wypłaca.
 */
const COINGECKO = 'https://api.coingecko.com/api/v3/';
const OKX = 'https://eea.okx.com'; // konta z Europejskiego Obszaru Gospodarczego
const WALUTY = ['PLN', 'EUR', 'USD'];

// ---------- uruchamiane ręcznie z edytora ----------

/** Pokazuje w dzienniku, które źródła odpowiadają serwerom Google. Niczego nie zmienia. */
function sprawdzGieldy() {
  ScriptApp.requireAllScopes(ScriptApp.AuthMode.FULL); // poza try, inaczej okno zgody Google się nie pokaże
  const proba = (nazwa, f) => { try { console.log(nazwa + ': OK' + (f() || '')); } catch (e) { console.log(nazwa + ': NIE DZIAŁA. ' + e.message); } };
  proba('CoinGecko (ceny)', () => { coingecko_(['ping']); return klucz_('COINGECKO_KLUCZ') ? ', z kluczem' : ', bez klucza'; });
  proba('NBP (kursy walut)', () => { kursNbp_('EUR', dzis_()); });
  proba('OKX (połączenie)', () => { json_(OKX + '/api/v5/public/time'); });
  if (klucz_('OKX_KLUCZ')) proba('OKX (Twoje konto)', () => ', monety: ' + Object.keys(saldaOkx_()).length);
  proba('Bybit EU (połączenie)', () => { json_('https://api.bybit.eu/v5/market/time'); });
}

/** Raz, po połączeniu bota (WDROZENIE.md, część 5). Sprawdza rynek co 15 minut. */
function wlaczAlertyKrypto() {
  if (!klucz_('TELEGRAM_CZAT')) throw new Error('Najpierw połącz bota: WDROZENIE.md, część 5.');
  sprawdzAlerty_();
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sprawdzKrypto'))
    ScriptApp.newTrigger('sprawdzKrypto').timeBased().everyMinutes(15).create();
  console.log('Alerty krypto włączone.');
}

// ---------- wejście z Kod.gs ----------

function krypto_(z, kto) {
  if (z.co === 'rynek') return rynek_(z.monety);
  if (z.co === 'wykres') return wykres_(z.moneta, z.dni);
  if (z.co === 'szukaj') return szukaj_(z.tekst);
  if (z.co === 'kurs') return { kurs: kursNbp_(z.waluta, z.data) };
  if (z.co === 'okx') {
    if (!kto.admin) throw new Error('Konto OKX widzi tylko właściciel.');
    if (z.od !== undefined && !(Number.isInteger(z.od) && z.od >= 0)) throw new Error('Nieprawidłowa data.');
    const kursy = {}, bledy = [];
    // Jedno niedostępne źródło nie może zabrać pozostałych, ale aplikacja musi o nim wiedzieć.
    const proba = (nazwa, f) => { try { return f(); } catch (e) { bledy.push(nazwa + ': ' + e.message); return []; } };
    return {
      salda: saldaOkx_(), transakcje: transakcjeOkx_(kursy),
      earn: proba('Earn', earnOkx_).concat(proba('Staking', stakingOkx_)),
      ruchy: proba('Historia konta', () => kasaOkx_(z.od || 0, kursy)).concat(proba('Wymiany', () => zamianyOkx_(z.od || 0, kursy))),
      bledy: bledy,
    };
  }
  if (z.co === 'cenyOkx') return { ceny: cenyOkx_(z.pytania) };
  throw new Error('Nieznana akcja.');
}

// ---------- rynek ----------

function rynek_(idy) {
  const monety = poprawneIdy_(idy || []);
  const wspolne = 'coins/markets?vs_currency=usd&price_change_percentage=1h,24h,7d,30d&per_page=';
  const o = coingecko_([wspolne + '100', 'global'].concat(monety.length ? [wspolne + '250&sparkline=true&ids=' + monety.join(',')] : []));
  const g = o[1].data;
  return {
    czas: new Date().toISOString(),
    usdpln: g.total_market_cap.pln / g.total_market_cap.usd,
    zmiana: g.market_cap_change_percentage_24h_usd, btc: g.market_cap_percentage.btc,
    top: o[0].map(moneta_), monety: (o[2] || []).map(moneta_),
    alerty: JSON.parse(klucz_('KRYPTO_STAN') || 'null'),
  };
}

function moneta_(m) {
  const p = (m.sparkline_in_7d && m.sparkline_in_7d.price) || [];
  return {
    id: m.id, symbol: String(m.symbol).toUpperCase(), nazwa: m.name, cena: m.current_price, miejsce: m.market_cap_rank,
    z1: m.price_change_percentage_1h_in_currency, z24: m.price_change_percentage_24h_in_currency, z7: m.price_change_percentage_7d_in_currency, z30: m.price_change_percentage_30d_in_currency,
    min24: m.low_24h, max24: m.high_24h, kapital: m.market_cap, obrot: m.total_volume, szczyt: m.ath_change_percentage,
    linia: p.filter((_, i) => i % 6 === 0 || i === p.length - 1), nietypowe: nietypowy_(m, p),
  };
}

/**
 * Ruch dużo większy niż zwykłe wahania tej monety z poprzednich 6 dni. Dla stablecoina i memecoina „dużo” znaczy co innego,
 * dlatego próg liczy się z jej własnej zmienności, a najmniejszy procent odcina ruchy bez znaczenia.
 */
function nietypowy_(m, ceny) {
  const p = ceny.slice(0, -24).filter(c => c > 0);
  if (p.length < 72) return null;
  const kroki = p.slice(1).map((c, i) => Math.log(c / p[i]));
  const godzina = Math.sqrt(kroki.reduce((s, r) => s + r * r, 0) / kroki.length);
  const ruchy = [[1, m.price_change_percentage_1h_in_currency, 4, 2], [24, m.price_change_percentage_24h_in_currency, 2.5, 4]];
  for (const [godzin, zmiana, ileRazy, procent] of ruchy) {
    if (typeof zmiana !== 'number' || Math.abs(zmiana) < procent) continue;
    const razy = Math.abs(Math.log(1 + zmiana / 100)) / ((godzina || 1e-6) * Math.sqrt(godzin));
    if (razy >= ileRazy) return { godzin: godzin, zmiana: zmiana };
  }
  return null;
}

function wykres_(id, dni) {
  if ([1, 7, 30, 365].indexOf(dni) < 0) throw new Error('Nieprawidłowy okres.');
  const p = coingecko_(['coins/' + poprawneIdy_([id])[0] + '/market_chart?vs_currency=usd&days=' + dni])[0].prices;
  const co = Math.ceil(p.length / 180);
  return { punkty: p.filter((_, i) => i % co === 0 || i === p.length - 1) };
}

function szukaj_(tekst) {
  if (typeof tekst !== 'string' || !tekst.trim() || tekst.length > 60) throw new Error('Wpisz nazwę albo symbol monety.');
  return { monety: coingecko_(['search?query=' + encodeURIComponent(tekst.trim())])[0].coins.slice(0, 8)
    .map(m => ({ id: m.id, symbol: String(m.symbol).toUpperCase(), nazwa: m.name, miejsce: m.market_cap_rank })) };
}

function poprawneIdy_(idy) {
  if (!Array.isArray(idy) || idy.length > 100 || idy.some(i => typeof i !== 'string' || !/^[\w.-]{1,80}$/.test(i))) throw new Error('Nieprawidłowa moneta.');
  return idy;
}

function coingecko_(sciezki) {
  const klucz = klucz_('COINGECKO_KLUCZ'), headers = klucz ? { 'x-cg-demo-api-key': klucz } : {};
  return UrlFetchApp.fetchAll(sciezki.map(s => ({ url: COINGECKO + s, headers: headers, muteHttpExceptions: true }))).map(o => {
    const kod = o.getResponseCode();
    if (kod === 429) throw new Error(klucz ? 'CoinGecko: wyczerpany limit zapytań. Spróbuj za kilka minut.' : 'CoinGecko odrzuca zapytania bez klucza. Dodaj darmowy klucz według instrukcji.');
    if (kod !== 200) throw new Error('CoinGecko nie odpowiada (kod ' + kod + ').');
    return JSON.parse(o.getContentText());
  });
}

// ---------- alerty ----------

/** Uruchamiane co 15 minut. Błąd trafia do aplikacji, bo o cichej awarii nikt by się nie dowiedział. */
function sprawdzKrypto() {
  const stan = JSON.parse(klucz_('KRYPTO_STAN') || '{}');
  try { sprawdzAlerty_(); } catch (e) { wlasciwosci_().setProperty('KRYPTO_STAN', JSON.stringify({ ostatnio: stan.ostatnio, blad: e.message })); }
}

function sprawdzAlerty_() {
  const teraz = Date.now(), progi = karta_('KRYPTO_ALERTY').wiersze.filter(a => a.status === 'aktywny');
  const ustawienie = karta_('USTAWIENIA').poId['krypto_nietypowe'], nietypowe = !ustawienie || ustawienie.wartosc === 'true';
  const obserwowane = nietypowe ? karta_('KRYPTO_MONETY').wiersze.filter(m => m.obserwowana === true).map(m => m.id) : [];
  const idy = progi.map(a => a.moneta_id).concat(obserwowane).filter((id, i, l) => l.indexOf(id) === i);
  const monety = {};
  if (idy.length) coingecko_(['coins/markets?vs_currency=usd&sparkline=true&price_change_percentage=1h,24h,7d,30d&per_page=250&ids=' + poprawneIdy_(idy).join(',')])[0]
    .map(moneta_).forEach(m => { monety[m.id] = m; });

  const trafione = progi.filter(a => { const m = monety[a.moneta_id]; return m && m.cena !== null && (a.rodzaj === 'powyzej' ? m.cena >= a.prog : m.cena <= a.prog); });
  // Ten sam ruch zostaje „nietypowy” przez wiele godzin, więc o jednej monecie i kierunku pisze raz na dobę.
  const wyslane = JSON.parse(klucz_('KRYPTO_WYSLANE') || '{}');
  Object.keys(wyslane).forEach(k => { if (teraz - wyslane[k] > 864e5) delete wyslane[k]; });
  const ruchy = obserwowane.map(id => monety[id]).filter(m => m && m.nietypowe).filter(m => {
    const k = m.id + (m.nietypowe.zmiana > 0 ? '+' : '-');
    if (wyslane[k]) return false;
    wyslane[k] = teraz;
    return true;
  });

  const wiersze = trafione.map(a => '🔔 ' + monety[a.moneta_id].symbol + ' ' + usd_(monety[a.moneta_id].cena) + ': ' + (a.rodzaj === 'powyzej' ? 'powyżej ' : 'poniżej ') + usd_(a.prog))
    .concat(ruchy.map(m => (m.nietypowe.zmiana > 0 ? '📈 ' : '📉 ') + m.symbol + ' ' + usd_(m.cena) + ': nietypowy ruch ' + procent_(m.nietypowe.zmiana) + (m.nietypowe.godzin === 1 ? ' w godzinę' : ' w 24 godziny')));
  if (wiersze.length) telegram_('sendMessage', { chat_id: klucz_('TELEGRAM_CZAT'), text: wiersze.join('\n') + '\n\nCeny: CoinGecko' });
  wlasciwosci_().setProperty('KRYPTO_WYSLANE', JSON.stringify(wyslane));
  // Próg działa raz. W aplikacji można go włączyć ponownie.
  if (trafione.length) zapisz_(trafione.map(a => ({ tabela: 'KRYPTO_ALERTY', id: a.id, pola: { status: 'wyslany', wyslano: new Date(teraz).toISOString() } })), { osoba_id: WLASCICIEL, admin: true });
  wlasciwosci_().setProperty('KRYPTO_STAN', JSON.stringify({ ostatnio: new Date(teraz).toISOString(), blad: '' }));
}

const usd_ = c => (c >= 1 ? c.toFixed(2).replace(/\B(?=(\d{3})+\.)/g, ' ') : String(Number(c.toPrecision(4)))).replace('.', ',') + ' $';
const procent_ = z => (z > 0 ? '+' : '−') + Math.abs(z).toFixed(1).replace('.', ',') + '%';

// ---------- kursy NBP ----------

/** Średni kurs z ostatniego dnia roboczego przed podanym dniem, taki jak w PIT. */
function kursNbp_(waluta, data) {
  if (WALUTY.indexOf(waluta) < 0 || !/^\d{4}-\d\d-\d\d$/.test(data)) throw new Error('Nieprawidłowa waluta albo data.');
  if (waluta === 'PLN') return 1;
  const o = json_('https://api.nbp.pl/api/exchangerates/rates/a/' + waluta.toLowerCase() + '/' + dodajDni(data, -10) + '/' + dodajDni(data, -1) + '/?format=json');
  return o.rates[o.rates.length - 1].mid;
}

// ---------- OKX, tylko odczyt ----------

function okx_(sciezka) {
  const klucz = klucz_('OKX_KLUCZ'), sekret = klucz_('OKX_SEKRET'), haslo = klucz_('OKX_HASLO');
  if (!klucz || !sekret || !haslo) throw new Error('Brak kluczy OKX we właściwościach skryptu.');
  const czas = new Date().toISOString();
  const podpis = Utilities.base64Encode(Utilities.computeHmacSha256Signature(czas + 'GET' + sciezka, sekret));
  const o = json_(OKX + sciezka, { 'OK-ACCESS-KEY': klucz, 'OK-ACCESS-SIGN': podpis, 'OK-ACCESS-TIMESTAMP': czas, 'OK-ACCESS-PASSPHRASE': haslo });
  if (o.code !== '0') throw new Error('OKX: ' + (o.msg || 'błąd') + ' (' + o.code + ')');
  return o.data;
}

/** Konto handlowe i konto środków razem: { BTC: 0.1 }. */
function saldaOkx_() {
  const s = {}, dodaj = (symbol, ile) => { if (Number(ile)) s[symbol] = (s[symbol] || 0) + Number(ile); };
  okx_('/api/v5/account/balance').forEach(k => k.details.forEach(d => dodaj(d.ccy, d.eq)));
  okx_('/api/v5/asset/balances').forEach(d => dodaj(d.ccy, d.bal));
  return s;
}

/** Pieniądze w Earn, których nie ma w saldzie: [{ symbol, ilosc }]. */
function earnOkx_() {
  return okx_('/api/v5/finance/savings/balance').map(d => ({ symbol: d.ccy, ilosc: Number(d.amt) })).filter(d => d.ilosc);
}
function stakingOkx_() {
  return [].concat.apply([], okx_('/api/v5/finance/staking-defi/orders-active').map(z => z.investData.map(d => ({ symbol: d.ccy, ilosc: Number(d.amt) })))).filter(d => d.ilosc);
}

/**
 * Historia konta środków: wpłaty, zakupy, Pay, Earn. Oddaje surowe wiersze, a rozpoznaje je aplikacja (js/okx.js),
 * dzięki czemu nowy rodzaj ruchu nie wymaga ponownego wdrożenia.
 */
function kasaOkx_(od, kursy) {
  return stronyOkx_('/api/v5/asset/bills-history?pagingType=2&limit=100', 'billId', od).map(b =>
    Object.assign(chwila_(b.ts, kursy), { id: 'kasa:' + b.billId, zrodlo: 'kasa', symbol: b.ccy, ilosc: Number(b.balChg), stan_po: Number(b.bal), typ_okx: Number(b.type) }));
}

/** Wymiany z przycisku „Konwertuj”: symbol to moneta otrzymana, symbol_za oddana. */
function zamianyOkx_(od, kursy) {
  return stronyOkx_('/api/v5/asset/convert/history?limit=100', 'ts', od).filter(w => w.state === 'fullyFilled').map(w => {
    const baza = { symbol: w.baseCcy, ilosc: Number(w.fillBaseSz) }, kwotowana = { symbol: w.quoteCcy, ilosc: Number(w.fillQuoteSz) };
    const [dostane, oddane] = w.side === 'buy' ? [baza, kwotowana] : [kwotowana, baza];
    return Object.assign(chwila_(w.ts, kursy), { id: 'zamiana:' + w.tradeId, zrodlo: 'zamiana', symbol: dostane.symbol, ilosc: dostane.ilosc, symbol_za: oddane.symbol, ilosc_za: oddane.ilosc });
  });
}

function stronyOkx_(sciezka, pole, od) {
  const lista = [];
  for (let po = '', strona = 0; strona < 20; strona++) {
    if (strona) Utilities.sleep(1100); // historia konta: jedno zapytanie na sekundę
    const paczka = okx_(sciezka + (po ? '&after=' + po : ''));
    paczka.filter(w => Number(w.ts) >= od).forEach(w => lista.push(w));
    if (paczka.length < 100 || Number(paczka[99].ts) < od) return lista;
    po = paczka[99][pole];
  }
  throw new Error('OKX oddał ponad 2000 ruchów.');
}

function chwila_(ts, kursy) {
  const d = new Date(Number(ts)), data = Utilities.formatDate(d, 'Europe/Warsaw', 'yyyy-MM-dd');
  return { data: data, czas: d.toISOString(), kurs: kursDnia_('EUR', data, kursy) };
}
function kursDnia_(waluta, data, kursy) {
  const k = waluta + data;
  if (!kursy[k]) kursy[k] = kursNbp_(waluta, data);
  return kursy[k];
}

/** Cena giełdowa w EUR z minuty zakupu, do policzenia kosztu. pytania: [{ symbol, czas (ms) }]; null, gdy OKX nie ma pary z EUR. */
function cenyOkx_(pytania) {
  if (!Array.isArray(pytania) || pytania.length > 100 || pytania.some(p => !p || !/^[A-Z0-9]{1,15}$/.test(p.symbol) || !Number.isInteger(p.czas))) throw new Error('Nieprawidłowe pytanie o ceny.');
  const ceny = [];
  for (let i = 0; i < pytania.length; i += 20) {
    if (i) Utilities.sleep(2100); // 20 zapytań na 2 sekundy
    UrlFetchApp.fetchAll(pytania.slice(i, i + 20).map(p => ({ url: OKX + '/api/v5/market/history-candles?bar=1m&limit=1&instId=' + p.symbol + '-EUR&after=' + (Math.floor(p.czas / 60000) + 1) * 60000, muteHttpExceptions: true }))).forEach(o => {
      const j = JSON.parse(o.getContentText());
      if (j.code !== '0' && j.code !== '51001') throw new Error('OKX nie oddał cen: ' + (j.msg || j.code)); // 51001: nie ma takiej pary
      ceny.push(j.code === '0' && j.data.length ? Number(j.data[0][4]) : null);
    });
  }
  return ceny;
}

/** Transakcje spot z 3 miesięcy, bo tyle oddaje OKX. Kwoty w walucie dostają kurs NBP. */
function transakcjeOkx_(kursy) {
  const lista = [];
  for (let po = '', strona = 0; strona < 20; strona++) {
    const paczka = okx_('/api/v5/trade/fills-history?instType=SPOT&limit=100' + (po ? '&after=' + po : ''));
    paczka.forEach(t => {
      const data = Utilities.formatDate(new Date(Number(t.ts)), 'Europe/Warsaw', 'yyyy-MM-dd'), waluta = t.instId.split('-')[1];
      lista.push({ id: t.billId, para: t.instId, strona: t.side, cena: Number(t.fillPx), ilosc: Number(t.fillSz), prowizja: Number(t.fee), waluta_prowizji: t.feeCcy, data: data, czas: new Date(Number(t.ts)).toISOString(), kurs: WALUTY.indexOf(waluta) >= 0 ? kursDnia_(waluta, data, kursy) : null });
    });
    if (paczka.length < 100) return lista;
    po = paczka[paczka.length - 1].billId;
  }
  throw new Error('OKX oddał ponad 2000 transakcji. Wczytaj je z pliku.');
}

// ---------- drobne ----------

function json_(url, headers) {
  const o = UrlFetchApp.fetch(url, { headers: headers || {}, muteHttpExceptions: true }), kod = o.getResponseCode(), host = url.split('/')[2];
  let j;
  try { j = JSON.parse(o.getContentText()); } catch (e) { throw new Error(host + ' odrzucił zapytanie (kod ' + kod + ').'); }
  if (kod !== 200 && !j.code) throw new Error(host + ' zwrócił błąd (kod ' + kod + ').');
  return j;
}
function klucz_(nazwa) { return (wlasciwosci_().getProperty(nazwa) || '').trim(); }
function dzis_() { return Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyy-MM-dd'); }
