/**
 * Rynek krypto, alerty na Telegramie i odczyt konta OKX. Drugi plik tego samego projektu co Kod.gs.
 * Instrukcja: apps-script/WDROZENIE.md, część 7. Kluczy nie ma w kodzie: są we właściwościach skryptu.
 * Giełdy i rynek tylko czyta. Nie składa zleceń i niczego nie wypłaca. Zapisuje jedynie wgrane dowody na Dysku właściciela.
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
  proba('Alternative.me (strach i chciwość)', () => { strach_(); });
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
  if (z.co === 'analiza') return analiza_(z.monety);
  if (z.co === 'swiece') return { swiece: krotkieSwiece_(z.symbol, z.interwal) };
  if (z.co === 'kurs') return { kurs: kursNbp_(z.waluta, z.data) };
  if (z.co === 'okx') {
    if (!kto.admin) throw new Error('Konto OKX widzi tylko właściciel.');
    if ([z.od, z.od_handel].some(od => od !== undefined && !(Number.isInteger(od) && od >= 0))) throw new Error('Nieprawidłowa data.');
    const kursy = {}, bledy = [];
    // Jedno niedostępne źródło nie może zabrać pozostałych, ale aplikacja musi o nim wiedzieć.
    const proba = (nazwa, f) => { try { return f(); } catch (e) { bledy.push(nazwa + ': ' + e.message); return []; } };
    return {
      salda: saldaOkx_(),
      earn: proba('Earn', earnOkx_).concat(proba('Staking', stakingOkx_)),
      ruchy: proba('Historia konta', () => kasaOkx_(z.od || 0, kursy)).concat(proba('Wymiany', () => zamianyOkx_(z.od || 0, kursy)), proba('Konto handlowe', () => handelOkx_(z.od_handel || 0, kursy))),
      bledy: bledy,
    };
  }
  if (z.co === 'dowod') return dowod_(z, kto);
  if (z.co === 'cenyOkx') return { ceny: cenyOkx_(z.pytania) };
  throw new Error('Nieznana akcja.');
}

// ---------- dowody transakcji ----------

const TYPY_DOWODOW = { pdf: 'application/pdf', csv: 'text/csv', txt: 'text/plain', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', heic: 'image/heic' };

/** Zapisuje plik w „Paragony i wyciągi / Dowody krypto / RRRR / MM miesiąc”. Nazwy folderów i podfolder_() są w Skany.gs. */
function dowod_(z, kto) {
  if (!kto.admin) throw new Error('Dowody zapisuje tylko właściciel.');
  const [, rok, mies] = /^(20\d\d)-(0[1-9]|1[0-2])$/.exec(z.miesiac) || [];
  if (!rok) throw new Error('Nieprawidłowy miesiąc.');
  const [, trzon, koncowka] = /^(.+)\.([a-z]+)$/i.exec(String(z.nazwa).replace(/[\u0000-\u001f\/\\]/g, ' ').trim()) || [], typ = koncowka && Object.keys(TYPY_DOWODOW).indexOf(koncowka.toLowerCase()) >= 0 && TYPY_DOWODOW[koncowka.toLowerCase()];
  if (!typ) throw new Error('Ten rodzaj pliku się nie nadaje. Wybierz PDF, zdjęcie, CSV, TXT albo Excel.');
  const bajty = Utilities.base64Decode(String(z.tresc || ''));
  if (!bajty.length || bajty.length > 10e6) throw new Error('Plik jest pusty albo ma ponad 10 MB.');
  const nazwa = trzon.slice(0, 150) + '.' + koncowka.toLowerCase();
  const blokada = LockService.getScriptLock();
  blokada.waitLock(30000);
  try {
    const glowne = DriveApp.searchFolders('(' + FOLDERY_SKANOW.map(n => "title = '" + n + "'").join(' or ') + ") and 'me' in owners and trashed = false");
    if (!glowne.hasNext()) throw new Error('Nie ma na Dysku folderu „' + FOLDERY_SKANOW[0] + '”.');
    const cel = podfolder_(podfolder_(podfolder_(glowne.next(), 'Dowody krypto'), rok), mies + ' ' + MIESIACE_SKANOW[mies - 1]);
    // Powtórka po zerwanym połączeniu dostaje ten sam plik, a nie drugi egzemplarz.
    for (const p = cel.getFilesByName(nazwa); p.hasNext();) { const f = p.next(); if (f.getSize() === bajty.length) return { id: f.getId(), nazwa: nazwa }; }
    return { id: cel.createFile(Utilities.newBlob(bajty, typ, nazwa)).getId(), nazwa: nazwa };
  } finally { blokada.releaseLock(); }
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
    alerty: JSON.parse(klucz_('KRYPTO_STAN') || 'null'), trend: trendAlboNull_(),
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

// ---------- analiza rynku ----------

/** Surowe dane do wskaźników. Liczy je aplikacja (js/wskazniki.js), więc poprawka wzoru nie wymaga ponownego wdrożenia. */
function analiza_(idy) {
  const monety = poprawneIdy_(idy || []).slice(0, 10), bledy = [];
  // Jedno niedostępne źródło nie może zabrać pozostałych.
  const proba = (nazwa, f, zapas) => { try { return f(); } catch (e) { bledy.push(nazwa + ': ' + e.message); return zapas; } };
  return {
    czas: new Date().toISOString(),
    dni: proba('Ceny BTC', swiece_, []),
    funding: proba('OKX, koszt gry na wzrost', () => okxPubliczne_(['public/funding-rate-history?instId=BTC-USDT-SWAP&limit=90'])[0].map(f => Number(f.fundingRate)), []),
    strach: proba('Alternative.me', strach_, []),
    lancuch: zapamietane_('KRYPTO_LANCUCH', 12, LANCUCH.map(([nazwa, sciezka, wartosc]) => [nazwa, () => {
      const w = [].concat(json_('https://bitcoin-data.com/v1/' + sciezka()))[0], x = w && w.d ? wartosc(w) : NaN;
      if (typeof x === 'number' && !isFinite(x)) throw new Error('bitcoin-data.com nie oddał danych.');
      return { dzien: w.d, wartosc: x };
    }]), bledy),
    kod: zapamietane_('KRYPTO_KOD', 24, monety.map(id => [id, () => kodMonety_(id)]), bledy),
    bledy: bledy,
  };
}

function okxPubliczne_(sciezki) {
  return UrlFetchApp.fetchAll(sciezki.map(s => ({ url: OKX + '/api/v5/' + s, muteHttpExceptions: true }))).map(o => {
    if (o.getResponseCode() !== 200) throw new Error('eea.okx.com zwrócił błąd (kod ' + o.getResponseCode() + ').');
    const j = JSON.parse(o.getContentText());
    if (j.code !== '0') throw new Error('OKX: ' + (j.msg || j.code));
    return j.data;
  });
}

/** Dzienne zamknięcia BTC, zwykle od początku notowań na OKX: [[czas, cena w USDT]], po 300 dni na stronę. */
function swiece_(od = Date.UTC(2018, 0, 11)) {
  const sciezki = [], jutro = Math.ceil(Date.now() / 864e5) * 864e5;
  for (let po = jutro; po > od; po -= 300 * 864e5) sciezki.push('market/history-candles?instId=BTC-USDT&bar=1Dutc&limit=300&after=' + po);
  return [].concat.apply([], okxPubliczne_(sciezki)).map(s => [Number(s[0]), Number(s[4])]).sort((a, b) => a[0] - b[0]);
}

/** 1500 ostatnich świec pary z EUR do krótkiego terminu: [[czas, otwarcie, najwyżej, najniżej, zamknięcie]]. Ostatnia jeszcze trwa. */
function krotkieSwiece_(symbol, interwal) {
  const ms = { '15m': 9e5, '1H': 36e5, '4H': 144e5 }[interwal];
  if (!ms || !/^[A-Z0-9]{1,15}$/.test(symbol)) throw new Error('Nieprawidłowe pytanie o świece.');
  const para = 'bar=' + interwal + '&limit=300&instId=' + symbol + '-EUR', teraz = Date.now(), sciezki = ['market/candles?' + para];
  for (let i = 0; i < 4; i++) sciezki.push('market/history-candles?' + para + '&after=' + (Math.floor(teraz / ms) - 299 - i * 300) * ms);
  let strony;
  try { strony = okxPubliczne_(sciezki); } catch (e) { throw /51001|exist/i.test(e.message) ? new Error('OKX nie ma pary ' + symbol + '/EUR.') : e; }
  // Świeca, która zamknęła się w trakcie pytania, może przyjść na dwóch stronach.
  const czasy = {};
  return [].concat.apply([], strony).map(s => s.slice(0, 5).map(Number)).filter(s => !czasy[s[0]] && (czasy[s[0]] = true)).sort((a, b) => a[0] - b[0]);
}

function strach_() { return json_('https://api.alternative.me/fng/?limit=31').data.map(d => Number(d.value)); }

/** BGeometrics: darmowo 15 zapytań na dobę, dane sprzed 7 dni. Stare monety to te bez ruchu ponad 6 miesięcy. */
const stareMonety_ = w => {
  const pola = Object.keys(w).filter(k => k.indexOf('age_') === 0), suma = l => l.reduce((s, k) => s + Number(w[k]), 0);
  return { stare: suma(pola.filter(k => !/^age_(0d|1d|1w|1m|3m)/.test(k))), razem: suma(pola) };
};
const LANCUCH = [
  ['realized', () => 'realized-price/last', w => Number(w.realizedPrice)],
  ['sth', () => 'sth-realized-price/last', w => Number(w.sthRealizedPrice)],
  ['zscore', () => 'mvrv-zscore/last', w => Number(w.mvrvZscore)],
  ['wiek', () => 'hodl-waves-supply/last', stareMonety_],
  ['wiekDawniej', () => 'hodl-waves-supply?day=' + dodajDni(dzis_(), -90), stareMonety_],
];

// CoinGecko podaje dla tych monet stare albo zbiorcze adresy, więc projekt wyglądałby na porzucony.
const REPOZYTORIA = { solana: 'anza-xyz/agave', cardano: 'IntersectMBO/cardano-node', binancecoin: 'bnb-chain/bsc' };

/** Ruch w głównym repozytorium: zmiany z każdego z 52 tygodni i ile osób zmieniało kod w ostatnich 4. */
function kodMonety_(id) {
  let repo = REPOZYTORIA[id];
  if (!repo) {
    const linki = coingecko_(['coins/' + id + '?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false'])[0].links;
    repo = ((linki && linki.repos_url && linki.repos_url.github) || []).map(a => (/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/?$/.exec(a) || [])[1]).filter(Boolean)[0];
  }
  if (!repo) return { repo: null };
  const klucz = klucz_('GITHUB_KLUCZ'), headers = klucz ? { Authorization: 'Bearer ' + klucz } : {}, adres = 'https://api.github.com/repos/' + repo;
  const tygodnie = json_(adres + '/stats/participation', headers).all;
  if (!Array.isArray(tygodnie) || tygodnie.length !== 52) throw new Error('GitHub nie oddał danych o ' + repo + '.');
  const zmiany = json_(adres + '/commits?per_page=100&since=' + new Date(Date.now() - 28 * 864e5).toISOString(), headers);
  return { repo: repo, tygodnie: tygodnie, osoby: new Set(zmiany.map(c => (c.author && c.author.login) || c.commit.author.email)).size, pelne: zmiany.length < 100 };
}

/** Źródła z małym limitem: [[nazwa, pobierz]] pobiera ponownie po `godzin`, a po błędzie po 3. Wtedy zostaje poprzednia wartość ze swoją datą. */
function zapamietane_(wlasciwosc, godzin, zadania, bledy) {
  const stan = JSON.parse(klucz_(wlasciwosc) || '{}'), nowy = {}, dane = {};
  zadania.forEach(([nazwa, pobierz]) => {
    let s = stan[nazwa] || { proba: 0 };
    if (Date.now() - s.proba > (s.blad ? 3 : godzin) * 36e5) {
      try { s = { proba: Date.now(), dane: pobierz() }; } catch (e) { s = { proba: Date.now(), dane: s.dane, blad: e.message }; }
    }
    if (s.blad) bledy.push(nazwa + ': ' + s.blad);
    if (s.dane) dane[nazwa] = s.dane;
    nowy[nazwa] = s;
  });
  wlasciwosci_().setProperty(wlasciwosc, JSON.stringify(nowy));
  return dane;
}

// ---------- alerty ----------

/** Trend do strategii: ile dni z rzędu bitcoin zamknął się powyżej (nad) albo poniżej (pod) średniej z 200 dni. Liczy się raz na dobę, z zakończonych dni. */
function trend_() {
  const dzien = Math.floor(Date.now() / 864e5), stary = JSON.parse(klucz_('KRYPTO_TREND') || 'null');
  if (stary && stary.dzien === dzien) return stary;
  const ceny = swiece_((dzien - 500) * 864e5).filter(d => d[0] < dzien * 864e5);
  if (ceny.length < 400 || ceny[ceny.length - 1][0] !== (dzien - 1) * 864e5) throw new Error('OKX nie oddał wszystkich cen do trendu.');
  const srednia = i => ceny.slice(i - 199, i + 1).reduce((s, d) => s + d[1], 0) / 200, o = ceny.length - 1;
  const zRzedu = znak => { let n = 0; while (o - n >= 199 && (ceny[o - n][1] - srednia(o - n)) * znak > 0) n++; return n; };
  const t = { dzien: dzien, nad: zRzedu(1), pod: zRzedu(-1), cena: ceny[o][1], srednia: srednia(o) };
  wlasciwosci_().setProperty('KRYPTO_TREND', JSON.stringify(t));
  return t;
}
function trendAlboNull_() { try { return trend_(); } catch (e) { return null; } }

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

  // Awaria źródła trendu nie może zatrzymać alertów cenowych.
  let trend = null, bladTrendu = '';
  if (progi.some(a => a.rodzaj === 'trend')) try { trend = trend_(); } catch (e) { bladTrendu = e.message; }
  const trafione = progi.filter(a => {
    if (a.rodzaj === 'termin') return a.termin <= dzis_();
    if (a.rodzaj === 'trend') return trend && (a.co === 'sprzedaj' ? trend.pod : trend.nad) >= a.tygodnie * 7;
    const m = monety[a.moneta_id];
    return m && m.cena !== null && (a.rodzaj === 'powyzej' ? m.cena >= a.prog : m.cena <= a.prog);
  });
  // Ten sam ruch zostaje „nietypowy” przez wiele godzin, więc o jednej monecie i kierunku pisze raz na dobę.
  const wyslane = JSON.parse(klucz_('KRYPTO_WYSLANE') || '{}');
  Object.keys(wyslane).forEach(k => { if (teraz - wyslane[k] > 864e5) delete wyslane[k]; });
  const ruchy = obserwowane.map(id => monety[id]).filter(m => m && m.nietypowe).filter(m => {
    const k = m.id + (m.nietypowe.zmiana > 0 ? '+' : '-');
    if (wyslane[k]) return false;
    wyslane[k] = teraz;
    return true;
  });

  const nazwy = trafione.some(a => a.strategia_id) ? karta_('STRATEGIE').poId : {};
  const wiersze = trafione.filter(a => a.strategia_id).map(a => sygnal_(a, (nazwy[a.strategia_id] || {}).nazwa, monety[a.moneta_id]))
    .concat(trafione.filter(a => !a.strategia_id).map(a => '🔔 ' + monety[a.moneta_id].symbol + ' ' + usd_(monety[a.moneta_id].cena) + ': ' + (a.rodzaj === 'powyzej' ? 'powyżej ' : 'poniżej ') + usd_(a.prog)))
    .concat(ruchy.map(m => (m.nietypowe.zmiana > 0 ? '📈 ' : '📉 ') + m.symbol + ' ' + usd_(m.cena) + ': nietypowy ruch ' + procent_(m.nietypowe.zmiana) + (m.nietypowe.godzin === 1 ? ' w godzinę' : ' w 24 godziny')));
  if (wiersze.length) telegram_('sendMessage', { chat_id: klucz_('TELEGRAM_CZAT'), text: wiersze.join('\n') + '\n\nCeny: CoinGecko' });
  wlasciwosci_().setProperty('KRYPTO_WYSLANE', JSON.stringify(wyslane));
  // Próg działa raz. W aplikacji można go włączyć ponownie.
  if (trafione.length) zapisz_(trafione.map(a => ({ tabela: 'KRYPTO_ALERTY', id: a.id, pola: { status: 'wyslany', wyslano: new Date(teraz).toISOString() } })), { osoba_id: WLASCICIEL, admin: true });
  wlasciwosci_().setProperty('KRYPTO_STAN', JSON.stringify({ ostatnio: new Date(teraz).toISOString(), blad: bladTrendu }));
}

function sygnal_(a, nazwa, m) {
  const sprzedaz = a.co === 'sprzedaj', powod = a.rodzaj === 'termin' ? 'minął termin.' + (sprzedaz ? '' : ' Zdecyduj, co z niewydaną resztą.')
    : a.rodzaj === 'trend' ? 'bitcoin od ' + a.tygodnie * 7 + ' dni jest ' + (sprzedaz ? 'poniżej' : 'powyżej') + ' średniej z 200 dni.' : m.symbol + ' ' + usd_(m.cena) + ', próg ' + usd_(a.prog) + '.';
  return '🎯 ' + (nazwa || 'Strategia') + ': ' + powod + (sprzedaz ? ' W planie sprzedaż: ' + (a.procent < 100 ? a.procent + '% monet.' : 'wszystkie monety.') : a.rodzaj === 'termin' ? '' : ' W planie zakup za ' + (a.kwota ? (a.kwota / 100).toFixed(2).replace('.', ',') + ' zł.' : 'całą resztę.'));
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

/** Konto handlowe z 3 miesięcy, bo tyle oddaje OKX. Tu widać zakupy, bo wpłata przechodzi na nie przed zakupem. */
function handelOkx_(od, kursy) {
  return stronyOkx_('/api/v5/account/bills-archive?limit=100', 'billId', od).filter(b => Number(b.balChg)).map(b =>
    Object.assign(chwila_(b.ts, kursy), { id: 'handel:' + b.billId, zrodlo: 'handel', symbol: b.ccy, ilosc: Number(b.balChg), stan_po: Number(b.bal), typ_okx: Number(b.type), zlecenie: b.ordId || null }));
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
