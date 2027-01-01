/**
 * Serwer aplikacji Finanse domowe. Skrypt jest przypięty do osobnego Arkusza Google.
 * Instrukcja wdrożenia: apps-script/WDROZENIE.md. Tokenów nie ma w kodzie: tworzy je przygotuj().
 *
 * Nowy moduł zwykle NIE wymaga zmiany tego pliku: tabela to karta Arkusza o nazwie z wielkich liter,
 * a brakujące karty i kolumny powstają przy pierwszym zapisie.
 * Kolumny konto_id i wlasciciel_id decydują o tym, co widzi druga osoba.
 */
const WLASCICIEL = 'osoba-1';
const PARTNER = 'osoba-2';
const STALE = ['id', 'rew', 'zmieniono', 'kto'];
const FOLDER_KOPII = 'Finanse domowe – kopie';

// ---------- uruchamiane ręcznie z edytora ----------

/** Pierwsze uruchomienie: tokeny i nocna kopia. Można uruchomić ponownie, tokeny zostają. */
function przygotuj() {
  // Arkusz odtworzony z kopii ma numery zmian, a jego skrypt jeszcze nie. Bez tego telefony pobierałyby wszystko przy każdej synchronizacji.
  if (!wlasciwosci_().getProperty('REW'))
    wlasciwosci_().setProperty('REW', String(arkusz_().getSheets().map(s => s.getName()).filter(poprawnaTabela_).reduce((m, t) => karta_(t).wiersze.reduce((n, w) => Math.max(n, w.rew || 0), m), 0)));
  [WLASCICIEL, PARTNER].forEach(o => { if (!wlasciwosci_().getProperty('TOKEN_' + o)) nowyToken_(o); });
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'nocnaKopia'))
    ScriptApp.newTrigger('nocnaKopia').timeBased().everyDays(1).atHour(3).create();
  sprawdz();
  pokazTokeny();
}
function pokazTokeny() {
  console.log('Token właściciela: ' + wlasciwosci_().getProperty('TOKEN_' + WLASCICIEL));
  console.log('Token drugiej osoby: ' + wlasciwosci_().getProperty('TOKEN_' + PARTNER));
}
/** Po zgubieniu telefonu: stary token przestaje działać od razu. */
function nowyTokenWlasciciela() { nowyToken_(WLASCICIEL); pokazTokeny(); }
function nowyTokenDrugiejOsoby() { nowyToken_(PARTNER); pokazTokeny(); }

/** Zapisuje trudne wartości do karty próbnej, odczytuje je i sprząta. */
function sprawdz() {
  const pola = { tekst: '=1+1', data: '2026-01-02', cyfry: '0012', apostrof: "'a", kwota: 1234, tak: true };
  const kto = { osoba_id: WLASCICIEL, admin: true };
  const w = zapisz_([{ tabela: 'PROBA', id: 'proba', pola: pola }], kto);
  const odczyt = karta_('PROBA').wiersze.filter(x => x.id === 'proba')[0];
  arkusz_().deleteSheet(arkusz_().getSheetByName('PROBA'));
  const zle = Object.keys(pola).filter(k => odczyt[k] !== pola[k]);
  if (w.bledy.length || zle.length) throw new Error('Próba zapisu nie powiodła się: ' + JSON.stringify([w.bledy, zle, odczyt]));
  console.log('Próba zapisu i odczytu: OK');
}

function nocnaKopia() {
  const foldery = DriveApp.getFoldersByName(FOLDER_KOPII);
  const folder = foldery.hasNext() ? foldery.next() : DriveApp.createFolder(FOLDER_KOPII);
  const nazwa = 'Finanse domowe ' + Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyy-MM-dd');
  DriveApp.getFileById(arkusz_().getId()).makeCopy(nazwa, folder);
  const kopie = [];
  for (const p = folder.getFiles(); p.hasNext();) { const f = p.next(); if (/^Finanse domowe \d{4}-\d\d-\d\d$/.test(f.getName())) kopie.push(f); }
  kopie.sort((a, b) => b.getName() < a.getName() ? -1 : 1).slice(30).forEach(f => f.setTrashed(true));
}

// ---------- przypomnienia na Telegramie ----------

/** Raz, po wpisaniu TELEGRAM_TOKEN we właściwościach skryptu i wysłaniu botowi dowolnej wiadomości. */
function polaczTelegram() {
  const czaty = {};
  telegram_('getUpdates', {}).forEach(u => { const c = u.message && u.message.chat; if (c && c.type === 'private') czaty[c.id] = c.first_name || c.username || 'bez nazwy'; });
  const idy = Object.keys(czaty);
  if (!idy.length) throw new Error('Bot nie ma jeszcze wiadomości. Napisz do niego na Telegramie „start” i uruchom tę funkcję ponownie.');
  if (idy.length > 1) throw new Error('Do bota napisało kilka osób. Załóż nowego bota i napisz do niego tylko ze swojego telefonu.');
  wlasciwosci_().setProperty('TELEGRAM_CZAT', idy[0]);
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'wyslijPrzypomnienia'))
    ScriptApp.newTrigger('wyslijPrzypomnienia').timeBased().everyDays(1).atHour(8).inTimezone('Europe/Warsaw').create();
  zapisz_([{ tabela: 'USTAWIENIA', id: 'telegram', pola: { wartosc: 'true' } }], { osoba_id: WLASCICIEL, admin: true });
  telegram_('sendMessage', { chat_id: idy[0], text: 'Połączono z aplikacją Finanse. Przypomnienia przyjdą około 8:00.' });
  console.log('Połączono z rozmową: ' + czaty[idy[0]]);
}

/** Uruchamiane codziennie rano. Gdy nie ma o czym przypominać, nic nie wysyła. */
function wyslijPrzypomnienia() {
  const tekst = trescPrzypomnienia_(Utilities.formatDate(new Date(), 'Europe/Warsaw', 'yyyy-MM-dd'));
  if (tekst) telegram_('sendMessage', { chat_id: wlasciwosci_().getProperty('TELEGRAM_CZAT'), text: tekst });
}

function trescPrzypomnienia_(dzis) {
  const zapisane = karta_('USTAWIENIA').poId['przypomnienia'];
  const wlaczone = Object.assign({ zalegle: true, przed: true, dzis: true, tydzien: true, wplywy: true }, zapisane ? JSON.parse(zapisane.wartosc) : {});
  const konta = karta_('KONTA').poId;
  const terminyPlanu = wystapienia(karta_('PLANOWANE').wiersze, karta_('PLANOWANE_WYJATKI').wiersze, karta_('TRANSAKCJE').wiersze, dodajDni(dzis, 7)).filter(w => w.otwarte);
  const lista = terminyPlanu.filter(w => !czyWplyw(w.p.typ));
  const data = d => d.slice(8) + '.' + d.slice(5, 7);
  const kwota = w => { const k = konta[w.p.konto_id], wal = (k && k.waluta) || 'PLN'; return (w.zostalo / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, ' ') + ' ' + (wal === 'PLN' ? 'zł' : wal); };
  const czesc = (tytul, wybrane) => !wybrane.length ? '' : tytul + '\n' + wybrane.slice(0, 20).map(w => '• ' + w.p.nazwa + ', ' + kwota(w) + ' (' + data(w.kiedy) + ')').join('\n')
    + (wybrane.length > 20 ? '\ni jeszcze ' + (wybrane.length - 20) : '');
  const niedziela = new Date(dzis + 'T00:00:00Z').getUTCDay() === 0;
  return [
    wlaczone.zalegle && czesc('Zaległe:', lista.filter(w => w.kiedy < dzis)),
    wlaczone.dzis && czesc('Do zapłaty dziś:', lista.filter(w => w.kiedy === dzis)),
    wlaczone.tydzien && niedziela ? czesc('W tym tygodniu:', lista.filter(w => w.kiedy > dzis))
      : wlaczone.przed && czesc('Za 3 dni:', lista.filter(w => w.kiedy === dodajDni(dzis, 3))),
    wlaczone.wplywy && czesc('Miało wpłynąć. Jeśli już jest, oznacz „Wpłynęło” w Planowanych:', terminyPlanu.filter(w => czyWplyw(w.p.typ) && w.kiedy < dzis)),
  ].filter(Boolean).join('\n\n');
}

function telegram_(metoda, dane) {
  const token = wlasciwosci_().getProperty('TELEGRAM_TOKEN');
  if (!token) throw new Error('Brak TELEGRAM_TOKEN we właściwościach skryptu.');
  const o = JSON.parse(UrlFetchApp.fetch('https://api.telegram.org/bot' + token.trim() + '/' + metoda,
    { method: 'post', contentType: 'application/json', payload: JSON.stringify(dane), muteHttpExceptions: true }).getContentText());
  if (!o.ok) throw new Error('Telegram: ' + o.description);
  return o.result;
}

// Tego fragmentu nie zmieniaj tutaj, tylko w js/planowane.js.
// >>> kopia js/planowane.js
// Terminy, zaległości i „bezpiecznie do wydania”. Bez DOM, bazy i importów: Kod.gs ma dosłowną kopię tego pliku.
// Po zmianie uruchom: node apps-script/wklej-planowane.js. Pilnuje tego test.

const czyWplyw = typ => typ === 'przychod' || typ === 'splata-otrzymana';
const dodajDni = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const ileDni = (od, doDnia) => Math.round((Date.parse(doDnia) - Date.parse(od)) / 864e5);
/** Zawsze licząc od pierwszego terminu: 31 stycznia → 28 lutego → 31 marca. */
function dodajMiesiace(d, n) {
  const [r, m, dz] = d.split('-').map(Number);
  const ostatni = new Date(Date.UTC(r, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(r, m - 1 + n, Math.min(dz, ostatni))).toISOString().slice(0, 10);
}

/** Wszystkie terminy płatności do dnia `doDnia` włącznie. */
function terminy(p, doDnia) {
  const lista = [], co = p.co_ile || 1, razy = p.powtarzanie ? p.liczba_rat || 5000 : 1;
  for (let i = 0; i < razy; i++) {
    const d = p.powtarzanie === 'tydzien' ? dodajDni(p.termin, 7 * co * i) : dodajMiesiace(p.termin, co * i * (p.powtarzanie === 'rok' ? 12 : 1));
    if (d > doDnia || (p.koniec && d > p.koniec)) break;
    lista.push(d);
  }
  return lista;
}

/**
 * Każdy termin jest osobną pozycją, więc dwie niezapłacone raty to dwie zaległości.
 * Zapłacone wynika z transakcji (planowana_id + planowany_termin), dlatego anulowanie wpisu przywraca zaległość.
 */
function wystapienia(planowane, wyjatki, transakcje, doDnia) {
  const wplaty = new Map(), zmienione = new Map(), wynik = [];
  for (const t of transakcje) if (t.planowana_id && t.status !== 'anulowana') {
    const k = t.planowana_id + ':' + t.planowany_termin;
    wplaty.set(k, (wplaty.get(k) || 0) + t.kwota);
  }
  let zasieg = doDnia;
  for (const w of wyjatki) {
    zmienione.set(w.planowana_id + ':' + w.termin, w);
    if (w.przelozono_na && w.przelozono_na <= doDnia && w.termin > zasieg) zasieg = w.termin;
  }
  for (const p of planowane) {
    if (p.status === 'anulowana') continue;
    terminy(p, zasieg).forEach((termin, i) => {
      const klucz = p.id + ':' + termin, w = zmienione.get(klucz) || {}, zaplacono = wplaty.get(klucz) || 0;
      const kwota = w.kwota || p.kwota, kiedy = w.przelozono_na || termin, zostalo = Math.max(0, kwota - zaplacono);
      if (kiedy <= doDnia) wynik.push({ klucz, p, termin, kiedy, kwota, zaplacono, zostalo, numer: i + 1,
        ruszone: !!(zaplacono || w.kwota || w.przelozono_na || w.status), otwarte: zostalo > 0 && w.status !== 'pominieta' });
    });
  }
  return wynik.sort((a, b) => a.kiedy < b.kiedy ? -1 : a.kiedy > b.kiedy ? 1 : 0);
}

/** Najbliższa wypłata: pierwszy wpływ wart co najmniej połowę największego, żeby zasiłek nie skracał okresu. Bez wypłat 30 dni. */
function doWyplaty(otwarte, dzis) {
  const wplywy = otwarte.filter(w => w.p.typ === 'przychod' && w.kiedy >= dzis);
  const prog = Math.max(0, ...wplywy.map(w => w.kwota)) / 2, wyplata = wplywy.find(w => w.kwota >= prog)?.kiedy || null;
  const koniec = wyplata ? dodajDni(wyplata, -1) : dodajDni(dzis, 30);
  return { wyplata, koniec: koniec < dzis ? dzis : koniec };
}

/** Pieniądze na kontach minus zaległości i płatności przed wypłatą. Oczekiwanych wpływów nie dolicza. */
function bezpiecznie(naKontach, otwarte, konta, dzis) {
  const { wyplata, koniec } = doWyplaty(otwarte, dzis);
  const zTychKont = w => { const k = konta.get(w.p.konto_id); return !k || (k.do_wydania && (k.waluta || 'PLN') === 'PLN'); };
  const odjete = otwarte.filter(w => !czyWplyw(w.p.typ) && w.kiedy <= koniec && zTychKont(w)).reduce((s, w) => s + w.zostalo, 0);
  const kwota = naKontach - odjete, dni = Math.max(1, ileDni(dzis, koniec) + 1);
  return { kwota, odjete, wyplata, koniec, dziennie: Math.floor(Math.max(0, kwota) / dni) };
}
// <<< koniec kopii

// ---------- wejście z aplikacji ----------

function doGet() { return ContentService.createTextOutput('Serwer Finanse domowe działa. Ten adres wklej w aplikacji.'); }

function doPost(e) {
  let odp;
  try {
    const z = JSON.parse(e.postData.contents);
    const kto = ktoTo_(z.token);
    if (z.akcja === 'ping') odp = {};
    else if (z.akcja === 'pobierz') odp = pobierz_(Number(z.od) || 0, kto);
    else if (z.akcja === 'zapisz') odp = zapisz_(z.zmiany, kto);
    else if (z.akcja === 'most') odp = most_(kto);
    else if (z.akcja === 'wyciagi') odp = wyciagi_(z.id, kto);
    else if (z.akcja === 'krypto') odp = krypto_(z, kto); // plik Krypto.gs
    else throw new Error('Nieznana akcja.');
    odp.ok = true;
    odp.kto = kto;
  } catch (blad) {
    odp = { ok: false, blad: blad.message };
  }
  return ContentService.createTextOutput(JSON.stringify(odp)).setMimeType(ContentService.MimeType.JSON);
}

function ktoTo_(token) {
  const osoba = [WLASCICIEL, PARTNER].filter(o => token && token === wlasciwosci_().getProperty('TOKEN_' + o))[0];
  if (!osoba) throw new Error('Token nie pasuje. Sprawdź, czy jest wklejony w całości.');
  return { osoba_id: osoba, admin: osoba === WLASCICIEL };
}

function pobierz_(od, kto) {
  // Kursor czytamy przed kartami: zapis w trakcie pobierania trafi do następnego pobrania.
  const kursor = Number(wlasciwosci_().getProperty('REW')) || 0;
  const niewidoczne = niewidoczneKonta_(kto);
  const wiersze = [], ukryte = [];
  arkusz_().getSheets().map(s => s.getName()).filter(poprawnaTabela_).forEach(tabela => {
    karta_(tabela).wiersze.forEach(w => {
      if (!(w.rew > od)) return;
      if (!czyUkryty_(tabela, w, niewidoczne)) wiersze.push({ tabela: tabela, dane: w });
      else if (od) ukryte.push({ tabela: tabela, id: w.id });
    });
  });
  return { wiersze: wiersze, ukryte: ukryte, kursor: kursor, zakres: niewidoczne.sort().join() };
}

/** Najnowszy plik, który panel z paragonami zapisał na Dysku właściciela. Starsze trafiają do kosza. */
function most_(kto) {
  if (!kto.admin) throw new Error('Paragony z panelu widzi tylko właściciel.');
  // Tylko własne pliki: ktoś inny mógłby udostępnić plik o tej samej nazwie.
  const pliki = [], p = DriveApp.searchFiles("title = 'finanse-domowe-most.json' and 'me' in owners and trashed = false");
  while (p.hasNext()) pliki.push(p.next());
  pliki.sort((a, b) => b.getDateCreated() - a.getDateCreated()).slice(1).forEach(f => f.setTrashed(true));
  return { tresc: pliki.length ? pliki[0].getBlob().getDataAsString('UTF-8') : null };
}

/** Wyciągi z ostatnich 90 dni na Dysku właściciela, najnowsze pierwsze. Z `id`: treść jednego z nich w base64. */
/** Ta sama reguła działa w panelu: czego nie ma tutaj, to paragon. */
function czyWyciag_(nazwa) { return /\.(csv|txt|xlsx?)$|^historia_\d{4}-\d\d-\d\d|(stmt|statement|wyci[aą]g).*\.pdf$/i.test(nazwa.normalize('NFC')); }
function wyciagi_(id, kto) {
  if (!kto.admin) throw new Error('Wyciągi z Dysku widzi tylko właściciel.');
  // Folder i nazwa decydują także przy odczycie, żeby token aplikacji nie otwierał innych plików z Dysku.
  const pliki = [], foldery = DriveApp.searchFolders("(title = 'Paragony i wyciągi' or title = 'Paragony do sprawdzenia') and 'me' in owners and trashed = false");
  while (foldery.hasNext()) {
    const p = foldery.next().searchFiles("'me' in owners and trashed = false"); // tylko leżące wprost w folderze, odłożone są w podfolderach
    while (p.hasNext()) { const f = p.next(); if (czyWyciag_(f.getName())) pliki.push(f); }
  }
  if (!id) return { pliki: pliki.sort((a, b) => b.getLastUpdated() - a.getLastUpdated()).map(f => ({ id: f.getId(), nazwa: f.getName(), czas: f.getLastUpdated().toISOString() })) };
  const plik = pliki.filter(f => f.getId() === id)[0];
  if (!plik) throw new Error('Nie ma już tego wyciągu na Dysku.');
  if (plik.getSize() > 5e6) throw new Error('Ten plik jest za duży na wyciąg.');
  return { tresc: Utilities.base64Encode(plik.getBlob().getBytes()) };
}

/** zmiany: [{ tabela, id, pola }]. Łączy same zmienione pola, więc dwie osoby nie nadpiszą sobie całego wpisu. */
function zapisz_(zmiany, kto) {
  if (!Array.isArray(zmiany) || zmiany.length > 200) throw new Error('Nieprawidłowa paczka zmian.');
  const blokada = LockService.getScriptLock();
  blokada.waitLock(30000);
  try {
    const rew = (Number(wlasciwosci_().getProperty('REW')) || 0) + 1;
    const czas = new Date().toISOString();
    const niewidoczne = niewidoczneKonta_(kto);
    const karty = {}, bledy = [], log = [];
    zmiany.forEach(z => {
      const powod = bladZmiany_(z);
      if (powod) { bledy.push({ tabela: z && z.tabela, id: z && z.id, blad: powod }); return; }
      const k = karty[z.tabela] = karty[z.tabela] || karta_(z.tabela);
      const byl = k.poId[z.id];
      const odmowa = brakPrawa_(z, byl, kto, niewidoczne);
      if (odmowa) { bledy.push({ tabela: z.tabela, id: z.id, blad: odmowa }); return; }
      const w = byl || (k.poId[z.id] = { id: z.id });
      if (!byl) k.wiersze.push(w);
      const przed = {};
      Object.keys(z.pola).forEach(p => {
        if (k.naglowki.indexOf(p) < 0) k.naglowki.push(p);
        przed[p] = w[p] === undefined ? null : w[p];
        w[p] = z.pola[p];
      });
      w.rew = rew; w.zmieniono = czas; w.kto = kto.osoba_id;
      k.zmienione[z.id] = true;
      log.push([czas, kto.osoba_id, z.tabela, z.id, JSON.stringify(przed), JSON.stringify(z.pola)]);
    });
    if (log.length) {
      Object.keys(karty).forEach(t => zapiszKarte_(karty[t]));
      dopiszLog_(log);
      SpreadsheetApp.flush();
      wlasciwosci_().setProperty('REW', String(rew)); // dopiero gdy wiersze są w Arkuszu
    }
    return { bledy: bledy };
  } finally { blokada.releaseLock(); }
}

// ---------- uprawnienia ----------

/** Druga osoba nie widzi kont właściciela, chyba że włączył to w Ustawieniach. */
function niewidoczneKonta_(kto) {
  if (kto.admin) return [];
  const zgoda = karta_('USTAWIENIA').poId['partner_widzi_wszystko'];
  if (zgoda && zgoda.wartosc === 'true') return [];
  return karta_('KONTA').wiersze.filter(k => k.wlasciciel_id === WLASCICIEL).map(k => k.id);
}
function czyUkryty_(tabela, w, niewidoczne) {
  return niewidoczne.indexOf(tabela === 'KONTA' ? w.id : w.konto_id) >= 0;
}
function brakPrawa_(z, byl, kto, niewidoczne) {
  if (kto.admin) return '';
  if (z.tabela === 'OSOBY') return 'Osoby zmienia właściciel aplikacji.';
  if (z.tabela === 'USTAWIENIA' && !z.id.endsWith(':' + kto.osoba_id)) return 'To ustawienie zmienia właściciel aplikacji.';
  if (z.tabela === 'KONTA' && z.pola.wlasciciel_id === WLASCICIEL) return 'Konto właściciela może dodać tylko właściciel.';
  if ((byl && czyUkryty_(z.tabela, byl, niewidoczne)) || niewidoczne.indexOf(z.pola.konto_id) >= 0) return 'Brak dostępu do tego konta.';
  return '';
}

// ---------- Arkusz ----------

function poprawnaTabela_(n) { return typeof n === 'string' && /^[A-Z][A-Z_]{1,30}$/.test(n) && n !== 'LOG'; }

function bladZmiany_(z) {
  if (!z || !poprawnaTabela_(z.tabela)) return 'Nieprawidłowa tabela.';
  if (typeof z.id !== 'string' || !/^[\w:.-]{1,80}$/.test(z.id)) return 'Nieprawidłowe id.';
  if (!z.pola || typeof z.pola !== 'object') return 'Brak pól.';
  const zle = Object.keys(z.pola).filter(p => {
    const v = z.pola[p];
    if (p === 'id') return v !== z.id;
    if (!/^[a-z][a-z0-9_]{0,40}$/.test(p) || STALE.indexOf(p) >= 0) return true;
    if (/^kwota/.test(p) && v !== null) return !(Number.isSafeInteger(v) && v >= 0);
    if (/^saldo/.test(p) && v !== null) return !Number.isSafeInteger(v);
    return !(v === null || typeof v === 'boolean' || (typeof v === 'number' && isFinite(v)) || (typeof v === 'string' && v.length < 49000));
  });
  return zle.length ? 'Nieprawidłowe pole: ' + zle.join(', ') : '';
}

function karta_(tabela) {
  const s = arkusz_().getSheetByName(tabela);
  const dane = s ? s.getDataRange().getValues() : [];
  const naglowki = dane.length && dane[0][0] === 'id' ? dane[0].slice() : STALE.slice();
  const wiersze = [], poId = {};
  dane.slice(1).forEach((r, i) => {
    if (r[0] === '') return;
    const w = {};
    naglowki.forEach((n, j) => { if (r[j] !== '') w[n] = r[j]; });
    Object.defineProperty(w, 'nr', { value: i + 2 }); // poza JSON
    wiersze.push(w);
    poId[w.id] = w;
  });
  return { tabela: tabela, naglowki: naglowki, wiersze: wiersze, poId: poId, zmienione: {}, wysokosc: Math.max(dane.length, 1) };
}

function zapiszKarte_(k) {
  if (!Object.keys(k.zmienione).length) return;
  const s = arkusz_().getSheetByName(k.tabela) || arkusz_().insertSheet(k.tabela);
  const komorki = w => k.naglowki.map(n => doKomorki_(w[n]));
  const nowe = k.wiersze.filter(w => !w.nr);
  zmiesc_(s, k.wysokosc + nowe.length, k.naglowki.length);
  s.getRange(1, 1, 1, k.naglowki.length).setValues([k.naglowki]);
  s.setFrozenRows(1);
  k.wiersze.filter(w => w.nr && k.zmienione[w.id]).forEach(w => s.getRange(w.nr, 1, 1, k.naglowki.length).setValues([komorki(w)]));
  if (nowe.length) s.getRange(k.wysokosc + 1, 1, nowe.length, k.naglowki.length).setValues(nowe.map(komorki));
}

function dopiszLog_(wpisy) {
  const s = arkusz_().getSheetByName('LOG') || arkusz_().insertSheet('LOG');
  if (!s.getLastRow()) s.getRange(1, 1, 1, 6).setValues([['czas', 'kto', 'tabela', 'id', 'przed', 'po']]);
  const od = s.getLastRow() + 1;
  zmiesc_(s, od + wpisy.length - 1, 6);
  s.getRange(od, 1, wpisy.length, 6).setValues(wpisy.map(w => w.map(v => doKomorki_(v.slice(0, 49000)))));
}

function zmiesc_(s, wierszy, kolumn) {
  if (s.getMaxRows() < wierszy) s.insertRowsAfter(s.getMaxRows(), wierszy - s.getMaxRows());
  if (s.getMaxColumns() < kolumn) s.insertColumnsAfter(s.getMaxColumns(), kolumn - s.getMaxColumns());
}

/** Apostrof mówi Arkuszowi „to tekst”: bez niego data stałaby się datą, a „=…” formułą. */
function doKomorki_(v) {
  if (v === null || v === undefined) return '';
  return typeof v === 'string' && v !== '' ? "'" + v : v;
}

function arkusz_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function wlasciwosci_() { return PropertiesService.getScriptProperties(); }
function nowyToken_(osoba) { wlasciwosci_().setProperty('TOKEN_' + osoba, (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')); }
